import datetime as dt
from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend import clock
from backend.database import get_db
from backend.deps import require_auth
from backend.models.category import Category
from backend.models.recurring_rule import RecurringRule
from backend.money import ZERO, money
from backend.schemas.common import ApiModel, MoneyStr
from backend.services.balances import account_balances, net_worth
from backend.services.cards import card_panels
from backend.services.dates import add_months, month_end, month_start
from backend.services.fx import convert_to_base
from backend.services.monthly import pace_filters
from backend.services.recurring import upcoming_occurrences
from backend.services.runway import (
    compute_overview,
    get_plan_config,
    net_worth_usd,
)
from backend.services.spending import (
    by_category,
    by_category_and_month,
    daily_consumption,
    income_by_month,
    spend_by_nature_and_month,
    trailing_daily_burn,
)

router = APIRouter(
    prefix="/api/dashboard",
    tags=["dashboard"],
    dependencies=[Depends(require_auth)],
)


# ------------------------------------------------------------------ balances

class AccountBalance(ApiModel):
    id: int
    name: str
    institution: str
    currency: str
    kind: str
    is_owned: bool
    is_active: bool
    balance: MoneyStr
    balance_usd: MoneyStr


class BalancesOut(ApiModel):
    net_worth_usd: MoneyStr
    accounts: list[AccountBalance]


@router.get("/balances", response_model=BalancesOut)
def balances(db: Session = Depends(get_db)) -> BalancesOut:
    rows = account_balances(db)
    return BalancesOut(
        net_worth_usd=net_worth(rows),
        accounts=[
            AccountBalance(
                id=r.account.id,
                name=r.account.name,
                institution=r.account.institution,
                currency=r.account.currency.value,
                kind=r.account.kind.value,
                is_owned=r.account.is_owned,
                is_active=r.account.is_active,
                balance=r.native,
                balance_usd=r.usd,
            )
            for r in rows
        ],
    )


# ------------------------------------------------------------------ overview

class MonthProgress(ApiModel):
    elapsed_days: int
    total_days: int


class OverviewOut(ApiModel):
    """Money is in ``base_currency`` (the ``_usd`` field names are
    historical). In the monthly mode the ceiling is the month's spendable
    amount and the pot fields are null."""

    mode: str
    base_currency: str
    pot_source: str | None
    pot_usd: MoneyStr | None
    pot_amount_usd: MoneyStr | None
    pot_added_usd: MoneyStr | None
    pot_spent_usd: MoneyStr | None
    weekly_rate_usd: MoneyStr
    as_of: dt.date
    academic_year_end: dt.date
    net_worth_usd: MoneyStr
    emergency_reserve_usd: MoneyStr
    future_committed_costs_usd: MoneyStr
    future_recurring_costs_usd: MoneyStr
    available_usd: MoneyStr
    months_remaining: str
    monthly_ceiling_usd: MoneyStr
    mtd_spend_usd: MoneyStr
    remaining_month_usd: MoneyStr
    days_remaining_in_month: int
    daily_rate_usd: MoneyStr
    daily_allowance_usd: MoneyStr
    projected_month_end_spend_usd: MoneyStr
    traffic_light: str
    runway_days: int | None
    receivables_usd: MoneyStr
    liabilities_usd: MoneyStr
    month_progress: MonthProgress


