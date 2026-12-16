import datetime as dt
import uuid
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from backend.models.account import Account
from backend.models.category import Category
from backend.models.enums import (
    AccountKind,
    CategoryNature,
    Currency,
    TransactionDirection,
    TransactionKind,
)
from backend.models.plan_config import PlanConfig
from backend.models.transaction import Transaction


@pytest.fixture
def account(db: Session) -> Account:
    a = Account(
        name="Chase",
        institution="Chase",
        kind=AccountKind.checking,
        currency=Currency.USD,
        opening_balance=Decimal("5000.00"),
        opening_date=dt.date(2026, 1, 1),
    )
    db.add(a)
    db.flush()
    return a


@pytest.fixture
def groceries(db: Session) -> Category:
    c = Category(name="Groceries", nature=CategoryNature.essential)
    db.add(c)
    db.flush()
    return c


def _txn(db, account, *, kind, direction, amount, on, category=None, group=None):
    db.add(
        Transaction(
            date=on,
            account_id=account.id,
            direction=direction,
            kind=kind,
            amount=Decimal(amount),
            currency="USD",
            fx_rate_to_usd=Decimal("1"),
            amount_usd=Decimal(amount),
            category_id=category.id if category else None,
            transfer_group_id=group,
        )
    )
    db.flush()


def test_overview_serialises_money_as_strings(
    api_client: TestClient, auth_headers: dict, account: Account
) -> None:
    body = api_client.get(
        "/api/dashboard/overview", headers=auth_headers
    ).json()
    assert isinstance(body["daily_allowance_usd"], str)
    assert body["traffic_light"] in {"green", "warning", "danger"}
    assert isinstance(body["month_progress"]["total_days"], int)


def test_by_category_excludes_transfers_and_adjustments(
    api_client: TestClient,
    auth_headers: dict,
    account: Account,
    groceries: Category,
    db: Session,
) -> None:
    today = dt.date.today()
    _txn(
        db,
        account,
        kind=TransactionKind.expense,
        direction=TransactionDirection.out,
        amount="80.00",
        on=today,
        category=groceries,
    )
    # a transfer leg + an adjustment must not show up in category spending
    _txn(
        db,
        account,
        kind=TransactionKind.transfer,
        direction=TransactionDirection.out,
        amount="500.00",
        on=today,
        category=groceries,
        group=uuid.uuid4(),
    )
    _txn(
        db,
        account,
        kind=TransactionKind.adjustment,
        direction=TransactionDirection.out,
        amount="300.00",
        on=today,
        category=groceries,
    )

    body = api_client.get(
        "/api/dashboard/by-category", headers=auth_headers
    ).json()
    rows = {r["name"]: r["amount_usd"] for r in body["categories"]}
    assert rows == {"Groceries": "80.00"}


def test_by_category_ignores_a_malformed_inbound_expense(
    api_client: TestClient,
    auth_headers: dict,
    account: Account,
    groceries: Category,
    db: Session,
) -> None:
    today = dt.date.today()
    _txn(
        db,
        account,
        kind=TransactionKind.expense,
        direction=TransactionDirection.out,
        amount="20.00",
        on=today,
        category=groceries,
    )
    # a would-be data glitch: expense row pointing the wrong way
    _txn(
        db,
        account,
        kind=TransactionKind.expense,
        direction=TransactionDirection.in_,
        amount="999.00",
        on=today,
        category=groceries,
    )
    body = api_client.get(
        "/api/dashboard/by-category", headers=auth_headers
    ).json()
    assert body["categories"][0]["amount_usd"] == "20.00"


def test_by_category_grouped_by_month(
    api_client: TestClient,
    auth_headers: dict,
    account: Account,
    groceries: Category,
    db: Session,
) -> None:
    _txn(
        db,
        account,
        kind=TransactionKind.expense,
        direction=TransactionDirection.out,
        amount="40.00",
        on=dt.date(2026, 6, 3),
        category=groceries,
    )
    _txn(
        db,
        account,
        kind=TransactionKind.expense,
        direction=TransactionDirection.out,
        amount="55.00",
        on=dt.date(2026, 7, 9),
        category=groceries,
    )
    body = api_client.get(
        "/api/dashboard/by-category?from=2026-06-01&to=2026-07-31&group=month",
        headers=auth_headers,
    ).json()
    months = {m["month"]: m["categories"][0]["amount_usd"] for m in body["months"]}
    assert months == {"2026-06-01": "40.00", "2026-07-01": "55.00"}


