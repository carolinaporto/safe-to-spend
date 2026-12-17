"""The **monthly** budget mode (docs/MULTIUSER.md, phase M3).

"I receive Z per month, W goes to fixed costs, Q into savings, G is left to
spend." All amounts are in the user's base currency.

    G (base)        = income − Σ fixed costs − savings          (may be ≤ 0)
    carry_in(m)     = leftover(m−1) if month m−1 was "rollover", else 0
    spendable(m)    = G(m) + carry_in(m)
    spent(m)        = Σ my consumption in m, minus bills that are already
                      taken off the top: recurring-rule bills and categories
                      of nature "fixed"
    leftover(m)     = spendable(m) − spent(m)

Leftover rule, chosen by the user (frozen per month):

* ``rollover`` — the leftover, surplus or deficit, becomes next month's
  ``carry_in``.
* ``sweep`` — a positive leftover is meant to move to savings, and next
  month starts from zero (a deficit is not carried either).

The plan's numbers are frozen in ``budget_months`` once a month is over, so
editing the plan never rewrites past months. Spending is always computed
live from the ledger.

Savings are real ledger movements: "record this month's savings" and
"sweep last month's leftover" each create a transfer into the savings
account, so the total saved is the balance of the savings account(s), never
a typed number.

Pace, as in the pot mode (``backend.services.runway``):

    daily_rate      = spendable / days_in_month                (fixed all month)
    daily_allowance = daily_rate × day_of_month − spent
"""

import datetime as dt
from dataclasses import dataclass
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from backend import clock
from backend.models.account import Account
from backend.models.budget_month import BudgetMonth
from backend.models.enums import AccountKind, BudgetMode, LeftoverRule
from backend.models.plan_config import PlanConfig
from backend.models.transfer import Transfer
from backend.money import ZERO, money, to_decimal
from backend.services.balances import account_balances, net_worth
from backend.services.dates import add_months, month_end, month_start
from backend.services.fx import from_base
from backend.services.people import total_liabilities, total_receivables
from backend.services.spending import total_consumption
from backend.services.transfers import TransferInput, build_transfer
from backend.tenancy import TenancyError, current_user_id


def fixed_costs_total(config: PlanConfig) -> Decimal:
    costs = config.monthly_fixed_costs or []
    return money(
        sum((to_decimal(c.get("amount_usd", "0")) for c in costs), ZERO)
    )


def spendable_base(income: Decimal, fixed: Decimal, savings: Decimal) -> Decimal:
    """G = Z − W − Q. Can be zero or negative: the plan then has nothing left
    to spend, and the dashboard says so."""
    return money(income - fixed - savings)


def month_spent(db: Session, first: dt.date, until: dt.date) -> Decimal:
    """What counts against the month's money, from ``first`` to ``until``."""
    return total_consumption(
        db,
        first,
        until,
        exclude_recurring=True,
        exclude_fixed=True,
    )


# ------------------------------------------------------------------ months

def _live_values(config: PlanConfig) -> dict:
    return {
        "income_usd": money(config.monthly_income_usd or ZERO),
        "fixed_costs_usd": fixed_costs_total(config),
        "savings_usd": money(config.monthly_savings_usd or ZERO),
        "leftover_rule": config.leftover_rule,
    }


