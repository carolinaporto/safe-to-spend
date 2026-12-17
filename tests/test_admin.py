"""Admin screen API (docs/MULTIUSER.md, phase M2): users, invites, reset links.

Uses the plain ``client`` (a real session per request, as in production).
"""

import hashlib
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from backend.config import get_settings
from backend.database import engine
from tests.conftest import OTHER_EMAIL, OWNER_EMAIL

settings = get_settings()


def _ok(resp, code: int = 200):
    assert resp.status_code == code, resp.text
    return resp.json()


def _invite(client: TestClient, headers: dict, **body) -> dict:
    return _ok(client.post("/api/admin/invites", json=body, headers=headers), 201)


# ------------------------------------------------------------------ access


ADMIN_ROUTES = [
    ("GET", "/api/admin/users", None),
    ("GET", "/api/admin/invites", None),
    ("POST", "/api/admin/invites", {}),
    ("POST", "/api/admin/invites/1/revoke", None),
    ("GET", "/api/admin/password-resets", None),
    ("POST", "/api/admin/users/1/password-reset", None),
    ("POST", "/api/admin/password-resets/1/revoke", None),
    ("GET", "/api/admin/feedback", None),
    ("POST", "/api/admin/feedback/1/done", {"done": True}),
]


@pytest.mark.parametrize(("method", "path", "body"), ADMIN_ROUTES)
def test_admin_routes_answer_404_to_a_non_admin(
    client: TestClient, other_headers: dict, method: str, path: str, body
) -> None:
    resp = client.request(method, path, json=body, headers=other_headers)
    assert resp.status_code == 404
    assert resp.json() == {"detail": "Not found"}


@pytest.mark.parametrize(("method", "path", "body"), ADMIN_ROUTES)
def test_admin_routes_need_a_token(
    client: TestClient, method: str, path: str, body
) -> None:
    assert client.request(method, path, json=body).status_code == 401


def test_a_non_admin_creates_nothing(
    client: TestClient, other_headers: dict, auth_headers: dict, other_user_id: int
) -> None:
    client.post("/api/admin/invites", json={}, headers=other_headers)
    client.post(
        f"/api/admin/users/{other_user_id}/password-reset", headers=other_headers
    )
    assert _ok(client.get("/api/admin/invites", headers=auth_headers)) == []
    assert _ok(client.get("/api/admin/password-resets", headers=auth_headers)) == []


# ------------------------------------------------------------------- users


def test_admin_lists_every_user(
    client: TestClient, auth_headers: dict, other_user_id: int
) -> None:
    users = _ok(client.get("/api/admin/users", headers=auth_headers))
    assert [u["email"] for u in users] == [OWNER_EMAIL, OTHER_EMAIL]
    assert users[0]["is_admin"] is True
    assert users[1]["is_admin"] is False
    assert set(users[0]) == {"id", "name", "email", "is_admin", "created_at"}


# ----------------------------------------------------------------- invites


def test_create_invite_returns_the_link_once_and_stores_only_its_hash(
    client: TestClient, auth_headers: dict
) -> None:
    created = _invite(client, auth_headers, email=" Ana@Example.com ", name="Ana")
    token = created["token"]
    assert len(token) >= 40
    assert created["path"] == f"/invite/{token}"
    invite = created["invite"]
    assert invite["email"] == "ana@example.com"
    assert invite["name"] == "Ana"
    assert invite["status"] == "pending"

    with engine.connect() as conn:
        row = conn.execute(text("SELECT * FROM invites")).mappings().one()
    assert row["token_hash"] == hashlib.sha256(token.encode()).hexdigest()
    assert token not in str(dict(row))

    listed = _ok(client.get("/api/admin/invites", headers=auth_headers))
    assert len(listed) == 1
    assert "token" not in listed[0]


def test_invite_expires_in_seven_days_by_default(
    client: TestClient, auth_headers: dict
) -> None:
    invite = _invite(client, auth_headers)["invite"]
    expires = datetime.fromisoformat(invite["expires_at"])
    expected = datetime.now(UTC) + timedelta(days=settings.invite_default_days)
    assert abs((expires - expected).total_seconds()) < 60
    assert invite["email"] is None


def test_invite_expiry_can_be_chosen_within_limits(
    client: TestClient, auth_headers: dict
) -> None:
    invite = _invite(client, auth_headers, expires_in_days=2)["invite"]
    expires = datetime.fromisoformat(invite["expires_at"])
    assert abs((expires - datetime.now(UTC) - timedelta(days=2)).total_seconds()) < 60

    too_long = client.post(
        "/api/admin/invites",
        json={"expires_in_days": settings.invite_max_days + 1},
        headers=auth_headers,
    )
    assert too_long.status_code == 422
    zero = client.post(
        "/api/admin/invites", json={"expires_in_days": 0}, headers=auth_headers
    )
    assert zero.status_code == 422


def test_invite_for_an_existing_users_email_is_refused(
    client: TestClient, auth_headers: dict, other_user_id: int
) -> None:
    resp = client.post(
        "/api/admin/invites",
        json={"email": OTHER_EMAIL.upper()},
        headers=auth_headers,
    )
    assert resp.status_code == 409


def test_invite_with_a_malformed_email_is_refused(
    client: TestClient, auth_headers: dict
) -> None:
    resp = client.post(
        "/api/admin/invites", json={"email": "not-an-email"}, headers=auth_headers
    )
    assert resp.status_code == 422


