"""Invites, admin-issued password resets and password changes (phase M2).

A link carries a random 256-bit token; the database keeps only its SHA-256.
Links are single use and expire. Consuming one is a conditional UPDATE, so
two requests racing with the same token can't both succeed.
"""

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Literal

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.config import get_settings
from backend.models.account_token import Invite, PasswordReset
from backend.models.login_attempt import LoginAttempt
from backend.models.user import User
from backend.security import hash_password
from backend.services.users import get_by_email, normalize_email

LinkStatus = Literal["pending", "used", "expired", "revoked"]


class LinkError(Exception):
    """Why a link (or what was submitted with it) was refused."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


def now() -> datetime:
    return datetime.now(UTC)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _new_token() -> tuple[str, str]:
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def link_status(link: Invite | PasswordReset, at: datetime | None = None) -> LinkStatus:
    at = at or now()
    if link.revoked_at is not None:
        return "revoked"
    if link.used_at is not None:
        return "used"
    if _aware(link.expires_at) <= at:
        return "expired"
    return "pending"


def bump_token_version(user: User) -> None:
    """Every token issued to ``user`` so far stops working."""
    user.token_version = (user.token_version or 0) + 1


def set_password(user: User, new_password: str) -> None:
    """New hash + every existing session signed out."""
    user.password_hash = hash_password(new_password)
    bump_token_version(user)


# ------------------------------------------------------------------ invites


def create_invite(
    db: Session,
    *,
    created_by: User,
    email: str | None,
    name: str,
    days: int,
) -> tuple[Invite, str]:
    email = normalize_email(email) if email else None
    if email and get_by_email(db, email) is not None:
        raise LinkError("email_taken")
    token, token_hash = _new_token()
    invite = Invite(
        token_hash=token_hash,
        email=email,
        name=name.strip(),
        created_by_id=created_by.id,
        expires_at=now() + timedelta(days=days),
    )
    db.add(invite)
    db.flush()
    return invite, token


def find_invite(db: Session, token: str) -> Invite:
    """The pending invite for ``token``; ``LinkError`` with the reason
    otherwise ("unknown", "used", "expired", "revoked")."""
    invite = db.scalar(select(Invite).where(Invite.token_hash == hash_token(token)))
    if invite is None:
        raise LinkError("unknown")
    status = link_status(invite)
    if status != "pending":
        raise LinkError(status)
    return invite


def accept_invite(
    db: Session, *, token: str, name: str, email: str, password: str
) -> User:
    """Create a (non-admin) user from a pending invite and mark it used.
    Flushes but doesn't commit."""
    invite = find_invite(db, token)
    email = normalize_email(email)
    if invite.email and invite.email != email:
        raise LinkError("email_mismatch")
    if get_by_email(db, email) is not None:
        raise LinkError("email_taken")
    user = User(
        email=email,
        name=name.strip(),
        password_hash=hash_password(password),
        is_admin=False,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        # A concurrent sign-up took the email between the check and here.
        raise LinkError("email_taken") from None
    consumed = db.execute(
        update(Invite)
        .where(
            Invite.id == invite.id,
            Invite.used_at.is_(None),
            Invite.revoked_at.is_(None),
            Invite.expires_at > now(),
        )
        .values(used_at=now(), used_by_id=user.id)
        .execution_options(synchronize_session=False)
    ).rowcount
    if consumed != 1:
        raise LinkError("used")
    return user


def revoke_invite(db: Session, invite: Invite) -> None:
    if link_status(invite) != "pending":
        raise LinkError(link_status(invite))
    invite.revoked_at = now()
    db.flush()


# ------------------------------------------------------------ password resets


def create_password_reset(
    db: Session, *, created_by: User, user: User
) -> tuple[PasswordReset, str]:
    """A fresh reset link for ``user``. Any earlier pending link for her is
    revoked, so only the newest one works."""
    db.execute(
        update(PasswordReset)
        .where(
            PasswordReset.user_id == user.id,
            PasswordReset.used_at.is_(None),
            PasswordReset.revoked_at.is_(None),
        )
        .values(revoked_at=now())
        .execution_options(synchronize_session=False)
    )
    token, token_hash = _new_token()
    reset = PasswordReset(
        token_hash=token_hash,
        user_id=user.id,
        created_by_id=created_by.id,
        expires_at=now() + timedelta(hours=get_settings().reset_link_hours),
    )
    db.add(reset)
    db.flush()
    return reset, token


def find_password_reset(db: Session, token: str) -> tuple[PasswordReset, User]:
    reset = db.scalar(
        select(PasswordReset).where(PasswordReset.token_hash == hash_token(token))
    )
    if reset is None:
        raise LinkError("unknown")
    status = link_status(reset)
    if status != "pending":
        raise LinkError(status)
    user = db.get(User, reset.user_id)
    if user is None:  # pragma: no cover - the FK cascades on delete
        raise LinkError("unknown")
    return reset, user


def complete_password_reset(db: Session, *, token: str, password: str) -> User:
    """Set the new password, sign the user out everywhere and use up the
    link. Flushes but doesn't commit."""
    reset, user = find_password_reset(db, token)
    consumed = db.execute(
        update(PasswordReset)
        .where(
            PasswordReset.id == reset.id,
            PasswordReset.used_at.is_(None),
            PasswordReset.revoked_at.is_(None),
            PasswordReset.expires_at > now(),
        )
        .values(used_at=now())
        .execution_options(synchronize_session=False)
    ).rowcount
    if consumed != 1:
        raise LinkError("used")
    set_password(user, password)
    # Whoever was hammering her account no longer matters: she has a new
    # password, so lift the per-email lockout.
    db.query(LoginAttempt).filter(
        LoginAttempt.email == user.email,
        LoginAttempt.succeeded.is_(False),
    ).delete(synchronize_session=False)
    db.flush()
    return user


def revoke_password_reset(db: Session, reset: PasswordReset) -> None:
    if link_status(reset) != "pending":
        raise LinkError(link_status(reset))
    reset.revoked_at = now()
    db.flush()
