"""CSV import: preview (no writes) and commit (spec section 5)."""

import datetime as dt
from collections import Counter
from dataclasses import dataclass, field
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.importers import ParsedRow, parse_csv
from backend.importers.base import content_key
from backend.models.account import Account
from backend.models.category import Category
from backend.models.enums import (
    AccountKind,
    CategoryNature,
    TransactionDirection,
    TransactionKind,
    TransactionSource,
)
from backend.models.import_batch import ImportBatch
from backend.models.transaction import Transaction
from backend.services.card_payments import (
    card_name_keys,
    is_card_payment,
    pair_card_payments,
    pair_transfer_legs,
)
from backend.services.fx import convert_to_base
from backend.services.merchant_memory import (
    bank_category_guesser,
    learned_categories,
    merchant_key,
)
from backend.services.merchant_rules import (
    bump_hit_counts,
    load_rules,
    match_merchant,
)
from backend.services.own_transfers import PROVIDER as OWN_PROVIDER
from backend.services.own_transfers import Matcher as OwnTransferMatcher

NEW = "new"
DUPLICATE = "duplicate"
UNCATEGORIZED = "uncategorized"
# Paying a card's bill: imported as a transfer leg, never spending/income.
CARD_PAYMENT = "card_payment"
# Money between the user's own accounts (Wise -> Chase): a transfer leg too.
OWN_TRANSFER = "own_transfer"
TRANSFER_STATUSES = (CARD_PAYMENT, OWN_TRANSFER)


@dataclass
class PreviewRow:
    key: str
    date: dt.date
    amount: Decimal
    direction: str
    currency: str
    merchant_raw: str
    merchant_clean: str | None
    category_id: int | None
    category_name: str | None
    amount_usd: Decimal
    fx_rate: Decimal
    fx_stale: bool
    status: str
    external_id: str | None = None
    rule_id: int | None = None
    merchant_key: str = ""
    # Where the category came from: "rule", "learned" (the user's history),
    # "bank" (the bank's own label) or None when the row still needs one.
    category_source: str | None = None
    bank_category: str = ""


@dataclass
class Preview:
    parser: str
    account_id: int
    filename: str
    rows: list[PreviewRow] = field(default_factory=list)

    @property
    def summary(self) -> dict[str, int]:
        counts = Counter(r.status for r in self.rows)
        return {
            "total": len(self.rows),
            "new": counts[NEW],
            "duplicate": counts[DUPLICATE],
            "uncategorized": counts[UNCATEGORIZED],
            "card_payment": counts[CARD_PAYMENT],
            "own_transfer": counts[OWN_TRANSFER],
        }


def _existing_keys(
    db: Session, account_id: int, parsed: list[ParsedRow]
) -> tuple[Counter[str], set[str]]:
    """(how many times each content key is already stored, external ids) for
    this account, scoped to the date range of the file."""
    if not parsed:
        return Counter(), set()
    lo = min(r.date for r in parsed)
    hi = max(r.date for r in parsed)
    rows = db.execute(
        select(
            Transaction.date,
            Transaction.amount,
            Transaction.merchant_raw,
            Transaction.currency,
            Transaction.external_id,
        ).where(
            Transaction.account_id == account_id,
            Transaction.date >= lo,
            Transaction.date <= hi,
        )
    ).all()
    keys = Counter(
        content_key(r.date, r.amount, r.merchant_raw or "", r.currency) for r in rows
    )
    externals = {r.external_id for r in rows if r.external_id}
    return keys, externals



def _fix_generic_card_signs(
    account: Account, parser: str, rows: list[ParsedRow]
) -> None:
    """The generic parser reads amounts the bank-account way (negative = money
    out). Many card exports list purchases as positive instead; on a card
    account, when most rows came out as money in, flip them all. A card
    statement is mostly purchases, never mostly payments and refunds."""
    if parser != "generic" or account.kind != AccountKind.credit_card or not rows:
        return
    inbound = sum(1 for r in rows if r.direction == TransactionDirection.in_)
    if inbound * 2 <= len(rows):
        return
    for r in rows:
        r.direction = (
            TransactionDirection.out
            if r.direction == TransactionDirection.in_
            else TransactionDirection.in_
        )

