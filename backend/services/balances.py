"""Account balances — always computed, never stored (spec invariant 5).

    balance_native = opening_balance + Σ(inflows) − Σ(outflows)   [as of a date]
    balance_usd    = balance_native converted to the user's base currency at
                     that date's rate (the ``_usd`` name is historical)
"""

import datetime as dt
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from backend import clock
from backend.models.account import Account
from backend.models.enums import TransactionDirection
from backend.models.transaction import Transaction
from backend.money import ONE, ZERO, money
from backend.services.fx import base_currency, convert_to_base, get_rate


def _signed_movement(db: Session, as_of: dt.date) -> dict[int, Decimal]:
    signed = func.sum(
        case(
            (
                Transaction.direction == TransactionDirection.in_.value,
                Transaction.amount,
            ),
            else_=-Transaction.amount,
        )
    )
    rows = db.execute(
        select(Transaction.account_id, signed)
        .where(Transaction.date <= as_of)
        .group_by(Transaction.account_id)
    ).all()
    return {account_id: total for account_id, total in rows}


def native_balances(
    db: Session, as_of: dt.date | None = None
) -> dict[int, Decimal]:
    """Balance per account as of ``as_of`` (default today). Future-dated
    transactions are not counted — expected income never inflates a balance."""
    as_of = as_of or clock.today(db)
    movement = _signed_movement(db, as_of)
    accounts = db.execute(select(Account)).scalars().all()
    return {
        account.id: money(account.opening_balance + movement.get(account.id, ZERO))
        for account in accounts
    }


def account_balance_native(db: Session, account_id: int) -> Decimal:
    return native_balances(db).get(account_id, ZERO)


def balance_in_usd(
    db: Session,
    currency: str,
    native_balance: Decimal,
    on_date: dt.date | None = None,
) -> Decimal:
    return convert_to_base(
        db, native_balance, currency, on_date or clock.today(db)
    ).amount_base


@dataclass
class AccountBalance:
    account: Account
    native: Decimal
    usd: Decimal


def account_balances(
    db: Session, as_of: dt.date | None = None
) -> list[AccountBalance]:
    """Every account with its native and base-currency balance, ordered for
    display. Each currency's rate to the base is resolved once, not per
    account.
    """
    as_of = as_of or clock.today(db)
    native = native_balances(db, as_of)
    accounts = (
        db.execute(select(Account).order_by(Account.sort_order, Account.name))
        .scalars()
        .all()
    )

    base = base_currency(db)
    rates: dict[str, Decimal] = {base: ONE}
    for currency in {a.currency.value for a in accounts} - {base}:
        rates[currency] = get_rate(db, as_of, currency, base) or ONE

    rows: list[AccountBalance] = []
    for account in accounts:
        bal = native.get(account.id, ZERO)
        rows.append(
            AccountBalance(
                account=account,
                native=bal,
                usd=money(bal * rates[account.currency.value]),
            )
        )
    return rows


def net_worth(rows: list[AccountBalance]) -> Decimal:
    """Σ base-currency balances of owned accounts (external accounts excluded)."""
    return money(sum((r.usd for r in rows if r.account.is_owned), ZERO))
