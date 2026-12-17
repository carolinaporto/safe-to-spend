"""The Feedback button: anyone signed in sends, only the admins read."""

from fastapi.testclient import TestClient

from backend.routers import feedback as feedback_router


def test_a_user_sends_and_the_admin_reads_it(
    client: TestClient, auth_headers: dict, other_headers: dict
) -> None:
    resp = client.post(
        "/api/feedback",
        json={"message": "  Queria importar do C6  ", "page": "/transactions/import"},
        headers=other_headers,
    )
    assert resp.status_code == 201

    rows = client.get("/api/admin/feedback", headers=auth_headers).json()
    assert len(rows) == 1
    row = rows[0]
    assert row["message"] == "Queria importar do C6"
    assert row["page"] == "/transactions/import"
    assert row["user_name"] == "Other"
    assert row["done_at"] is None


def test_the_admin_ticks_it_off_and_back(
    client: TestClient, auth_headers: dict, other_headers: dict
) -> None:
    client.post("/api/feedback", json={"message": "a"}, headers=other_headers)
    client.post("/api/feedback", json={"message": "b"}, headers=other_headers)
    first = client.get("/api/admin/feedback", headers=auth_headers).json()
    b_id = next(r["id"] for r in first if r["message"] == "b")

    done = client.post(
        f"/api/admin/feedback/{b_id}/done", json={"done": True}, headers=auth_headers
    )
    assert done.status_code == 204
    rows = client.get("/api/admin/feedback", headers=auth_headers).json()
    # Handled ones sink to the bottom.
    assert [r["message"] for r in rows] == ["a", "b"]
    assert rows[1]["done_at"] is not None

    client.post(
        f"/api/admin/feedback/{b_id}/done", json={"done": False}, headers=auth_headers
    )
    rows = client.get("/api/admin/feedback", headers=auth_headers).json()
    assert all(r["done_at"] is None for r in rows)


def test_an_empty_message_is_refused(client: TestClient, auth_headers: dict) -> None:
    for message in ("", "   "):
        resp = client.post(
            "/api/feedback", json={"message": message}, headers=auth_headers
        )
        assert resp.status_code == 422


def test_sending_needs_a_login(client: TestClient) -> None:
    assert client.post("/api/feedback", json={"message": "oi"}).status_code == 401


def test_a_flood_is_cut_off(
    client: TestClient, other_headers: dict, monkeypatch
) -> None:
    monkeypatch.setattr(feedback_router, "DAILY_LIMIT", 2)
    codes = [
        client.post("/api/feedback", json={"message": str(i)}, headers=other_headers)
        .status_code
        for i in range(3)
    ]
    assert codes == [201, 201, 429]
