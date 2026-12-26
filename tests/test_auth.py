from fastapi.testclient import TestClient

from tests.conftest import OWNER_EMAIL, OWNER_ID, TEST_PASSWORD


def test_login_with_correct_password_returns_token(client: TestClient) -> None:
    resp = client.post(
        "/api/auth/login", json={"email": OWNER_EMAIL, "password": TEST_PASSWORD}
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["token_type"] == "bearer"
    assert body["access_token"]


def test_login_with_wrong_password_is_rejected(client: TestClient) -> None:
    resp = client.post(
        "/api/auth/login", json={"email": OWNER_EMAIL, "password": "nope"}
    )
    assert resp.status_code == 401


def test_protected_route_requires_token(client: TestClient) -> None:
    assert client.get("/api/auth/me").status_code == 401


def test_protected_route_rejects_garbage_token(client: TestClient) -> None:
    resp = client.get("/api/auth/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert resp.status_code == 401


def test_protected_route_accepts_valid_token(
    client: TestClient, auth_token: str
) -> None:
    resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {auth_token}"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["id"] == OWNER_ID
    assert body["email"] == OWNER_EMAIL
    assert body["is_admin"] is True


def test_login_email_is_case_insensitive(client: TestClient) -> None:
    resp = client.post(
        "/api/auth/login",
        json={"email": "  Owner@Example.COM ", "password": TEST_PASSWORD},
    )
    assert resp.status_code == 200


def test_unknown_email_gets_the_same_answer_as_a_wrong_password(
    client: TestClient,
) -> None:
    unknown = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": TEST_PASSWORD},
    )
    wrong = client.post(
        "/api/auth/login", json={"email": OWNER_EMAIL, "password": "nope"}
    )
    assert unknown.status_code == wrong.status_code == 401
    assert unknown.json() == wrong.json()


def test_token_of_a_deleted_user_is_rejected(
    client: TestClient, other_user_id: int, other_headers: dict
) -> None:
    from sqlalchemy import text

    from backend.database import engine

    assert client.get("/api/auth/me", headers=other_headers).status_code == 200
    with engine.begin() as conn:
        conn.execute(text("DELETE FROM users WHERE id = :id"), {"id": other_user_id})
    assert client.get("/api/auth/me", headers=other_headers).status_code == 401


def test_bumping_the_users_token_version_signs_them_out(
    client: TestClient, auth_headers: dict
) -> None:
    from sqlalchemy import text

    from backend.database import engine

    assert client.get("/api/auth/me", headers=auth_headers).status_code == 200
    with engine.begin() as conn:
        conn.execute(text("UPDATE users SET token_version = token_version + 1"))
    assert client.get("/api/auth/me", headers=auth_headers).status_code == 401


def test_profile_name_can_be_set(client: TestClient, auth_token: str) -> None:
    headers = {"Authorization": f"Bearer {auth_token}"}
    resp = client.patch(
        "/api/auth/me", json={"name": "  Ana   Lima Souza "}, headers=headers
    )
    assert resp.status_code == 200
    assert resp.json()["name"] == "Ana Lima Souza"
    assert client.get("/api/auth/me", headers=headers).json()["name"] == (
        "Ana Lima Souza"
    )
    assert client.patch("/api/auth/me", json={"name": "x"}).status_code == 401