def test_revoke_invite(client: TestClient, auth_headers: dict) -> None:
    invite = _invite(client, auth_headers)["invite"]
    revoked = _ok(
        client.post(f"/api/admin/invites/{invite['id']}/revoke", headers=auth_headers)
    )
    assert revoked["status"] == "revoked"
    again = client.post(
        f"/api/admin/invites/{invite['id']}/revoke", headers=auth_headers
    )
    assert again.status_code == 409
    missing = client.post("/api/admin/invites/999/revoke", headers=auth_headers)
    assert missing.status_code == 404


def test_invite_list_shows_every_status(
    client: TestClient, auth_headers: dict
) -> None:
    pending = _invite(client, auth_headers, name="pending")
    used = _invite(client, auth_headers, name="used")
    expired = _invite(client, auth_headers, name="expired")
    revoked = _invite(client, auth_headers, name="revoked")

    _ok(
        client.post(
            "/api/auth/invite/accept",
            json={
                "token": used["token"],
                "name": "Bia",
                "email": "bia@example.com",
                "password": "a-long-enough-password",
            },
        ),
        201,
    )
    with engine.begin() as conn:
        conn.execute(
            text("UPDATE invites SET expires_at = now() - interval '1 minute' "
                 "WHERE id = :id"),
            {"id": expired["invite"]["id"]},
        )
    client.post(
        f"/api/admin/invites/{revoked['invite']['id']}/revoke", headers=auth_headers
    )

    listed = {
        i["name"]: i for i in _ok(client.get("/api/admin/invites", headers=auth_headers))
    }
    assert {k: v["status"] for k, v in listed.items()} == {
        "pending": "pending",
        "used": "used",
        "expired": "expired",
        "revoked": "revoked",
    }
    assert listed["used"]["used_by_email"] == "bia@example.com"
    assert listed["used"]["used_at"] is not None
    assert listed["pending"]["used_by_email"] is None
    assert pending["invite"]["id"] in {v["id"] for v in listed.values()}

    # A used or expired invite can't be revoked.
    for name in ("used", "expired"):
        resp = client.post(
            f"/api/admin/invites/{listed[name]['id']}/revoke", headers=auth_headers
        )
        assert resp.status_code == 409


# ---------------------------------------------------------- password resets


def test_create_reset_link(
    client: TestClient, auth_headers: dict, other_user_id: int
) -> None:
    created = _ok(
        client.post(
            f"/api/admin/users/{other_user_id}/password-reset", headers=auth_headers
        ),
        201,
    )
    token = created["token"]
    assert created["path"] == f"/reset/{token}"
    reset = created["reset"]
    assert reset["user_email"] == OTHER_EMAIL
    assert reset["status"] == "pending"
    expires = datetime.fromisoformat(reset["expires_at"])
    expected = datetime.now(UTC) + timedelta(hours=settings.reset_link_hours)
    assert abs((expires - expected).total_seconds()) < 60

    with engine.connect() as conn:
        stored = conn.execute(text("SELECT token_hash FROM password_resets")).scalar()
    assert stored == hashlib.sha256(token.encode()).hexdigest()

    listed = _ok(client.get("/api/admin/password-resets", headers=auth_headers))
    assert [r["id"] for r in listed] == [reset["id"]]
    assert "token" not in listed[0]


def test_a_new_reset_link_revokes_the_previous_one(
    client: TestClient, auth_headers: dict, other_user_id: int
) -> None:
    path = f"/api/admin/users/{other_user_id}/password-reset"
    first = _ok(client.post(path, headers=auth_headers), 201)
    second = _ok(client.post(path, headers=auth_headers), 201)
    statuses = {
        r["id"]: r["status"]
        for r in _ok(client.get("/api/admin/password-resets", headers=auth_headers))
    }
    assert statuses == {
        first["reset"]["id"]: "revoked",
        second["reset"]["id"]: "pending",
    }
    old = client.post("/api/auth/reset/check", json={"token": first["token"]})
    assert old.status_code == 410


def test_reset_link_for_an_unknown_user_is_404(
    client: TestClient, auth_headers: dict
) -> None:
    resp = client.post("/api/admin/users/999/password-reset", headers=auth_headers)
    assert resp.status_code == 404


def test_revoke_reset_link(
    client: TestClient, auth_headers: dict, other_user_id: int
) -> None:
    created = _ok(
        client.post(
            f"/api/admin/users/{other_user_id}/password-reset", headers=auth_headers
        ),
        201,
    )
    rid = created["reset"]["id"]
    revoked = _ok(
        client.post(f"/api/admin/password-resets/{rid}/revoke", headers=auth_headers)
    )
    assert revoked["status"] == "revoked"
    assert (
        client.post(
            f"/api/admin/password-resets/{rid}/revoke", headers=auth_headers
        ).status_code
        == 409
    )
    assert (
        client.post(
            "/api/admin/password-resets/999/revoke", headers=auth_headers
        ).status_code
        == 404
    )
    resp = client.post(
        "/api/auth/reset/complete",
        json={"token": created["token"], "password": "a-brand-new-password"},
    )
    assert resp.status_code == 410


# --------------------------------------------------------------------- demo


def test_admin_writes_are_disabled_in_demo_mode(
    demo_mode, client: TestClient, auth_headers: dict
) -> None:
    resp = client.post("/api/admin/invites", json={}, headers=auth_headers)
    assert resp.status_code == 403
