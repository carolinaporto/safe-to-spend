"""Consumption-spending queries.

"Spending" is my own consumption: ``kind == expense`` outflows. Transfers,
adjustments (transfer legs), income and reimbursements are never counted
(invariants 6-8). For a shared expense, the slices belonging to other people
are subtracted (invariant 8). Gifts on external cards count in the category
*report* but not in the budget/pace (spec 4.4).
"""

import datetime as dt
from decimal import Decimal

from sqlalchemy import String, cast, func, select
from sqlalchemy.orm import Session

from backend.models.category import Category
from backend.models.enums import (
    CategoryNature,
    TransactionDirection,
    TransactionKind,
)
from backend.models.expense_share import ExpenseShare
from backend.models.transaction import Transaction
from backend.money import ZERO, money

_MONTH = func.to_char(Transaction.date, "YYYY-MM-01")
_SUM = func.coalesce(func.sum(Transaction.amount_usd), 0)
_SHARE_SUM = func.coalesce(func.sum(ExpenseShare.share_amount_usd), 0)


def _expense_where(*, exclude_from_budget_only: bool):
    conds = [
        Transaction.kind == TransactionKind.expense,
        Transaction.direction == TransactionDirection.out.value,
    ]
    if exclude_from_budget_only:
        conds.append(Transaction.excluded_from_my_budget.is_(False))
    return tuple(conds)


def _shares_query(date_from: dt.date, date_to: dt.date):
    """Slices of shared expenses that belong to *other people* (money owed to
    me), scoped to a date range. Works on my own accounts and on someone
    else's card alike — the roommate slices of a purchase on Dad's card are
    still not my consumption. My own liability slices (``i_owe``) are not
    subtracted; that part I did consume."""
    return (
        select(Transaction.category_id, _SHARE_SUM)
        .join(ExpenseShare, ExpenseShare.transaction_id == Transaction.id)
        .where(
            Transaction.kind == TransactionKind.expense,
            ExpenseShare.i_owe.is_(False),
            Transaction.date >= date_from,
            Transaction.date <= date_to,
        )
        .group_by(Transaction.category_id)
    )


def _shares_total_query(date_from: dt.date, date_to: dt.date):
    return (
        select(_SHARE_SUM)
        .select_from(Transaction)
        .join(ExpenseShare, ExpenseShare.transaction_id == Transaction.id)
        .where(
            Transaction.kind == TransactionKind.expense,
            ExpenseShare.i_owe.is_(False),
            Transaction.date >= date_from,
            Transaction.date <= date_to,
        )
    )


def _others_shares_by_category(
    db: Session, date_from: dt.date, date_to: dt.date
) -> dict[int | None, Decimal]:
    rows = db.execute(_shares_query(date_from, date_to)).all()
    return {cid: money(amount) for cid, amount in rows}


# Others' slices of a shared expense are subtracted from my consumption. In
# the pot's pace (setup / recurring excluded) they have always been subtracted
# whatever the expense's category or origin; that is kept as is so the pot's
# numbers don't move. The monthly budget (``exclude_fixed``) filters the
# slices exactly like the expenses: a shared rent taken off the top must not
# reduce what's counted as spent from the month's money.
def _pace_filters(
    stmt,
    *,
    exclude_setup: bool,
    exclude_recurring: bool,
    exclude_fixed: bool = False,
):
    natures = []
    if exclude_setup:
        natures.append(CategoryNature.setup)
    if exclude_fixed:
        # Monthly mode: fixed bills are taken off the top of the month.
        natures.append(CategoryNature.fixed)
    if natures:
        skipped = select(Category.id).where(Category.nature.in_(natures))
        stmt = stmt.where(
            Transaction.category_id.is_(None)
            | Transaction.category_id.notin_(skipped)
        )
    if exclude_recurring:
        # Recurring bills are reserved from `available` up front (spec 4.5),
        # so they must not also count against the monthly pace.
        stmt = stmt.where(Transaction.recurring_id.is_(None))
    return stmt


def total_consumption(
    db: Session,
    date_from: dt.date,
    date_to: dt.date,
    *,
    exclude_setup: bool = False,
    exclude_recurring: bool = False,
    exclude_fixed: bool = False,
) -> Decimal:
    stmt = select(_SUM).where(
        *_expense_where(exclude_from_budget_only=True),
        Transaction.date >= date_from,
        Transaction.date <= date_to,
    )
    stmt = _pace_filters(
        stmt,
        exclude_setup=exclude_setup,
        exclude_recurring=exclude_recurring,
        exclude_fixed=exclude_fixed,
    )
    gross = money(db.scalar(stmt) or ZERO)
    share_stmt = _shares_total_query(date_from, date_to)
    if exclude_fixed:
        share_stmt = _pace_filters(
            share_stmt,
            exclude_setup=exclude_setup,
            exclude_recurring=exclude_recurring,
            exclude_fixed=exclude_fixed,
        )
    others = money(db.scalar(share_stmt) or ZERO)
    return money(gross - others)


