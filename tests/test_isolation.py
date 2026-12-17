"""Multi-user isolation (docs/MULTIUSER.md, phase M1).

The owner builds a small ledger through the API. A second user then tries
to see it, change it, delete it and point her own rows at it, through every
router. Nothing may leak and nothing of the owner's may change.

Uses the plain ``client`` (one real session per request, as in production)
so the identity map of one request can't stand in for the scoping.
"""

import datetime as dt
import io

import pytest
from fastapi.testclient import TestClient

TODAY = dt.date.today()
MONTH = TODAY.replace(day=1).isoformat()


def _ok(resp, code: int = 200):
    assert resp.status_code == code, resp.text
    return resp.json()


@pytest.fixture
def owner_ledger(client: TestClient, auth_headers: dict) -> dict:
    """Owner's data: a person, two accounts, a category, an expense split
    with the person, a transfer, a recurring rule, a merchant rule, a budget,
    a plan and an import batch."""
    h = auth_headers
    person = _ok(
        client.post("/api/people", json={"name": "Marina", "role": "roommate"}, headers=h),
        201,
    )
    checking = _ok(
        client.post(
            "/api/accounts",
            json={
                "name": "Chase",
                "kind": "checking",
                "currency": "USD",
                "opening_balance": "1000.00",
                "opening_date": (TODAY - dt.timedelta(days=60)).isoformat(),
            },
            headers=h,
        ),
        201,
    )
    savings = _ok(
        client.post(
            "/api/accounts",
            json={
                "name": "Savings",
                "kind": "savings",
                "currency": "USD",
                "opening_balance": "5000.00",
                "opening_date": (TODAY - dt.timedelta(days=60)).isoformat(),
            },
            headers=h,
        ),
        201,
    )
    category = _ok(
        client.post(
            "/api/categories",
            json={"name": "Groceries", "nature": "essential"},
            headers=h,
        ),
        201,
    )
    txn = _ok(
        client.post(
            "/api/transactions",
            json={
                "account_id": checking["id"],
                "amount": "90.00",
                "date": TODAY.isoformat(),
                "category_id": category["id"],
                "merchant_raw": "TRADER JOES #123",
                "is_shared": True,
                "shares": [{"person_id": person["id"], "share_amount_usd": "30.00"}],
            },
            headers=h,
        ),
        201,
    )
    transfer = _ok(
        client.post(
            "/api/transfers",
            json={
                "date": TODAY.isoformat(),
                "from_account_id": savings["id"],
                "to_account_id": checking["id"],
                "amount_out": "200.00",
                "amount_in": "200.00",
            },
            headers=h,
        ),
        201,
    )
    rule = _ok(
        client.post(
            "/api/recurring-rules",
            json={
                "name": "Spotify",
                "account_id": checking["id"],
                "category_id": category["id"],
                "amount": "11.99",
                "currency": "USD",
                "frequency": "monthly",
                "start_date": TODAY.isoformat(),
            },
            headers=h,
        ),
        201,
    )
    merchant_rule = _ok(
        client.post(
            "/api/merchant-rules",
            json={"pattern": "TRADER JOE", "category_id": category["id"]},
            headers=h,
        ),
        201,
    )
    _ok(
        client.put(
            f"/api/budgets/{MONTH}",
            json={"entries": [{"category_id": None, "amount_usd": "2000.00"}]},
            headers=h,
        )
    )
    _ok(
        client.put(
            "/api/plan-config",
            json={
                "academic_year_start": TODAY.isoformat(),
                "academic_year_end": (TODAY + dt.timedelta(days=150)).isoformat(),
                "emergency_reserve_usd": "777.00",
                "committed_costs": [],
            },
            headers=h,
        )
    )
    return {
        "person": person,
        "checking": checking,
        "savings": savings,
        "category": category,
        "txn": txn,
        "transfer": transfer,
        "rule": rule,
        "merchant_rule": merchant_rule,
    }


