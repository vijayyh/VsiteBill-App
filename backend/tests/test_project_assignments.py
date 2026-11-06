"""Supervisors see and send bills only to the projects an admin assigned them; the office and admins
see every project."""

import os

from flask_migrate import upgrade
from sqlalchemy import text

from siteverify import create_app
from siteverify.extensions import db
from siteverify.seed import seed_if_empty
from tests.conftest import MIGRATIONS_DIR
from tests.test_deliveries import upload_bill

ALL = ["kh-014", "kh-021", "sus-006"]


def project_ids(client, headers):
    res = client.get("/api/projects", headers=headers)
    assert res.status_code == 200
    return [p["id"] for p in res.get_json()["projects"]]


def set_projects(client, login, user_id, ids):
    return client.put(f"/api/admin/users/{user_id}/projects", json={"projectIds": ids}, headers=login("admin"))


def supervisor_id(client, login):
    users = client.get("/api/admin/users", headers=login("admin")).get_json()["users"]
    return next(u["id"] for u in users if u["role"] == "supervisor")


def test_the_demo_supervisor_starts_with_every_starter_project(client, login):
    assert project_ids(client, login("supervisor")) == ALL


def test_a_supervisor_sees_only_their_projects_and_the_office_sees_all(client, login):
    assert set_projects(client, login, supervisor_id(client, login), ["kh-021"]).status_code == 200
    assert project_ids(client, login("supervisor")) == ["kh-021"]
    assert project_ids(client, login("accountant")) == ALL
    assert project_ids(client, login("admin")) == ALL


def test_an_unassigned_project_is_closed_to_the_supervisor(client, login, app):
    sid = supervisor_id(client, login)
    set_projects(client, login, sid, ["kh-021"])
    supervisor = login("supervisor")

    assert client.get("/api/projects/kh-014", headers=supervisor).status_code == 403
    assert client.get("/api/projects/kh-014/deliveries", headers=supervisor).status_code == 403
    before = set(os.listdir(app.config["UPLOAD_DIR"])) if os.path.isdir(app.config["UPLOAD_DIR"]) else set()
    res = upload_bill(client, supervisor, project_id="kh-014")
    assert res.status_code == 403
    assert "not assigned" in res.get_json()["error"]
    after = set(os.listdir(app.config["UPLOAD_DIR"])) if os.path.isdir(app.config["UPLOAD_DIR"]) else set()
    assert after == before  # refused before any photo was stored

    # Their own project still works.
    assert client.get("/api/projects/kh-021", headers=supervisor).status_code == 200
    assert upload_bill(client, supervisor, project_id="kh-021").status_code == 201


def test_a_supervisors_own_bills_stay_in_my_bills_after_a_project_is_removed(client, login):
    supervisor = login("supervisor")
    bill = upload_bill(client, supervisor, project_id="kh-014").get_json()["delivery"]
    set_projects(client, login, supervisor_id(client, login), ["kh-021"])

    mine = client.get("/api/deliveries", headers=supervisor).get_json()["deliveries"]
    assert [d["id"] for d in mine] == [bill["id"]]
    assert client.get(f"/api/deliveries/{bill['id']}", headers=supervisor).status_code == 200


def test_a_refused_bill_sends_once_the_project_is_assigned_again(client, login):
    sid = supervisor_id(client, login)
    set_projects(client, login, sid, [])
    supervisor = login("supervisor")
    assert project_ids(client, supervisor) == []
    assert upload_bill(client, supervisor, project_id="kh-014").status_code == 403  # the phone keeps it
    set_projects(client, login, sid, ["kh-014"])
    assert upload_bill(client, supervisor, project_id="kh-014").status_code == 201


def test_the_office_can_still_open_and_review_every_project(client, login):
    set_projects(client, login, supervisor_id(client, login), [])
    accountant = login("accountant")
    for pid in ALL:
        assert client.get(f"/api/projects/{pid}", headers=accountant).status_code == 200
        assert client.get(f"/api/projects/{pid}/deliveries", headers=accountant).status_code == 200


