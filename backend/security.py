from datetime import UTC, datetime, timedelta

import bcrypt
import jwt

from backend.config import get_settings

settings = get_settings()


def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    if not hashed:
        return False
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(user_id: int, user_token_version: int = 1) -> str:
    """``sub`` is the user id. ``ver`` is the app-wide version (bump
    TOKEN_VERSION to sign everyone out); ``uver`` is the user's own."""
    now = datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "uver": user_token_version,
        "iat": now,
        "exp": now + timedelta(minutes=settings.jwt_expires_minutes),
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "ver": settings.token_version,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict:
    payload = jwt.decode(
        token,
        settings.jwt_secret,
        algorithms=[settings.jwt_algorithm],
        issuer=settings.jwt_issuer,
        audience=settings.jwt_audience,
        options={"require": ["exp", "iat", "sub"]},
    )
    if payload.get("ver") != settings.token_version:
        raise jwt.InvalidTokenError("token version superseded")
    return payload
