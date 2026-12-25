"""Wise connection: a sealed read-only token, and its activity feed imported
through the usual preview -> commit flow. Wise itself is faked."""

import datetime as dt
from decimal import Decimal

import httpx
import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.config import get_settings
from backend.integrations import wise
from backend.models.account import Account
from backend.models.bank_connection import BankConnection
from backend.models.enums import (
    AccountKind,
    Currency,
    TransactionDirection,
    TransactionKind,
    TransactionSource,
)
from backend.models.transaction import Transaction

TOKEN = "11111111-2222-3333-4444-555555555555"


def _act(i, kind, amount, title, created, status="COMPLETED", desc=""):
    return {
        "id": f"A{i}",
        "type": kind,
        "status": status,
        "title": f"<strong>{title}</strong>",
        "description": desc,
        "primaryAmount": amount,
        "secondaryAmount": "",
        "createdOn": created,
        "resource": {"type": "X", "id": str(i)},
    }


ACTIVITIES = [
    _act(1, "CARD_PAYMENT", "42.17 USD", "Trader Joe&#39;s", "2026-12-10T15:00:00.000Z"),
    _act(2, "CARD_PAYMENT", "6.50 USD", "Blue Bottle", "2026-12-11T02:30:00.000Z"),
    _act(3, "TRANSFER", "<positive>+ 1,500.00 USD</positive>", "Acme Inc",
         "2026-12-12T12:00:00.000Z"),
    _act(4, "CARD_CHECK", "0 USD", "Shop", "2026-12-12T13:00:00.000Z",
         status="CANCELLED", desc="Card checked"),
    _act(5, "CARD_PAYMENT", "9.00 USD", "Pending Cafe", "2026-12-13T12:00:00.000Z",
         desc="Pending"),
    _act(6, "CARD_PAYMENT", "120.00 BRL", "Padaria", "2026-12-13T13:00:00.000Z"),
    _act(7, "INTERBALANCE", "300 USD", "To BRL balance", "2026-12-14T12:00:00.000Z",
         desc="Moved"),
    _act(8, "TRANSFER", "50.00 USD", "Old", "2026-12-15T12:00:00.000Z",
         status="CANCELLED"),
    _act(9, "BALANCE_CASHBACK", "<positive>+ 1.25 USD</positive>", "Cashback",
         "2026-12-16T12:00:00.000Z"),
]


class FakeWise:
    def __init__(self, activities=ACTIVITIES, page_size=4, status=200):
        self.activities = activities
        self.page_size = page_size
        self.status = status
        self.calls: list[httpx.Request] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.calls.append(request)
        if request.headers.get("Authorization") != f"Bearer {TOKEN}":
            return httpx.Response(401, json={"error": "invalid_token"})
        if self.status != 200:
            return httpx.Response(self.status)
        if request.url.path == "/v2/profiles":
            return httpx.Response(
                200, json=[{"id": 9, "type": "BUSINESS"}, {"id": 7, "type": "PERSONAL"}]
            )
        if request.url.path == "/v1/profiles/7/activities":
            start = int(request.url.params.get("nextCursor") or 0)
            chunk = self.activities[start : start + self.page_size]
            more = start + self.page_size < len(self.activities)
            return httpx.Response(
                200,
                json={
                    "activities": chunk,
                    "cursor": str(start + self.page_size) if more else None,
                },
            )
        return httpx.Response(404)


@pytest.fixture
def fake(monkeypatch: pytest.MonkeyPatch) -> FakeWise:
    fw = FakeWise()

    def client(token: str) -> httpx.Client:
        return httpx.Client(
            base_url="https://wise.test",
            headers={"Authorization": f"Bearer {token}"},
            transport=httpx.MockTransport(fw.handler),
        )

    monkeypatch.setattr(wise, "_client", client)
    return fw


@pytest.fixture
def sealed(monkeypatch: pytest.MonkeyPatch):
    get_settings.cache_clear()
    monkeypatch.setenv("BANK_TOKEN_KEY", Fernet.generate_key().decode())
    yield
    get_settings.cache_clear()


@pytest.fixture
def usd(db: Session) -> Account:
    a = Account(
        name="Wise USD", institution="Wise", kind=AccountKind.checking,
        currency=Currency.USD, opening_balance=Decimal("0.00"),
        opening_date=dt.date(2026, 1, 1),
    )
    db.add(a)
    db.flush()
    return a


