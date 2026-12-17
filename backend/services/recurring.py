"""Recurring rules: templates that generate transactions on a schedule."""

import datetime as dt
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend import clock
from backend.models.enums import (
    TransactionDirection,
    TransactionKind,
    TransactionSource,
)
from backend.models.recurring_rule import RecurringRule
from backend.models.transaction import Transaction
from backend.money import ZERO, money
from backend.services.dates import add_months, clamp_day
from backend.services.fx import convert_to_base


def occurrences(
    rule: RecurringRule, since: dt.date, until: dt.date
) -> list[dt.date]:
    start = max(rule.start_date, since)
    end = min(rule.end_date, until) if rule.end_date else until
    if start > end:
        return []

    out: list[dt.date] = []
    if rule.frequency.value == "weekly":
        # anchored on start_date's weekday
        delta = (start - rule.start_date).days % 7
        cursor = start if delta == 0 else start + dt.timedelta(days=7 - delta)
        while cursor <= end:
            out.append(cursor)
            cursor += dt.timedelta(days=7)
    elif rule.frequency.value == "monthly":
        month = dt.date(start.year, start.month, 1)
        while month <= end:
            occ = clamp_day(month.year, month.month, rule.day_of_month)
            if since <= occ <= end and occ >= rule.start_date:
                out.append(occ)
            month = add_months(month, 1)
    else:  # yearly
        year = start.year
        while dt.date(year, 1, 1) <= end:
            occ = clamp_day(year, rule.start_date.month, rule.start_date.day)
            if since <= occ <= end and occ >= rule.start_date:
                out.append(occ)
            year += 1
    return sorted(o for o in out if o >= since and o <= end)


def upcoming_occurrences(
    rule: RecurringRule, since: dt.date, until: dt.date
) -> list[dt.date]:
    """Occurrences of ``rule`` that fall in ``[since, until]`` and haven't been
    generated into a transaction yet."""
    floor = since
    if rule.last_generated_date and rule.last_generated_date >= floor:
        floor = rule.last_generated_date + dt.timedelta(days=1)
    return occurrences(rule, floor, until)


def future_recurring_costs(
    db: Session, today: dt.date, until: dt.date
) -> Decimal:
    """Sum, in the base currency, of every not-yet-generated *expense*
    recurring occurrence from ``today`` to ``until``. Reserved from
    `available` so the monthly ceiling already accounts for fixed bills
    (spec 4.5). Income rules are ignored — expected future income is never
    counted.
    """
    rules = db.execute(
        select(RecurringRule).where(RecurringRule.is_income.is_(False))
    ).scalars()
    total = ZERO
    for rule in rules:
        occs = upcoming_occurrences(rule, today, until)
        if not occs:
            continue
        per = convert_to_base(db, rule.amount, rule.currency, today).amount_base
        total += per * len(occs)
    return money(total)


def generate_for_rule(
    db: Session, rule: RecurringRule, until: dt.date
) -> int:
    since = (
        rule.last_generated_date + dt.timedelta(days=1)
        if rule.last_generated_date
        else rule.start_date
    )
    created = 0
    kind = (
        TransactionKind.income if rule.is_income else TransactionKind.expense
    )
    direction = (
        TransactionDirection.in_ if rule.is_income else TransactionDirection.out
    )
    for occ in occurrences(rule, since, until):
        # The cron job runs as a system session: convert into the rule
        # owner's base currency, not the session's.
        conversion = convert_to_base(
            db, rule.amount, rule.currency, occ, user_id=rule.user_id
        )
        db.add(
            Transaction(
                # Explicit so the cron job (a system session, every user's
                # rules) files each occurrence under the rule's owner.
                user_id=rule.user_id,
                date=occ,
                account_id=rule.account_id,
                direction=direction,
                kind=kind,
                amount=rule.amount,
                currency=rule.currency,
                fx_rate_to_usd=conversion.rate,
                amount_usd=conversion.amount_usd,
                category_id=rule.category_id,
                merchant_clean=rule.name,
                description=f"Recurring: {rule.name}",
                source=TransactionSource.manual,
                recurring_id=rule.id,
                needs_review=conversion.stale,
            )
        )
        created += 1
    rule.last_generated_date = until
    return created


def generate_due(db: Session, until: dt.date | None = None) -> dict:
    until = until or clock.today(db)
    rules = list(
        db.execute(
            select(RecurringRule).where(RecurringRule.auto_create.is_(True))
        ).scalars()
    )
    generated = sum(generate_for_rule(db, rule, until) for rule in rules)
    db.commit()
    return {"rules": len(rules), "generated": generated, "through": until.isoformat()}
