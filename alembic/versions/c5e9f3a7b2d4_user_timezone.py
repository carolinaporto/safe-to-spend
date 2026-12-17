"""users.timezone: the browser's IANA zone, for "today" per person

Additive only (one nullable column), so the code already in production keeps
working when this runs before the deploy.

Revision ID: c5e9f3a7b2d4
Revises: b4d8e2f6a1c3
Create Date: 2026-12-17 18:00:00.000000

"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = 'c5e9f3a7b2d4'
down_revision: str | None = 'b4d8e2f6a1c3'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('users', sa.Column('timezone', sa.String(length=64), nullable=True))


def downgrade() -> None:
    op.drop_column('users', 'timezone')