def _snapshot(client: TestClient, headers: dict) -> dict:
    """Everything the owner can see, to compare before and after."""
    return {
        "accounts": client.get("/api/accounts", headers=headers).json(),
        "categories": client.get("/api/categories", headers=headers).json(),
        "people": client.get("/api/people", headers=headers).json(),
        "balances": client.get("/api/people/balances", headers=headers).json(),
        "transactions": client.get("/api/transactions", headers=headers).json(),
        "transfers": client.get("/api/transfers", headers=headers).json(),
        "rules": client.get("/api/recurring-rules", headers=headers).json(),
        "merchant_rules": client.get("/api/merchant-rules", headers=headers).json(),
        "budget": client.get(f"/api/budgets/{MONTH}", headers=headers).json(),
        "plan": client.get("/api/plan-config", headers=headers).json(),
        "dash": client.get("/api/dashboard/balances", headers=headers).json(),
    }


def test_the_other_user_sees_an_empty_ledger(
    client: TestClient, owner_ledger: dict, other_headers: dict, other_user_id: int
) -> None:
    h = other_headers
    assert _ok(client.get("/api/accounts", headers=h)) == []
    assert _ok(client.get("/api/categories", headers=h)) == []
    assert _ok(client.get("/api/people", headers=h)) == []
    assert _ok(client.get("/api/people/balances", headers=h)) == []
    assert _ok(client.get("/api/transactions", headers=h))["items"] == []
    assert _ok(client.get("/api/transfers", headers=h)) == []
    assert _ok(client.get("/api/recurring-rules", headers=h)) == []
    assert _ok(client.get("/api/merchant-rules", headers=h)) == []
    assert _ok(client.get("/api/imports/review-queue", headers=h))["items"] == []
    assert _ok(client.get("/api/dashboard/cards", headers=h)) == []

    budget = _ok(client.get(f"/api/budgets/{MONTH}", headers=h))
    assert all(line["amount_usd"] == "0.00" for line in budget["lines"])

    # Her own plan, not the owner's.
    plan = _ok(client.get("/api/plan-config", headers=h))
    assert plan["emergency_reserve_usd"] != "777.00"

    overview = _ok(client.get("/api/dashboard/overview", headers=h))
    assert overview["net_worth_usd"] == "0.00"
    assert overview["mtd_spend_usd"] == "0.00"
    for path in (
        "/api/dashboard/balances",
        "/api/dashboard/by-category",
        f"/api/dashboard/month?month={MONTH[:7]}",
        "/api/dashboard/month-pace",
        "/api/dashboard/cashflow",
        "/api/dashboard/projection",
        "/api/income/summary",
        "/api/transfers/summary",
    ):
        body = client.get(path, headers=h)
        assert body.status_code == 200, path
        text = body.text
        for marker in ("Chase", "Groceries", "Marina", "90.00", "TRADER"):
            assert marker not in text, (path, marker)

    export = client.get("/api/transactions/export", headers=h)
    assert export.status_code == 200
    assert "TRADER" not in export.text

    # Her backup holds only her own rows (just the plan created above).
    backup = _ok(client.get("/api/backup", headers=h))
    for name, rows in backup["tables"].items():
        if name == "fx_rates":
            continue
        assert all(row["user_id"] == other_user_id for row in rows), name
    assert backup["counts"]["plan_config"] == 1
    assert sum(backup["counts"].values()) - backup["counts"]["fx_rates"] == 1


