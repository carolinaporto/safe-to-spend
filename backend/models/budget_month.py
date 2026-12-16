import datetime as dt

from sqlalchemy import Date, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from backend.database import Base
from backend.models._types import Money, TimestampCreated
from backend.models.enums import LeftoverRule, pg_enum
from backend.tenancy import UserOwned


class BudgetMonth(UserOwned, Base):
    """One calendar month of a monthly-mode plan (docs/MULTIUSER.md, M3).

    The plan's numbers are frozen here once the month is over, so editing
    the plan later never rewrites history (and the rollover chain built on
    it). The current month follows the live plan. What was actually spent
    is never stored: it is always computed from the transactions.

    Money is in the user's base currency (``*_usd`` naming: see
    ``PlanConfig``). The savings and sweep transfers are real ledger
    movements into the savings account; their ids are kept so each one is
    recorded at most once.
    """

    __tablename__ = "budget_months"
    __table_args__ = (
        UniqueConstraint("user_id", "month", name="uq_budget_months_user_month"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    month: Mapped[dt.date] = mapped_column(Date)  # first day of the month
    income_usd: Mapped[Money]
    fixed_costs_usd: Mapped[Money]
    savings_usd: Mapped[Money]
    leftover_rule: Mapped[LeftoverRule] = mapped_column(pg_enum(LeftoverRule))

    savings_transfer_id: Mapped[int | None] = mapped_column(
        ForeignKey("transfers.id", ondelete="SET NULL")
    )
    sweep_transfer_id: Mapped[int | None] = mapped_column(
        ForeignKey("transfers.id", ondelete="SET NULL")
    )
    swept_usd: Mapped[Money | None] = mapped_column()

    created_at: Mapped[TimestampCreated]
