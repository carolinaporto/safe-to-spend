"""Wise activity -> import preview, shared by the "Fetch from Wise" button and
the daily automatic fetch.

The automatic fetch covers each account the user has fetched Wise into at
least once (an import batch with the ``wise_api`` parser): no setting to keep,
and an account never starts syncing unless the person chose it once. Rows go
in the way the commit always files them: categorised by rules and history
when possible, otherwise left for review.
"""

from __future__ import annotations

import datetime as dt
import logging
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend import clock, secretbox
from backend.integrations import wise
from backend.models.account import Account
from backend.models.bank_connection import BankConnection
from backend.models.enums import TransactionSource
from backend.models.import_batch import ImportBatch
from backend.models.transaction import Transaction
from backend.models.user import User
from backend.services.imports import (
    DUPLICATE,
    Preview,
    commit_preview,
    preview_rows,
)
from backend.tenancy import scope_as_system, scope_to_user

log = logging.getLogger(__name__)

PARSER = "wise_api"
FILENAME = "Wise"
AUTO_FILENAME = "Wise (automático)"
DEFAULT_LOOKBACK_DAYS = 90
OVERLAP_DAYS = 7
MAX_LOOKBACK_DAYS = 400


def start_of_day(day: dt.date, tz: str | None) -> dt.datetime:
    zone = ZoneInfo(tz) if tz else dt.UTC
    return dt.datetime.combine(day, dt.time.min, tzinfo=zone)


def default_since(db: Session, account: Account) -> dt.date:
    """A week before the last transaction a file or Wise brought into this
    account (manual entries don't count: they are matched instead). The
    overlap catches a purchase that was still pending at the last fetch;
    what already came in shows as a duplicate."""
    last = db.scalar(
        select(func.max(Transaction.date)).where(
            Transaction.account_id == account.id,
            Transaction.source != TransactionSource.manual,
        )
    )
    today = clock.today(db)
    if last is None:
        return today - dt.timedelta(days=DEFAULT_LOOKBACK_DAYS)
    return min(last - dt.timedelta(days=OVERLAP_DAYS), today)


def mark_manual_twins(db: Session, account: Account, preview: Preview) -> None:
    """A purchase already typed in by hand shows up in Wise too. A new row with
    the same amount and direction as a manual entry of this account, a day
    apart at most, is that entry: shown as a duplicate, not imported again.
    Each manual entry stands for one row only."""
    rows = [r for r in preview.rows if r.status != DUPLICATE]
    if not rows:
        return
    lo = min(r.date for r in rows) - dt.timedelta(days=1)
    hi = max(r.date for r in rows) + dt.timedelta(days=1)
    manual = list(
        db.execute(
            select(
                Transaction.id,
                Transaction.date,
                Transaction.amount,
                Transaction.direction,
            ).where(
                Transaction.account_id == account.id,
                Transaction.source == TransactionSource.manual,
                Transaction.date >= lo,
                Transaction.date <= hi,
            )
        ).all()
    )
    used: set[int] = set()
    for row in sorted(rows, key=lambda r: r.date):
        for m in manual:
            if (
                m.id not in used
                and m.amount == row.amount
                and m.direction.value == row.direction
                and abs((m.date - row.date).days) <= 1
            ):
                used.add(m.id)
                row.status = DUPLICATE
                break


def build(
    db: Session,
    account: Account,
    activities: list[dict],
    tz: str | None,
    filename: str = FILENAME,
) -> tuple[Preview, dict[str, int]]:
    """The preview of already-fetched activities for one account."""
    fetched = wise.to_rows(activities, account.currency.value, tz)
    preview = preview_rows(db, account, filename, PARSER, fetched.rows)
    mark_manual_twins(db, account, preview)
    return preview, dict(fetched.skipped)


def auto_accounts(db: Session) -> list[Account]:
    """The scoped user's active accounts that have had a Wise fetch."""
    ids = select(ImportBatch.account_id).where(ImportBatch.parser == PARSER)
    return list(
        db.scalars(
            select(Account)
            .where(Account.id.in_(ids), Account.is_active.is_(True))
            .order_by(Account.sort_order, Account.id)
        )
    )


def _sync_user(db: Session, conn: BankConnection, user: User) -> dict[str, int]:
    scope_to_user(db, user.id)
    db.info.pop(clock.TZ_KEY, None)
    if user.timezone:
        db.info[clock.TZ_KEY] = user.timezone
    tz = user.timezone
    accounts = auto_accounts(db)
    if not accounts:
        return {"accounts": 0, "imported": 0}
    token = secretbox.open_sealed(conn.token_sealed)
    windows = {a.id: default_since(db, a) for a in accounts}
    until = dt.datetime.now(dt.UTC).replace(microsecond=0)
    activities = wise.fetch_activities(
        token, start_of_day(min(windows.values()), tz), until
    )
    imported = 0
    for account in accounts:
        since = start_of_day(windows[account.id], tz)
        mine = [a for a in activities if (wise.created_at(a) or until) >= since]
        preview, _ = build(db, account, mine, tz, AUTO_FILENAME)
        if not any(r.status != DUPLICATE for r in preview.rows):
            continue
        batch = commit_preview(db, account, preview, source=TransactionSource.api)
        imported += batch.imported_count
    conn.last_synced_at = dt.datetime.now(dt.UTC)
    db.commit()
    return {"accounts": len(accounts), "imported": imported}


def sync_all(db: Session) -> dict[str, int]:
    """Daily job: fetch Wise for every connected user. One user's failure
    (revoked token, Wise down) doesn't stop the others."""
    summary = {"users": 0, "accounts": 0, "imported": 0, "failed": 0}
    if not secretbox.available():
        return summary
    scope_as_system(db)
    pairs = db.execute(
        select(BankConnection, User)
        .join(User, User.id == BankConnection.user_id)
        .where(BankConnection.provider == wise.PROVIDER)
    ).all()
    for conn, user in pairs:
        summary["users"] += 1
        try:
            result = _sync_user(db, conn, user)
        except (wise.WiseError, secretbox.SecretBoxError) as exc:
            db.rollback()
            summary["failed"] += 1
            log.warning("wise sync failed for user %s: %s", user.id, exc)
            continue
        finally:
            scope_as_system(db)
            db.info.pop(clock.TZ_KEY, None)
        summary["accounts"] += result["accounts"]
        summary["imported"] += result["imported"]
    return summary