def build_preview(
    db: Session,
    account: Account,
    filename: str,
    content: bytes,
    parser_name: str | None,
) -> Preview:
    parser, parsed = parse_csv(content, account.currency.value, parser_name)
    _fix_generic_card_signs(account, parser, parsed)
    return preview_rows(db, account, filename, parser, parsed)


def preview_rows(
    db: Session,
    account: Account,
    filename: str,
    parser: str,
    parsed: list[ParsedRow],
) -> Preview:
    """The preview of rows already read, from a file or a bank's API."""
    rules = load_rules(db)
    learned = learned_categories(db)
    cards = card_name_keys(db)
    own = OwnTransferMatcher(db, account)
    all_categories = list(db.execute(select(Category)).scalars())
    categories = {c.id: c.name for c in all_categories}
    existing_keys, existing_externals = _existing_keys(db, account.id, parsed)

    preview = Preview(parser=parser, account_id=account.id, filename=filename)
    seen_in_file: Counter[str] = Counter()

    for row in parsed:
        # Two identical lines in one file are two real purchases (two metro
        # rides of the same fare on the same day): a statement without ids
        # only gives the day. So a repeat within the file is never a
        # duplicate by itself; the n-th copy is one only when the account
        # already holds n of them (re-importing an overlapping file). The
        # n-th copy also gets its own key, so it can be skipped or
        # categorised on its own.
        base = row.dedupe_key()
        seen_in_file[base] += 1
        nth = seen_in_file[base]
        key = base if nth == 1 else f"{base}-{nth}"
        is_dup = nth <= existing_keys[base] or (
            row.external_id is not None and row.external_id in existing_externals
        )

        rule = match_merchant(rules, row.merchant_raw)
        category_id = rule.category_id if rule else None
        merchant_clean = rule.merchant_clean if rule else None
        source = "rule" if category_id is not None else None
        mkey = merchant_key(row.merchant_raw)
        memory = learned.get(mkey) if category_id is None else None
        if memory is not None:
            category_id = memory.category_id
            merchant_clean = merchant_clean or memory.merchant_clean
            source = "learned"

        conversion = convert_to_base(db, row.amount, row.currency, row.date)
        fx_stale = conversion.stale

        card_payment = is_card_payment(account, row.direction, row.merchant_raw, cards)
        own_transfer = not card_payment and own.matches(
            row.merchant_raw, hinted=row.own_transfer
        )
        if card_payment or own_transfer:
            category_id, merchant_clean, source = None, merchant_clean, None

        if is_dup:
            status = DUPLICATE
        elif card_payment:
            status = CARD_PAYMENT
        elif own_transfer:
            status = OWN_TRANSFER
        elif category_id is None:
            status = UNCATEGORIZED
        else:
            status = NEW

        preview.rows.append(
            PreviewRow(
                key=key,
                date=row.date,
                amount=row.amount,
                direction=row.direction.value,
                currency=row.currency,
                merchant_raw=row.merchant_raw,
                merchant_clean=merchant_clean,
                category_id=category_id,
                category_name=categories.get(category_id),
                amount_usd=conversion.amount_usd,
                fx_rate=conversion.rate,
                fx_stale=fx_stale,
                status=status,
                external_id=row.external_id,
                rule_id=rule.rule_id if rule else None,
                merchant_key=mkey,
                category_source=source,
                bank_category=row.bank_category,
            )
        )
    _fill_from_bank_labels(preview, all_categories)
    return preview


