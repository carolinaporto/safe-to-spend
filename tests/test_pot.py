"""The pot budget mode: a pot made of the account balances (the original
academic-year model) and a pot with a stated amount plus explicit
additions."""

import datetime as dt
from decimal import Decimal

import pytest
from sqlalchemy.orm import Session

from backend.models.account import Account
from backend.models.category import Category
from backend.models.enums import (
    AccountKind,
    BudgetMode,
    CategoryNature,
    Currency,
    PotSource,
    TransactionDirection,
    TransactionKind,
)
from backend.models.plan_config import PlanConfig
from backend.models.transaction import Transaction
from backend.services.runway import compute_overview

START = dt.date(2026, 1, 1)
END = dt.date(2026, 7, 1)


@pytest.fixture
def checking(db: Session) -> Account:
    a = Account(
        name="Checking",
        kind=AccountKind.checking,
        currency=Currency.USD,
        opening_balance=Decimal("3000.00"),
        opening_date=dt.date(2025, 12, 1),
    )
    db.add(a)
    db.flush()
    return a


def _pot(db, source=PotSource.amount, amount="10000.00", reserve="1000.00"):
    cfg = PlanConfig(
        mode=BudgetMode.pot,
        pot_source=source,
        pot_amount_usd=Decimal(amount) if amount else None,
        academic_year_start=START,
        academic_year_end=END,
        emergency_reserve_usd=Decimal(reserve),
        committed_costs=[
            {"label": "Flight", "amount_usd": "800.00", "due_date": "2026-05-01"}
        ],
    )
    db.add(cfg)
    db.flush()
    return cfg


def _txn(db, account, kind, amount, on, category=None, adds_to_pot=False):
    db.add(
        Transaction(
            date=on,
            account_id=account.id,
            direction=(
                TransactionDirection.in_
                if kind == TransactionKind.income
                else TransactionDirection.out
            ),
            kind=kind,
            amount=Decimal(amount),
            currency="USD",
            fx_rate_to_usd=Decimal("1"),
            amount_usd=Decimal(amount),
            category_id=category.id if category else None,
            adds_to_pot=adds_to_pot,
        )
    )
    db.flush()


def test_stated_pot_counts_additions_and_spending_from_its_start(
    db: Session, checking
) -> None:
    _pot(db)
    setup = Category(name="Furniture", nature=CategoryNature.setup)
    db.add(setup)
    db.flush()
    _txn(db, checking, TransactionKind.expense, "999.00", dt.date(2025, 12, 31))
    _txn(db, checking, TransactionKind.expense, "800.00", dt.date(2026, 1, 10))
    _txn(db, checking, TransactionKind.expense, "200.00", dt.date(2026, 1, 12), setup)
    _txn(
        db, checking, TransactionKind.income, "500.00", dt.date(2026, 1, 20),
        adds_to_pot=True,
    )
    # Income not added to the pot doesn't grow it.
    _txn(db, checking, TransactionKind.income, "300.00", dt.date(2026, 1, 21))

    today = dt.date(2026, 2, 1)
    o = compute_overview(db, today)
    assert o.mode == "pot"
    assert o.pot_source == "amount"
    assert o.pot_amount_usd == Decimal("10000.00")
    assert o.pot_added_usd == Decimal("500.00")
    # Setup counts: it was spent from the pot.
    assert o.pot_spent_usd == Decimal("1000.00")
    assert o.pot_usd == Decimal("9500.00")
    # − reserve 1000 − flight 800
    assert o.available_usd == Decimal("7700.00")
    # 150 days left / 30.4375 = 4.928… months
    assert o.months_remaining == Decimal("4.93")
    assert o.monthly_ceiling_usd == Decimal("1562.46")
    # The net worth is still reported, but doesn't drive a stated pot.
    assert o.net_worth_usd == Decimal("1801.00")


