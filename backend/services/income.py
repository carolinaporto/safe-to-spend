"""Income and money held in other currencies (spec section 6, Income screen).

Currency-neutral: everything is reported in the user's base currency, and
"foreign" means any currency other than it — BRL for someone budgeting in
USD, USD for someone budgeting in BRL.

* ``total_income`` — every income transaction, in the base currency, with a
  breakdown by the currency it arrived in.
* ``held`` — what sits in own accounts in each foreign currency, with its
  value in the base currency at today's rate.
* ``conversions`` — transfers between two currencies, grouped by pair, with
  the FX cost each pair has cost so far (``transfers.fx_cost_usd``, in the
  base currency).
* ``entries`` — the income transactions themselves, newest first.
"""

import datetime as dt
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend import clock
from backend.models.category import Category
from backend.models.enums import AccountKind, TransactionKind
from backend.models.transaction import Transaction
from backend.models.transfer import Transfer
from backend.money import ZERO, money
from backend.services.balances import account_balances
from backend.services.fx import base_currency


def _amounts(buckets: dict[str, dict[str, Decimal]]) -> list[dict]:
    return [
        {
            "currency": currency,
            "amount": money(v["amount"]),
            "amount_base": money(v["base"]),
        }
        for currency, v in sorted(buckets.items())
    ]


def income_summary(db: Session, today: dt.date | None = None) -> dict:
    today = today or clock.today(db)
    base = base_currency(db)
    categories = {c.id: c.name for c in db.execute(select(Category)).scalars()}

    entries = list(
        db.execute(
            select(Transaction)
            .where(Transaction.kind == TransactionKind.income)
            .order_by(Transaction.date.desc(), Transaction.id.desc())
        ).scalars()
    )
    by_currency: dict[str, dict[str, Decimal]] = {}
    for e in entries:
        bucket = by_currency.setdefault(e.currency, {"amount": ZERO, "base": ZERO})
        bucket["amount"] += e.amount
        bucket["base"] += e.amount_usd

    held: dict[str, dict[str, Decimal]] = {}
    for row in account_balances(db, as_of=today):
        account = row.account
        if account.kind == AccountKind.external or account.currency.value == base:
            continue
        bucket = held.setdefault(account.currency.value, {"amount": ZERO, "base": ZERO})
        bucket["amount"] += row.native
        bucket["base"] += row.usd

    pairs = db.execute(
        select(
            Transfer.currency_out,
            Transfer.currency_in,
            func.coalesce(func.sum(Transfer.amount_out), 0),
            func.coalesce(func.sum(Transfer.amount_in), 0),
            func.coalesce(func.sum(Transfer.fx_cost_usd), 0),
            func.count(),
        )
        .where(Transfer.currency_out != Transfer.currency_in)
        .group_by(Transfer.currency_out, Transfer.currency_in)
        .order_by(Transfer.currency_out, Transfer.currency_in)
    ).all()
    conversions = [
        {
            "from_currency": c_out,
            "to_currency": c_in,
            "amount_out": money(out),
            "amount_in": money(in_),
            "fx_cost": money(cost),
            "count": n,
        }
        for c_out, c_in, out, in_, cost, n in pairs
    ]

    return {
        "base_currency": base,
        "total_income": money(sum((e.amount_usd for e in entries), ZERO)),
        "income_by_currency": _amounts(by_currency),
        "held": _amounts(held),
        "conversions": conversions,
        "cumulative_fx_cost": money(sum((c["fx_cost"] for c in conversions), ZERO)),
        "entries": [
            {
                "id": e.id,
                "date": e.date,
                "account_id": e.account_id,
                "category": categories.get(e.category_id) if e.category_id else None,
                "description": e.merchant_clean or e.description,
                "amount": e.amount,
                "currency": e.currency,
                "amount_base": e.amount_usd,
                "adds_to_pot": e.adds_to_pot,
            }
            for e in entries
        ],
    }
