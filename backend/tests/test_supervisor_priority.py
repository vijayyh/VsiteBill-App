"""The supervisor says how soon a bill should be paid when sending it (Urgent, This Week, This
Month, Later). That sets its due date; the office sees both and can change them, and paying order
works as before (priority first, then the earliest due date)."""

from datetime import date

import pytest

from siteverify import bills, payment_queue
from tests.test_deliveries import upload_bill

WEDNESDAY = date(2026, 11, 11)


@pytest.mark.parametrize(
    "priority, due",
    [
        ("critical", date(2026, 11, 11)),  # Urgent: due the same day
        ("high", date(2026, 11, 15)),  # This Week: its Sunday
        ("medium", date(2026, 11, 30)),  # This Month: its last day
        ("low", None),  # Later: the bill date + the credit period, as before
        (None, None),  # not chosen: the same
    ],
)
def test_each_priority_means_a_due_date(priority, due):
    assert bills.due_date_for(priority, WEDNESDAY) == due


def test_this_week_chosen_on_a_sunday_is_due_that_day():
    assert bills.due_date_for("high", date(2026, 11, 15)) == date(2026, 11, 15)


def test_the_supervisors_priority_sets_the_due_date(client, login, monkeypatch):
    monkeypatch.setattr(payment_queue, "today", lambda: WEDNESDAY)
    bill = upload_bill(client, login("supervisor"), paymentPriority="high", billDate="2026-11-01").get_json()["delivery"]
    assert bill["paymentPriority"] == "high"
    assert bill["dueDate"] == "2026-11-15"
    assert bill["dueDateDefault"] is False
    # The office sees the same.
    seen = client.get(f"/api/deliveries/{bill['id']}", headers=login("accountant")).get_json()["delivery"]
    assert (seen["paymentPriority"], seen["dueDate"]) == ("high", "2026-11-15")


def test_later_keeps_the_usual_due_date(client, login):
    bill = upload_bill(client, login("supervisor"), paymentPriority="low", billDate="2026-11-01").get_json()["delivery"]
    assert bill["paymentPriority"] == "low"
    assert bill["dueDate"] == "2026-12-01"  # bill date + 30 days
    assert bill["dueDateDefault"] is True


def test_a_bill_without_a_priority_is_unassigned(client, login):
    bill = upload_bill(client, login("supervisor")).get_json()["delivery"]
    assert bill["paymentPriority"] is None


def test_an_unknown_priority_from_the_phone_is_left_unassigned(client, login):
    # Sending is lenient (a bill is never lost over a bad value).
    res = upload_bill(client, login("supervisor"), paymentPriority="asap")
    assert res.status_code == 201
    assert res.get_json()["delivery"]["paymentPriority"] is None


def test_the_office_changing_the_priority_moves_the_due_date(client, login, monkeypatch):
    monkeypatch.setattr(payment_queue, "today", lambda: WEDNESDAY)
    bill = upload_bill(client, login("supervisor"), paymentPriority="medium").get_json()["delivery"]
    assert bill["dueDate"] == "2026-11-30"
    office = login("accountant")
    saved = client.patch(f"/api/deliveries/{bill['id']}", json={"paymentPriority": "critical"}, headers=office).get_json()
    assert (saved["delivery"]["paymentPriority"], saved["delivery"]["dueDate"]) == ("critical", "2026-11-11")
    changes = client.get(f"/api/deliveries/{bill['id']}/changes", headers=office).get_json()["changes"][0]["changes"]
    assert {"field": "paymentPriority", "from": "medium", "to": "critical"} in changes
    assert {"field": "dueDate", "from": "2026-11-30", "to": "2026-11-11"} in changes


def test_the_supervisors_choice_is_in_the_history(client, login):
    bill = upload_bill(client, login("supervisor"), paymentPriority="critical").get_json()["delivery"]
    entry = client.get(f"/api/deliveries/{bill['id']}/changes", headers=login("accountant")).get_json()["changes"][0]
    assert entry["action"] == "sent" and entry["by"]["role"] == "supervisor"


def test_supervisors_still_cannot_change_a_sent_bills_priority(client, login):
    bill = upload_bill(client, login("supervisor"), paymentPriority="low").get_json()["delivery"]
    res = client.patch(f"/api/deliveries/{bill['id']}", json={"paymentPriority": "critical"}, headers=login("supervisor"))
    assert res.status_code == 403
