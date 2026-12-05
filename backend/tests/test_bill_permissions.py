"""Who may see and change which bills, and validation of review edits."""
import pytest

from tests.test_deliveries import upload_bill


def _make_user(client, login, name, phone, role, project_ids=()):
    admin = login("admin")
    payload = {"name": name, "phone": phone, "role": role}
    if project_ids:
        payload["projectIds"] = list(project_ids)
    res = client.post("/api/admin/users", json=payload, headers=admin)
    assert res.status_code == 201
    password = res.get_json()["temporaryPassword"]
    token = client.post("/api/auth/login", json={"phone": phone, "password": password}).get_json()["token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def real_project(client, login):
    res = client.post("/api/admin/projects", json={"code": "REAL-01", "name": "Real Site"}, headers=login("admin"))
    assert res.status_code == 201
    return res.get_json()["project"]["id"]


@pytest.fixture
def second_supervisor(client, login, real_project):
    """Headers for a second supervisor, created by the admin on a real project."""
    return _make_user(client, login, "Suresh Kale", "+91 98200 00077", "supervisor", [real_project])


def test_supervisor_cannot_review_their_own_bill(client, login):
    supervisor = login("supervisor")
    bill_id = upload_bill(client, supervisor).get_json()["delivery"]["id"]

    res = client.patch(f"/api/deliveries/{bill_id}", json={"status": "MATCHED"}, headers=supervisor)
    assert res.status_code == 403
    bill = client.get(f"/api/deliveries/{bill_id}", headers=login("accountant")).get_json()["delivery"]
    assert bill["status"] == "PENDING"


def test_supervisor_cannot_see_or_edit_another_supervisors_bill(client, login, real_project, second_supervisor):
    other_bill = upload_bill(client, second_supervisor, project_id=real_project, vendor="Other site vendor").get_json()[
        "delivery"
    ]["id"]
    supervisor = _make_user(client, login, "First Sup", "+91 98200 00076", "supervisor", [real_project])

    assert client.get(f"/api/deliveries/{other_bill}", headers=supervisor).status_code == 404
    assert client.patch(f"/api/deliveries/{other_bill}", json={"vendor": "x"}, headers=supervisor).status_code == 403
    # The project list hides it too, even without ?uploadedByMe=1.
    listed = client.get(f"/api/projects/{real_project}/deliveries", headers=supervisor).get_json()["deliveries"]
    assert other_bill not in [b["id"] for b in listed]


def test_supervisor_can_still_open_their_own_bill(client, login):
    supervisor = login("supervisor")
    bill_id = upload_bill(client, supervisor).get_json()["delivery"]["id"]
    assert client.get(f"/api/deliveries/{bill_id}", headers=supervisor).status_code == 200


def test_office_still_sees_every_supervisors_bills(client, login, real_project, second_supervisor):
    first = _make_user(client, login, "First Sup", "+91 98200 00076", "supervisor", [real_project])
    upload_bill(client, first, project_id=real_project)
    upload_bill(client, second_supervisor, project_id=real_project)
    for role, phone in (("accountant", "+91 98200 00075"), ("admin", "+91 98200 00074")):
        headers = _make_user(client, login, f"Real {role}", phone, role)
        listed = client.get(f"/api/projects/{real_project}/deliveries", headers=headers).get_json()["deliveries"]
        assert len(listed) == 2


def test_supervisor_cannot_save_to_drive(client, login):
    supervisor = login("supervisor")
    bill_id = upload_bill(client, supervisor).get_json()["delivery"]["id"]
    assert client.post(f"/api/deliveries/{bill_id}/save-to-drive", headers=supervisor).status_code == 403


@pytest.mark.parametrize("bad", ["abc", [1], {"n": 1}, True, -5])
def test_review_rejects_quantities_that_are_not_numbers(client, login, bad):
    bill_id = upload_bill(client, login("supervisor")).get_json()["delivery"]["id"]
    accountant = login("accountant")

    res = client.patch(f"/api/deliveries/{bill_id}", json={"ordered": bad, "vendor": "Changed"}, headers=accountant)
    assert res.status_code == 400
    # Nothing in the request was applied.
    bill = client.get(f"/api/deliveries/{bill_id}", headers=accountant).get_json()["delivery"]
    assert bill["vendor"] == "UltraTech Cement"
    assert bill["ordered"] is None


def test_review_accepts_numeric_strings_and_clearing(client, login):
    bill_id = upload_bill(client, login("supervisor")).get_json()["delivery"]["id"]
    accountant = login("accountant")

    bill = client.patch(f"/api/deliveries/{bill_id}", json={"ordered": "500"}, headers=accountant).get_json()["delivery"]
    assert bill["ordered"] == 500
    bill = client.patch(f"/api/deliveries/{bill_id}", json={"ordered": None}, headers=accountant).get_json()["delivery"]
    assert bill["ordered"] is None


def test_review_rejects_non_text_fields(client, login):
    bill_id = upload_bill(client, login("supervisor")).get_json()["delivery"]["id"]
    res = client.patch(f"/api/deliveries/{bill_id}", json={"vendor": 42}, headers=login("accountant"))
    assert res.status_code == 400