def test_the_other_user_cannot_touch_the_owners_rows_by_id(
    client: TestClient, owner_ledger: dict, auth_headers: dict, other_headers: dict
) -> None:
    before = _snapshot(client, auth_headers)
    h = other_headers
    o = owner_ledger
    attempts = [
        client.patch(f"/api/accounts/{o['checking']['id']}", json={"name": "x"}, headers=h),
        client.delete(f"/api/accounts/{o['checking']['id']}", headers=h),
        client.patch(f"/api/categories/{o['category']['id']}", json={"name": "x"}, headers=h),
        client.delete(f"/api/categories/{o['category']['id']}", headers=h),
        client.patch(f"/api/people/{o['person']['id']}", json={"name": "x"}, headers=h),
        client.delete(f"/api/people/{o['person']['id']}", headers=h),
        client.patch(f"/api/transactions/{o['txn']['id']}", json={"amount": "1.00"}, headers=h),
        client.delete(f"/api/transactions/{o['txn']['id']}", headers=h),
        client.patch(
            f"/api/transfers/{o['transfer']['id']}",
            json={
                "from_account_id": o["savings"]["id"],
                "to_account_id": o["checking"]["id"],
                "amount_out": "1.00",
                "amount_in": "1.00",
            },
            headers=h,
        ),
        client.delete(f"/api/transfers/{o['transfer']['id']}", headers=h),
        client.patch(f"/api/recurring-rules/{o['rule']['id']}", json={"name": "x"}, headers=h),
        client.delete(f"/api/recurring-rules/{o['rule']['id']}", headers=h),
        client.post(f"/api/recurring-rules/{o['rule']['id']}/run", headers=h),
        client.patch(
            f"/api/merchant-rules/{o['merchant_rule']['id']}", json={"priority": 1}, headers=h
        ),
        client.delete(f"/api/merchant-rules/{o['merchant_rule']['id']}", headers=h),
    ]
    for resp in attempts:
        assert resp.status_code == 404, (resp.request.method, resp.request.url, resp.text)

    # Bulk re-categorising the owner's transaction touches nothing.
    resp = client.post(
        "/api/transactions/bulk-categorize",
        json={"transaction_ids": [o["txn"]["id"]], "category_id": None},
        headers=h,
    )
    assert resp.status_code in (200, 404)
    if resp.status_code == 200:
        assert resp.json().get("updated", 0) == 0

    assert _snapshot(client, auth_headers) == before


def test_the_other_user_cannot_point_her_rows_at_the_owners(
    client: TestClient, owner_ledger: dict, auth_headers: dict, other_headers: dict
) -> None:
    """Every foreign key in a write is checked against her own rows."""
    h = other_headers
    o = owner_ledger
    mine = _ok(
        client.post(
            "/api/accounts",
            json={
                "name": "Nubank",
                "kind": "checking",
                "currency": "USD",
                "opening_date": TODAY.isoformat(),
            },
            headers=h,
        ),
        201,
    )
    before = _snapshot(client, auth_headers)

    attempts = [
        client.post(
            "/api/transactions",
            json={"account_id": o["checking"]["id"], "amount": "5.00"},
            headers=h,
        ),
        client.post(
            "/api/transactions",
            json={"account_id": mine["id"], "amount": "5.00", "category_id": o["category"]["id"]},
            headers=h,
        ),
        client.post(
            "/api/transactions",
            json={
                "account_id": mine["id"],
                "amount": "50.00",
                "is_shared": True,
                "shares": [{"person_id": o["person"]["id"], "share_amount_usd": "10.00"}],
            },
            headers=h,
        ),
        client.post(
            "/api/transfers",
            json={
                "from_account_id": o["savings"]["id"],
                "to_account_id": mine["id"],
                "amount_out": "100.00",
                "amount_in": "100.00",
            },
            headers=h,
        ),
        client.post(
            "/api/recurring-rules",
            json={
                "name": "x",
                "account_id": o["checking"]["id"],
                "amount": "1.00",
                "currency": "USD",
                "frequency": "monthly",
                "start_date": TODAY.isoformat(),
            },
            headers=h,
        ),
        client.post(
            "/api/merchant-rules",
            json={"pattern": "X", "category_id": o["category"]["id"]},
            headers=h,
        ),
        client.post(
            "/api/categories",
            json={"name": "Sub", "nature": "essential", "parent_id": o["category"]["id"]},
            headers=h,
        ),
        client.post(
            "/api/accounts",
            json={
                "name": "Card",
                "kind": "external",
                "currency": "USD",
                "opening_date": TODAY.isoformat(),
                "owner_person_id": o["person"]["id"],
            },
            headers=h,
        ),
        client.put(
            f"/api/budgets/{MONTH}",
            json={"entries": [{"category_id": o["category"]["id"], "amount_usd": "1.00"}]},
            headers=h,
        ),
        client.post(
            f"/api/people/{o['person']['id']}/settle",
            json={"account_id": mine["id"]},
            headers=h,
        ),
        client.patch(
            f"/api/accounts/{mine['id']}",
            json={"owner_person_id": o["person"]["id"]},
            headers=h,
        ),
        client.post(
            "/api/imports/commit",
            data={"account_id": str(o["checking"]["id"])},
            files={"file": ("x.csv", io.BytesIO(b"Date,Description,Amount\n"), "text/csv")},
            headers=h,
        ),
    ]
    for resp in attempts:
        assert resp.status_code in (404, 422), (
            resp.request.method,
            resp.request.url,
            resp.status_code,
            resp.text,
        )

    # Her own ledger is still just the one account, untouched.
    assert [a["id"] for a in _ok(client.get("/api/accounts", headers=h))] == [mine["id"]]
    assert _ok(client.get("/api/transactions", headers=h))["items"] == []
    assert _snapshot(client, auth_headers) == before