def _connect(api_client: TestClient, auth_headers) -> None:
    r = api_client.put(
        "/api/connections/wise", json={"token": TOKEN}, headers=auth_headers
    )
    assert r.status_code == 200, r.text


# ----------------------------------------------------------- amounts

@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("12.50 USD", (Decimal("12.50"), "USD", False)),
        ("9 USD", (Decimal("9"), "USD", False)),
        ("<positive>+ 1,234.56 USD</positive>", (Decimal("1234.56"), "USD", True)),
        ("<negative>- 3.10 BRL</negative>", (Decimal("3.10"), "BRL", False)),
        ("1,000,000.01 EUR", (Decimal("1000000.01"), "EUR", False)),
    ],
)
def test_parse_amount(raw, expected):
    assert wise.parse_amount(raw) == expected


@pytest.mark.parametrize("raw", ["", "12,50 USD", "USD 12.50", "1.234,56 BRL", "abc"])
def test_parse_amount_refuses_what_it_cannot_read(raw):
    with pytest.raises(wise.UnreadableAmount):
        wise.parse_amount(raw)


def test_to_rows_keeps_money_in_the_account_currency():
    result = wise.to_rows(ACTIVITIES, "USD", "America/New_York")
    assert [(r.merchant_raw, str(r.amount), r.direction) for r in result.rows] == [
        ("Trader Joe's", "42.17", TransactionDirection.out),
        ("Blue Bottle", "6.50", TransactionDirection.out),
        ("Acme Inc", "1500.00", TransactionDirection.in_),
        ("Cashback", "1.25", TransactionDirection.in_),
    ]
    # 02:30 UTC on the 11th is still the 10th in New York.
    assert result.rows[1].date == dt.date(2026, 12, 10)
    assert result.rows[0].external_id == "wise:A1"
    assert result.skipped == {
        "pending": 1, "other_currency": 1, "conversion": 1, "cancelled": 1
    }


# ------------------------------------------------------- connections

def test_connections_off_without_a_key(api_client, auth_headers, monkeypatch):
    get_settings.cache_clear()
    monkeypatch.setenv("BANK_TOKEN_KEY", "")
    try:
        r = api_client.get("/api/connections", headers=auth_headers)
        assert r.json() == {"available": False, "connections": []}
        r = api_client.put(
            "/api/connections/wise", json={"token": TOKEN}, headers=auth_headers
        )
        assert r.status_code == 503
    finally:
        get_settings.cache_clear()


def test_connect_stores_the_token_sealed(api_client, auth_headers, db, fake, sealed):
    _connect(api_client, auth_headers)
    row = db.scalar(select(BankConnection))
    assert row.token_hint == TOKEN[-4:]
    assert TOKEN not in row.token_sealed
    body = api_client.get("/api/connections", headers=auth_headers).json()
    assert body["available"] is True
    assert body["connections"][0]["provider"] == "wise"
    assert "token_sealed" not in body["connections"][0]
    assert TOKEN not in str(body)


def test_connect_refuses_a_bad_token(api_client, auth_headers, db, fake, sealed):
    r = api_client.put(
        "/api/connections/wise", json={"token": "nope-nope-nope"}, headers=auth_headers
    )
    assert r.status_code == 422
    assert db.scalar(select(BankConnection)) is None


def test_wise_down_is_a_502(api_client, auth_headers, fake, sealed):
    fake.status = 500
    r = api_client.put(
        "/api/connections/wise", json={"token": TOKEN}, headers=auth_headers
    )
    assert r.status_code == 502


def test_disconnect(api_client, auth_headers, db, fake, sealed):
    _connect(api_client, auth_headers)
    r = api_client.delete("/api/connections/wise", headers=auth_headers)
    assert r.status_code == 204
    assert db.scalar(select(BankConnection)) is None


def test_another_user_cannot_see_or_use_the_connection(
    client, auth_headers, other_headers, fake, sealed
):
    assert client.put(
        "/api/connections/wise", json={"token": TOKEN}, headers=auth_headers
    ).status_code == 200
    body = client.get("/api/connections", headers=other_headers).json()
    assert body["connections"] == []


# ------------------------------------------------------------ import

def _preview(api_client, auth_headers, account, since="2026-12-01"):
    r = api_client.post(
        "/api/imports/wise/preview",
        json={"account_id": account.id, "since": since},
        headers=auth_headers,
    )
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture
def frozen_today(monkeypatch):
    from backend import clock

    monkeypatch.setattr(clock, "today", lambda db=None: dt.date(2026, 12, 20))


