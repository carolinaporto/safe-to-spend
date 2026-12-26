"""Rows that came in before own transfers were recognised at import.

Money between the user's own accounts used to be imported as plain income or
spending and left waiting for a category. This runs the import's own test
over those rows: the ones that match become transfer legs, and a leg whose
other side is also in the ledger is paired with it into one transfer.

Only rows still without a category are touched: giving a row a category says
it isn't a transfer, the same as in the import preview.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models.account import Account
from backend.models.enums import TransactionKind, TransactionSource
from backend.models.transaction import Transaction
from backend.services.card_payments import (
    card_name_keys,
    is_card_payment,
    pair_transfer_legs,
)
from backend.services.fx import convert_to_base
from backend.services.own_transfers import PROVIDER, Matcher


def candidates(db: Session) -> list[Transaction]:
    """Imported, uncategorised income/spending rows that read as money
    between the user's own accounts."""
    cards = card_name_keys(db)
    found: list[Transaction] = []
    for account in db.execute(select(Account).order_by(Account.id)).scalars():
        matcher = Matcher(db, account)
        if not matcher.enabled:
            continue
        rows = db.execute(
            select(Transaction)
            .where(
                Transaction.account_id == account.id,
                Transaction.kind.in_(
                    [TransactionKind.income, TransactionKind.expense]
                ),
                Transaction.source != TransactionSource.manual,
                Transaction.category_id.is_(None),
                Transaction.transfer_group_id.is_(None),
                Transaction.is_shared.is_(False),
            )
            .order_by(Transaction.date, Transaction.id)
        ).scalars()
        for txn in rows:
            if is_card_payment(account, txn.direction, txn.merchant_raw, cards):
                continue
            if matcher.matches(txn.merchant_raw):
                found.append(txn)
    return found


def adopt(db: Session) -> tuple[int, int]:
    """Turn the candidates into transfer legs and pair the ones whose other
    side exists. Returns (converted, paired)."""
    legs = candidates(db)
    for txn in legs:
        txn.kind = TransactionKind.transfer
        txn.needs_review = convert_to_base(
            db, txn.amount, txn.currency, txn.date
        ).stale
    db.flush()
    paired = pair_transfer_legs(db, legs, PROVIDER, allow_fee=True)
    db.commit()
    return len(legs), paired
