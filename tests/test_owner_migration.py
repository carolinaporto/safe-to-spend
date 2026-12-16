"""The owner's existing data after the budget-modes migration (f3c9a7b1d2e4).

The realistic seed set is written, the schema is taken back to the revision
production is on (``a7c3e5f9d2b1``: the new columns and table disappear),
then migrated forward again, so the migration's backfill runs on real-shaped
data that has no mode, currency or pot settings.

After it, the owner must be in the pot mode, in USD, with a pot made of her
account balances, and every dashboard number must equal what the pre-M3
code computes (``tests/legacy_academic_year.py``, a frozen copy).
"""

import datetime as dt

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import inspect, text

from backend.database import engine
from backend.seed import seed
from backend.services.runway import compute_overview
from tests.conftest import owner_session
from tests.legacy_academic_year import legacy_overview

BEFORE_M3 = "a7c3e5f9d2b1"


@pytest.fixture
def migrated_from_production_schema():
    seed()
    cfg = Config("alembic.ini")
    engine.dispose()  # no pooled connection holds the tables during DDL
    try:
        command.downgrade(cfg, BEFORE_M3)
        columns = {c["name"] for c in inspect(engine).get_columns("plan_config")}
        assert "mode" not in columns and "base_currency" not in columns
        assert not inspect(engine).has_table("budget_months")
        with engine.connect() as conn:
            plan_rows = conn.execute(text("SELECT count(*) FROM plan_config")).scalar()
        assert plan_rows == 1
    finally:
        engine.dispose()
        command.upgrade(cfg, "head")
    yield


def test_owner_lands_in_a_usd_pot_with_identical_numbers(
    migrated_from_production_schema,
) -> None:
    db = owner_session()
    try:
        from backend.models.plan_config import PlanConfig

        config = db.query(PlanConfig).one()
        assert config.mode == "pot"
        assert config.base_currency == "USD"
        assert config.pot_source == "balances"
        assert config.pot_amount_usd is None
        assert config.monthly_fixed_costs == []

        today = dt.date.today()
        # Several "todays" in the window: mid-month, first and last day.
        days = {
            today,
            today.replace(day=1),
            (today.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
            - dt.timedelta(days=1),
        }
        for day in sorted(days):
            new = compute_overview(db, day)
            old = legacy_overview(db, day)
            assert new.mode == "pot"
            for field, value in old.items():
                assert getattr(new, field) == value, (day, field)
            # The pot is exactly the net worth, as before.
            assert new.pot_usd == new.net_worth_usd
    finally:
        db.rollback()
        db.close()


def test_owner_overview_over_http_after_migration(
    migrated_from_production_schema, client, auth_headers
) -> None:
    o = client.get("/api/dashboard/overview", headers=auth_headers).json()
    db = owner_session()
    try:
        old = legacy_overview(db, dt.date.today())
    finally:
        db.close()
    assert o["mode"] == "pot"
    assert o["base_currency"] == "USD"
    assert o["daily_allowance_usd"] == format(old["daily_allowance_usd"], "f")
    assert o["monthly_ceiling_usd"] == format(old["monthly_ceiling_usd"], "f")
    plan = client.get("/api/plan", headers=auth_headers).json()
    assert plan["configured"] is True
    # She has transactions: her currency is settled.
    assert plan["base_currency_locked"] is True
