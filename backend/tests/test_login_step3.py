"""Step 3 of login security: the phone number however typed, a wait after too many wrong passwords,
and no live server without a real signing secret."""

import pytest

from conftest import PHONES
from siteverify import create_app, throttle
from siteverify.models import LoginLock, utcnow
from siteverify.extensions import db
from siteverify.phones import match_key, tidy
from siteverify.seed import DEMO_PASSWORD

ADMIN = PHONES["admin"]


def log_in(client, phone, password=DEMO_PASSWORD):
    return client.post("/api/auth/login", json={"phone": phone, "password": password})


@pytest.mark.parametrize(
    "typed", ["+91 98200 00009", "9820000009", "+919820000009", "98200-00009", "098200 00009", "  +91 +91 98200 00009 "]
)
def test_the_phone_number_works_however_it_is_typed(client, typed):
    assert log_in(client, typed).status_code == 200


def test_tidy_and_key():
    assert tidy("9820000009") == "+91 98200 00009"
    assert tidy("+91-98200-00009") == "+91 98200 00009"
    assert match_key("+91 98200 00009") == "9820000009"


def test_a_number_stored_another_way_still_logs_in(app, client):
    with app.app_context():
        from siteverify.models import User

        User.query.filter_by(phone=ADMIN).first().phone = "9820000009"  # as an admin once typed it
        db.session.commit()
    assert log_in(client, "+91 98200 00009").status_code == 200


def test_admin_adds_users_in_one_form_and_spots_duplicates(client, login):
    admin = login("admin")
    res = client.post("/api/admin/users", json={"name": "Suresh K", "phone": "9876543210", "role": "accountant"}, headers=admin)
    assert res.status_code == 201
    assert res.get_json()["user"]["phone"] == "+91 98765 43210"
    again = client.post("/api/admin/users", json={"name": "S", "phone": "+91 98765-43210", "role": "accountant"}, headers=admin)
    assert again.status_code == 409


def test_five_wrong_passwords_mean_a_wait_even_for_the_right_one(client):
    for i in range(4):
        res = log_in(client, ADMIN, "wrong")
        assert res.status_code == 401
    assert "1 try left" in res.get_json()["error"]
    locked = log_in(client, ADMIN, "wrong")
    assert locked.status_code == 429
    assert "15 minutes" in locked.get_json()["error"]
    # The right password is refused too until the wait is over, and so is any form of the number.
    assert log_in(client, ADMIN).status_code == 429
    assert log_in(client, "9820000009").status_code == 429
    assert int(log_in(client, ADMIN).headers["Retry-After"]) > 14 * 60


def test_after_the_wait_the_right_password_works_and_clears_the_count(app, client):
    for _ in range(5):
        log_in(client, ADMIN, "wrong")
    with app.app_context():
        db.session.get(LoginLock, "9820000009").locked_until = utcnow()  # the 15 minutes have passed
        db.session.commit()
    assert log_in(client, ADMIN).status_code == 200
    with app.app_context():
        assert db.session.get(LoginLock, "9820000009") is None


def test_a_correct_login_resets_the_count(client):
    for _ in range(3):
        log_in(client, ADMIN, "wrong")
    assert log_in(client, ADMIN).status_code == 200
    for _ in range(4):
        res = log_in(client, ADMIN, "wrong")
    assert res.status_code == 401  # counting started again from zero


def test_unknown_numbers_get_the_same_answers(client):
    first = log_in(client, "+91 90000 00000", "x")
    assert first.status_code == 401
    assert first.get_json()["error"] == log_in(client, ADMIN, "wrong").get_json()["error"]
    for _ in range(4):
        last = log_in(client, "+91 90000 00000", "x")
    assert last.status_code == 429


def test_demo_button_accounts_are_never_locked(client):
    for _ in range(8):
        log_in(client, PHONES["supervisor"], "wrong")
    assert log_in(client, PHONES["supervisor"]).status_code == 200


def test_forgot_password_finds_the_number_however_typed(client, login):
    client.post("/api/auth/forgot-password", json={"phone": "9820000001"})
    requests_ = client.get("/api/admin/password-resets", headers=login("admin")).get_json()["requests"]
    assert [r["user"]["name"] for r in requests_] == ["Ramesh Patil"]


def test_the_live_server_refuses_to_start_without_a_real_secret(monkeypatch, tmp_path):
    monkeypatch.setenv("RENDER", "true")
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        create_app({"TESTING": True, "JWT_SECRET": "dev-secret-change-me", "SQLALCHEMY_DATABASE_URI": f"sqlite:///{tmp_path / 'a.db'}"})
    with pytest.raises(RuntimeError):
        create_app({"TESTING": True, "JWT_SECRET": "", "SQLALCHEMY_DATABASE_URI": f"sqlite:///{tmp_path / 'b.db'}"})
    # With a real one it starts.
    create_app({"TESTING": True, "JWT_SECRET": "a-real-long-secret", "SQLALCHEMY_DATABASE_URI": f"sqlite:///{tmp_path / 'c.db'}"})


def test_locally_the_dev_secret_is_fine(monkeypatch, tmp_path):
    monkeypatch.delenv("RENDER", raising=False)
    create_app({"TESTING": True, "JWT_SECRET": "dev-secret-change-me", "SQLALCHEMY_DATABASE_URI": f"sqlite:///{tmp_path / 'd.db'}"})


def test_throttle_constants():
    assert throttle.MAX_TRIES == 5 and throttle.LOCK_MINUTES == 15


def test_users_list_marks_the_demo_accounts(client, login):
    admin = login("admin")
    client.post("/api/admin/users", json={"name": "Real Person", "phone": "9876500000", "role": "accountant"}, headers=admin)
    users = {u["name"]: u for u in client.get("/api/admin/users", headers=admin).get_json()["users"]}
    assert users["Real Person"]["isDemo"] is False and "demoNote" not in users["Real Person"]
    assert users["Ramesh Patil"]["isDemo"] is True
    assert users["Ramesh Patil"]["demoNote"] == "Try the demo: Site Supervisor"
    assert users["Vijay"]["demoNote"] == "Starter admin made at setup"
