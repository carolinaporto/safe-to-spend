"""A user's read-only link to a bank's API (Wise), for importing activity
without a CSV. The token is stored sealed (``backend.secretbox``); only its
last characters are kept in the clear, so the screen can say which one it is.

Not part of ``LEDGER_MODELS``: it holds a credential, so it is never written
to backups, and "start over" (reset) keeps it.
"""

import datetime as dt

from sqlalchemy import DateTime, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from backend.database import Base
from backend.models._types import TimestampCreated
from backend.tenancy import UserOwned


class BankConnection(UserOwned, Base):
    __tablename__ = "bank_connections"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "provider", name="uq_bank_connections_user_provider"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    provider: Mapped[str] = mapped_column(String(20))  # "wise"
    token_sealed: Mapped[str] = mapped_column(Text)
    token_hint: Mapped[str] = mapped_column(String(8))
    created_at: Mapped[TimestampCreated]
    last_synced_at: Mapped[dt.datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