@router.get("/overview", response_model=OverviewOut)
def overview(db: Session = Depends(get_db)) -> OverviewOut:
    result = compute_overview(db)
    db.commit()  # persist a default plan_config if it was just created
    total_days = (
        result.days_remaining_in_month + result.as_of.day - 1
    )
    return OverviewOut(
        mode=result.mode,
        base_currency=result.base_currency,
        pot_source=result.pot_source,
        pot_usd=result.pot_usd,
        pot_amount_usd=result.pot_amount_usd,
        pot_added_usd=result.pot_added_usd,
        pot_spent_usd=result.pot_spent_usd,
        weekly_rate_usd=result.weekly_rate_usd,
        as_of=result.as_of,
        academic_year_end=result.academic_year_end,
        net_worth_usd=result.net_worth_usd,
        emergency_reserve_usd=result.emergency_reserve_usd,
        future_committed_costs_usd=result.future_committed_costs_usd,
        future_recurring_costs_usd=result.future_recurring_costs_usd,
        available_usd=result.available_usd,
        months_remaining=format(result.months_remaining, "f"),
        monthly_ceiling_usd=result.monthly_ceiling_usd,
        mtd_spend_usd=result.mtd_spend_usd,
        remaining_month_usd=result.remaining_month_usd,
        days_remaining_in_month=result.days_remaining_in_month,
        daily_rate_usd=result.daily_rate_usd,
        daily_allowance_usd=result.daily_allowance_usd,
        projected_month_end_spend_usd=result.projected_month_end_spend_usd,
        traffic_light=result.traffic_light,
        runway_days=result.runway_days,
        receivables_usd=result.receivables_usd,
        liabilities_usd=result.liabilities_usd,
        month_progress=MonthProgress(
            elapsed_days=result.as_of.day, total_days=total_days
        ),
    )


# --------------------------------------------------------------- by-category

class CategorySpend(ApiModel):
    category_id: int | None
    name: str
    nature: str | None
    color: str
    amount_usd: MoneyStr


class CategoryMonth(ApiModel):
    month: str
    categories: list[CategorySpend]


class ByCategoryOut(ApiModel):
    date_from: dt.date
    date_to: dt.date
    categories: list[CategorySpend] | None = None
    months: list[CategoryMonth] | None = None


def _category_lookup(db: Session) -> dict[int, Category]:
    return {c.id: c for c in db.execute(select(Category)).scalars()}


def _spend_row(cid: int | None, amount: Decimal, cats: dict) -> CategorySpend:
    category = cats.get(cid) if cid is not None else None
    return CategorySpend(
        category_id=cid,
        name=category.name if category else "Uncategorized",
        nature=category.nature.value if category else None,
        color=category.color if category else "",
        amount_usd=amount,
    )


