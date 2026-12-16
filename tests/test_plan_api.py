"""/api/plan: onboarding state, configuring each mode, validation, the base
currency lock, switching modes, the monthly endpoints, and per-user
isolation of every new endpoint and table."""

import datetime as dt

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from backend.models.budget_month import BudgetMonth
from backend.models.plan_config import PlanConfig
from backend.tenancy import scope_to_user
from tests.conftest import OWNER_ID

TODAY = dt.date.today()


def _ok(resp, code: int = 200):
    assert resp.status_code == code, resp.text
    return resp.json()


def _account(client, headers, **kw):
    body = {
        "name": "Checking",
        "kind": "checking",
        "currency": "USD",
        "opening_balance": "1000.00",
        "opening_date": "2026-01-01",
    } | kw
    return _ok(client.post("/api/accounts", json=body, headers=headers), 201)


MONTHLY = {
    "base_currency": "BRL",
    "mode": "monthly",
    "monthly": {
        "income": "8000.00",
        "fixed_costs": [
            {"label": "Aluguel", "amount": "2500.00"},
            {"label": "Internet", "amount": "120.00"},
        ],
        "savings_amount": "1000.00",
        "new_savings_account": {"name": "Tesouro Direto", "institution": "Nubank"},
        "leftover_rule": "sweep",
    },
}


def test_a_new_user_has_no_plan_yet(client: TestClient, other_headers) -> None:
    plan = _ok(client.get("/api/plan", headers=other_headers))
    assert plan["configured"] is False
    assert plan["mode"] is None
    assert plan["base_currency"] == "USD"
    assert plan["base_currency_locked"] is False


def test_onboarding_into_the_monthly_mode(client: TestClient, other_headers) -> None:
    plan = _ok(client.put("/api/plan", json=MONTHLY, headers=other_headers))
    assert plan["configured"] is True
    assert plan["mode"] == "monthly"
    assert plan["base_currency"] == "BRL"
    m = plan["monthly"]
    assert m["income"] == "8000.00"
    assert [c["amount"] for c in m["fixed_costs"]] == ["2500.00", "120.00"]
    assert m["leftover_rule"] == "sweep"
    assert m["start_month"] == TODAY.replace(day=1).isoformat()

    accounts = _ok(client.get("/api/accounts", headers=other_headers))
    (savings,) = accounts
    assert savings["id"] == m["savings_account_id"]
    assert (savings["kind"], savings["currency"]) == ("investment", "BRL")

    cats = _ok(client.get("/api/categories", headers=other_headers))
    natures = {c["name"]: c["nature"] for c in cats}
    # Portuguese by default: the app opens in pt-BR.
    assert natures["Aluguel"] == "fixed"
    assert natures["Mercado"] == "essential"

    month = _ok(client.get("/api/plan/month", headers=other_headers))
    assert month["base_currency"] == "BRL"
    assert month["current"]["base_spendable"] == "4380.00"
    assert month["current"]["spendable"] == "4380.00"
    assert month["current"]["savings_recorded"] is False
    assert month["total_saved"] == "0.00"

    o = _ok(client.get("/api/dashboard/overview", headers=other_headers))
    assert (o["mode"], o["base_currency"]) == ("monthly", "BRL")
    assert o["monthly_ceiling_usd"] == "4380.00"


def test_onboarding_into_a_pot(client: TestClient, other_headers) -> None:
    end = (TODAY + dt.timedelta(days=120)).isoformat()
    plan = _ok(
        client.put(
            "/api/plan",
            json={
                "base_currency": "USD",
                "mode": "pot",
                "pot": {
                    "source": "amount",
                    "amount": "6000.00",
                    "start_date": TODAY.isoformat(),
                    "end_date": end,
                    "committed_costs": [
                        {"label": "Rent", "amount": "1200.00", "due_date": end}
                    ],
                },
            },
            headers=other_headers,
        )
    )
    assert plan["mode"] == "pot"
    assert plan["pot"]["amount"] == "6000.00"
    assert plan["pot"]["committed_costs"][0]["amount"] == "1200.00"
    o = _ok(client.get("/api/dashboard/overview", headers=other_headers))
    assert o["pot_usd"] == "6000.00"
    assert o["available_usd"] == "4800.00"
    # The old settings endpoint reads the same row.
    legacy = _ok(client.get("/api/plan-config", headers=other_headers))
    assert legacy["committed_costs"][0]["amount_usd"] == "1200.00"


