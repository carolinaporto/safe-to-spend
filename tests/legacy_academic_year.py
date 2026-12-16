"""A frozen copy of the academic-year computation as it was on ``main``
before the budget modes (commit 3d71062: ``services/runway.py`` and the
helpers it relied on), self-contained so later changes to the services can't
make it agree with them by accident.

Used only by ``test_owner_migration`` to prove that, after the M3 migration,
the owner's dashboard numbers are exactly what the old code produced.
Everything here is USD-only, like the app was.
"""

import datetime as dt
from decimal import Decimal

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from backend.models.account import Account
from backend.models.category import Category
from backend.models.enums import (
    AccountKind,
    CategoryNature,
    TransactionDirection,
    TransactionKind,
)
from backend.models.expense_share import ExpenseShare
from backend.models.fx_rate import FxRate
from backend.models.plan_config import PlanConfig
from backend.models.recurring_rule import RecurringRule
from backend.models.transaction import Transaction
from backend.money import ONE, ZERO, money, to_decimal
from backend.money import rate as quantize_rate
from backend.services.dates import month_end, month_start
from backend.services.recurring import upcoming_occurrences

DAYS_PER_MONTH = Decimal("30.4375")
MIN_MONTHS_REMAINING = Decimal("0.1")


def _get_rate(db: Session, on_date: dt.date, base: str, quote: str):
    if base == quote:
        return ONE
    prior = db.execute(
        select(FxRate.rate)
        .where(FxRate.base == base, FxRate.quote == quote, FxRate.date <= on_date)
        .order_by(FxRate.date.desc())
        .limit(1)
    ).scalar_one_or_none()
    if prior is not None:
        return prior
    inverse = db.execute(
        select(FxRate.rate)
        .where(FxRate.base == quote, FxRate.quote == base, FxRate.date <= on_date)
        .order_by(FxRate.date.desc())
        .limit(1)
    ).scalar_one_or_none()
    if inverse is not None and inverse != 0:
        return quantize_rate(ONE / inverse)
    return None


def _to_usd(db: Session, amount: Decimal, currency: str, on_date: dt.date):
    if currency == "USD":
        return money(amount)
    r = _get_rate(db, on_date, currency, "USD")
    return money(amount) if r is None else money(amount * r)


def _net_worth_of_accounts(db: Session, as_of: dt.date) -> Decimal:
    signed = func.sum(
        case(
            (
                Transaction.direction == TransactionDirection.in_.value,
                Transaction.amount,
            ),
            else_=-Transaction.amount,
        )
    )
    movement = dict(
        db.execute(
            select(Transaction.account_id, signed)
            .where(Transaction.date <= as_of)
            .group_by(Transaction.account_id)
        ).all()
    )
    accounts = db.execute(select(Account)).scalars().all()
    rates = {"USD": ONE}
    for currency in {a.currency.value for a in accounts} - {"USD"}:
        rates[currency] = _get_rate(db, as_of, currency, "USD") or ONE
    total = ZERO
    for a in accounts:
        native = money(a.opening_balance + movement.get(a.id, ZERO))
        if a.kind != AccountKind.external:
            total += money(native * rates[a.currency.value])
    return money(total)


def _unsettled(db: Session, i_owe: bool) -> Decimal:
    return money(
        db.scalar(
            select(func.coalesce(func.sum(ExpenseShare.share_amount_usd), 0)).where(
                ExpenseShare.settled.is_(False), ExpenseShare.i_owe.is_(i_owe)
            )
        )
        or ZERO
    )


def _future_recurring(db: Session, today: dt.date, until: dt.date) -> Decimal:
    total = ZERO
    for rule in db.execute(
        select(RecurringRule).where(RecurringRule.is_income.is_(False))
    ).scalars():
        occs = upcoming_occurrences(rule, today, until)
        if occs:
            total += _to_usd(db, rule.amount, rule.currency, today) * len(occs)
    return money(total)


def _consumption(db: Session, date_from: dt.date, date_to: dt.date) -> Decimal:
    """Flexible consumption: setup and recurring bills excluded."""
    setup_ids = select(Category.id).where(Category.nature == CategoryNature.setup)
    gross = db.scalar(
        select(func.coalesce(func.sum(Transaction.amount_usd), 0)).where(
            Transaction.kind == TransactionKind.expense,
            Transaction.direction == TransactionDirection.out.value,
            Transaction.excluded_from_my_budget.is_(False),
            Transaction.date >= date_from,
            Transaction.date <= date_to,
            Transaction.category_id.is_(None)
            | Transaction.category_id.notin_(setup_ids),
            Transaction.recurring_id.is_(None),
        )
    )
    others = db.scalar(
        select(func.coalesce(func.sum(ExpenseShare.share_amount_usd), 0))
        .select_from(Transaction)
        .join(ExpenseShare, ExpenseShare.transaction_id == Transaction.id)
        .where(
            Transaction.kind == TransactionKind.expense,
            ExpenseShare.i_owe.is_(False),
            Transaction.date >= date_from,
            Transaction.date <= date_to,
        )
    )
    return money(money(gross or ZERO) - money(others or ZERO))


def legacy_overview(db: Session, today: dt.date) -> dict[str, Decimal | str]:
    config = db.scalar(select(PlanConfig))
    receivables = _unsettled(db, i_owe=False)
    liabilities = _unsettled(db, i_owe=True)
    nw = money(_net_worth_of_accounts(db, today) + receivables - liabilities)
    reserve = money(config.emergency_reserve_usd)
    committed = money(
        sum(
            (
                to_decimal(c.get("amount_usd", "0"))
                for c in config.committed_costs or []
                if c.get("due_date") and dt.date.fromisoformat(c["due_date"]) >= today
            ),
            ZERO,
        )
    )
    recurring = _future_recurring(db, today, config.academic_year_end)
    available = money(nw - reserve - committed - recurring)
    days_to_end = max(0, (config.academic_year_end - today).days)
    months_remaining = max(MIN_MONTHS_REMAINING, Decimal(days_to_end) / DAYS_PER_MONTH)
    ceiling = money(available / months_remaining)
    mtd = _consumption(db, month_start(today), today)
    per_day = ceiling / Decimal(month_end(today).day)
    burn = money(_consumption(db, today - dt.timedelta(days=30), today) / Decimal(30))
    return {
        "net_worth_usd": nw,
        "available_usd": available,
        "monthly_ceiling_usd": ceiling,
        "mtd_spend_usd": mtd,
        "remaining_month_usd": money(ceiling - mtd),
        "daily_rate_usd": money(per_day),
        "daily_allowance_usd": money(per_day * Decimal(today.day) - mtd),
        "runway_days": max(0, int(available / burn)) if burn > 0 else None,
    }
