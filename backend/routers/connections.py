"""Bank connections (Wise): store a read-only token, then import its activity
through the same preview -> review -> commit flow as a CSV."""

import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend import clock, secretbox
from backend.database import get_db
from backend.deps import deny_in_demo, require_auth, require_cron_secret
from backend.integrations import wise
from backend.models.account import Account
from backend.models.bank_connection import BankConnection
from backend.models.enums import TransactionSource
from backend.schemas.connections import (
    ConnectionOut,
    ConnectionsOut,
    WiseCommitIn,
    WisePreviewIn,
    WisePreviewOut,
    WiseTokenIn,
)
from backend.schemas.imports import CommitOut, PreviewRowOut
from backend.services import wise_sync
from backend.services.imports import Preview, commit_preview

router = APIRouter(
    prefix="/api", tags=["connections"], dependencies=[Depends(require_auth)]
)

# Vercel Cron calls with GET; POST is kept for manual runs.
cron_router = APIRouter(tags=["connections"])


# ------------------------------------------------------------- helpers

def _require_available() -> None:
    if not secretbox.available():
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "bank connections are not set up on this server",
        )


def _connection(db: Session) -> BankConnection | None:
    return db.scalar(
        select(BankConnection).where(BankConnection.provider == wise.PROVIDER)
    )


def _token_or_error(db: Session) -> tuple[BankConnection, str]:
    _require_available()
    conn = _connection(db)
    if conn is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Wise is not connected")
    try:
        return conn, secretbox.open_sealed(conn.token_sealed)
    except secretbox.SecretBoxError as exc:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "reconnect Wise: the saved token is unusable"
        ) from exc


def _wise_http_error(exc: wise.WiseError) -> HTTPException:
    if exc.code == "unauthorized":
        return HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "Wise refused the token"
        )
    return HTTPException(status.HTTP_502_BAD_GATEWAY, "Wise is unavailable")


def _account_or_422(db: Session, account_id: int) -> Account:
    account = db.get(Account, account_id)
    if account is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "unknown account_id"
        )
    return account


def _zone(db: Session) -> str | None:
    return db.info.get(clock.TZ_KEY)


def _build(
    db: Session,
    account: Account,
    token: str,
    since: dt.date,
    until: dt.datetime,
) -> tuple[Preview, dict[str, int]]:
    tz = _zone(db)
    try:
        activities = wise.fetch_activities(
            token, wise_sync.start_of_day(since, tz), until
        )
    except wise.WiseError as exc:
        raise _wise_http_error(exc) from exc
    return wise_sync.build(db, account, activities, tz)


def _check_since(db: Session, since: dt.date) -> None:
    today = clock.today(db)
    oldest = today - dt.timedelta(days=wise_sync.MAX_LOOKBACK_DAYS)
    if since > today or since < oldest:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"since must be within the last {wise_sync.MAX_LOOKBACK_DAYS} days",
        )


# ---------------------------------------------------------- connections

@router.get("/connections", response_model=ConnectionsOut)
def list_connections(db: Session = Depends(get_db)) -> ConnectionsOut:
    conn = _connection(db)
    out = []
    if conn is not None:
        item = ConnectionOut.model_validate(conn)
        item.auto_accounts = [a.name for a in wise_sync.auto_accounts(db)]
        out.append(item)
    return ConnectionsOut(available=secretbox.available(), connections=out)


@router.put(
    "/connections/wise",
    response_model=ConnectionOut,
    dependencies=[Depends(deny_in_demo)],
)
def connect_wise(body: WiseTokenIn, db: Session = Depends(get_db)) -> ConnectionOut:
    _require_available()
    token = body.token.strip()
    try:
        wise.check_token(token)
    except wise.WiseError as exc:
        raise _wise_http_error(exc) from exc
    conn = _connection(db)
    if conn is None:
        conn = BankConnection(provider=wise.PROVIDER)
        db.add(conn)
    conn.token_sealed = secretbox.seal(token)
    conn.token_hint = token[-4:]
    db.commit()
    db.refresh(conn)
    return ConnectionOut.model_validate(conn)


@router.delete(
    "/connections/wise",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(deny_in_demo)],
)
def disconnect_wise(db: Session = Depends(get_db)) -> Response:
    conn = _connection(db)
    if conn is not None:
        db.delete(conn)
        db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --------------------------------------------------------------- import

@router.post("/imports/wise/preview", response_model=WisePreviewOut)
def wise_preview(body: WisePreviewIn, db: Session = Depends(get_db)) -> WisePreviewOut:
    account = _account_or_422(db, body.account_id)
    _, token = _token_or_error(db)
    since = body.since or wise_sync.default_since(db, account)
    _check_since(db, since)
    until = dt.datetime.now(dt.UTC).replace(microsecond=0)
    preview, skipped = _build(db, account, token, since, until)
    return WisePreviewOut(
        parser=preview.parser,
        account_id=preview.account_id,
        filename=preview.filename,
        rows=[PreviewRowOut.model_validate(r) for r in preview.rows],
        summary=preview.summary,
        since=since,
        until=until,
        skipped=skipped,
    )


@router.post(
    "/imports/wise/commit",
    response_model=CommitOut,
    dependencies=[Depends(deny_in_demo)],
)
def wise_commit(body: WiseCommitIn, db: Session = Depends(get_db)) -> CommitOut:
    account = _account_or_422(db, body.account_id)
    conn, token = _token_or_error(db)
    _check_since(db, body.since)
    until = body.until if body.until.tzinfo else body.until.replace(tzinfo=dt.UTC)
    if until > dt.datetime.now(dt.UTC) + dt.timedelta(minutes=5):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "until is ahead")
    preview, _ = _build(db, account, token, body.since, until)
    conn.last_synced_at = dt.datetime.now(dt.UTC)
    batch = commit_preview(
        db,
        account,
        preview,
        overrides={str(k): v for k, v in body.overrides.items()},
        skip=set(body.skip),
        source=TransactionSource.api,
    )
    return CommitOut(
        batch_id=batch.id,
        parser=batch.parser,
        filename=batch.filename,
        row_count=batch.row_count,
        imported_count=batch.imported_count,
        duplicate_count=batch.duplicate_count,
    )


@cron_router.api_route(
    "/api/cron/sync-wise",
    methods=["GET", "POST"],
    dependencies=[Depends(require_cron_secret)],
)
def cron_sync_wise(db: Session = Depends(get_db)) -> dict:
    """Daily job: fetch Wise for every connected user."""
    return wise_sync.sync_all(db)
