"""Sign-up by invite, password reset, password change, sign out everywhere
and the per-email / per-link throttles (docs/MULTIUSER.md, phase M2)."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.config import get_settings
from backend.database import engine
from backend.services import account_links as links
from tests.conftest import OTHER_EMAIL, OWNER_EMAIL, OWNER_ID, TEST_PASSWORD
from tests.test_isolation import owner_ledger  # noqa: F401  (fixture)

settings = get_settings()
NEW_PASSWORD = "a-long-enough-password"


def _ok(resp, code: int = 200):
    assert resp.status_code == code, resp.text
    return resp.json()


def _bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _invite(client: TestClient, headers: dict, **body) -> str:
    return _ok(client.post("/api/admin/invites", json=body, headers=headers), 201)[
        "token"
    ]


def _signup(client: TestClient, token: str, headers: dict | None = None, **overrides):
    body = {
        "token": token,
        "name": "Ana",
        "email": "ana@example.com",
        "password": NEW_PASSWORD,
        **overrides,
    }
    return client.post("/api/auth/invite/accept", json=body, headers=headers or {})


def _expire(table: str) -> None:
    with engine.begin() as conn:
        conn.execute(
            text(f"UPDATE {table} SET expires_at = now() - interval '1 second'")
        )


def _reset_token(client: TestClient, admin: dict, user_id: int) -> str:
    return _ok(
        client.post(f"/api/admin/users/{user_id}/password-reset", headers=admin), 201
    )["token"]


def _login(client: TestClient, email: str, password: str, ip: str = "198.51.100.1"):
    return client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
        headers={"X-Forwarded-For": ip},
    )


# ---------------------------------------------------------------- invite check


def test_check_a_pending_invite(client: TestClient, auth_headers: dict) -> None:
    token = _invite(client, auth_headers, email="ana@example.com", name="Ana")
    info = _ok(client.post("/api/auth/invite/check", json={"token": token}))
    assert info["email"] == "ana@example.com"
    assert info["name"] == "Ana"
    assert info["expires_at"]


def test_an_empty_or_oversized_token_is_rejected(client: TestClient) -> None:
    for token in ("", "x" * 129):
        resp = client.post("/api/auth/invite/check", json={"token": token})
        assert resp.status_code == 422


def test_check_an_unknown_invite(client: TestClient) -> None:
    resp = client.post("/api/auth/invite/check", json={"token": "made-up"})
    assert resp.status_code == 404
    assert resp.json()["detail"] == "This link is not valid."


def test_check_an_expired_invite(client: TestClient, auth_headers: dict) -> None:
    token = _invite(client, auth_headers)
    _expire("invites")
    resp = client.post("/api/auth/invite/check", json={"token": token})
    assert resp.status_code == 410
    assert "expired" in resp.json()["detail"]


def test_check_a_revoked_invite(client: TestClient, auth_headers: dict) -> None:
    created = _ok(client.post("/api/admin/invites", json={}, headers=auth_headers), 201)
    client.post(
        f"/api/admin/invites/{created['invite']['id']}/revoke", headers=auth_headers
    )
    resp = client.post("/api/auth/invite/check", json={"token": created["token"]})
    assert resp.status_code == 410
    assert "revoked" in resp.json()["detail"]


# ---------------------------------------------------------------- sign-up


def test_signup_creates_a_signed_in_non_admin(
    client: TestClient, auth_headers: dict
) -> None:
    token = _invite(client, auth_headers)
    resp = _signup(client, token, name="  Ana  ", email=" Ana@Example.COM ")
    body = _ok(resp, 201)
    me = _ok(client.get("/api/auth/me", headers=_bearer(body["access_token"])))
    assert me["email"] == "ana@example.com"
    assert me["name"] == "Ana"
    assert me["is_admin"] is False
    assert me["id"] != OWNER_ID

    # She can log in with what she chose.
    assert _login(client, "ana@example.com", NEW_PASSWORD).status_code == 200


def test_an_invite_works_only_once(client: TestClient, auth_headers: dict) -> None:
    token = _invite(client, auth_headers)
    _ok(_signup(client, token), 201)
    again = _signup(client, token, email="someone-else@example.com")
    assert again.status_code == 410
    assert "already been used" in again.json()["detail"]
    check = client.post("/api/auth/invite/check", json={"token": token})
    assert check.status_code == 410
    with engine.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM users")).scalar() == 2


def test_signup_with_an_expired_invite(client: TestClient, auth_headers: dict) -> None:
    token = _invite(client, auth_headers)
    _expire("invites")
    assert _signup(client, token).status_code == 410


def test_signup_with_a_revoked_invite(client: TestClient, auth_headers: dict) -> None:
    created = _ok(client.post("/api/admin/invites", json={}, headers=auth_headers), 201)
    client.post(
        f"/api/admin/invites/{created['invite']['id']}/revoke", headers=auth_headers
    )
    assert _signup(client, created["token"]).status_code == 410


def test_signup_with_a_wrong_token(client: TestClient, auth_headers: dict) -> None:
    token = _invite(client, auth_headers)
    assert _signup(client, token[:-2] + "xx").status_code == 404
    with engine.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM users")).scalar() == 1


def test_an_invite_locked_to_an_email(client: TestClient, auth_headers: dict) -> None:
    token = _invite(client, auth_headers, email="ana@example.com")
    wrong = _signup(client, token, email="bia@example.com")
    assert wrong.status_code == 400
    # A form mistake doesn't burn the invite.
    _ok(_signup(client, token, email="ANA@example.com"), 201)


def test_signup_with_an_email_that_already_has_an_account(
    client: TestClient, auth_headers: dict
) -> None:
    token = _invite(client, auth_headers)
    resp = _signup(client, token, email=OWNER_EMAIL.upper())
    assert resp.status_code == 409
    # The invite is still usable with another email.
    _ok(client.post("/api/auth/invite/check", json={"token": token}))


@pytest.mark.parametrize(
    "overrides",
    [
        {"password": "short"},
        {"password": "x" * 73},
        {"password": " " * 20},
        {"email": "not-an-email"},
        {"name": "   "},
    ],
)
def test_signup_validates_the_form(
    client: TestClient, auth_headers: dict, overrides: dict
) -> None:
    token = _invite(client, auth_headers)
    assert _signup(client, token, **overrides).status_code == 422
    with engine.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM users")).scalar() == 1


def test_signup_is_disabled_in_demo_mode(
    demo_mode, client: TestClient, auth_headers: dict
) -> None:
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO invites (token_hash, expires_at) "
                "VALUES (:h, now() + interval '1 day')"
            ),
            {"h": links.hash_token("demo-token")},
        )
    assert _signup(client, "demo-token").status_code == 403


def test_the_invite_is_consumed_atomically(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    """If another request used the invite between the lookup and the
    UPDATE, this one fails and creates nobody."""
    from backend.models.user import User

    owner = db.get(User, OWNER_ID)
    invite, token = links.create_invite(
        db, created_by=owner, email=None, name="", days=1
    )
    db.execute(
        text("UPDATE invites SET used_at = now() WHERE id = :id"), {"id": invite.id}
    )
    # The stale in-memory copy still looks pending.
    monkeypatch.setattr(links, "link_status", lambda *_a, **_k: "pending")
    with pytest.raises(links.LinkError) as exc:
        links.accept_invite(
            db, token=token, name="Ana", email="ana@example.com", password="x" * 12
        )
    assert exc.value.reason == "used"


# ------------------------------------------------- the invited user's data


def test_an_invited_user_sees_an_empty_ledger_and_cannot_touch_the_owners(
    client: TestClient, auth_headers: dict, owner_ledger: dict  # noqa: F811
) -> None:
    token = _invite(client, auth_headers)
    h = _bearer(_ok(_signup(client, token), 201)["access_token"])

    assert _ok(client.get("/api/accounts", headers=h)) == []
    assert _ok(client.get("/api/categories", headers=h)) == []
    assert _ok(client.get("/api/people", headers=h)) == []
    assert _ok(client.get("/api/transactions", headers=h))["items"] == []
    assert _ok(client.get("/api/transfers", headers=h)) == []

    acc = owner_ledger["checking"]["id"]
    txn = owner_ledger["txn"]["id"]
    assert client.patch(
        f"/api/accounts/{acc}", json={"name": "mine"}, headers=h
    ).status_code == 404
    assert client.patch(
        f"/api/transactions/{txn}", json={"notes": "mine now"}, headers=h
    ).status_code == 404
    assert client.delete(f"/api/transactions/{txn}", headers=h).status_code == 404

    # Nor the admin screen.
    assert client.get("/api/admin/users", headers=h).status_code == 404
    assert client.post("/api/admin/invites", json={}, headers=h).status_code == 404

    # The owner's row is untouched.
    owner_txns = _ok(client.get("/api/transactions", headers=auth_headers))["items"]
    mine = [t for t in owner_txns if t["id"] == txn]
    assert len(mine) == 1
    assert mine[0]["notes"] != "mine now"


# ------------------------------------------------------------ password reset


def test_check_a_reset_link(
    client: TestClient, auth_headers: dict, other_user_id: int
) -> None:
    token = _reset_token(client, auth_headers, other_user_id)
    info = _ok(client.post("/api/auth/reset/check", json={"token": token}))
    assert info["email"] == OTHER_EMAIL


def test_reset_sets_the_password_and_signs_out_old_sessions(
    client: TestClient, auth_headers: dict, other_user_id: int, other_headers: dict
) -> None:
    assert client.get("/api/auth/me", headers=other_headers).status_code == 200
    token = _reset_token(client, auth_headers, other_user_id)
    body = _ok(
        client.post(
            "/api/auth/reset/complete",
            json={"token": token, "password": NEW_PASSWORD},
        )
    )
    # The old token is dead, the new one works.
    assert client.get("/api/auth/me", headers=other_headers).status_code == 401
    me = _ok(client.get("/api/auth/me", headers=_bearer(body["access_token"])))
    assert me["id"] == other_user_id

    assert _login(client, OTHER_EMAIL, TEST_PASSWORD).status_code == 401
    assert _login(client, OTHER_EMAIL, NEW_PASSWORD).status_code == 200
    # The owner was not affected.
    assert client.get("/api/auth/me", headers=auth_headers).status_code == 200


def test_a_reset_link_works_only_once(
    client: TestClient, auth_headers: dict, other_user_id: int
) -> None:
    token = _reset_token(client, auth_headers, other_user_id)
    body = {"token": token, "password": NEW_PASSWORD}
    _ok(client.post("/api/auth/reset/complete", json=body))
    again = client.post(
        "/api/auth/reset/complete", json={**body, "password": "attacker-password"}
    )
    assert again.status_code == 410
    assert _login(client, OTHER_EMAIL, NEW_PASSWORD).status_code == 200


def test_an_expired_reset_link(
    client: TestClient, auth_headers: dict, other_user_id: int
) -> None:
    token = _reset_token(client, auth_headers, other_user_id)
    _expire("password_resets")
    resp = client.post(
        "/api/auth/reset/complete", json={"token": token, "password": NEW_PASSWORD}
    )
    assert resp.status_code == 410
    assert _login(client, OTHER_EMAIL, TEST_PASSWORD).status_code == 200


def test_a_wrong_reset_token(client: TestClient) -> None:
    resp = client.post(
        "/api/auth/reset/complete",
        json={"token": "nope", "password": NEW_PASSWORD},
    )
    assert resp.status_code == 404
    assert client.post("/api/auth/reset/check", json={"token": "nope"}).status_code == 404


def test_reset_validates_the_password(
    client: TestClient, auth_headers: dict, other_user_id: int
) -> None:
    token = _reset_token(client, auth_headers, other_user_id)
    resp = client.post(
        "/api/auth/reset/complete", json={"token": token, "password": "short"}
    )
    assert resp.status_code == 422
    _ok(client.post("/api/auth/reset/check", json={"token": token}))


def test_reset_lifts_the_per_email_lockout(
    client: TestClient, auth_headers: dict, other_user_id: int
) -> None:
    for i in range(settings.login_email_max_failures):
        _login(client, OTHER_EMAIL, "wrong", ip=f"198.51.100.{i + 10}")
    assert _login(client, OTHER_EMAIL, TEST_PASSWORD, ip="198.51.100.99").status_code == 429

    token = _reset_token(client, auth_headers, other_user_id)
    _ok(
        client.post(
            "/api/auth/reset/complete", json={"token": token, "password": NEW_PASSWORD}
        )
    )
    assert _login(client, OTHER_EMAIL, NEW_PASSWORD, ip="198.51.100.99").status_code == 200


# --------------------------------------------------------- change password


def test_change_password(client: TestClient, auth_headers: dict) -> None:
    body = _ok(
        client.post(
            "/api/auth/password",
            json={"current_password": TEST_PASSWORD, "new_password": NEW_PASSWORD},
            headers=auth_headers,
        )
    )
    # This session continues with the new token; every other one is out.
    assert client.get("/api/auth/me", headers=_bearer(body["access_token"])).status_code == 200
    assert client.get("/api/auth/me", headers=auth_headers).status_code == 401
    assert _login(client, OWNER_EMAIL, TEST_PASSWORD).status_code == 401
    assert _login(client, OWNER_EMAIL, NEW_PASSWORD).status_code == 200


def test_change_password_needs_the_current_one(
    client: TestClient, auth_headers: dict
) -> None:
    resp = client.post(
        "/api/auth/password",
        json={"current_password": "wrong", "new_password": NEW_PASSWORD},
        headers=auth_headers,
    )
    # 400, not 401: the session is fine, the form isn't.
    assert resp.status_code == 400
    assert client.get("/api/auth/me", headers=auth_headers).status_code == 200
    assert _login(client, OWNER_EMAIL, TEST_PASSWORD).status_code == 200


def test_change_password_validates_the_new_one(
    client: TestClient, auth_headers: dict
) -> None:
    resp = client.post(
        "/api/auth/password",
        json={"current_password": TEST_PASSWORD, "new_password": "short"},
        headers=auth_headers,
    )
    assert resp.status_code == 422


def test_change_password_requires_a_session(client: TestClient) -> None:
    resp = client.post(
        "/api/auth/password",
        json={"current_password": TEST_PASSWORD, "new_password": NEW_PASSWORD},
    )
    assert resp.status_code == 401


def test_guessing_the_current_password_is_throttled(
    client: TestClient, auth_headers: dict
) -> None:
    ip = {"X-Forwarded-For": "203.0.113.50", **auth_headers}
    for _ in range(settings.login_max_failures):
        resp = client.post(
            "/api/auth/password",
            json={"current_password": "wrong", "new_password": NEW_PASSWORD},
            headers=ip,
        )
        assert resp.status_code == 400
    locked = client.post(
        "/api/auth/password",
        json={"current_password": TEST_PASSWORD, "new_password": NEW_PASSWORD},
        headers=ip,
    )
    assert locked.status_code == 429


def test_change_password_is_disabled_in_demo_mode(
    demo_mode, client: TestClient, auth_headers: dict
) -> None:
    resp = client.post(
        "/api/auth/password",
        json={"current_password": TEST_PASSWORD, "new_password": NEW_PASSWORD},
        headers=auth_headers,
    )
    assert resp.status_code == 403


# ------------------------------------------------------ sign out everywhere


def test_logout_everywhere(
    client: TestClient, auth_headers: dict, other_headers: dict
) -> None:
    second_device = _bearer(_login(client, OWNER_EMAIL, TEST_PASSWORD).json()["access_token"])
    assert client.post("/api/auth/logout-all", headers=auth_headers).status_code == 204
    assert client.get("/api/auth/me", headers=auth_headers).status_code == 401
    assert client.get("/api/auth/me", headers=second_device).status_code == 401
    # Only her own sessions.
    assert client.get("/api/auth/me", headers=other_headers).status_code == 200
    # Logging in again works.
    fresh = _bearer(_login(client, OWNER_EMAIL, TEST_PASSWORD).json()["access_token"])
    assert client.get("/api/auth/me", headers=fresh).status_code == 200


def test_logout_everywhere_requires_a_session(client: TestClient) -> None:
    assert client.post("/api/auth/logout-all").status_code == 401


# ------------------------------------------------------------- throttles


def test_bad_links_are_throttled_per_ip(client: TestClient, auth_headers: dict) -> None:
    good = _invite(client, auth_headers)
    ip = {"X-Forwarded-For": "203.0.113.60"}
    for _ in range(settings.token_max_failures):
        resp = client.post("/api/auth/invite/check", json={"token": "guess"}, headers=ip)
        assert resp.status_code == 404
    for path, body in (
        ("/api/auth/invite/check", {"token": good}),
        ("/api/auth/reset/check", {"token": "guess"}),
        ("/api/auth/reset/complete", {"token": "guess", "password": NEW_PASSWORD}),
    ):
        locked = client.post(path, json=body, headers=ip)
        assert locked.status_code == 429, path
        assert int(locked.headers["Retry-After"]) > 0
    # Another IP is unaffected, and link failures don't lock anyone's login.
    other = {"X-Forwarded-For": "203.0.113.61"}
    _ok(client.post("/api/auth/invite/check", json={"token": good}, headers=other))
    assert _login(client, OWNER_EMAIL, TEST_PASSWORD, ip="203.0.113.60").status_code == 200


def test_form_mistakes_are_not_counted_as_bad_links(
    client: TestClient, auth_headers: dict
) -> None:
    token = _invite(client, auth_headers, email="ana@example.com")
    ip = {"X-Forwarded-For": "203.0.113.62"}
    for _ in range(settings.token_max_failures + 1):
        resp = _signup(client, token, email="bia@example.com", headers=ip)
        assert resp.status_code == 400
    _ok(client.post("/api/auth/invite/check", json={"token": token}, headers=ip))


def test_login_is_throttled_per_email_across_ips(
    client: TestClient, other_user_id: int
) -> None:
    for i in range(settings.login_email_max_failures):
        assert _login(client, OTHER_EMAIL, "wrong", ip=f"192.0.2.{i}").status_code == 401
    # Even the right password, from a fresh IP, is refused for this email ...
    locked = _login(client, OTHER_EMAIL, TEST_PASSWORD, ip="192.0.2.200")
    assert locked.status_code == 429
    # ... but another email from that IP is fine.
    assert _login(client, OWNER_EMAIL, TEST_PASSWORD, ip="192.0.2.200").status_code == 200


def test_the_email_lockout_does_not_reveal_who_has_an_account(
    client: TestClient, other_user_id: int
) -> None:
    answers = {}
    for email in (OTHER_EMAIL, "nobody@example.com"):
        for i in range(settings.login_email_max_failures):
            _login(client, email, "wrong", ip=f"192.0.2.{i + 20}")
        locked = _login(client, email, "wrong", ip="192.0.2.201")
        answers[email] = (locked.status_code, locked.json())
    assert answers[OTHER_EMAIL] == answers["nobody@example.com"]
    assert answers[OTHER_EMAIL][0] == 429


def test_the_email_lockout_ignores_case_and_spaces(
    client: TestClient, other_user_id: int
) -> None:
    for i in range(settings.login_email_max_failures):
        _login(client, f"  {OTHER_EMAIL.upper()} ", "wrong", ip=f"192.0.2.{i + 40}")
    assert _login(client, OTHER_EMAIL, TEST_PASSWORD, ip="192.0.2.202").status_code == 429


def test_a_successful_login_clears_the_email_streak(
    client: TestClient, other_user_id: int
) -> None:
    for i in range(settings.login_email_max_failures - 1):
        _login(client, OTHER_EMAIL, "wrong", ip=f"192.0.2.{i + 60}")
    assert _login(client, OTHER_EMAIL, TEST_PASSWORD, ip="192.0.2.203").status_code == 200
    _login(client, OTHER_EMAIL, "wrong", ip="192.0.2.204")
    assert _login(client, OTHER_EMAIL, TEST_PASSWORD, ip="192.0.2.205").status_code == 200


def test_attempts_written_by_the_old_code_still_count(client: TestClient) -> None:
    """Rows inserted without ``kind`` (code deployed before this migration)
    default to password attempts."""
    with engine.begin() as conn:
        for _ in range(settings.login_max_failures):
            conn.execute(
                text("INSERT INTO login_attempts (ip, succeeded) VALUES (:ip, false)"),
                {"ip": "192.0.2.250"},
            )
    assert _login(client, OWNER_EMAIL, TEST_PASSWORD, ip="192.0.2.250").status_code == 429
