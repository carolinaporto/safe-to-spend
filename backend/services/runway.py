"""Runway and safe-to-spend (spec section 4.5) — the **pot** budget mode.

All amounts are in the user's base currency (the ``_usd`` names are
historical, see ``backend.services.fx``).

The pot is "I have X to spend until date Y". Where X comes from depends on
``PlanConfig.pot_source``:

* ``balances`` (the original academic-year model):

    pot              = net_worth = Σ owned-account balances (other currencies
                       at today's rate) + receivables − liabilities

* ``amount``: a stated amount, plus income explicitly added to the pot,
  minus everything spent since the pot's start date:

    pot              = pot_amount + Σ income with adds_to_pot (start..today)
                       − Σ consumption (start..today)

Then, for both:

    available        = pot − emergency_reserve − future_committed_costs
                       − future_recurring_costs (rent/subscriptions to the end)
    monthly_ceiling  = available / months_remaining
    mtd_spend        = Σ this month's flexible consumption
                       (setup and recurring bills excluded from the pace)
    daily_rate       = monthly_ceiling / days_in_month          (fixed all month)
    daily_allowance  = daily_rate × day_of_month − mtd_spend

The daily rate is fixed for the whole month. ``daily_allowance`` is what the
plan lets you have spent by the end of today minus what you actually spent, so
a running surplus/deficit lands on today's number (and can go negative) instead
of being re-averaged across the days that remain.

Open credit-card statements are already reflected as negative card balances.

The **monthly** mode lives in ``backend.services.monthly``;
:func:`compute_overview` hands over to it.
"""

import datetime as dt
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend import clock
from backend.models.enums import BudgetMode, PotSource, TransactionKind
from backend.models.plan_config import PlanConfig
from backend.models.transaction import Transaction
from backend.money import ZERO, money, to_decimal
from backend.services.balances import account_balances, net_worth
from backend.services.dates import month_end, month_start
from backend.services.people import total_liabilities, total_receivables
from backend.services.recurring import future_recurring_costs
from backend.services.spending import total_consumption, trailing_daily_burn

DAYS_PER_MONTH = Decimal("30.4375")
MIN_MONTHS_REMAINING = Decimal("0.1")


def default_plan_config() -> PlanConfig:
    """A blank plan spanning roughly one academic year from today."""
    today = dt.date.today()
    return PlanConfig(
        academic_year_start=today,
        academic_year_end=today + dt.timedelta(days=270),
        emergency_reserve_usd=ZERO,
        committed_costs=[],
    )


def get_plan_config(db: Session) -> PlanConfig:
    # Scoped to the session's user (backend.tenancy): one row per user.
    config = db.scalar(select(PlanConfig))
    if config is None:
        config = default_plan_config()
        db.add(config)
        db.flush()
    return config


def future_committed_costs(
    config: PlanConfig, today: dt.date
) -> Decimal:
    total = ZERO
    for item in config.committed_costs or []:
        due = item.get("due_date")
        if due and dt.date.fromisoformat(due) >= today:
            total += to_decimal(item.get("amount_usd", "0"))
    return money(total)


def net_worth_usd(db: Session, on_date: dt.date) -> Decimal:
    owned = net_worth(account_balances(db, as_of=on_date))
    return money(owned + total_receivables(db) - total_liabilities(db))


@dataclass
class Overview:
    mode: str
    base_currency: str
    # Pot mode: the money the plan works from, and (stated-amount pots) its
    # parts. None where it doesn't apply.
    pot_source: str | None
    pot_usd: Decimal | None
    pot_amount_usd: Decimal | None
    pot_added_usd: Decimal | None
    pot_spent_usd: Decimal | None
    weekly_rate_usd: Decimal
    as_of: dt.date
    academic_year_end: dt.date
    net_worth_usd: Decimal
    emergency_reserve_usd: Decimal
    future_committed_costs_usd: Decimal
    future_recurring_costs_usd: Decimal
    available_usd: Decimal
    months_remaining: Decimal
    monthly_ceiling_usd: Decimal
    mtd_spend_usd: Decimal
    remaining_month_usd: Decimal
    days_remaining_in_month: int
    daily_rate_usd: Decimal
    daily_allowance_usd: Decimal
    projected_month_end_spend_usd: Decimal
    traffic_light: str
    runway_days: int | None
    receivables_usd: Decimal
    liabilities_usd: Decimal


