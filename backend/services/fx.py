"""Currency conversion against stored ``fx_rates`` (spec section 4.1).

Every user has a **base currency** (USD or BRL, ``PlanConfig.base_currency``,
docs/MULTIUSER.md M3). Amounts in any other currency convert to it using the
rate for the transaction date, falling back to the most recent prior rate.
The ``*_usd`` columns across the schema hold that base-currency amount (the
names predate per-user currencies). All arithmetic is Decimal.
"""

import datetime as dt
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from backend.models.fx_rate import FxRate
from backend.models.plan_config import PlanConfig
from backend.money import ONE, money
from backend.money import rate as quantize_rate
from backend.tenancy import current_user_id

USD = "USD"
DEFAULT_BASE = USD
_BASE_CACHE = "base_currency"


@dataclass(frozen=True)
class Conversion:
    rate: Decimal  # units of the base currency per 1 unit of the source
    amount_base: Decimal
    stale: bool  # no exact-date rate was available

    @property
    def amount_usd(self) -> Decimal:
        """The base-currency amount, under the historical ``*_usd`` name of
        the columns it is written to."""
        return self.amount_base


def base_currency(db: Session, user_id: int | None = None) -> str:
    """The base currency of ``user_id`` (default: the session's user).

    USD for a user with no plan yet, and for an unscoped session. Cached on
    the session; :func:`forget_base_currency` clears it after a change.
    """
    user_id = user_id if user_id is not None else current_user_id(db)
    if user_id is None:
        return DEFAULT_BASE
    cache = db.info.setdefault(_BASE_CACHE, {})
    if user_id not in cache:
        # Explicitly filtered by user, so a system session can ask too.
        found = db.execute(
            select(PlanConfig.base_currency).where(PlanConfig.user_id == user_id),
            execution_options={"tenancy_bypass": True},
        ).scalar_one_or_none()
        cache[user_id] = found or DEFAULT_BASE
    return cache[user_id]


def forget_base_currency(db: Session) -> None:
    db.info.pop(_BASE_CACHE, None)


def get_rate(
    db: Session, on_date: dt.date, base: str, quote: str
) -> Decimal | None:
    """Rate for ``base -> quote`` on ``on_date``.

    Exact date if present, else the most recent earlier date, else the
    inverse of a ``quote -> base`` rate, else ``None``.
    """
    if base == quote:
        return ONE

    prior = db.execute(
        select(FxRate.rate)
        .where(
            FxRate.base == base,
            FxRate.quote == quote,
            FxRate.date <= on_date,
        )
        .order_by(FxRate.date.desc())
        .limit(1)
    ).scalar_one_or_none()
    if prior is not None:
        return prior

    inverse = db.execute(
        select(FxRate.rate)
        .where(
            FxRate.base == quote,
            FxRate.quote == base,
            FxRate.date <= on_date,
        )
        .order_by(FxRate.date.desc())
        .limit(1)
    ).scalar_one_or_none()
    if inverse is not None and inverse != 0:
        return quantize_rate(ONE / inverse)

    return None


def _has_exact_rate(
    db: Session, on_date: dt.date, base: str, quote: str
) -> bool:
    return (
        db.execute(
            select(FxRate.date).where(
                FxRate.date == on_date,
                FxRate.base == base,
                FxRate.quote == quote,
            )
        ).first()
        is not None
    )


def upsert_rate(
    db: Session,
    on_date: dt.date,
    base: str,
    quote: str,
    value: Decimal,
    source: str,
) -> None:
    stmt = pg_insert(FxRate).values(
        date=on_date,
        base=base,
        quote=quote,
        rate=quantize_rate(value),
        source=source,
    )
    stmt = stmt.on_conflict_do_update(
        index_elements=["date", "base", "quote"],
        set_={"rate": stmt.excluded.rate, "source": stmt.excluded.source},
    )
    db.execute(stmt)


def convert(
    db: Session, amount: Decimal, currency: str, on_date: dt.date, base: str
) -> Conversion:
    """``amount`` of ``currency`` expressed in ``base`` on ``on_date``."""
    if currency == base:
        return Conversion(rate=ONE, amount_base=money(amount), stale=False)

    r = get_rate(db, on_date, currency, base)
    if r is None:
        # Nothing to go on — record at parity and let the caller flag it.
        return Conversion(rate=ONE, amount_base=money(amount), stale=True)

    stale = not (
        _has_exact_rate(db, on_date, currency, base)
        or _has_exact_rate(db, on_date, base, currency)
    )
    return Conversion(rate=r, amount_base=money(amount * r), stale=stale)


def convert_to_base(
    db: Session,
    amount: Decimal,
    currency: str,
    on_date: dt.date,
    *,
    user_id: int | None = None,
) -> Conversion:
    """``amount`` in the base currency of ``user_id`` (default: the
    session's user)."""
    return convert(db, amount, currency, on_date, base_currency(db, user_id))


def from_base(
    db: Session, amount_base: Decimal, currency: str, on_date: dt.date
) -> Decimal:
    """A base-currency amount expressed in ``currency`` (e.g. to move it
    between accounts). Parity when no rate is known."""
    base = base_currency(db)
    if currency == base:
        return money(amount_base)
    r = get_rate(db, on_date, currency, base)
    if not r:
        return money(amount_base)
    return money(amount_base / r)
