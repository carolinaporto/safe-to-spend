import datetime as dt

from sqlalchemy import Boolean, DateTime, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from backend.database import Base


class User(Base):
    """A person who logs in. Every ledger row belongs to exactly one user
    (``backend.tenancy``). Not itself user-owned: login looks users up
    before any scope exists."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Stored lower-cased; the login identifier.
    email: Mapped[str] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(String(120), default="")
    password_hash: Mapped[str] = mapped_column(String(255))
    is_admin: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false"
    )
    # IANA zone ("America/Sao_Paulo") the browser reports; "today" for this
    # user is computed on it (backend.clock). None until the first request.
    timezone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # Bumped to sign this user out everywhere (phase M2).
    token_version: Mapped[int] = mapped_column(
        Integer, default=1, server_default="1"
    )
    created_at: Mapped[dt.datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