def _traffic_light(projected: Decimal, ceiling: Decimal) -> str:
    if ceiling <= 0:
        return "danger" if projected > 0 else "warning"
    ratio = projected / ceiling
    if ratio <= Decimal("1.0"):
        return "green"
    if ratio <= Decimal("1.1"):
        return "warning"
    return "danger"


def pot_additions(db: Session, date_from: dt.date, date_to: dt.date) -> Decimal:
    """Income explicitly added to a stated-amount pot in the window."""
    total = db.scalar(
        select(func.coalesce(func.sum(Transaction.amount_usd), 0)).where(
            Transaction.kind == TransactionKind.income,
            Transaction.adds_to_pot.is_(True),
            Transaction.date >= date_from,
            Transaction.date <= date_to,
        )
    )
    return money(total or ZERO)


def compute_overview(db: Session, today: dt.date | None = None) -> Overview:
    today = today or clock.today(db)
    config = get_plan_config(db)
    if config.mode == BudgetMode.monthly:
        # Imported here: the monthly module builds on this one.
        from backend.services.monthly import compute_monthly_overview

        return compute_monthly_overview(db, config, today)

    receivables = total_receivables(db)
    liabilities = total_liabilities(db)
    owned = net_worth(account_balances(db, as_of=today))
    nw = money(owned + receivables - liabilities)
    reserve = money(config.emergency_reserve_usd)
    committed = future_committed_costs(config, today)
    recurring = future_recurring_costs(db, today, config.academic_year_end)

    pot_amount = pot_added = pot_spent = None
    if config.pot_source == PotSource.amount:
        start = config.academic_year_start
        pot_amount = money(config.pot_amount_usd or ZERO)
        pot_added = pot_additions(db, start, today)
        # Everything spent from the pot: setup and bills included.
        pot_spent = total_consumption(db, start, today)
        pot = money(pot_amount + pot_added - pot_spent)
    else:
        pot = nw
    available = money(pot - reserve - committed - recurring)

    days_to_end = max(0, (config.academic_year_end - today).days)
    months_remaining = max(
        MIN_MONTHS_REMAINING, Decimal(days_to_end) / DAYS_PER_MONTH
    )
    monthly_ceiling = money(available / months_remaining)

    mtd = total_consumption(
        db,
        month_start(today),
        today,
        exclude_setup=True,
        exclude_recurring=True,
    )
    remaining_month = money(monthly_ceiling - mtd)

    days_in_month = month_end(today).day
    days_remaining_in_month = (month_end(today) - today).days + 1
    # A fixed daily rate for the whole month. Today's allowance is what the plan
    # lets you have spent by end of today minus actual month-to-date spend, so a
    # deficit hits today's number directly (possibly negative) rather than being
    # smeared across the remaining days.
    per_day = monthly_ceiling / Decimal(days_in_month)
    daily_rate = money(per_day)
    daily_allowance = money(per_day * Decimal(today.day) - mtd)

    days_elapsed = today.day
    projected = (
        money(mtd / Decimal(days_elapsed) * Decimal(days_in_month))
        if days_elapsed
        else mtd
    )

    burn = trailing_daily_burn(db, today)
    runway_days = (
        max(0, int(available / burn)) if burn > 0 else None
    )

    return Overview(
        mode=BudgetMode.pot.value,
        base_currency=config.base_currency,
        pot_source=config.pot_source.value,
        pot_usd=pot,
        pot_amount_usd=pot_amount,
        pot_added_usd=pot_added,
        pot_spent_usd=pot_spent,
        weekly_rate_usd=money(per_day * Decimal(7)),
        as_of=today,
        academic_year_end=config.academic_year_end,
        net_worth_usd=nw,
        emergency_reserve_usd=reserve,
        future_committed_costs_usd=committed,
        future_recurring_costs_usd=recurring,
        available_usd=available,
        months_remaining=months_remaining.quantize(Decimal("0.01")),
        monthly_ceiling_usd=monthly_ceiling,
        mtd_spend_usd=mtd,
        remaining_month_usd=remaining_month,
        days_remaining_in_month=days_remaining_in_month,
        daily_rate_usd=daily_rate,
        daily_allowance_usd=daily_allowance,
        projected_month_end_spend_usd=projected,
        traffic_light=_traffic_light(projected, monthly_ceiling),
        runway_days=runway_days,
        receivables_usd=receivables,
        liabilities_usd=liabilities,
    )