def test_preview_then_commit(
    api_client, auth_headers, db, usd, fake, sealed, frozen_today
):
    _connect(api_client, auth_headers)
    body = _preview(api_client, auth_headers, usd)
    assert body["summary"]["total"] == 4
    assert body["skipped"]["conversion"] == 1
    assert body["since"] == "2026-12-01"
    # Paged through the whole feed (9 activities, 4 per page).
    pages = [c for c in fake.calls if c.url.path.endswith("/activities")]
    assert len(pages) == 3

    skip = next(r["key"] for r in body["rows"] if r["merchant_raw"] == "Blue Bottle")
    r = api_client.post(
        "/api/imports/wise/commit",
        json={
            "account_id": usd.id,
            "since": body["since"],
            "until": body["until"],
            "skip": [skip],
        },
        headers=auth_headers,
    )
    assert r.status_code == 200, r.text
    assert r.json()["imported_count"] == 3
    txns = db.scalars(select(Transaction).order_by(Transaction.date)).all()
    assert {t.source for t in txns} == {TransactionSource.api}
    assert [t.kind for t in txns] == [
        TransactionKind.expense, TransactionKind.income, TransactionKind.income
    ]
    assert db.scalar(select(BankConnection)).last_synced_at is not None

    # Running it again brings nothing new.
    again = _preview(api_client, auth_headers, usd)
    statuses = {r["merchant_raw"]: r["status"] for r in again["rows"]}
    assert statuses["Trader Joe's"] == "duplicate"
    assert statuses["Blue Bottle"] != "duplicate"  # skipped, not imported


def test_commit_reads_only_the_previewed_window(
    api_client, auth_headers, db, usd, fake, sealed, frozen_today
):
    _connect(api_client, auth_headers)
    body = _preview(api_client, auth_headers, usd)
    # A purchase that happens after the preview must wait for the next one.
    fake.activities = [
        *ACTIVITIES,
        _act(99, "CARD_PAYMENT", "77.00 USD", "Late", "2099-01-01T00:00:00.000Z"),
    ]
    r = api_client.post(
        "/api/imports/wise/commit",
        json={"account_id": usd.id, "since": body["since"], "until": body["until"]},
        headers=auth_headers,
    )
    assert r.json()["imported_count"] == 4
    assert db.scalar(select(Transaction).where(Transaction.merchant_raw == "Late")) is None


def test_a_hand_typed_purchase_is_not_imported_twice(
    api_client, auth_headers, db, usd, fake, sealed, frozen_today
):
    db.add(
        Transaction(
            date=dt.date(2026, 12, 11), account_id=usd.id,
            direction=TransactionDirection.out, kind=TransactionKind.expense,
            amount=Decimal("42.17"), currency="USD", fx_rate_to_usd=Decimal("1"),
            amount_usd=Decimal("42.17"), merchant_raw="mercado",
            source=TransactionSource.manual,
        )
    )
    db.flush()
    _connect(api_client, auth_headers)
    body = _preview(api_client, auth_headers, usd)
    statuses = {r["merchant_raw"]: r["status"] for r in body["rows"]}
    assert statuses["Trader Joe's"] == "duplicate"
    assert statuses["Acme Inc"] != "duplicate"


def test_default_since_overlaps_the_last_import_by_a_week(
    api_client, auth_headers, db, usd, fake, sealed, frozen_today
):
    db.add(
        Transaction(
            date=dt.date(2026, 12, 9), account_id=usd.id,
            direction=TransactionDirection.out, kind=TransactionKind.expense,
            amount=Decimal("1.00"), currency="USD", fx_rate_to_usd=Decimal("1"),
            amount_usd=Decimal("1.00"), merchant_raw="x",
            source=TransactionSource.csv,
        )
    )
    db.flush()
    _connect(api_client, auth_headers)
    r = api_client.post(
        "/api/imports/wise/preview", json={"account_id": usd.id}, headers=auth_headers
    )
    assert r.json()["since"] == "2026-12-02"


def test_preview_without_a_connection_is_404(
    api_client, auth_headers, usd, sealed, frozen_today
):
    r = api_client.post(
        "/api/imports/wise/preview", json={"account_id": usd.id}, headers=auth_headers
    )
    assert r.status_code == 404