@pytest.mark.parametrize(
    "body",
    [
        {"mode": "monthly", "monthly": {"savings_amount": "0"}},  # no income
        {"mode": "monthly", "monthly": {"income": "100", "savings_amount": "10"}},
        {
            "mode": "pot",
            "pot": {"start_date": "2026-05-01", "end_date": "2026-05-01"},
        },
        {
            "mode": "pot",
            "pot": {"source": "amount", "start_date": "2026-01-01", "end_date": "2026-06-01"},
        },
        {"mode": "monthly", "monthly": {"income": "-1"}},
        {"base_currency": "EUR"},
    ],
)
def test_invalid_plans_are_refused(client: TestClient, other_headers, body) -> None:
    assert client.put("/api/plan", json=body, headers=other_headers).status_code == 422
    assert _ok(client.get("/api/plan", headers=other_headers))["configured"] is False


def test_savings_cannot_go_to_a_card(client: TestClient, other_headers) -> None:
    card = _account(client, other_headers, name="Card", kind="credit_card", opening_balance="0")
    body = {
        "mode": "monthly",
        "monthly": {"income": "100", "savings_amount": "10", "savings_account_id": card["id"]},
    }
    assert client.put("/api/plan", json=body, headers=other_headers).status_code == 422


def test_base_currency_locks_once_there_are_transactions(
    client: TestClient, other_headers
) -> None:
    _ok(client.put("/api/plan", json=MONTHLY, headers=other_headers))
    # Free to change during setup.
    plan = _ok(client.put("/api/plan", json={"base_currency": "USD"}, headers=other_headers))
    assert plan["base_currency"] == "USD"
    acct = _account(client, other_headers)
    _ok(
        client.post(
            "/api/transactions",
            json={"account_id": acct["id"], "amount": "5.00"},
            headers=other_headers,
        ),
        201,
    )
    plan = _ok(client.get("/api/plan", headers=other_headers))
    assert plan["base_currency_locked"] is True
    assert "can't change" in plan["base_currency_lock_reason"]
    resp = client.put("/api/plan", json={"base_currency": "BRL"}, headers=other_headers)
    assert resp.status_code == 409
    # Sending the same currency is fine.
    _ok(client.put("/api/plan", json={"base_currency": "USD"}, headers=other_headers))


def test_switching_modes_keeps_each_modes_numbers(
    client: TestClient, other_headers
) -> None:
    _ok(client.put("/api/plan", json=MONTHLY, headers=other_headers))
    end = (TODAY + dt.timedelta(days=90)).isoformat()
    plan = _ok(
        client.put(
            "/api/plan",
            json={"mode": "pot", "pot": {"source": "amount", "amount": "500", "end_date": end}},
            headers=other_headers,
        )
    )
    assert plan["mode"] == "pot"
    assert plan["monthly"]["income"] == "8000.00"
    assert client.get("/api/plan/month", headers=other_headers).status_code == 409
    plan = _ok(client.put("/api/plan", json={"mode": "monthly"}, headers=other_headers))
    assert plan["mode"] == "monthly"
    assert plan["pot"]["amount"] == "500.00"