def ensure_months(
    db: Session, config: PlanConfig, today: dt.date
) -> list[BudgetMonth]:
    """The plan's months from its start to ``today``'s month, oldest first.

    Months that never got a row (the app wasn't opened) take the plan as it
    is now. The current month always follows the live plan; past months
    stay frozen.
    """
    current = month_start(today)
    if config.monthly_start is None or config.monthly_start > today:
        config.monthly_start = today
    start = month_start(config.monthly_start)

    def load() -> dict[dt.date, BudgetMonth]:
        return {
            r.month: r
            for r in db.execute(
                select(BudgetMonth).where(
                    BudgetMonth.month >= start, BudgetMonth.month <= current
                )
            ).scalars()
        }

    rows = load()
    live = _live_values(config)
    missing = []
    cursor = start
    while cursor <= current:
        if cursor not in rows:
            missing.append(cursor)
        cursor = add_months(cursor, 1)
    if missing:
        # Home asks for several dashboard figures at once, and each may be
        # the first to see a new month: insert-if-absent, never a duplicate.
        user_id = config.user_id or current_user_id(db)
        if user_id is None:
            raise TenancyError("budget months need a user")
        db.flush()
        values = {**live, "leftover_rule": live["leftover_rule"].value}
        db.execute(
            pg_insert(BudgetMonth)
            .values([{"user_id": user_id, "month": m, **values} for m in missing])
            .on_conflict_do_nothing(constraint="uq_budget_months_user_month")
        )
        rows = load()
    row = rows[current]
    for key, value in live.items():
        setattr(row, key, value)
    db.flush()
    return [rows[m] for m in sorted(rows)]


@dataclass
class MonthFigures:
    month: dt.date
    is_current: bool
    income_usd: Decimal
    fixed_costs_usd: Decimal
    savings_usd: Decimal
    base_spendable_usd: Decimal  # G
    carry_in_usd: Decimal
    spendable_usd: Decimal  # G + carry_in
    spent_usd: Decimal
    leftover_usd: Decimal
    leftover_rule: str
    carry_out_usd: Decimal
    savings_recorded: bool
    savings_transfer_id: int | None
    swept_usd: Decimal | None
    sweep_transfer_id: int | None
    sweep_pending_usd: Decimal  # > 0: a sweep still to be recorded
    # Set on the plan's first month when it started after the 1st: that
    # month still counts in full (see compute docs), and Home says so.
    started_mid_month_on: dt.date | None = None


def _transfer_exists(db: Session, transfer_id: int | None) -> bool:
    return transfer_id is not None and db.get(Transfer, transfer_id) is not None


def month_figures(
    db: Session, config: PlanConfig, today: dt.date
) -> list[MonthFigures]:
    """Every month of the plan with its numbers, oldest first. The rollover
    chain is walked from the plan's first month."""
    rows = ensure_months(db, config, today)
    current = month_start(today)
    started = config.monthly_start
    out: list[MonthFigures] = []
    carry = ZERO
    for row in rows:
        is_current = row.month == current
        until = today if is_current else month_end(row.month)
        base = spendable_base(row.income_usd, row.fixed_costs_usd, row.savings_usd)
        spendable = money(base + carry)
        spent = month_spent(db, row.month, until)
        leftover = money(spendable - spent)
        rollover = row.leftover_rule == LeftoverRule.rollover
        carry_out = leftover if rollover else ZERO

        swept = _transfer_exists(db, row.sweep_transfer_id)
        pending = ZERO
        if (
            not is_current
            and not rollover
            and leftover > 0
            and not swept
        ):
            pending = leftover

        out.append(
            MonthFigures(
                month=row.month,
                is_current=is_current,
                income_usd=money(row.income_usd),
                fixed_costs_usd=money(row.fixed_costs_usd),
                savings_usd=money(row.savings_usd),
                base_spendable_usd=base,
                carry_in_usd=carry,
                spendable_usd=spendable,
                spent_usd=spent,
                leftover_usd=leftover,
                leftover_rule=row.leftover_rule.value,
                carry_out_usd=carry_out,
                savings_recorded=_transfer_exists(db, row.savings_transfer_id),
                savings_transfer_id=row.savings_transfer_id,
                swept_usd=money(row.swept_usd) if swept and row.swept_usd else None,
                sweep_transfer_id=row.sweep_transfer_id if swept else None,
                sweep_pending_usd=pending,
                started_mid_month_on=(
                    started
                    if started is not None
                    and started.day > 1
                    and month_start(started) == row.month
                    else None
                ),
            )
        )
        carry = carry_out
    return out


# ----------------------------------------------------------------- savings