def test_the_admin_sets_the_whole_list(client, login):
    sid = supervisor_id(client, login)
    res = set_projects(client, login, sid, ["sus-006", "kh-014", "kh-014"])
    assert res.status_code == 200
    assert res.get_json() == {"projectIds": ["kh-014", "sus-006"]}
    listed = next(u for u in client.get("/api/admin/users", headers=login("admin")).get_json()["users"] if u["id"] == sid)
    assert listed["projectIds"] == ["kh-014", "sus-006"]
    # Projects left out are removed.
    set_projects(client, login, sid, ["kh-021"])
    assert project_ids(client, login("supervisor")) == ["kh-021"]


def test_bad_project_lists_are_refused(client, login):
    sid = supervisor_id(client, login)
    assert set_projects(client, login, sid, ["kh-999"]).status_code == 400
    assert client.put(f"/api/admin/users/{sid}/projects", json={"projectIds": "kh-014"}, headers=login("admin")).status_code == 400
    assert project_ids(client, login("supervisor")) == ALL  # unchanged


def test_only_supervisors_get_projects(client, login):
    users = client.get("/api/admin/users", headers=login("admin")).get_json()["users"]
    accountant = next(u for u in users if u["role"] == "accountant")
    assert "projectIds" not in accountant
    assert set_projects(client, login, accountant["id"], ["kh-014"]).status_code == 400


def test_only_the_admin_assigns_projects(client, login):
    sid = supervisor_id(client, login)
    for role in ("supervisor", "accountant"):
        res = client.put(f"/api/admin/users/{sid}/projects", json={"projectIds": []}, headers=login(role))
        assert res.status_code == 403
    assert project_ids(client, login("supervisor")) == ALL


def test_a_new_supervisor_gets_the_projects_chosen_when_created(client, login):
    res = client.post(
        "/api/admin/users",
        json={"name": "Suresh Kale", "phone": "+91 98200 00077", "role": "supervisor", "projectIds": ["kh-021"]},
        headers=login("admin"),
    )
    assert res.status_code == 201
    assert res.get_json()["user"]["projectIds"] == ["kh-021"]
    password = res.get_json()["temporaryPassword"]
    token = client.post("/api/auth/login", json={"phone": "+91 98200 00077", "password": password}).get_json()["token"]
    assert project_ids(client, {"Authorization": f"Bearer {token}"}) == ["kh-021"]

    # Without a choice, a new supervisor starts with none (the admin assigns them later).
    res = client.post(
        "/api/admin/users",
        json={"name": "Anil More", "phone": "+91 98200 00078", "role": "supervisor"},
        headers=login("admin"),
    )
    assert res.get_json()["user"]["projectIds"] == []
    # Unknown projects are refused and no user is created.
    res = client.post(
        "/api/admin/users",
        json={"name": "X", "phone": "+91 98200 00079", "role": "supervisor", "projectIds": ["nope"]},
        headers=login("admin"),
    )
    assert res.status_code == 400
    phones = [u["phone"] for u in client.get("/api/admin/users", headers=login("admin")).get_json()["users"]]
    assert "+91 98200 00079" not in phones


def test_the_migration_gives_existing_supervisors_every_project(tmp_path):
    # Live already has supervisors who saw every project: the day this ships they must keep them.
    app = create_app({"TESTING": True, "SQLALCHEMY_DATABASE_URI": f"sqlite:///{tmp_path / 'old.db'}"})
    with app.app_context():
        upgrade(directory=str(MIGRATIONS_DIR), revision="819e50798431")
        seed_if_empty()  # supervisor, accountant, admin and 3 projects, no assignments table yet
        upgrade(directory=str(MIGRATIONS_DIR))
        rows = db.session.execute(
            text("SELECT u.role, a.project_id FROM project_assignments a JOIN users u ON u.id = a.user_id ORDER BY 2")
        ).all()
        assert [tuple(r) for r in rows] == [("supervisor", p) for p in ALL]
        db.session.remove()
        db.engine.dispose()