def test_a_token_wise_revoked_is_a_422(
    api_client, auth_headers, usd, fake, sealed, frozen_today
):
    _connect(api_client, auth_headers)
    fake.status = 401
    r = api_client.post(
        "/api/imports/wise/preview",
        json={"account_id": usd.id, "since": "2026-12-01"},
        headers=auth_headers,
    )
    assert r.status_code == 422 and "refused" in r.json()["detail"]


def test_since_too_far_back_is_refused(
    api_client, auth_headers, usd, fake, sealed, frozen_today
):
    _connect(api_client, auth_headers)
    r = api_client.post(
        "/api/imports/wise/preview",
        json={"account_id": usd.id, "since": "2020-01-01"},
        headers=auth_headers,
    )
    assert r.status_code == 422


def test_connect_is_blocked_in_demo(api_client, auth_headers, fake, sealed, demo_mode):
    r = api_client.put(
        "/api/connections/wise", json={"token": TOKEN}, headers=auth_headers
    )
    assert r.status_code == 403


# ------------------------------------------------------ daily auto-fetch

CRON = {"X-Cron-Secret": "test-cron-secret"}


def _first_fetch(api_client, auth_headers, account):
    body = _preview(api_client, auth_headers, account)
    r = api_client.post(
        "/api/imports/wise/commit",
        json={"account_id": account.id, "since": body["since"], "until": body["until"]},
        headers=auth_headers,
    )
    assert r.status_code == 200, r.text


def test_cron_needs_the_secret(api_client):
    assert api_client.get("/api/cron/sync-wise").status_code == 401


def test_cron_fetches_new_activity_for_accounts_fetched_before(
    api_client, auth_headers, db, usd, fake, sealed, frozen_today
):
    other = Account(
        name="Chase", institution="Chase", kind=AccountKind.checking,
        currency=Currency.USD, opening_balance=Decimal("0.00"),
        opening_date=dt.date(2026, 1, 1),
    )
    db.add(other)
    db.flush()
    _connect(api_client, auth_headers)
    _first_fetch(api_client, auth_headers, usd)
    body = api_client.get("/api/connections", headers=auth_headers).json()
    assert body["connections"][0]["auto_accounts"] == ["Wise USD"]

    fake.activities = [
        *ACTIVITIES,
        _act(50, "CARD_PAYMENT", "11.00 USD", "Night Market", "2026-12-17T12:00:00.000Z"),
    ]
    r = api_client.get("/api/cron/sync-wise", headers=CRON)
    assert r.status_code == 200, r.text
    assert r.json() == {"users": 1, "accounts": 1, "imported": 1, "failed": 0}
    row = db.scalar(select(Transaction).where(Transaction.merchant_raw == "Night Market"))
    assert row.account_id == usd.id
    assert row.source == TransactionSource.api
    assert row.needs_review  # no rule or history for it yet
    # The Chase account was never fetched from Wise, so it stays untouched.
    assert db.scalar(
        select(Transaction).where(Transaction.account_id == other.id)
    ) is None

    # Nothing new: a second run imports nothing and makes no empty batch.
    again = api_client.post("/api/cron/sync-wise", headers=CRON).json()
    assert again["imported"] == 0


def test_cron_skips_users_without_a_fetched_account(
    api_client, auth_headers, usd, fake, sealed, frozen_today
):
    _connect(api_client, auth_headers)
    r = api_client.get("/api/cron/sync-wise", headers=CRON).json()
    assert r == {"users": 1, "accounts": 0, "imported": 0, "failed": 0}
    assert not any(c.url.path.endswith("/activities") for c in fake.calls)


def test_cron_survives_a_revoked_token(
    api_client, auth_headers, usd, fake, sealed, frozen_today
):
    _connect(api_client, auth_headers)
    _first_fetch(api_client, auth_headers, usd)
    fake.status = 401
    r = api_client.get("/api/cron/sync-wise", headers=CRON)
    assert r.status_code == 200
    assert r.json()["failed"] == 1


def test_cron_is_a_no_op_without_a_key(api_client, monkeypatch):
    get_settings.cache_clear()
    monkeypatch.setenv("BANK_TOKEN_KEY", "")
    try:
        r = api_client.get("/api/cron/sync-wise", headers=CRON)
        assert r.json() == {"users": 0, "accounts": 0, "imported": 0, "failed": 0}
    finally:
        get_settings.cache_clear()


def test_vercel_cron_get_reaches_the_backup_job(api_client):
    # Vercel Cron calls with GET; these routes used to accept POST only.
    assert api_client.get("/api/cron/backup", headers=CRON).status_code == 200
