"""Step 2 of login security: supervisors don't set their own password; they ask the admin, who
sets one (and sends it by WhatsApp outside the app). A new password logs out every older login."""

from conftest import PHONES
from siteverify.seed import DEMO_PASSWORD


def change(client, headers, new="brand-new-pass"):
    return client.post(
        "/api/auth/change-password", json={"currentPassword": DEMO_PASSWORD, "newPassword": new}, headers=headers
    )


def admin_alerts(client, headers):
    return [n for n in client.get("/api/notifications", headers=headers).get_json()["notifications"] if n["kind"] == "password_reset"]


def test_supervisor_cannot_change_own_password(client, login):
    res = change(client, login("supervisor"))
    assert res.status_code == 403
    assert "admin" in res.get_json()["error"]
    # The old password still works.
    assert client.post("/api/auth/login", json={"phone": PHONES["supervisor"], "password": DEMO_PASSWORD}).status_code == 200


def test_supervisor_requests_a_password_and_admin_is_alerted_once(client, login):
    sup, admin = login("supervisor"), login("admin")
    assert client.get("/api/auth/me", headers=sup).get_json()["user"]["passwordRequestPending"] is False

    for _ in range(2):  # asking twice makes one request and one alert
        res = client.post("/api/auth/request-password", headers=sup)
        assert res.status_code == 200 and res.get_json()["pending"] is True

    assert client.get("/api/auth/me", headers=sup).get_json()["user"]["passwordRequestPending"] is True
    requests_ = client.get("/api/admin/password-resets", headers=admin).get_json()["requests"]
    assert [r["user"]["name"] for r in requests_] == ["Ramesh Patil"]
    assert len(admin_alerts(client, admin)) == 1


def test_request_password_needs_a_login(client):
    assert client.post("/api/auth/request-password").status_code == 401


def test_resolving_a_request_logs_the_old_password_out_everywhere(client, login):
    sup, admin = login("supervisor"), login("admin")
    client.post("/api/auth/request-password", headers=sup)
    request_id = client.get("/api/admin/password-resets", headers=admin).get_json()["requests"][0]["id"]

    res = client.post(f"/api/admin/password-resets/{request_id}/resolve", headers=admin)
    new_password = res.get_json()["temporaryPassword"]

    # The supervisor's old login is refused (the app then shows the login screen)...
    refused = client.get("/api/projects", headers=sup)
    assert refused.status_code == 401
    assert "password was changed" in refused.get_json()["error"]
    # ...the old password no longer works, the new one does, and the request is closed.
    assert client.post("/api/auth/login", json={"phone": PHONES["supervisor"], "password": DEMO_PASSWORD}).status_code == 401
    fresh = client.post("/api/auth/login", json={"phone": PHONES["supervisor"], "password": new_password})
    assert fresh.status_code == 200
    fresh_headers = {"Authorization": f"Bearer {fresh.get_json()['token']}"}
    assert client.get("/api/projects", headers=fresh_headers).status_code == 200
    assert client.get("/api/auth/me", headers=fresh_headers).get_json()["user"]["passwordRequestPending"] is False


def test_admin_reset_from_users_also_logs_out_and_closes_the_request(client, login):
    sup, admin = login("supervisor"), login("admin")
    client.post("/api/auth/request-password", headers=sup)
    user_id = client.get("/api/auth/me", headers=sup).get_json()["user"]["id"]

    assert client.post(f"/api/admin/users/{user_id}/reset-password", headers=admin).status_code == 200
    assert client.get("/api/projects", headers=sup).status_code == 401
    assert client.get("/api/admin/password-resets", headers=admin).get_json()["requests"] == []


def test_own_change_keeps_this_login_and_ends_the_others(client, login):
    first, second = login("accountant"), login("accountant")  # e.g. office PC and phone
    res = change(client, first)
    assert res.status_code == 200
    kept = {"Authorization": f"Bearer {res.get_json()['token']}"}
    assert client.get("/api/projects", headers=kept).status_code == 200
    assert client.get("/api/projects", headers=second).status_code == 401
    assert client.get("/api/projects", headers=first).status_code == 401


def test_other_users_logins_are_untouched_by_a_reset(client, login):
    office, admin = login("accountant"), login("admin")
    sup_id = client.get("/api/auth/me", headers=login("supervisor")).get_json()["user"]["id"]
    client.post(f"/api/admin/users/{sup_id}/reset-password", headers=admin)
    assert client.get("/api/projects", headers=office).status_code == 200
    assert client.get("/api/projects", headers=admin).status_code == 200


def test_logins_from_before_this_update_still_work(app, client):
    # Tokens made before "ver" existed must not log everyone out on the day this ships.
    import jwt
    from datetime import datetime, timedelta, timezone

    with app.app_context():
        from siteverify.models import User

        user = User.query.filter_by(role="supervisor").first()
        now = datetime.now(timezone.utc)
        token = jwt.encode(
            {"sub": str(user.id), "role": user.role, "iat": now, "exp": now + timedelta(hours=1)},
            app.config["JWT_SECRET"],
            algorithm="HS256",
        )
    assert client.get("/api/projects", headers={"Authorization": f"Bearer {token}"}).status_code == 200


def test_admin_can_type_the_new_password_when_answering_a_request(client, login):
    sup, admin = login("supervisor"), login("admin")
    client.post("/api/auth/request-password", headers=sup)
    request_id = client.get("/api/admin/password-resets", headers=admin).get_json()["requests"][0]["id"]

    short = client.post(f"/api/admin/password-resets/{request_id}/resolve", json={"password": "abc"}, headers=admin)
    assert short.status_code == 400
    assert "8 characters" in short.get_json()["error"]
    # A refused password changes nothing: the old one still works and the request stays open.
    assert client.post("/api/auth/login", json={"phone": PHONES["supervisor"], "password": DEMO_PASSWORD}).status_code == 200

    res = client.post(f"/api/admin/password-resets/{request_id}/resolve", json={"password": "  Site2026Ramesh "}, headers=admin)
    assert res.status_code == 200
    assert res.get_json()["temporaryPassword"] == "Site2026Ramesh"
    assert client.post("/api/auth/login", json={"phone": PHONES["supervisor"], "password": "Site2026Ramesh"}).status_code == 200


def test_admin_can_type_the_new_password_from_users(client, login):
    admin = login("admin")
    user_id = client.get("/api/auth/me", headers=login("accountant")).get_json()["user"]["id"]
    assert client.post(f"/api/admin/users/{user_id}/reset-password", json={"password": "short"}, headers=admin).status_code == 400
    res = client.post(f"/api/admin/users/{user_id}/reset-password", json={"password": "Office-2026!"}, headers=admin)
    assert res.get_json()["temporaryPassword"] == "Office-2026!"
    assert client.post("/api/auth/login", json={"phone": PHONES["accountant"], "password": "Office-2026!"}).status_code == 200


def test_leaving_it_empty_still_generates_one(client, login):
    admin = login("admin")
    user_id = client.get("/api/auth/me", headers=login("accountant")).get_json()["user"]["id"]
    res = client.post(f"/api/admin/users/{user_id}/reset-password", json={"password": "   "}, headers=admin)
    generated = res.get_json()["temporaryPassword"]
    assert len(generated) == 10
    assert client.post("/api/auth/login", json={"phone": PHONES["accountant"], "password": generated}).status_code == 200