def daily_consumption(
    db: Session,
    date_from: dt.date,
    date_to: dt.date,
    *,
    exclude_setup: bool = False,
    exclude_recurring: bool = False,
    exclude_fixed: bool = False,
) -> dict[dt.date, Decimal]:
    """:func:`total_consumption` broken down per day, in two grouped queries.
    Summing the values over a range gives exactly ``total_consumption`` for
    that range."""
    stmt = (
        select(Transaction.date, _SUM)
        .where(
            *_expense_where(exclude_from_budget_only=True),
            Transaction.date >= date_from,
            Transaction.date <= date_to,
        )
        .group_by(Transaction.date)
    )
    filters = {
        "exclude_setup": exclude_setup,
        "exclude_recurring": exclude_recurring,
        "exclude_fixed": exclude_fixed,
    }
    stmt = _pace_filters(stmt, **filters)
    out = {day: money(amount) for day, amount in db.execute(stmt).all()}

    share_stmt = (
        select(Transaction.date, _SHARE_SUM)
        .join(ExpenseShare, ExpenseShare.transaction_id == Transaction.id)
        .where(
            Transaction.kind == TransactionKind.expense,
            ExpenseShare.i_owe.is_(False),
            Transaction.date >= date_from,
            Transaction.date <= date_to,
        )
        .group_by(Transaction.date)
    )
    if exclude_fixed:
        share_stmt = _pace_filters(share_stmt, **filters)
    for day, share in db.execute(share_stmt).all():
        out[day] = money(out.get(day, ZERO) - share)
    return out


def by_category(
    db: Session,
    date_from: dt.date,
    date_to: dt.date,
    *,
    for_report: bool = False,
) -> list[tuple[int | None, Decimal]]:
    stmt = (
        select(Transaction.category_id, _SUM)
        .where(
            *_expense_where(exclude_from_budget_only=not for_report),
            Transaction.date >= date_from,
            Transaction.date <= date_to,
        )
        .group_by(Transaction.category_id)
    )
    gross = {cid: money(a) for cid, a in db.execute(stmt).all()}
    for cid, share in _others_shares_by_category(db, date_from, date_to).items():
        if cid in gross:
            gross[cid] = money(gross[cid] - share)
    return [(cid, amount) for cid, amount in gross.items()]


def by_category_and_month(
    db: Session, date_from: dt.date, date_to: dt.date
) -> list[tuple[str, int | None, Decimal]]:
    stmt = (
        select(_MONTH, Transaction.category_id, _SUM)
        .where(
            *_expense_where(exclude_from_budget_only=False),
            Transaction.date >= date_from,
            Transaction.date <= date_to,
        )
        .group_by(_MONTH, Transaction.category_id)
        .order_by(_MONTH)
    )
    share_stmt = (
        select(_MONTH, Transaction.category_id, _SHARE_SUM)
        .join(ExpenseShare, ExpenseShare.transaction_id == Transaction.id)
        .where(
            Transaction.kind == TransactionKind.expense,
            ExpenseShare.i_owe.is_(False),
            Transaction.date >= date_from,
            Transaction.date <= date_to,
        )
        .group_by(_MONTH, Transaction.category_id)
    )
    shares = {(m, cid): money(a) for m, cid, a in db.execute(share_stmt).all()}
    out = []
    for m, cid, amount in db.execute(stmt).all():
        net = money(amount) - shares.get((m, cid), ZERO)
        out.append((m, cid, money(net)))
    return out


def spend_by_nature_and_month(
    db: Session, date_from: dt.date, date_to: dt.date
) -> list[tuple[str, str, Decimal]]:
    stmt = (
        select(
            _MONTH,
            # Cast first: Postgres would try to read "uncategorized" as a
            # value of the category_nature enum and fail.
            func.coalesce(cast(Category.nature, String), "uncategorized"),
            _SUM,
        )
        .join(Category, Category.id == Transaction.category_id, isouter=True)
        .where(
            *_expense_where(exclude_from_budget_only=False),
            Transaction.date >= date_from,
            Transaction.date <= date_to,
        )
        .group_by(_MONTH, Category.nature)
        .order_by(_MONTH)
    )
    return [(m, nature, money(a)) for m, nature, a in db.execute(stmt).all()]


def income_by_month(
    db: Session, date_from: dt.date, date_to: dt.date
) -> dict[str, Decimal]:
    stmt = (
        select(_MONTH, _SUM)
        .where(
            Transaction.kind == TransactionKind.income,
            Transaction.date >= date_from,
            Transaction.date <= date_to,
        )
        .group_by(_MONTH)
    )
    return {m: money(a) for m, a in db.execute(stmt).all()}


def trailing_daily_burn(
    db: Session, today: dt.date, window_days: int = 30
) -> Decimal:
    """Average daily *flexible* consumption over the trailing window (for
    runway). Setup and recurring bills are handled separately."""
    start = today - dt.timedelta(days=window_days)
    total = total_consumption(
        db, start, today, exclude_setup=True, exclude_recurring=True
    )
    return money(total / Decimal(window_days))