def _fill_from_bank_labels(preview: Preview, categories: list[Category]) -> None:
    """Last resort for an unknown merchant: the bank's own label, read
    through the user's habits in this file and the category names."""
    spendable = {
        c.id: c.name
        for c in categories
        if not c.is_archived and c.nature != CategoryNature.income
    }
    guess = bank_category_guesser(
        spendable,
        [
            (r.bank_category, r.merchant_key, r.category_id)
            for r in preview.rows
            if r.bank_category and r.category_id is not None
        ],
    )
    for r in preview.rows:
        if (
            r.category_id is not None
            or r.status in (*TRANSFER_STATUSES, DUPLICATE)
            or not r.bank_category
            or r.direction != TransactionDirection.out.value
        ):
            continue
        cid = guess(r.bank_category)
        if cid is None:
            continue
        r.category_id = cid
        r.category_name = spendable[cid]
        r.category_source = "bank"
        if r.status == UNCATEGORIZED:
            r.status = NEW


_KIND_BY_DIRECTION = {
    TransactionDirection.out: TransactionKind.expense,
    TransactionDirection.in_: TransactionKind.income,
}


def commit_import(
    db: Session,
    account: Account,
    filename: str,
    content: bytes,
    parser_name: str | None,
    *,
    overrides: dict[str, int | None] | None = None,
    skip: set[str] | None = None,
) -> ImportBatch:
    preview = build_preview(db, account, filename, content, parser_name)
    return commit_preview(
        db, account, preview, overrides=overrides, skip=skip,
        source=TransactionSource.csv,
    )


def commit_preview(
    db: Session,
    account: Account,
    preview: Preview,
    *,
    overrides: dict[str, int | None] | None = None,
    skip: set[str] | None = None,
    source: TransactionSource = TransactionSource.csv,
) -> ImportBatch:
    overrides = overrides or {}
    skip = skip or set()

    batch = ImportBatch(
        account_id=account.id,
        filename=preview.filename,
        parser=preview.parser,
        row_count=len(preview.rows),
    )
    db.add(batch)
    db.flush()

    imported = 0
    duplicates = 0
    rule_hits: Counter[int] = Counter()
    payment_legs: list[Transaction] = []
    own_legs: list[Transaction] = []

    # A category picked for one row also fills the file's other rows of the
    # same merchant that have none, so a repeated merchant is chosen once.
    picked: dict[str, int] = {}
    for row in preview.rows:
        chosen = overrides.get(row.key)
        if chosen is not None and row.merchant_key:
            picked.setdefault(row.merchant_key, chosen)

    for row in preview.rows:
        if row.status == DUPLICATE:
            duplicates += 1
            continue
        if row.key in skip:
            continue

        direction = TransactionDirection(row.direction)
        # Picking a category for a row taken for a transfer (a bill payment,
        # money between own accounts) says it isn't one.
        is_payment = (
            row.status in TRANSFER_STATUSES and overrides.get(row.key) is None
        )
        if is_payment:
            category_id = None
            needs_review = row.fx_stale
            kind = TransactionKind.transfer
        else:
            if row.key in overrides:
                category_id = overrides[row.key]
            else:
                category_id = row.category_id or picked.get(row.merchant_key)
            needs_review = row.fx_stale or category_id is None
            kind = _KIND_BY_DIRECTION[direction]
        txn = Transaction(
            date=row.date,
            account_id=account.id,
            direction=direction,
            kind=kind,
            amount=row.amount,
            currency=row.currency,
            fx_rate_to_usd=row.fx_rate,
            amount_usd=row.amount_usd,
            category_id=category_id,
            merchant_raw=row.merchant_raw,
            merchant_clean=row.merchant_clean,
            source=source,
            external_id=row.external_id,
            import_batch_id=batch.id,
            needs_review=needs_review,
        )
        db.add(txn)
        if is_payment:
            (own_legs if row.status == OWN_TRANSFER else payment_legs).append(txn)
        imported += 1
        if row.rule_id is not None:
            rule_hits[row.rule_id] += 1

    batch.imported_count = imported
    batch.duplicate_count = duplicates
    bump_hit_counts(db, rule_hits)
    db.flush()
    pair_card_payments(db, payment_legs)
    pair_transfer_legs(db, own_legs, OWN_PROVIDER, allow_fee=True)
    db.commit()
    db.refresh(batch)
    return batch
