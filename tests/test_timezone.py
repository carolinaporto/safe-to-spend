""""Today" follows the person's own time zone, sent by the browser."""

import datetime as dt
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend import clock
from backend.database import engine


def _stored_tz(user_id: int = 1) -> str | None:
    with engine.connect() as conn:
        return conn.execute(
            text("SELECT timezone FROM users WHERE id = :id"), {"id": user_id}
        ).scalar_one()


def test_clock_uses_the_zone_in_the_session(db: Session) -> None:
    assert clock.today(db) == dt.date.today()
    for zone in ("Pacific/Kiritimati", "Pacific/Pago_Pago"):  # UTC+14, UTC-11
        db.info[clock.TZ_KEY] = zone
        assert clock.today(db) == dt.datetime.now(ZoneInfo(zone)).date()
    del db.info[clock.TZ_KEY]


def test_valid_timezone() -> None:
    assert clock.valid_timezone("America/Sao_Paulo") == "America/Sao_Paulo"
    for bad in (None, "", "Mars/Olympus", "../etc/passwd", "x" * 100):
        assert clock.valid_timezone(bad) is None


def test_the_browser_zone_is_remembered(
    client: TestClient, auth_headers: dict
) -> None:
    assert _stored_tz() is None
    h = {**auth_headers, "X-Timezone": "America/Sao_Paulo"}
    assert client.get("/api/dashboard/overview", headers=h).status_code == 200
    assert _stored_tz() == "America/Sao_Paulo"
    # A bogus header leaves it alone.
    h = {**auth_headers, "X-Timezone": "Nowhere/Land"}
    assert client.get("/api/dashboard/overview", headers=h).status_code == 200
    assert _stored_tz() == "America/Sao_Paulo"


def test_the_overview_counts_days_in_the_persons_zone(
    client: TestClient, auth_headers: dict
) -> None:
    """Kiritimati (UTC+14) and Pago Pago (UTC-11) are always on different
    dates, so the month's days left must differ when the date differs."""
    left = {}
    for zone in ("Pacific/Kiritimati", "Pacific/Pago_Pago"):
        h = {**auth_headers, "X-Timezone": zone}
        body = client.get("/api/dashboard/overview", headers=h).json()
        left[zone] = body
    a = dt.datetime.now(ZoneInfo("Pacific/Kiritimati")).date()
    b = dt.datetime.now(ZoneInfo("Pacific/Pago_Pago")).date()
    assert a != b
    assert left["Pacific/Kiritimati"] != left["Pacific/Pago_Pago"]