def test_record_savings_and_sweep_endpoints(client: TestClient, other_headers) -> None:
    _ok(client.put("/api/plan", json=MONTHLY, headers=other_headers))
    acct = _account(client, other_headers, currency="BRL", opening_balance="9000.00")
    moved = _ok(
        client.post(
            "/api/plan/savings", json={"from_account_id": acct["id"]}, headers=other_headers
        ),
        201,
    )
    assert moved["amount_out"] == "1000.00"
    again = client.post(
        "/api/plan/savings", json={"from_account_id": acct["id"]}, headers=other_headers
    )
    assert again.status_code == 409
    month = _ok(client.get("/api/plan/month", headers=other_headers))
    assert month["current"]["savings_recorded"] is True
    assert month["total_saved"] == "1000.00"
    # This month isn't over: nothing to sweep yet.
    resp = client.post(
        "/api/plan/sweep",
        json={"from_account_id": acct["id"], "month": TODAY.isoformat()},
        headers=other_headers,
    )
    assert resp.status_code == 422


# ---------------------------------------------------------------- isolation

@pytest.fixture
def owner_monthly(client: TestClient, auth_headers) -> dict:
    plan = _ok(client.put("/api/plan", json=MONTHLY, headers=auth_headers))
    acct = _account(client, auth_headers, name="Owner checking", currency="BRL")
    _ok(
        client.post(
            "/api/plan/savings", json={"from_account_id": acct["id"]}, headers=auth_headers
        ),
        201,
    )
    return {"plan": plan, "account": acct, "savings_account_id": plan["monthly"]["savings_account_id"]}


def test_another_user_never_sees_or_uses_the_owners_plan(
    client: TestClient, auth_headers, other_headers, owner_monthly
) -> None:
    # Her own (empty) plan, not the owner's.
    plan = _ok(client.get("/api/plan", headers=other_headers))
    assert plan["configured"] is False
    assert plan["monthly"]["savings_account_id"] is None
    assert client.get("/api/plan/month", headers=other_headers).status_code == 409

    # Pointing her savings at the owner's account: unknown to her.
    body = {
        "mode": "monthly",
        "monthly": {
            "income": "100",
            "savings_amount": "10",
            "savings_account_id": owner_monthly["savings_account_id"],
        },
    }
    assert client.put("/api/plan", json=body, headers=other_headers).status_code == 422

    # Her own monthly plan, then try to move money out of the owner's account.
    _ok(client.put("/api/plan", json=MONTHLY, headers=other_headers))
    for path in ("/api/plan/savings", "/api/plan/sweep"):
        resp = client.post(
            path,
            json={
                "from_account_id": owner_monthly["account"]["id"],
                "month": "2026-01-01",
            },
            headers=other_headers,
        )
        assert resp.status_code == 422, (path, resp.text)

    mine = _ok(client.get("/api/plan/month", headers=other_headers))
    assert mine["total_saved"] == "0.00"
    assert mine["current"]["savings_recorded"] is False
    assert owner_monthly["savings_account_id"] not in mine["savings_account_ids"]

    # Nothing of the owner's moved.
    owner_month = _ok(client.get("/api/plan/month", headers=auth_headers))
    assert owner_month["total_saved"] == "1000.00"
    owner_plan = _ok(client.get("/api/plan", headers=auth_headers))
    assert owner_plan["monthly"] == owner_monthly["plan"]["monthly"]


def test_pot_additions_cannot_target_another_users_account(
    client: TestClient, auth_headers, other_headers
) -> None:
    owner_acct = _account(client, auth_headers)
    end = (TODAY + dt.timedelta(days=90)).isoformat()
    _ok(
        client.put(
            "/api/plan",
            json={"mode": "pot", "pot": {"source": "amount", "amount": "500", "end_date": end}},
            headers=other_headers,
        )
    )
    resp = client.post(
        "/api/plan/pot-additions",
        json={"account_id": owner_acct["id"], "amount": "10.00"},
        headers=other_headers,
    )
    assert resp.status_code == 422