def savings_account_ids(db: Session, config: PlanConfig) -> list[int]:
    """Where savings live: every investment account, plus the plan's
    destination account whatever its kind."""
    ids = set(
        db.execute(
            select(Account.id).where(Account.kind == AccountKind.investment)
        ).scalars()
    )
    if config.savings_account_id is not None:
        ids.add(config.savings_account_id)
    return sorted(ids)


@dataclass
class SavingsPoint:
    month: dt.date
    balance_usd: Decimal


def savings_history(
    db: Session, config: PlanConfig, today: dt.date, months: int = 12
) -> tuple[Decimal, list[SavingsPoint]]:
    """(total saved now, balance of the savings accounts at each month end),
    in the base currency."""
    ids = set(savings_account_ids(db, config))
    if not ids:
        return ZERO, []

    def total_on(day: dt.date) -> Decimal:
        rows = account_balances(db, as_of=day)
        return money(sum((r.usd for r in rows if r.account.id in ids), ZERO))

    points: list[SavingsPoint] = []
    first = add_months(month_start(today), -(months - 1))
    if config.monthly_start is not None:
        first = max(first, add_months(config.monthly_start, -1))
    cursor = first
    while cursor <= month_start(today):
        day = min(month_end(cursor), today)
        points.append(SavingsPoint(month=cursor, balance_usd=total_on(day)))
        cursor = add_months(cursor, 1)
    return total_on(today), points


def _move_to_savings(
    db: Session,
    config: PlanConfig,
    amount_base: Decimal,
    from_account_id: int,
    on_date: dt.date,
    note: str,
) -> Transfer:
    if config.savings_account_id is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "choose where your savings go first (Settings → Plan)",
        )
    src = db.get(Account, from_account_id)
    dst = db.get(Account, config.savings_account_id)
    if src is None or dst is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "unknown account")
    if src.kind == AccountKind.external:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "move money from one of your own accounts",
        )
    amount_out = from_base(db, amount_base, src.currency.value, on_date)
    amount_in = from_base(db, amount_base, dst.currency.value, on_date)
    return build_transfer(
        db,
        TransferInput(
            date=on_date,
            from_account_id=src.id,
            to_account_id=dst.id,
            amount_out=amount_out,
            amount_in=amount_in,
            provider="Savings",
            notes=note,
        ),
    )


def _require_monthly(config: PlanConfig) -> None:
    if config.mode != BudgetMode.monthly:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "only available in the monthly budget mode"
        )


def _month_row(
    db: Session, config: PlanConfig, month: dt.date, today: dt.date
) -> BudgetMonth:
    """The month's row, locked for the rest of the transaction so two
    concurrent requests can't both record the same month's move."""
    rows = ensure_months(db, config, today)
    for row in rows:
        if row.month == month:
            return db.execute(
                select(BudgetMonth)
                .where(BudgetMonth.id == row.id)
                .with_for_update()
                .execution_options(populate_existing=True)
            ).scalar_one()
    raise HTTPException(
        status.HTTP_422_UNPROCESSABLE_CONTENT, "that month isn't part of your plan"
    )


def savings_move_of(db: Session, transfer_id: int) -> str | None:
    """If the transfer records a month's savings or leftover sweep, a plain
    description of it ("your savings for December 2026"), else None."""
    row = db.execute(
        select(BudgetMonth).where(
            (BudgetMonth.savings_transfer_id == transfer_id)
            | (BudgetMonth.sweep_transfer_id == transfer_id)
        )
    ).scalar_one_or_none()
    if row is None:
        return None
    what = (
        "your savings" if row.savings_transfer_id == transfer_id else "the leftover"
    )
    return f"{what} for {row.month:%B %Y}"


def record_savings(
    db: Session,
    config: PlanConfig,
    from_account_id: int,
    month: dt.date | None = None,
    today: dt.date | None = None,
) -> Transfer:
    """Move the month's planned savings into the savings account (once)."""
    _require_monthly(config)
    today = today or clock.today(db)
    month = month_start(month or today)
    row = _month_row(db, config, month, today)
    if _transfer_exists(db, row.savings_transfer_id):
        raise HTTPException(
            status.HTTP_409_CONFLICT, "this month's savings are already recorded"
        )
    amount = money(row.savings_usd)
    if amount <= 0:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "no savings planned for this month"
        )
    transfer = _move_to_savings(
        db,
        config,
        amount,
        from_account_id,
        today,
        f"Monthly savings, {month:%B %Y}",
    )
    row.savings_transfer_id = transfer.id
    db.commit()
    db.refresh(transfer)
    return transfer


