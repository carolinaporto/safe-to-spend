"""Brute-force protection for the login and account-link endpoints.

Failed attempts are counted within a sliding window, in the database (the API
runs as stateless serverless functions):

* **password attempts** (``kind = "login"``) per client IP, per email (known
  or not, so the lockout doesn't reveal who has an account) and globally (a
  circuit breaker against a distributed spray);
* **link attempts** (``kind = "token"``): unknown / dead invite or reset
  tokens, per client IP.

Only attempt metadata (IP, email typed, timestamp, success flag) is stored —
never the password or the token.
"""

import math
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.config import get_settings
from backend.models.login_attempt import LoginAttempt

settings = get_settings()

LOGIN = "login"
TOKEN = "token"

_LOCKED_DETAIL = "Too many failed login attempts. Try again later."


def client_ip(request: Request) -> str:
    """Best-effort client IP.

    Proxy headers are trusted only when ``TRUST_PROXY_HEADERS`` is set (i.e. a
    known proxy like Vercel is in front). Otherwise a direct caller could set
    ``X-Forwarded-For`` freely and rotate past the login throttle.
    """
    if get_settings().trust_proxy_headers:
        real = request.headers.get("x-real-ip")
        if real and real.strip():
            return real.strip()
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            # Left-most is the original client (the trusted proxy appends).
            return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _window_start() -> datetime:
    return datetime.now(UTC) - timedelta(minutes=settings.login_lockout_minutes)


def _login_kind():
    # Rows written before phase M2 have kind 'login' via the server default.
    return LoginAttempt.kind == LOGIN


def _raise_if_over(failures: list[datetime], limit: int, detail: str) -> None:
    if len(failures) < limit:
        return
    oldest = failures[0]
    if oldest.tzinfo is None:
        oldest = oldest.replace(tzinfo=UTC)
    unlock_at = oldest + timedelta(minutes=settings.login_lockout_minutes)
    retry_after = max(1, math.ceil((unlock_at - datetime.now(UTC)).total_seconds()))
    raise HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=detail,
        headers={"Retry-After": str(retry_after)},
    )


def _failures(db: Session, *conditions) -> list[datetime]:
    return list(
        db.scalars(
            select(LoginAttempt.created_at)
            .where(
                LoginAttempt.succeeded.is_(False),
                LoginAttempt.created_at >= _window_start(),
                *conditions,
            )
            .order_by(LoginAttempt.created_at)
        ).all()
    )


def enforce_not_locked_out(
    db: Session, ip: str, email: str | None = None
) -> None:
    """Refuse a password attempt from a locked-out IP or for a locked-out
    email. ``email`` must already be normalised."""
    since = _window_start()

    # Circuit breaker: too many failures from *anywhere* -> freeze login.
    global_failures = db.scalar(
        select(func.count())
        .select_from(LoginAttempt)
        .where(
            LoginAttempt.succeeded.is_(False),
            LoginAttempt.created_at >= since,
            _login_kind(),
        )
    )
    if (global_failures or 0) >= settings.login_global_max_failures:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Login is temporarily locked. Try again later.",
            headers={"Retry-After": str(settings.login_lockout_minutes * 60)},
        )

    _raise_if_over(
        _failures(db, LoginAttempt.ip == ip, _login_kind()),
        settings.login_max_failures,
        _LOCKED_DETAIL,
    )
    if email:
        # Same answer as the per-IP lockout, for known and unknown emails.
        _raise_if_over(
            _failures(db, LoginAttempt.email == email, _login_kind()),
            settings.login_email_max_failures,
            _LOCKED_DETAIL,
        )


def record_attempt(
    db: Session, ip: str, *, succeeded: bool, email: str | None = None
) -> None:
    db.add(LoginAttempt(ip=ip, email=email, succeeded=succeeded, kind=LOGIN))
    if succeeded:
        # Clear the failure streak for this IP (and this email) on success.
        db.query(LoginAttempt).filter(
            LoginAttempt.ip == ip,
            LoginAttempt.succeeded.is_(False),
            _login_kind(),
        ).delete(synchronize_session=False)
        if email:
            db.query(LoginAttempt).filter(
                LoginAttempt.email == email,
                LoginAttempt.succeeded.is_(False),
                _login_kind(),
            ).delete(synchronize_session=False)
    db.commit()


def enforce_token_not_locked_out(db: Session, ip: str) -> None:
    """Refuse an invite / reset link lookup from an IP that has been trying
    dead or made-up tokens."""
    _raise_if_over(
        _failures(db, LoginAttempt.ip == ip, LoginAttempt.kind == TOKEN),
        settings.token_max_failures,
        "Too many invalid links. Try again later.",
    )


def record_token_failure(db: Session, ip: str) -> None:
    """Count a dead or unknown token against the IP. Committed on its own
    session state, so call it before raising and after rolling back any
    half-done work."""
    db.add(LoginAttempt(ip=ip, succeeded=False, kind=TOKEN))
    db.commit()