@router.get("/by-category", response_model=ByCategoryOut)
def by_category_endpoint(
    date_from: dt.date | None = Query(default=None, alias="from"),
    date_to: dt.date | None = Query(default=None, alias="to"),
    group: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> ByCategoryOut:
    today = clock.today(db)
    date_from = date_from or month_start(today)
    date_to = date_to or today
    cats = _category_lookup(db)

    if group == "month":
        buckets: dict[str, list[CategorySpend]] = {}
        for m, cid, amount in by_category_and_month(db, date_from, date_to):
            buckets.setdefault(m[:10], []).append(_spend_row(cid, amount, cats))
        months = [
            CategoryMonth(month=m, categories=rows)
            for m, rows in sorted(buckets.items())
        ]
        return ByCategoryOut(
            date_from=date_from, date_to=date_to, months=months
        )

    rows = [
        _spend_row(cid, amount, cats)
        for cid, amount in by_category(db, date_from, date_to, for_report=True)
    ]
    rows.sort(key=lambda r: r.amount_usd, reverse=True)
    return ByCategoryOut(
        date_from=date_from, date_to=date_to, categories=rows
    )


# --------------------------------------------------------------- month view

class MonthSummary(ApiModel):
    month: str
    is_current: bool
    spent_usd: MoneyStr
    scheduled_usd: MoneyStr  # recurring + committed still to come this month
    categories: list[CategorySpend]


@router.get("/month", response_model=MonthSummary)
def month_summary(
    month: str = Query(pattern=r"^\d{4}-\d{2}$"),
    db: Session = Depends(get_db),
) -> MonthSummary:
    first = dt.date.fromisoformat(f"{month}-01")
    last = add_months(first, 1) - dt.timedelta(days=1)
    today = clock.today(db)
    cats = _category_lookup(db)

    rows = [
        _spend_row(cid, amount, cats)
        for cid, amount in by_category(db, first, last, for_report=True)
    ]
    rows.sort(key=lambda r: r.amount_usd, reverse=True)
    spent = money(sum((r.amount_usd for r in rows), ZERO))

    scheduled = ZERO
    if last >= today:
        from_day = max(first, today)
        config = get_plan_config(db)
        for rule in db.execute(
            select(RecurringRule).where(RecurringRule.is_income.is_(False))
        ).scalars():
            per = convert_to_base(db, rule.amount, rule.currency, today).amount_base
            scheduled += per * len(
                upcoming_occurrences(rule, from_day, last)
            )
        for item in config.committed_costs or []:
            due = item.get("due_date")
            if due and from_day <= dt.date.fromisoformat(due) <= last:
                scheduled += money(item.get("amount_usd", "0"))

    return MonthSummary(
        month=month,
        is_current=first <= today <= last,
        spent_usd=spent,
        scheduled_usd=money(scheduled),
        categories=rows,
    )


# ---------------------------------------------------------------- month pace

class PaceDay(ApiModel):
    date: dt.date
    spent_usd: MoneyStr | None  # None for days still to come
    cumulative_usd: MoneyStr | None
    pace_usd: MoneyStr  # what the plan allows by the end of this day


class MonthPaceOut(ApiModel):
    monthly_ceiling_usd: MoneyStr
    days: list[PaceDay]


@router.get("/month-pace", response_model=MonthPaceOut)
def month_pace(db: Session = Depends(get_db)) -> MonthPaceOut:
    """This month's pace spend day by day (same rules as ``mtd_spend``: in
    the pot mode setup and recurring bills are excluded, in the monthly mode
    recurring and fixed bills), cumulated, next to the plan's straight line
    up to the monthly ceiling."""
    result = compute_overview(db)
    config = get_plan_config(db)
    db.commit()  # persist a default plan_config if it was just created
    today = result.as_of
    first, last = month_start(today), month_end(today)
    per_day = result.monthly_ceiling_usd / Decimal(last.day)
    spent = daily_consumption(db, first, today, **pace_filters(config))

    days: list[PaceDay] = []
    running = ZERO
    for n in range(1, last.day + 1):
        day = first.replace(day=n)
        pace = money(per_day * Decimal(n))
        if day > today:
            days.append(
                PaceDay(date=day, spent_usd=None, cumulative_usd=None, pace_usd=pace)
            )
            continue
        amount = spent.get(day, ZERO)
        running = money(running + amount)
        days.append(
            PaceDay(
                date=day, spent_usd=amount, cumulative_usd=running, pace_usd=pace
            )
        )
    return MonthPaceOut(
        monthly_ceiling_usd=result.monthly_ceiling_usd, days=days
    )


# ------------------------------------------------------------------ cashflow

class CashflowMonth(ApiModel):
    month: str
    essential: MoneyStr
    discretionary: MoneyStr
    setup: MoneyStr
    fixed: MoneyStr
    fee: MoneyStr
    uncategorized: MoneyStr
    total_spend: MoneyStr
    income: MoneyStr


class CashflowOut(ApiModel):
    months: list[CashflowMonth]


@router.get("/cashflow", response_model=CashflowOut)
def cashflow(
    months: int = Query(default=12, ge=1, le=36),
    db: Session = Depends(get_db),
) -> CashflowOut:
    today = clock.today(db)
    start = add_months(month_start(today), -(months - 1))

    spend: dict[str, dict[str, Decimal]] = {}
    for m, nature, amount in spend_by_nature_and_month(db, start, today):
        spend.setdefault(m[:10], {})[nature] = amount
    income = {k[:10]: v for k, v in income_by_month(db, start, today).items()}

    out: list[CashflowMonth] = []
    cursor = start
    while cursor <= today:
        key = cursor.isoformat()
        by_nature = spend.get(key, {})
        total = sum(by_nature.values(), ZERO)
        out.append(
            CashflowMonth(
                month=key,
                essential=by_nature.get("essential", ZERO),
                discretionary=by_nature.get("discretionary", ZERO),
                setup=by_nature.get("setup", ZERO),
                fixed=by_nature.get("fixed", ZERO),
                fee=by_nature.get("fee", ZERO),
                uncategorized=by_nature.get("uncategorized", ZERO),
                total_spend=money(total),
                income=income.get(key, ZERO),
            )
        )
        cursor = add_months(cursor, 1)
    return CashflowOut(months=out)


# ---------------------------------------------------------------- projection

class ProjectionPoint(ApiModel):
    date: dt.date
    balance_usd: MoneyStr


class ProjectionCost(ApiModel):
    due_date: dt.date
    label: str
    amount_usd: MoneyStr


class ProjectionOut(ApiModel):
    points: list[ProjectionPoint]
    committed_costs: list[ProjectionCost]
    daily_burn_usd: MoneyStr
    zero_crossing_date: dt.date | None


@router.get("/projection", response_model=ProjectionOut)
def projection(db: Session = Depends(get_db)) -> ProjectionOut:
    today = clock.today(db)
    config = get_plan_config(db)
    db.commit()

    burn = trailing_daily_burn(db, today)
    balance = net_worth_usd(db, today)

    costs_by_date: dict[dt.date, Decimal] = {}
    cost_rows: list[ProjectionCost] = []
    for item in config.committed_costs or []:
        due = item.get("due_date")
        if not due:
            continue
        due_date = dt.date.fromisoformat(due)
        amount = money(item.get("amount_usd", "0"))
        if due_date >= today:
            costs_by_date[due_date] = costs_by_date.get(due_date, ZERO) + amount
            cost_rows.append(
                ProjectionCost(
                    due_date=due_date,
                    label=item.get("label", ""),
                    amount_usd=amount,
                )
            )

    # Recurring bills fall on their own dates; the burn rate is flexible-only.
    for rule in db.execute(
        select(RecurringRule).where(RecurringRule.is_income.is_(False))
    ).scalars():
        per = convert_to_base(db, rule.amount, rule.currency, today).amount_base
        for occ in upcoming_occurrences(rule, today, config.academic_year_end):
            costs_by_date[occ] = costs_by_date.get(occ, ZERO) + per

    points: list[ProjectionPoint] = []
    zero_crossing: dt.date | None = None
    cursor = today
    step = 7
    while cursor <= config.academic_year_end:
        points.append(
            ProjectionPoint(date=cursor, balance_usd=money(balance))
        )
        for i in range(step):
            day = cursor + dt.timedelta(days=i + 1)
            balance -= burn
            balance -= costs_by_date.get(day, ZERO)
            if zero_crossing is None and balance <= 0:
                zero_crossing = day
        cursor += dt.timedelta(days=step)

    if points and points[-1].date < config.academic_year_end:
        points.append(
            ProjectionPoint(
                date=config.academic_year_end, balance_usd=money(balance)
            )
        )

    cost_rows.sort(key=lambda c: c.due_date)
    return ProjectionOut(
        points=points,
        committed_costs=cost_rows,
        daily_burn_usd=burn,
        zero_crossing_date=zero_crossing,
    )


# --------------------------------------------------------------------- cards

class CardPanelOut(ApiModel):
    account_id: int
    name: str
    currency: str
    current_balance_usd: MoneyStr
    statement_balance_usd: MoneyStr
    statement_close_date: dt.date | None
    due_date: dt.date | None
    days_until_due: int | None
    alert: bool


@router.get("/cards", response_model=list[CardPanelOut])
def cards(db: Session = Depends(get_db)) -> list[CardPanelOut]:
    return [
        CardPanelOut(
            account_id=p.account_id,
            name=p.name,
            currency=p.currency,
            current_balance_usd=p.current_balance_usd,
            statement_balance_usd=p.statement_balance_usd,
            statement_close_date=p.statement_close_date,
            due_date=p.due_date,
            days_until_due=p.days_until_due,
            alert=p.alert,
        )
        for p in card_panels(db)
    ]
