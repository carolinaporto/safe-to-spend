"""User lookup and creation. Users are not user-owned rows, so these work
from any session, scoped or not."""

import os

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.models.user import User


def normalize_email(email: str) -> str:
    return email.strip().lower()


def get_by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(User.email == normalize_email(email)))


def create_user(
    db: Session,
    *,
    email: str,
    password_hash: str,
    name: str = "",
    is_admin: bool = False,
) -> User:
    user = User(
        email=normalize_email(email),
        name=name,
        password_hash=password_hash,
        is_admin=is_admin,
    )
    db.add(user)
    db.flush()
    return user


def first_admin(db: Session) -> User | None:
    return db.scalar(
        select(User).where(User.is_admin.is_(True)).order_by(User.id).limit(1)
    )


def ensure_owner(db: Session) -> User:
    """The admin account the CLI scripts (seed, reset) act on. Created from
    ``OWNER_EMAIL`` + ``APP_PASSWORD_HASH`` on a database that has no user yet,
    which is what a fresh local/dev database looks like."""
    owner = first_admin(db)
    if owner is not None:
        return owner
    if db.scalar(select(func.count()).select_from(User)):
        raise SystemExit("No admin user found; refusing to guess whose data to touch.")
    email = os.environ.get("OWNER_EMAIL", "").strip()
    password_hash = os.environ.get("APP_PASSWORD_HASH", "").strip()
    if not email or not password_hash:
        raise SystemExit(
            "No user yet. Set OWNER_EMAIL and APP_PASSWORD_HASH to create the "
            "owner account."
        )
    return create_user(
        db, email=email, password_hash=password_hash, name="", is_admin=True
    )