def sweep_leftover(
    db: Session,
    config: PlanConfig,
    from_account_id: int,
    month: dt.date,
    today: dt.date | None = None,
) -> Transfer:
    """Move a finished month's leftover into savings (sweep rule, once)."""
    _require_monthly(config)
    today = today or clock.today(db)
    month = month_start(month)
    if month >= month_start(today):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "a month's leftover can be swept once the month is over",
        )
    if config.monthly_start and month < month_start(config.monthly_start):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "that month isn't part of your plan",
        )
    row = _month_row(db, config, month, today)
    figures = {f.month: f for f in month_figures(db, config, today)}
    fig = figures.get(month)
    if fig is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "that month isn't part of your plan",
        )
    if fig.leftover_rule != LeftoverRule.sweep.value:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "that month's leftover rolled over into the next month",
        )
    if fig.sweep_transfer_id is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "already swept")
    if fig.leftover_usd <= 0:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "nothing was left that month"
        )
    transfer = _move_to_savings(
        db,
        config,
        fig.leftover_usd,
        from_account_id,
        today,
        f"Leftover from {month:%B %Y}",
    )
    row.sweep_transfer_id = transfer.id
    row.swept_usd = fig.leftover_usd
    db.commit()
    db.refresh(transfer)
    return transfer


# ---------------------------------------------------------------- overview

def compute_monthly_overview(db: Session, config: PlanConfig, today: dt.date):
    """The dashboard overview for the monthly mode: the same fields as the
    pot's (so the hero, pace chart and traffic light work unchanged), with
    the month's spendable amount as the ceiling."""
    from backend.services.runway import Overview, _traffic_light

    fig = month_figures(db, config, today)[-1]
    spendable, spent = fig.spendable_usd, fig.spent_usd
    remaining = money(spendable - spent)

    last = month_end(today)
    days_in_month = last.day
    days_remaining = (last - today).days + 1
    per_day = spendable / Decimal(days_in_month)
    projected = money(spent / Decimal(today.day) * Decimal(days_in_month))

    receivables = total_receivables(db)
    liabilities = total_liabilities(db)
    owned = net_worth(account_balances(db, as_of=today))

    return Overview(
        mode=BudgetMode.monthly.value,
        base_currency=config.base_currency,
        pot_source=None,
        pot_usd=None,
        pot_amount_usd=None,
        pot_added_usd=None,
        pot_spent_usd=None,
        weekly_rate_usd=money(per_day * Decimal(7)),
        as_of=today,
        academic_year_end=last,
        net_worth_usd=money(owned + receivables - liabilities),
        emergency_reserve_usd=ZERO,
        future_committed_costs_usd=ZERO,
        future_recurring_costs_usd=ZERO,
        available_usd=remaining,
        months_remaining=(Decimal(days_remaining) / Decimal(days_in_month)).quantize(
            Decimal("0.01")
        ),
        monthly_ceiling_usd=spendable,
        mtd_spend_usd=spent,
        remaining_month_usd=remaining,
        days_remaining_in_month=days_remaining,
        daily_rate_usd=money(per_day),
        daily_allowance_usd=money(per_day * Decimal(today.day) - spent),
        projected_month_end_spend_usd=projected,
        traffic_light=_traffic_light(projected, spendable),
        runway_days=None,
        receivables_usd=receivables,
        liabilities_usd=liabilities,
    )


def pace_filters(config: PlanConfig) -> dict[str, bool]:
    """What the month's pace leaves out, per mode (for the pace chart)."""
    if config.mode == BudgetMode.monthly:
        return {"exclude_recurring": True, "exclude_fixed": True}
    return {"exclude_setup": True, "exclude_recurring": True}
