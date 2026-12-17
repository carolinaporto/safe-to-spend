import hmac
from collections.abc import Iterator

import jwt
from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from backend import clock
from backend.config import get_settings
from backend.database import get_db
from backend.models.user import User
from backend.security import decode_access_token
from backend.tenancy import scope_to_user

_bearer = HTTPBearer(auto_error=True)


def require_cron_secret(
    x_cron_secret: str | None = Header(default=None),
    authorization: str | None = Header(default=None),
) -> None:
    """Guard cron endpoints. Accepts ``X-Cron-Secret: <secret>`` or the
    ``Authorization: Bearer <secret>`` header that Vercel Cron sends."""
    expected = get_settings().cron_secret
    presented = x_cron_secret
    if presented is None and authorization and authorization.startswith("Bearer "):
        presented = authorization.removeprefix("Bearer ")
    if not expected or not presented or not hmac.compare_digest(presented, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid cron secret",
        )


def deny_in_demo() -> None:
    """Block an endpoint when DEMO_MODE is on.

    Attach to destructive / mutating routes:
        @router.delete(..., dependencies=[Depends(deny_in_demo)])
    """
    if get_settings().demo_mode:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This action is disabled in the demo.",
        )


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired token",
    )


def require_auth(
    request: Request,
    credentials: HTTPAuthorizationCredentials = Depends(_bearer),
    db: Session = Depends(get_db),
) -> Iterator[User]:
    """Validate the bearer token, load its user and scope the request's
    database session to that user (``backend.tenancy``): from here on every
    query in the request only sees that user's rows.

    FastAPI shares one ``get_db`` session per request, so the routes'
    ``db`` is the session scoped here."""
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise _unauthorized() from None
    user = db.get(User, user_id)
    if user is None or payload.get("uver") != user.token_version:
        raise _unauthorized()
    # The browser's time zone: remembered on the user (for requests that
    # don't send it) and used for "today" in this request (backend.clock).
    sent = clock.valid_timezone(request.headers.get("X-Timezone"))
    if sent and sent != user.timezone:
        user.timezone = sent
        db.commit()
    previous = dict(db.info)
    scope_to_user(db, user.id)
    if user.timezone:
        db.info[clock.TZ_KEY] = user.timezone
    try:
        yield user
    finally:
        # Production sessions are closed after the request anyway; restoring
        # matters only where a session outlives one request (the test suite).
        db.info.clear()
        db.info.update(previous)


def require_admin(user: User = Depends(require_auth)) -> User:
    if not user.is_admin:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not found")
    return user
