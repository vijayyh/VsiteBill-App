from types import SimpleNamespace

import pytest
from googleapiclient.errors import HttpError

from siteverify import drive
from siteverify.extensions import db
from siteverify.models import GoogleDriveAccount, Project, User

from conftest import PHONES


def connect_fake_drive(app):
    with app.app_context():
        admin = User.query.filter_by(phone=PHONES["admin"]).first()
        db.session.add(
            GoogleDriveAccount(
                email="bills@example.com",
                refresh_token="secret-refresh-token",
                root_folder_id="root123",
                shared_drive_id="sd1",
                shared_drive_name="Sustaniq Bills",
                connected_by_id=admin.id,
            )
        )
        db.session.get(Project, "kh-014").drive_folder_id = "folder014"
        db.session.commit()


def test_supervisors_cannot_see_drive_links(client, login):
    assert client.get("/api/office/drive").status_code == 401
    assert client.get("/api/office/drive", headers=login("supervisor")).status_code == 403


@pytest.mark.parametrize("role", ["accountant", "admin"])
def test_not_connected_is_reported(client, login, role):
    res = client.get("/api/office/drive", headers=login(role))
    assert res.status_code == 200
    assert res.get_json() == {"connected": False}


@pytest.mark.parametrize("role", ["accountant", "admin"])
def test_connected_drive_links_without_secrets(app, client, login, role):
    connect_fake_drive(app)
    res = client.get("/api/office/drive", headers=login(role))
    body = res.get_json()

    assert body["connected"] is True
    assert body["sharedDriveName"] == "Sustaniq Bills"
    assert body["rootFolderUrl"] == "https://drive.google.com/drive/folders/root123"
    assert body["projectFolderUrls"] == {"kh-014": "https://drive.google.com/drive/folders/folder014"}
    assert "secret-refresh-token" not in res.get_data(as_text=True)


def test_demo_projects_create_folder_under_demo_subfolder(app, monkeypatch):
    from siteverify import drive

    created = []

    class FakeFiles:
        def list(self, **kwargs):
            class Exec:
                def execute(self_inner):
                    return {"files": []}
            return Exec()

        def create(self, body=None, **kwargs):
            fid = f"id_{len(created) + 1}"
            created.append((body["name"], body.get("parents"), fid))

            class Exec:
                def execute(self_inner):
                    return {"id": fid}
            return Exec()

    class FakeService:
        def files(self):
            return FakeFiles()

    with app.app_context():
        admin = User.query.filter_by(phone=PHONES["admin"]).first()
        acc = GoogleDriveAccount(email="b@e.com", refresh_token="r", root_folder_id="root1", connected_by_id=admin.id)
        db.session.add(acc)
        real_proj = Project(id="real-01", code="REAL-01", name="Real Site")
        db.session.add(real_proj)
        db.session.commit()

        demo_proj = db.session.get(Project, "kh-014")
        drive._ensure_project_folder(FakeService(), acc, demo_proj)
        drive._ensure_project_folder(FakeService(), acc, real_proj)

    # Demo project created "Demo" under root1, then kh-014 under Demo; real_proj went directly under root1.
    assert created[0] == ("Demo", ["root1"], "id_1")
    assert created[1] == ("KH-PRJ-014 — Andheri Metro Depot, Phase 2", ["id_1"], "id_2")
    assert created[2] == ("REAL-01 — Real Site", ["root1"], "id_3")


@pytest.mark.parametrize(
    "method,path",
    [
        ("get", "/api/admin/drive/connect"),
        ("post", "/api/admin/drive/disconnect"),
        ("get", "/api/admin/drive/shared-drives"),
        ("post", "/api/admin/drive/shared-drive"),
    ],
)
def test_accountants_still_cannot_change_the_drive_connection(client, login, method, path):
    res = getattr(client, method)(path, headers=login("accountant"), json={})
    assert res.status_code == 403


def _fake_drives_service(monkeypatch, *, drives=None, error_status=None, error_content=b""):
    class FakeDrives:
        def list(self, **kwargs):
            class Exec:
                def execute(self_inner):
                    if error_status is not None:
                        raise HttpError(SimpleNamespace(status=error_status, reason="Error"), error_content)
                    return {"drives": drives or []}
            return Exec()

    class FakeService:
        def drives(self):
            return FakeDrives()

    monkeypatch.setattr(drive, "_service", lambda: FakeService())


def test_shared_drives_returns_empty_list_when_google_answers_403(app, client, login, monkeypatch):
    connect_fake_drive(app)
    _fake_drives_service(monkeypatch, error_status=403, error_content=b"insufficientPermissions")

    res = client.get("/api/admin/drive/shared-drives", headers=login("admin"))
    assert res.status_code == 200
    assert res.get_json() == {"sharedDrives": []}


def test_shared_drives_does_not_swallow_other_google_errors(app, client, login, monkeypatch):
    connect_fake_drive(app)
    _fake_drives_service(monkeypatch, error_status=500, error_content=b"backendError")

    with pytest.raises(HttpError):
        client.get("/api/admin/drive/shared-drives", headers=login("admin"))


def test_shared_drives_lists_two_drives(app, client, login, monkeypatch):
    connect_fake_drive(app)
    _fake_drives_service(
        monkeypatch,
        drives=[
            {"id": "sd1", "name": "Sustaniq Bills"},
            {"id": "sd2", "name": "Archive"},
        ],
    )

    res = client.get("/api/admin/drive/shared-drives", headers=login("admin"))
    assert res.status_code == 200
    assert res.get_json() == {
        "sharedDrives": [
            {"id": "sd1", "name": "Sustaniq Bills"},
            {"id": "sd2", "name": "Archive"},
        ]
    }
