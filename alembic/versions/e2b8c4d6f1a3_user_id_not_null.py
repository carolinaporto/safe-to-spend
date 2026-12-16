"""user_id NOT NULL on every ledger table (multi-user phase M1, step 2)

Run after the multi-user code is deployed. Rows the old code inserted
between step 1 and the deploy have no owner yet: they go to the first admin
(the owner) before the column becomes mandatory.

Revision ID: e2b8c4d6f1a3
Revises: d7f3a1c2e9b4
Create Date: 2026-12-16 12:05:00.000000
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e2b8c4d6f1a3"
down_revision: str | None = "d7f3a1c2e9b4"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OWNED_TABLES = (
    "accounts",
    "budgets",
    "categories",
    "expense_shares",
    "import_batches",
    "merchant_rules",
    "people",
    "plan_config",
    "recurring_rules",
    "transactions",
    "transfers",
)


def upgrade() -> None:
    bind = op.get_bind()
    owner_id = bind.execute(
        sa.text(
            "SELECT id FROM users WHERE is_admin ORDER BY id LIMIT 1"
        )
    ).scalar()
    for table in OWNED_TABLES:
        orphans = bind.execute(
            sa.text(f"SELECT EXISTS (SELECT 1 FROM {table} WHERE user_id IS NULL)")
        ).scalar()
        if orphans:
            if owner_id is None:
                raise RuntimeError(f"{table} has rows but there is no admin user")
            bind.execute(
                sa.text(f"UPDATE {table} SET user_id = :uid WHERE user_id IS NULL"),
                {"uid": owner_id},
            )
        op.alter_column(table, "user_id", existing_type=sa.Integer(), nullable=False)


def downgrade() -> None:
    for table in OWNED_TABLES:
        op.alter_column(table, "user_id", existing_type=sa.Integer(), nullable=True)