def test_each_user_gets_her_own_plan_and_budget_for_the_same_month(
    client: TestClient, owner_ledger: dict, auth_headers: dict, other_headers: dict
) -> None:
    _ok(
        client.put(
            f"/api/budgets/{MONTH}",
            json={"entries": [{"category_id": None, "amount_usd": "1500.00"}]},
            headers=other_headers,
        )
    )
    _ok(
        client.put(
            "/api/plan-config",
            json={
                "academic_year_start": TODAY.isoformat(),
                "academic_year_end": (TODAY + dt.timedelta(days=30)).isoformat(),
                "emergency_reserve_usd": "50.00",
                "committed_costs": [],
            },
            headers=other_headers,
        )
    )

    def global_line(headers):
        lines = _ok(client.get(f"/api/budgets/{MONTH}", headers=headers))["lines"]
        return next(line for line in lines if line["category_id"] is None)

    assert global_line(auth_headers)["amount_usd"] == "2000.00"
    assert global_line(other_headers)["amount_usd"] == "1500.00"
    owner_plan = _ok(client.get("/api/plan-config", headers=auth_headers))
    other_plan = _ok(client.get("/api/plan-config", headers=other_headers))
    assert owner_plan["emergency_reserve_usd"] == "777.00"
    assert other_plan["emergency_reserve_usd"] == "50.00"


def test_cron_jobs_still_cover_every_user(
    client: TestClient, owner_ledger: dict, other_headers: dict
) -> None:
    h = other_headers
    mine = _ok(
        client.post(
            "/api/accounts",
            json={
                "name": "Nubank",
                "kind": "checking",
                "currency": "USD",
                "opening_date": (TODAY - dt.timedelta(days=40)).isoformat(),
            },
            headers=h,
        ),
        201,
    )
    _ok(
        client.post(
            "/api/recurring-rules",
            json={
                "name": "Gym",
                "account_id": mine["id"],
                "amount": "20.00",
                "currency": "USD",
                "frequency": "monthly",
                "day_of_month": 1,
                "start_date": (TODAY - dt.timedelta(days=35)).isoformat(),
            },
            headers=h,
        ),
        201,
    )
    cron = {"X-Cron-Secret": "test-cron-secret"}
    result = _ok(client.post("/api/cron/generate-recurring", headers=cron))
    assert result["rules"] == 2

    # Her generated bills are hers only.
    her_txns = _ok(client.get("/api/transactions", headers=h))["items"]
    assert her_txns and all(t["account_id"] == mine["id"] for t in her_txns)

    backup = _ok(client.post("/api/cron/backup", headers=cron))
    owners = {row["user_id"] for row in backup["tables"]["accounts"]}
    assert len(owners) == 2


