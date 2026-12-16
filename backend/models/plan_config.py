import datetime as dt
from decimal import Decimal

from sqlalchemy import Date, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from backend.database import Base
from backend.models._types import Money
from backend.tenancy import UserOwned


class PlanConfig(UserOwned, Base):
    """One row per user holding the academic-year window, the emergency
    reserve, and the list of future committed costs (spec section 3)."""

    __tablename__ = "plan_config"
    __table_args__ = (UniqueConstraint("user_id", name="uq_plan_config_user"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    academic_year_start: Mapped[dt.date] = mapped_column(Date)
    academic_year_end: Mapped[dt.date] = mapped_column(Date)
    emergency_reserve_usd: Mapped[Money] = mapped_column(default=Decimal("0.00"))
    # [{"label": str, "amount_usd": "1234.56", "due_date": "2026-01-10"}, ...]
    committed_costs: Mapped[list[dict]] = mapped_column(
        JSONB, default=list
    )
