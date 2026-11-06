"""Admins can read supervisors' and accountants' current passwords, and remove (or restore) users."""

from conftest import PHONES
from siteverify.extensions import db
from siteverify.models import User
from siteverify.seed import DEMO_PASSWORD


def user_id(client, headers):
    return client.get("/api/auth/me", headers=headers).get_json()["user"]["id"]


def log_in(client, phone, password=DEMO_PASSWORD):
    return client.post("/api/auth/login", json={"phone": phone, "password": password})


def test_admin_sees_a_new_users_password(client, login):
    admin = login("admin")
    res = client.post("/api/admin/users", json={"name": "Suresh K", "phone": "9876500001", "role": "supervisor"}, headers=admin)
    new = res.get_json()
    seen = client.get(f"/api/admin/users/{new['user']['id']}/password", headers=admin).get_json()["password"]
    assert seen == new["temporaryPassword"]


def test_admin_sees_a_password_after_a_reset_and_after_the_users_own_change(client, login):
    admin, office = login("admin"), login("accountant")
    office_id = user_id(client, office)
    client.post(f"/api/admin/users/{office_id}/reset-password", json={"password": "Reset-2026"}, headers=admin)
    assert client.get(f"/api/admin/users/{office_id}/password", headers=admin).get_json()["password"] == "Reset-2026"

    fresh = {"Authorization": f"Bearer {log_in(client, PHONES['accountant'], 'Reset-2026').get_json()['token']}"}
    client.post("/api/auth/change-password", json={"currentPassword": "Reset-2026", "newPassword": "Mine-2026!"}, headers=fresh)
    assert client.get(f"/api/admin/users/{office_id}/password", headers=admin).get_json()["password"] == "Mine-2026!"


def test_older_passwords_appear_after_the_next_login(app, client, login):
    admin = login("admin")
    sup_id = user_id(client, login("supervisor"))
    with app.app_context():
        db.session.get(User, sup_id).password_copy = None  # as for passwords set before copies existed
        db.session.commit()
    assert client.get(f"/api/admin/users/{sup_id}/password", headers=admin).get_json()["password"] is None
    log_in(client, PHONES["supervisor"])
    assert client.get(f"/api/admin/users/{sup_id}/password", headers=admin).get_json()["password"] == DEMO_PASSWORD


def test_the_copy_is_encrypted_in_the_database(app, client, login):
    sup_id = user_id(client, login("supervisor"))
    with app.app_context():
        stored = db.session.get(User, sup_id).password_copy
    assert stored and DEMO_PASSWORD not in stored


def test_admin_passwords_are_never_shown_and_only_admins_may_look(client, login):
    admin = login("admin")
    assert client.get(f"/api/admin/users/{user_id(client, admin)}/password", headers=admin).status_code == 403
    office = login("accountant")
    sup_id = user_id(client, login("supervisor"))
    assert client.get(f"/api/admin/users/{sup_id}/password", headers=office).status_code == 403


def test_removing_a_user_logs_them_out_and_blocks_login(client, login):
    admin, sup = login("admin"), login("supervisor")
    sup_id = user_id(client, sup)
    res = client.delete(f"/api/admin/users/{sup_id}", headers=admin)
    assert res.status_code == 200 and res.get_json()["user"]["removedAt"]
    assert client.get("/api/projects", headers=sup).status_code == 401
    assert log_in(client, PHONES["supervisor"]).status_code == 401
    # Listed as removed, not counted, and their number can't be given to someone new.
    users = {u["name"]: u for u in client.get("/api/admin/users", headers=admin).get_json()["users"]}
    assert users["Ramesh Patil"]["removedAt"]
    assert client.get("/api/admin/overview", headers=admin).get_json()["userCounts"]["supervisor"] == 0
    taken = client.post("/api/admin/users", json={"name": "New", "phone": "9820000001", "role": "supervisor"}, headers=admin)
    assert taken.status_code == 409 and "Restore" in taken.get_json()["error"]


def test_restoring_a_user_lets_them_log_in_again(client, login):
    admin = login("admin")
    sup_id = user_id(client, login("supervisor"))
    client.delete(f"/api/admin/users/{sup_id}", headers=admin)
    assert client.post(f"/api/admin/users/{sup_id}/restore", headers=admin).status_code == 200
    assert log_in(client, PHONES["supervisor"]).status_code == 200


def test_cannot_remove_yourself_or_the_last_admin(client, login):
    admin = login("admin")
    assert client.delete(f"/api/admin/users/{user_id(client, admin)}", headers=admin).status_code == 400
    # Two admins: one may remove the other; the one left can't remove themself.
    res = client.post("/api/admin/users", json={"name": "Pujan Jain", "phone": "9876500002", "role": "admin"}, headers=admin)
    pujan = {"Authorization": f"Bearer {log_in(client, '9876500002', res.get_json()['temporaryPassword']).get_json()['token']}"}
    assert client.delete(f"/api/admin/users/{user_id(client, admin)}", headers=pujan).status_code == 200
    assert client.delete(f"/api/admin/users/{user_id(client, pujan)}", headers=pujan).status_code == 400


def test_only_admins_remove(client, login):
    office = login("accountant")
    sup_id = user_id(client, login("supervisor"))
    assert client.delete(f"/api/admin/users/{sup_id}", headers=office).status_code == 403


def test_removed_admin_gets_no_alerts(app, client, login):
    admin = login("admin")
    res = client.post("/api/admin/users", json={"name": "Pujan Jain", "phone": "9876500002", "role": "admin"}, headers=admin)
    pujan_id = res.get_json()["user"]["id"]
    client.delete(f"/api/admin/users/{pujan_id}", headers=admin)
    client.post("/api/auth/forgot-password", json={"phone": PHONES["supervisor"]})
    with app.app_context():
        from siteverify.models import Notification

        assert Notification.query.filter_by(user_id=pujan_id).count() == 0
        assert Notification.query.filter_by(user_id=user_id(client, admin), kind="password_reset").count() == 1
