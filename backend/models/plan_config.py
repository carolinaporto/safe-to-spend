import datetime as dt
from decimal import Decimal

from sqlalchemy import Date, ForeignKey, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from backend.database import Base
from backend.models._types import Money
from backend.models.enums import BudgetMode, LeftoverRule, PotSource, pg_enum
from backend.tenancy import UserOwned


class PlanConfig(UserOwned, Base):
    """One row per user: her base currency, her budget mode and that mode's
    numbers (docs/MULTIUSER.md, phase M3).

    Money columns named ``*_usd`` hold amounts in the user's **base
    currency** (``base_currency``), not necessarily US dollars. The names
    predate per-user currencies and are kept so production can migrate
    before the code that reads them is deployed (no renames).

    ``mode`` NULL means the user hasn't been through onboarding yet.

    Pot mode ("I have X to spend until date Y") uses the window
    ``academic_year_start`` / ``academic_year_end`` (the column names are
    historical: it is the pot's start and end date), the emergency reserve,
    the dated committed costs reserved off the top, and ``pot_source`` /
    ``pot_amount_usd``.

    Monthly mode ("I receive Z, W goes to fixed costs, Q to savings, G is
    left") uses ``monthly_*``, ``savings_account_id`` and ``leftover_rule``.
    """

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

    mode: Mapped[BudgetMode | None] = mapped_column(pg_enum(BudgetMode))
    base_currency: Mapped[str] = mapped_column(
        String(3), default="USD", server_default="USD"
    )

    # Pot mode.
    pot_source: Mapped[PotSource] = mapped_column(
        pg_enum(PotSource),
        default=PotSource.balances,
        server_default=PotSource.balances.value,
    )
    pot_amount_usd: Mapped[Money | None] = mapped_column()

    # Monthly mode.
    monthly_income_usd: Mapped[Money | None] = mapped_column()
    # [{"label": str, "amount_usd": "1200.00"}, ...] — every month.
    monthly_fixed_costs: Mapped[list[dict]] = mapped_column(
        JSONB, default=list, server_default="[]"
    )
    monthly_savings_usd: Mapped[Money] = mapped_column(
        default=Decimal("0.00"), server_default="0"
    )
    savings_account_id: Mapped[int | None] = mapped_column(
        ForeignKey("accounts.id", ondelete="SET NULL")
    )
    leftover_rule: Mapped[LeftoverRule] = mapped_column(
        pg_enum(LeftoverRule),
        default=LeftoverRule.rollover,
        server_default=LeftoverRule.rollover.value,
    )
    # The day the monthly plan started. Its month is the plan's first month
    # (rollover counts from there) and counts in full even when this is not
    # the 1st; Home says so.
    monthly_start: Mapped[dt.date | None] = mapped_column(Date)