# ------------------------------------------------------------- start over

def _reset(client, headers, *, keep=True, password="correct-horse-battery-staple"):
    return client.post(
        "/api/auth/reset-data",
        json={"current_password": password, "keep_categories": keep},
        headers=headers,
    )


def _other_ledger(client: TestClient, h: dict) -> None:
    _ok(client.post("/api/accounts", json={
        "name": "Nubank", "kind": "checking", "currency": "BRL",
        "opening_balance": "100.00", "opening_date": TODAY.isoformat(),
    }, headers=h), 201)
    _ok(client.post("/api/categories", json={"name": "Mercado", "nature": "essential"},
                    headers=h), 201)


def test_another_users_reset_leaves_the_owner_untouched(
    client: TestClient, owner_ledger: dict, auth_headers: dict,
    other_headers: dict,
) -> None:
    before = _snapshot(client, auth_headers)
    _other_ledger(client, other_headers)
    _ok(_reset(client, other_headers, keep=False))
    assert _snapshot(client, auth_headers) == before
    assert _ok(client.get("/api/accounts", headers=other_headers)) == []


def test_reset_deletes_everything_of_mine_and_nothing_else(
    client: TestClient, owner_ledger: dict, auth_headers: dict,
    other_headers: dict,
) -> None:
    _other_ledger(client, other_headers)
    theirs = _snapshot(client, other_headers)

    body = _ok(_reset(client, auth_headers, keep=False))
    assert body["deleted"]["accounts"] == 2
    assert body["deleted"]["transactions"] >= 3

    h = auth_headers
    assert _ok(client.get("/api/accounts", headers=h)) == []
    assert _ok(client.get("/api/categories", headers=h)) == []
    assert _ok(client.get("/api/people", headers=h)) == []
    assert _ok(client.get("/api/transactions", headers=h))["items"] == []
    assert _ok(client.get("/api/transfers", headers=h)) == []
    assert _ok(client.get("/api/recurring-rules", headers=h)) == []
    assert _ok(client.get("/api/merchant-rules", headers=h)) == []
    assert _ok(client.get("/api/plan", headers=h))["configured"] is False
    # still signed in, same login
    assert client.get("/api/auth/me", headers=h).status_code == 200

    assert _snapshot(client, other_headers) == theirs


def test_reset_can_keep_categories_and_merchant_rules(
    client: TestClient, owner_ledger: dict, auth_headers: dict,
) -> None:
    h = auth_headers
    cats = _ok(client.get("/api/categories", headers=h))
    rules = _ok(client.get("/api/merchant-rules", headers=h))
    _ok(_reset(client, h, keep=True))
    assert _ok(client.get("/api/categories", headers=h)) == cats
    assert _ok(client.get("/api/merchant-rules", headers=h)) == rules
    assert _ok(client.get("/api/accounts", headers=h)) == []
    assert _ok(client.get("/api/transactions", headers=h))["items"] == []


def test_reset_needs_the_password(
    client: TestClient, owner_ledger: dict, auth_headers: dict,
) -> None:
    resp = _reset(client, auth_headers, password="wrong")
    assert resp.status_code == 400
    assert len(_ok(client.get("/api/accounts", headers=auth_headers))) == 2
    assert client.post("/api/auth/reset-data", json={
        "current_password": "x"}).status_code == 401


def test_backup_downloads_with_transfers(
    client: TestClient, owner_ledger: dict, auth_headers: dict,
) -> None:
    # the owner's ledger has a transfer: its legs carry a UUID group id
    resp = client.get("/api/backup", headers=auth_headers)
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["counts"]["transfers"] == 1
    legs = [t for t in body["tables"]["transactions"] if t["transfer_group_id"]]
    assert len(legs) == 2 and isinstance(legs[0]["transfer_group_id"], str)