def test_budget_months_and_plans_are_scoped_per_user(
    client: TestClient, auth_headers, other_headers, other_user_id, owner_monthly
) -> None:
    _ok(client.put("/api/plan", json=MONTHLY, headers=other_headers))
    _ok(client.get("/api/plan/month", headers=other_headers))
    from backend.database import SessionLocal

    with SessionLocal() as s:
        scope_to_user(s, OWNER_ID)
        owner_rows = s.execute(select(BudgetMonth)).scalars().all()
        assert {r.user_id for r in owner_rows} == {OWNER_ID}
        assert {p.user_id for p in s.execute(select(PlanConfig)).scalars()} == {OWNER_ID}
        scope_to_user(s, other_user_id)
        other_rows = s.execute(select(BudgetMonth)).scalars().all()
        assert other_rows and {r.user_id for r in other_rows} == {other_user_id}
        # Fetch by id across users finds nothing (fresh identity map).
        owner_row_id = owner_rows[0].id
        s.expunge_all()
        assert s.get(BudgetMonth, owner_row_id) is None


def test_a_recorded_savings_move_cannot_be_edited_into_a_double_record(
    client: TestClient, other_headers
) -> None:
    """Editing a transfer rebuilds it under a new id; for the month's savings
    move that would lose the "already moved" mark. So it's refused, and the
    month can't be recorded twice. Deleting it un-records the month."""
    _ok(client.put("/api/plan", json=MONTHLY, headers=other_headers))
    acct = _account(client, other_headers, currency="BRL", opening_balance="9000.00")
    moved = _ok(
        client.post(
            "/api/plan/savings", json={"from_account_id": acct["id"]}, headers=other_headers
        ),
        201,
    )
    plan = _ok(client.get("/api/plan", headers=other_headers))
    edit = client.patch(
        f"/api/transfers/{moved['transfer_id']}",
        json={
            "date": TODAY.isoformat(),
            "from_account_id": acct["id"],
            "to_account_id": plan["monthly"]["savings_account_id"],
            "amount_out": "900.00",
            "amount_in": "900.00",
        },
        headers=other_headers,
    )
    assert edit.status_code == 409
    assert "savings for" in edit.json()["detail"]

    again = client.post(
        "/api/plan/savings", json={"from_account_id": acct["id"]}, headers=other_headers
    )
    assert again.status_code == 409
    transfers = _ok(client.get("/api/transfers", headers=other_headers))
    assert len(transfers) == 1
    assert _ok(client.get("/api/plan/month", headers=other_headers))["total_saved"] == "1000.00"

    # Ordinary transfers stay editable.
    other = _ok(
        client.post(
            "/api/transfers",
            json={
                "date": TODAY.isoformat(),
                "from_account_id": acct["id"],
                "to_account_id": plan["monthly"]["savings_account_id"],
                "amount_out": "10.00",
                "amount_in": "10.00",
            },
            headers=other_headers,
        ),
        201,
    )
    assert (
        client.patch(
            f"/api/transfers/{other['id']}",
            json={
                "date": TODAY.isoformat(),
                "from_account_id": acct["id"],
                "to_account_id": plan["monthly"]["savings_account_id"],
                "amount_out": "20.00",
                "amount_in": "20.00",
            },
            headers=other_headers,
        ).status_code
        == 200
    )

    assert client.delete(
        f"/api/transfers/{moved['transfer_id']}", headers=other_headers
    ).status_code == 204
    month = _ok(client.get("/api/plan/month", headers=other_headers))
    assert month["current"]["savings_recorded"] is False
    _ok(
        client.post(
            "/api/plan/savings", json={"from_account_id": acct["id"]}, headers=other_headers
        ),
        201,
    )


def test_starter_categories_follow_the_ui_language(
    client: TestClient, other_headers
) -> None:
    _ok(client.put("/api/plan", json={**MONTHLY, "locale": "en"}, headers=other_headers))
    cats = _ok(client.get("/api/categories", headers=other_headers))
    natures = {c["name"]: c["nature"] for c in cats}
    assert natures["Rent"] == "fixed"
    assert "Aluguel" not in natures
