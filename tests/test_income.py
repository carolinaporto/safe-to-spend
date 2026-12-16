"""Income screen summary: currency-neutral, in the user's base currency."""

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
    TransactionDirection,
    TransactionKind,
)
from backend.models.fx_rate import FxRate
from backend.models.plan_config import PlanConfig
from backend.models.transaction import Transaction
from backend.services.fx import forget_base_currency
from backend.services.income import income_summary
from backend.services.transfers import TransferInput, create_transfer

TODAY = dt.date.today()


def _accounts(db: Session):
    brl = Account(
        name="Wise BRL",
        kind=AccountKind.checking,
        currency=Currency.BRL,
        opening_balance=Decimal("100000.00"),
        opening_date=dt.date(2026, 1, 1),
    )
    usd = Account(
        name="Chase",
        kind=AccountKind.checking,
        currency=Currency.USD,
        opening_balance=Decimal("0.00"),
        opening_date=dt.date(2026, 1, 1),
    )
    db.add_all([brl, usd])
    db.add(FxRate(date=TODAY, base="BRL", quote="USD", rate=Decimal("0.2"), source="t"))
    db.add(FxRate(date=TODAY, base="USD", quote="BRL", rate=Decimal("5"), source="t"))
    db.flush()
    return brl, usd


def _income(db, account, amount, base_amount, category=None, adds_to_pot=False):
    db.add(
        Transaction(
            date=TODAY,
            account_id=account.id,
            direction=TransactionDirection.in_,
            kind=TransactionKind.income,
            amount=Decimal(amount),
            currency=account.currency.value,
            fx_rate_to_usd=Decimal("1"),
            amount_usd=Decimal(base_amount),
            category_id=category.id if category else None,
            adds_to_pot=adds_to_pot,
        )
    )
    db.flush()


def _base(db, currency):
    db.add(
        PlanConfig(
            academic_year_start=TODAY,
            academic_year_end=TODAY + dt.timedelta(days=100),
            mode=BudgetMode.pot,
            base_currency=currency,
        )
    )
    db.flush()
    forget_base_currency(db)


def test_usd_user_with_brl_funding(db: Session) -> None:
    _base(db, "USD")
    brl, usd = _accounts(db)
    funding = Category(name="Funding", nature=CategoryNature.income)
    db.add(funding)
    db.flush()
    _income(db, brl, "10000.00", "2000.00", funding)
    _income(db, usd, "300.00", "300.00")
    create_transfer(
        db,
        TransferInput(
            date=TODAY,
            from_account_id=brl.id,
            to_account_id=usd.id,
            amount_out=Decimal("5000.00"),
            amount_in=Decimal("965.00"),
            market_rate=Decimal("0.2"),
        ),
    )
    s = income_summary(db, TODAY)
    assert s["base_currency"] == "USD"
    assert s["total_income"] == Decimal("2300.00")
    assert {c["currency"]: c["amount"] for c in s["income_by_currency"]} == {
        "BRL": Decimal("10000.00"),
        "USD": Decimal("300.00"),
    }
    # 100000 + 10000 − 5000 BRL still in BRL, worth 21000 USD today.
    assert s["held"] == [
        {"currency": "BRL", "amount": Decimal("105000.00"), "amount_base": Decimal("21000.00")}
    ]
    (conv,) = s["conversions"]
    assert (conv["from_currency"], conv["to_currency"]) == ("BRL", "USD")
    assert conv["amount_out"] == Decimal("5000.00")
    assert conv["amount_in"] == Decimal("965.00")
    assert conv["fx_cost"] == Decimal("35.00")  # 5000 × 0.2 − 965
    assert s["cumulative_fx_cost"] == Decimal("35.00")
    assert {e["category"] for e in s["entries"]} == {"Funding", None}


def test_brl_user_holding_dollars(db: Session) -> None:
    _base(db, "BRL")
    brl, usd = _accounts(db)
    _income(db, brl, "8000.00", "8000.00")
    _income(db, usd, "100.00", "500.00", adds_to_pot=True)
    s = income_summary(db, TODAY)
    assert s["base_currency"] == "BRL"
    assert s["total_income"] == Decimal("8500.00")
    # The dollars are the foreign money now: 100 USD ≈ 500 BRL.
    assert s["held"] == [
        {"currency": "USD", "amount": Decimal("100.00"), "amount_base": Decimal("500.00")}
    ]
    assert s["conversions"] == []
    assert any(e["adds_to_pot"] for e in s["entries"])


def test_income_endpoint(api_client, auth_headers, db: Session) -> None:
    _accounts(db)
    resp = api_client.get("/api/income/summary", headers=auth_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["base_currency"] == "USD"
    assert body["cumulative_fx_cost"] == "0.00"


@pytest.mark.parametrize("path", ["/api/income/summary"])
def test_income_is_per_user(client, auth_headers, other_headers, path) -> None:
    acct = client.post(
        "/api/accounts",
        json={
            "name": "A",
            "kind": "checking",
            "currency": "BRL",
            "opening_balance": "50.00",
            "opening_date": "2026-01-01",
        },
        headers=auth_headers,
    ).json()
    client.post(
        "/api/transactions",
        json={"account_id": acct["id"], "amount": "10.00", "kind": "income"},
        headers=auth_headers,
    )
    other = client.get(path, headers=other_headers).json()
    assert other["entries"] == [] and other["held"] == []
