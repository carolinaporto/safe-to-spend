from datetime import datetime

from sqlalchemy import Boolean, DateTime, String, func
from sqlalchemy.orm import Mapped, mapped_column

from backend.database import Base


class LoginAttempt(Base):
    """Audit row for a single login attempt, used to throttle brute force.

    Kept in the database rather than in memory because the API runs as a
    stateless serverless function (spec section 1).
    """

    __tablename__ = "login_attempts"

    id: Mapped[int] = mapped_column(primary_key=True)
    ip: Mapped[str] = mapped_column(String(64), index=True)
    # The (normalised) email the login was for, known or not: the per-email
    # throttle counts these. Null for token attempts and for rows written
    # before phase M2.
    email: Mapped[str | None] = mapped_column(
        String(254), nullable=True, index=True
    )
    # "login" (password attempts) or "token" (invite / reset links).
    kind: Mapped[str] = mapped_column(
        String(16), default="login", server_default="login"
    )
    succeeded: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
