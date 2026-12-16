"""budget modes and base currency (multi-user phase M3)

Adds, without renaming or dropping anything, so the code already in
production keeps working on this schema (it ignores the new columns, and
every new NOT NULL column has a server default):

* ``plan_config``: ``mode`` (NULL = not onboarded yet), ``base_currency``,
  the pot's ``pot_source`` / ``pot_amount_usd`` and the monthly plan
  (``monthly_income_usd``, ``monthly_fixed_costs``, ``monthly_savings_usd``,
  ``savings_account_id``, ``leftover_rule``, ``monthly_start``);
* ``transactions.adds_to_pot``;
* ``budget_months``: one frozen row per month of a monthly plan.

Every existing plan was made under the academic-year model: it becomes a
**pot** in **USD** whose money is the account balances — exactly the
computation the app does today, so the owner's numbers don't move.

Revision ID: f3c9a7b1d2e4
Revises: e2b8c4d6f1a3
Create Date: 2026-12-16 15:00:00.000000
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "f3c9a7b1d2e4"
down_revision: str | None = "e2b8c4d6f1a3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("plan_config", sa.Column("mode", sa.String(length=20), nullable=True))
    op.add_column(
        "plan_config",
        sa.Column("base_currency", sa.String(length=3), server_default="USD", nullable=False),
    )
    op.add_column(
        "plan_config",
        sa.Column("pot_source", sa.String(length=20), server_default="balances", nullable=False),
    )
    op.add_column(
        "plan_config", sa.Column("pot_amount_usd", sa.Numeric(14, 2), nullable=True)
    )
    op.add_column(
        "plan_config", sa.Column("monthly_income_usd", sa.Numeric(14, 2), nullable=True)
    )
    op.add_column(
        "plan_config",
        sa.Column(
            "monthly_fixed_costs",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default="[]",
            nullable=False,
        ),
    )
    op.add_column(
        "plan_config",
        sa.Column("monthly_savings_usd", sa.Numeric(14, 2), server_default="0", nullable=False),
    )
    op.add_column(
        "plan_config", sa.Column("savings_account_id", sa.Integer(), nullable=True)
    )
    op.create_foreign_key(
        "plan_config_savings_account_id_fkey",
        "plan_config",
        "accounts",
        ["savings_account_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.add_column(
        "plan_config",
        sa.Column("leftover_rule", sa.String(length=20), server_default="rollover", nullable=False),
    )
    op.add_column("plan_config", sa.Column("monthly_start", sa.Date(), nullable=True))

    op.add_column(
        "transactions",
        sa.Column("adds_to_pot", sa.Boolean(), server_default="false", nullable=False),
    )

    op.create_table(
        "budget_months",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("month", sa.Date(), nullable=False),
        sa.Column("income_usd", sa.Numeric(14, 2), nullable=False),
        sa.Column("fixed_costs_usd", sa.Numeric(14, 2), nullable=False),
        sa.Column("savings_usd", sa.Numeric(14, 2), nullable=False),
        sa.Column("leftover_rule", sa.String(length=20), nullable=False),
        sa.Column("savings_transfer_id", sa.Integer(), nullable=True),
        sa.Column("sweep_transfer_id", sa.Integer(), nullable=True),
        sa.Column("swept_usd", sa.Numeric(14, 2), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["savings_transfer_id"], ["transfers.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["sweep_transfer_id"], ["transfers.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "month", name="uq_budget_months_user_month"),
    )
    op.create_index("ix_budget_months_user_id", "budget_months", ["user_id"])

    # Every plan that exists was made under the academic-year model: a pot in
    # USD funded by the account balances, which is today's computation.
    op.execute(
        "UPDATE plan_config SET mode = 'pot', base_currency = 'USD', "
        "pot_source = 'balances' WHERE mode IS NULL"
    )


def downgrade() -> None:
    op.drop_index("ix_budget_months_user_id", table_name="budget_months")
    op.drop_table("budget_months")
    op.drop_column("transactions", "adds_to_pot")
    op.drop_column("plan_config", "monthly_start")
    op.drop_column("plan_config", "leftover_rule")
    op.drop_constraint(
        "plan_config_savings_account_id_fkey", "plan_config", type_="foreignkey"
    )
    op.drop_column("plan_config", "savings_account_id")
    op.drop_column("plan_config", "monthly_savings_usd")
    op.drop_column("plan_config", "monthly_fixed_costs")
    op.drop_column("plan_config", "monthly_income_usd")
    op.drop_column("plan_config", "pot_amount_usd")
    op.drop_column("plan_config", "pot_source")
    op.drop_column("plan_config", "base_currency")
    op.drop_column("plan_config", "mode")