def test_month_summary_reports_a_past_month(
    api_client: TestClient,
    auth_headers: dict,
    account: Account,
    groceries: Category,
    db: Session,
) -> None:
    _txn(
        db,
        account,
        kind=TransactionKind.expense,
        direction=TransactionDirection.out,
        amount="40.00",
        on=dt.date(2026, 3, 10),
        category=groceries,
    )
    _txn(
        db,
        account,
        kind=TransactionKind.expense,
        direction=TransactionDirection.out,
        amount="15.00",
        on=dt.date(2026, 3, 20),
        category=groceries,
    )
    body = api_client.get(
        "/api/dashboard/month?month=2026-03", headers=auth_headers
    ).json()
    assert body["month"] == "2026-03"
    assert body["is_current"] is False
    assert body["spent_usd"] == "55.00"
    assert body["scheduled_usd"] == "0.00"  # month fully in the past
    assert body["categories"][0]["name"] == "Groceries"


def test_month_summary_rejects_a_bad_month(
    api_client: TestClient, auth_headers: dict
) -> None:
    assert (
        api_client.get(
            "/api/dashboard/month?month=nope", headers=auth_headers
        ).status_code
        == 422
    )


def test_cashflow_returns_a_row_per_month(
    api_client: TestClient, auth_headers: dict, account: Account
) -> None:
    body = api_client.get(
        "/api/dashboard/cashflow?months=3", headers=auth_headers
    ).json()
    assert len(body["months"]) == 3


def test_cashflow_counts_an_expense_with_no_category(
    api_client: TestClient, auth_headers: dict, db: Session, account: Account
) -> None:
    _txn(
        db,
        account,
        kind=TransactionKind.expense,
        direction=TransactionDirection.out,
        amount="12.50",
        on=dt.date.today(),
    )
    db.commit()
    res = api_client.get("/api/dashboard/cashflow?months=1", headers=auth_headers)
    assert res.status_code == 200
    month = res.json()["months"][-1]
    assert Decimal(month["uncategorized"]) == Decimal("12.50")


def test_projection_flags_a_zero_crossing_when_broke(
    api_client: TestClient, auth_headers: dict, db: Session
) -> None:
    poor = Account(
        name="Tiny",
        institution="x",
        kind=AccountKind.checking,
        currency=Currency.USD,
        opening_balance=Decimal("300.00"),
        opening_date=dt.date(2026, 1, 1),
    )
    groc = Category(name="Groceries", nature=CategoryNature.essential)
    db.add_all([poor, groc])
    db.flush()
    db.add(
        PlanConfig(
            academic_year_start=dt.date(2026, 1, 1),
            academic_year_end=dt.date.today() + dt.timedelta(days=120),
            emergency_reserve_usd=Decimal("0"),
            committed_costs=[],
        )
    )
    for i in range(1, 25):
        _txn(
            db,
            poor,
            kind=TransactionKind.expense,
            direction=TransactionDirection.out,
            amount="30.00",
            on=dt.date.today() - dt.timedelta(days=i),
            category=groc,
        )
    db.flush()

    body = api_client.get(
        "/api/dashboard/projection", headers=auth_headers
    ).json()
    assert body["zero_crossing_date"] is not None
    assert len(body["points"]) >= 2


def test_month_pace_cumulates_to_mtd_spend(
    api_client: TestClient,
    auth_headers: dict,
    account: Account,
    groceries: Category,
    db: Session,
) -> None:
    today = dt.date.today()
    first = today.replace(day=1)
    _txn(db, account, kind=TransactionKind.expense,
         direction=TransactionDirection.out, amount="12.50", on=first,
         category=groceries)
    _txn(db, account, kind=TransactionKind.expense,
         direction=TransactionDirection.out, amount="7.25", on=today,
         category=groceries)
    # A transfer leg never counts as spending.
    _txn(db, account, kind=TransactionKind.transfer,
         direction=TransactionDirection.out, amount="500.00", on=today,
         group=uuid.uuid4())

    body = api_client.get(
        "/api/dashboard/month-pace", headers=auth_headers
    ).json()
    overview = api_client.get(
        "/api/dashboard/overview", headers=auth_headers
    ).json()

    days = body["days"]
    assert days[0]["date"] == first.isoformat()
    assert len(days) == overview["month_progress"]["total_days"]
    by_date = {d["date"]: d for d in days}
    assert by_date[today.isoformat()]["cumulative_usd"] == overview["mtd_spend_usd"]
    assert Decimal(overview["mtd_spend_usd"]) == Decimal("19.75")
    # The plan line ends at the ceiling; future days carry no spend yet.
    assert days[-1]["pace_usd"] == body["monthly_ceiling_usd"]
    future = [d for d in days if d["date"] > today.isoformat()]
    assert all(d["cumulative_usd"] is None for d in future)
