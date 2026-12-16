"""users, and a user_id on every ledger table (multi-user phase M1, step 1)

Creates ``users`` and adds a **nullable** ``user_id`` to every owned table,
then files every existing row under the owner. Old code keeps working on this
schema (it ignores the new column), so this step can run on production before
the multi-user code is deployed. Step 2 (``e2b8c4d6f1a3``) makes the column
NOT NULL once the new code is live.

The owner is created from the environment when the database already holds
data (or ``OWNER_EMAIL`` is set):

    OWNER_EMAIL=you@example.com   # the login from now on
    APP_PASSWORD_HASH=...         # optional: defaults to the one in .env;
                                  # the current password keeps working

Revision ID: d7f3a1c2e9b4
Revises: c4e8a1f9b2d3
Create Date: 2026-12-16 12:00:00.000000
"""
import os
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

from backend.config import get_settings

revision: str = "d7f3a1c2e9b4"
down_revision: str | None = "c4e8a1f9b2d3"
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


def _has_data(bind) -> bool:
    return any(
        bind.execute(sa.text(f"SELECT EXISTS (SELECT 1 FROM {t})")).scalar()
        for t in OWNED_TABLES
    )


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column(
            "is_admin", sa.Boolean(), server_default="false", nullable=False
        ),
        sa.Column(
            "token_version", sa.Integer(), server_default="1", nullable=False
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("email"),
    )

    for table in OWNED_TABLES:
        op.add_column(table, sa.Column("user_id", sa.Integer(), nullable=True))
        op.create_foreign_key(
            f"{table}_user_id_fkey",
            table,
            "users",
            ["user_id"],
            ["id"],
            ondelete="CASCADE",
        )
        op.create_index(f"ix_{table}_user_id", table, ["user_id"])

    bind = op.get_bind()
    email = os.environ.get("OWNER_EMAIL", "").strip().lower()
    # The current single password keeps working: from the environment, or
    # the .env file the app itself reads.
    password_hash = (
        os.environ.get("APP_PASSWORD_HASH", "").strip()
        or get_settings().app_password_hash.strip()
    )
    if _has_data(bind) or email:
        if not email or not password_hash:
            raise RuntimeError(
                "This database has data to file under its owner. Re-run with "
                "OWNER_EMAIL (the new login) and APP_PASSWORD_HASH (the "
                "current password hash) set."
            )
        owner_id = bind.execute(
            sa.text(
                "INSERT INTO users (email, name, password_hash, is_admin) "
                "VALUES (:email, '', :hash, true) RETURNING id"
            ),
            {"email": email, "hash": password_hash},
        ).scalar_one()
        for table in OWNED_TABLES:
            bind.execute(
                sa.text(f"UPDATE {table} SET user_id = :uid"), {"uid": owner_id}
            )

    # plan_config was a single row pinned to id 1, inserted explicitly, so
    # its sequence never advanced: move it past the existing row before new
    # users start inserting their own.
    bind.execute(
        sa.text(
            "SELECT setval(pg_get_serial_sequence('plan_config', 'id'), "
            "COALESCE((SELECT MAX(id) FROM plan_config), 0) + 1, false)"
        )
    )
    op.create_unique_constraint(
        "uq_plan_config_user", "plan_config", ["user_id"]
    )

    # Budgets are unique per month (and category) per user now.
    op.drop_index("uq_budgets_month_global", table_name="budgets")
    op.drop_index("uq_budgets_month_category", table_name="budgets")
    op.create_index(
        "uq_budgets_month_global",
        "budgets",
        ["user_id", "month"],
        unique=True,
        postgresql_where=sa.text("category_id IS NULL"),
    )
    op.create_index(
        "uq_budgets_month_category",
        "budgets",
        ["user_id", "month", "category_id"],
        unique=True,
        postgresql_where=sa.text("category_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_budgets_month_category", table_name="budgets")
    op.drop_index("uq_budgets_month_global", table_name="budgets")
    op.create_index(
        "uq_budgets_month_global",
        "budgets",
        ["month"],
        unique=True,
        postgresql_where=sa.text("category_id IS NULL"),
    )
    op.create_index(
        "uq_budgets_month_category",
        "budgets",
        ["month", "category_id"],
        unique=True,
        postgresql_where=sa.text("category_id IS NOT NULL"),
    )
    op.drop_constraint("uq_plan_config_user", "plan_config", type_="unique")
    for table in OWNED_TABLES:
        op.drop_index(f"ix_{table}_user_id", table_name=table)
        op.drop_constraint(f"{table}_user_id_fkey", table, type_="foreignkey")
        op.drop_column(table, "user_id")
    op.drop_table("users")