def test_balances_pot_is_the_net_worth(db: Session, checking) -> None:
    _pot(db, source=PotSource.balances, amount=None, reserve="0")
    _txn(
        db, checking, TransactionKind.income, "500.00", dt.date(2026, 1, 20),
    )
    o = compute_overview(db, dt.date(2026, 2, 1))
    assert o.pot_usd == o.net_worth_usd == Decimal("3500.00")
    assert o.pot_added_usd is None
    assert o.available_usd == Decimal("2700.00")


def test_weekly_allowance(db: Session, checking) -> None:
    _pot(db)
    o = compute_overview(db, dt.date(2026, 2, 1))
    assert o.weekly_rate_usd == (o.monthly_ceiling_usd / Decimal(28) * 7).quantize(
        Decimal("0.01")
    )


def _plan_pot(api_client, headers, source="amount", amount="10000.00"):
    resp = api_client.put(
        "/api/plan",
        json={
            "mode": "pot",
            "pot": {
                "source": source,
                "amount": amount,
                "start_date": dt.date.today().isoformat(),
                "end_date": (dt.date.today() + dt.timedelta(days=200)).isoformat(),
            },
        },
        headers=headers,
    )
    assert resp.status_code == 200, resp.text
    return resp.json()


def _api_account(api_client, headers, **kw):
    body = {
        "name": "Checking",
        "kind": "checking",
        "currency": "USD",
        "opening_balance": "0",
        "opening_date": "2026-01-01",
    } | kw
    resp = api_client.post("/api/accounts", json=body, headers=headers)
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_add_to_pot_through_the_api(api_client, auth_headers) -> None:
    _plan_pot(api_client, auth_headers)
    acct = _api_account(api_client, auth_headers)
    before = api_client.get("/api/dashboard/overview", headers=auth_headers).json()
    resp = api_client.post(
        "/api/plan/pot-additions",
        json={"account_id": acct["id"], "amount": "250.00", "description": "Bonus"},
        headers=auth_headers,
    )
    assert resp.status_code == 201, resp.text
    txn = resp.json()
    assert txn["kind"] == "income"
    assert txn["adds_to_pot"] is True
    after = api_client.get("/api/dashboard/overview", headers=auth_headers).json()
    assert Decimal(after["pot_usd"]) - Decimal(before["pot_usd"]) == Decimal("250.00")
    assert after["pot_added_usd"] == "250.00"


def test_an_existing_income_can_be_added_to_the_pot_later(
    api_client, auth_headers
) -> None:
    _plan_pot(api_client, auth_headers)
    acct = _api_account(api_client, auth_headers)
    txn = api_client.post(
        "/api/transactions",
        json={"account_id": acct["id"], "amount": "75.00", "kind": "income"},
        headers=auth_headers,
    ).json()
    assert txn["adds_to_pot"] is False
    resp = api_client.patch(
        f"/api/transactions/{txn['id']}", json={"adds_to_pot": True}, headers=auth_headers
    )
    assert resp.status_code == 200, resp.text
    o = api_client.get("/api/dashboard/overview", headers=auth_headers).json()
    assert o["pot_added_usd"] == "75.00"


def test_only_income_goes_into_the_pot(api_client, auth_headers) -> None:
    _plan_pot(api_client, auth_headers)
    acct = _api_account(api_client, auth_headers)
    resp = api_client.post(
        "/api/transactions",
        json={"account_id": acct["id"], "amount": "75.00", "adds_to_pot": True},
        headers=auth_headers,
    )
    assert resp.status_code == 422


def test_balances_pot_has_no_explicit_additions(api_client, auth_headers) -> None:
    _plan_pot(api_client, auth_headers, source="balances", amount=None)
    acct = _api_account(api_client, auth_headers)
    resp = api_client.post(
        "/api/plan/pot-additions",
        json={"account_id": acct["id"], "amount": "250.00"},
        headers=auth_headers,
    )
    assert resp.status_code == 409
