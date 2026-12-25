"""Card bill payments in imported statements.

Paying a card's bill shows up twice: money leaving the checking account and
money arriving on the card. Neither is spending or income, so imported rows
that look like a bill payment become transfer legs (they still move both
balances), and the two legs are paired into one transfer when both exist.
"""

import datetime as dt
import uuid
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.models.account import Account
from backend.models.enums import AccountKind, TransactionDirection, TransactionKind
from backend.models.transaction import Transaction
from backend.models.transfer import Transfer
from backend.money import ONE, ZERO, rate
from backend.services.fx import convert_to_base
from backend.services.merchant_memory import merchant_key

PAIR_WINDOW_DAYS = 7
PROVIDER = "Card payment"
FEE_SHARE = Decimal("0.02")
FEE_FLOOR = Decimal("5")

_PAYMENT_WORDS = {
    "payment",
    "payments",
    "pmt",
    "pymt",
    "epayment",
    "autopay",
    "autopymt",
    "pagamento",
    "pagto",
    "pgto",
    "pag",
}
_CARD_WORDS = {"card", "crd", "credit", "cartao", "fatura"}
# Issuers that show up by name on the checking side ("AMEX EPAYMENT").
_ISSUERS = {
    "amex",
    "american express",
    "discover",
    "capital one",
    "citi",
    "citicard",
    "barclaycard",
    "synchrony",
    "nubank",
    "nu pagamentos",
    "itaucard",
    "bradescard",
    "porto seguro cartoes",
}
_NOT_A_PAYMENT = {"refund", "return", "estorno", "devolucao", "reembolso", "cashback"}


def _words(text: str) -> set[str]:
    return set(text.split())


def is_card_payment(
    account: Account,
    direction: TransactionDirection,
    merchant_raw: str | None,
    card_names: set[str],
) -> bool:
    """Does this imported row look like paying a card's bill?

    ``card_names`` are the merchant keys of the user's card accounts (name and
    institution), so "CHASE CREDIT CRD AUTOPAY" or "PAYMENT TO MACYS" match
    the cards the user actually has.
    """
    key = merchant_key(merchant_raw)
    if not key:
        return False
    words = _words(key)
    if words & _NOT_A_PAYMENT:
        return False

    if account.kind == AccountKind.credit_card:
        # Money arriving on a card: a payment, unless it's a refund.
        return direction == TransactionDirection.in_ and bool(
            words & _PAYMENT_WORDS or "thank you" in key
        )

    if direction != TransactionDirection.out:
        return False
    if "fatura" in words or "cartao" in words:
        return True
    if not words & _PAYMENT_WORDS:
        return False
    if words & _CARD_WORDS:
        return True
    padded = f" {key} "
    return any(f" {name} " in padded for name in _ISSUERS | card_names)


def card_name_keys(db: Session) -> set[str]:
    keys: set[str] = set()
    for card in db.execute(
        select(Account).where(Account.kind == AccountKind.credit_card)
    ).scalars():
        for text in (card.name, card.institution):
            k = merchant_key(text)
            if k:
                keys.add(k)
    return keys


def pair_card_payments(db: Session, legs: list[Transaction]) -> int:
    """Pair each new unpaired bill-payment leg with the other side already in
    the ledger (same amount). Returns how many were paired."""
    return pair_transfer_legs(db, legs, PROVIDER, allow_fee=False)


def _fee_ok(out_amount: Decimal, in_amount: Decimal) -> bool:
    """The arriving side may be short of the leaving one by a transfer fee:
    at most 2% or 5 in the currency, whichever is more."""
    gap = out_amount - in_amount
    return ZERO <= gap <= max(out_amount * FEE_SHARE, FEE_FLOOR)


def pair_transfer_legs(
    db: Session, legs: list[Transaction], provider: str, *, allow_fee: bool
) -> int:
    """Pair each new unpaired leg with the other side already in the ledger:
    another account, opposite direction, same currency, within a week, and
    the same amount (or, with ``allow_fee``, the arriving side short by a
    fee; an exact match still wins). Pairs become one transfer. Returns how
    many were paired."""
    paired = 0
    for leg in legs:
        if leg.transfer_group_id is not None:
            continue
        opposite = (
            TransactionDirection.in_
            if leg.direction == TransactionDirection.out
            else TransactionDirection.out
        )
        candidates = list(
            db.execute(
                select(Transaction).where(
                    Transaction.kind == TransactionKind.transfer,
                    Transaction.transfer_group_id.is_(None),
                    Transaction.direction == opposite,
                    Transaction.account_id != leg.account_id,
                    Transaction.currency == leg.currency,
                    Transaction.date
                    >= leg.date - dt.timedelta(days=PAIR_WINDOW_DAYS),
                    Transaction.date
                    <= leg.date + dt.timedelta(days=PAIR_WINDOW_DAYS),
                    Transaction.id != leg.id,
                )
            ).scalars()
        )

        def sides(
            t: Transaction, leg: Transaction = leg
        ) -> tuple[Transaction, Transaction]:
            return (leg, t) if leg.direction == TransactionDirection.out else (t, leg)

        exact = [t for t in candidates if t.amount == leg.amount]
        pool = exact or (
            [t for t in candidates if _fee_ok(sides(t)[0].amount, sides(t)[1].amount)]
            if allow_fee
            else []
        )
        other = min(
            pool,
            key=lambda t: (
                abs(t.amount - leg.amount),
                abs((t.date - leg.date).days),
                t.id,
            ),
            default=None,
        )
        if other is None:
            continue
        out_leg, in_leg = sides(other)
        group = uuid.uuid4()
        out_leg.transfer_group_id = group
        in_leg.transfer_group_id = group
        fee = out_leg.amount - in_leg.amount
        db.add(
            Transfer(
                transfer_group_id=str(group),
                date=out_leg.date,
                from_account_id=out_leg.account_id,
                to_account_id=in_leg.account_id,
                amount_out=out_leg.amount,
                currency_out=out_leg.currency,
                amount_in=in_leg.amount,
                currency_in=in_leg.currency,
                effective_rate=(
                    rate(in_leg.amount / out_leg.amount) if fee else ONE
                ),
                market_rate=ONE,
                fx_cost_usd=(
                    convert_to_base(db, fee, out_leg.currency, out_leg.date).amount_usd
                    if fee
                    else ZERO
                ),
                provider=provider,
            )
        )
        db.flush()
        paired += 1
    return paired
