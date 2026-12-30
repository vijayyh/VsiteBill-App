"""A bill that arrives unread (photographed without signal) is read on the server."""

import io
from datetime import timedelta

import pytest

from siteverify import ocr, readings
from siteverify.extensions import db
from siteverify.models import Delivery, Notification, OcrScan, WaitingReading

from test_ocr import CHALLAN, cell, page

VENDOR = "SHREE GANESH BUILDING MATERIALS PVT LTD"


@pytest.fixture
def vision(app, monkeypatch):
    """A reader that sees CHALLAN on every photo; set vision["page"] to change it (or to an error)."""
    app.config["GOOGLE_VISION_API_KEY"] = "test-key"
    state = {"page": CHALLAN, "calls": 0}

    def read(photo):
        state["calls"] += 1
        if isinstance(state["page"], Exception):
            raise state["page"]
        return state["page"]

    monkeypatch.setattr(ocr, "_google_vision", read)
    return state


def send(client, headers, **fields):
    data = {"photo": (io.BytesIO(b"x"), "b.jpg"), "paymentPriority": "high", "readOnArrival": "1", **fields}
    res = client.post("/api/projects/kh-014/deliveries", data=data, headers=headers, content_type="multipart/form-data")
    assert res.status_code == 201, res.get_json()
    return res.get_json()["delivery"]


def read_now(app):
    with app.app_context():
        readings.read_waiting()


def another_try(app):
    with app.app_context():
        WaitingReading.query.update({"due_at": readings._now() - timedelta(seconds=1)})
        db.session.commit()
        readings.read_waiting()


def get(client, headers, bill):
    return client.get(f"/api/deliveries/{bill['id']}", headers=headers).get_json()["delivery"]


def history(client, headers, bill):
    return client.get(f"/api/deliveries/{bill['id']}/changes", headers=headers).get_json()["changes"]


def test_a_bill_with_only_a_photo_and_priority_is_filled_in_after_it_arrives(app, client, login, vision):
    supervisor, office = login("supervisor"), login("accountant")
    sent = send(client, supervisor)
    # The phone has its answer before anything is read.
    assert (sent["readingState"], sent["vendor"], vision["calls"]) == ("waiting", "", 0)
    with app.app_context():
        assert Notification.query.filter_by(kind="bill_new").one().body == "KH-PRJ-014 · Reading the photo…"

    read_now(app)
    bill = get(client, office, sent)
    assert bill["readingState"] == "done"
    assert (bill["vendor"], bill["invoiceNumber"], bill["billDate"]) == (VENDOR, "1187", "2026-10-02")
    assert (bill["poNumber"], bill["delivered"], bill["items"][0]["unit"]) == ("KH/PO/4471", 480, "Bags")
    assert (bill["billType"], bill["paymentPriority"], bill["status"]) == ("goods", "high", "PENDING")
    assert [(entry["action"], entry["changes"]) for entry in history(client, office, sent)] == [("read", []), ("sent", [])]
    with app.app_context():
        assert Notification.query.filter_by(kind="bill_new").one().body == f"KH-PRJ-014 · {VENDOR}"
        assert WaitingReading.query.count() == 0
        # Counted towards the month's readings.
        assert OcrScan.query.one().delivery_id == sent["id"]
    read_now(app)
    assert vision["calls"] == 1


def test_what_the_supervisor_typed_is_kept_and_differences_are_in_the_history(app, client, login, vision):
    office = login("accountant")
    sent = send(client, login("supervisor"), vendor="Shree Ganesh", items='[{"description": "Cement", "quantity": 470}]')
    read_now(app)
    bill = get(client, office, sent)
    assert (bill["vendor"], bill["delivered"], bill["invoiceNumber"]) == ("Shree Ganesh", 470, "1187")
    read = history(client, office, sent)[0]
    assert read["action"] == "read"
    changes = {change["field"]: (change["from"], change["to"]) for change in read["changes"]}
    assert changes["vendor"] == (VENDOR, "Shree Ganesh")
    assert changes["items.1.quantity"] == (480, 470)


LABOUR = page(
    cell(40, 30, "OM SAI LABOUR CONTRACTOR", h=26),
    cell(100, 270, "Description"),
    cell(420, 270, "Qty"),
    cell(500, 270, "Unit"),
    cell(100, 300, "Labour charges plastering"),
    cell(420, 300, "12"),
    cell(500, 300, "Days"),
)


@pytest.mark.parametrize(("sent_as", "expected"), [({}, "service"), ({"billType": "goods"}, "goods")])
def test_the_bill_type_is_read_unless_the_supervisor_chose_one(app, client, login, vision, sent_as, expected):
    vision["page"] = LABOUR
    sent = send(client, login("supervisor"), **sent_as)
    read_now(app)
    assert get(client, login("accountant"), sent)["billType"] == expected


def test_a_failed_reading_is_tried_again_and_then_given_up(app, client, login, vision):
    office = login("accountant")
    sent = send(client, login("supervisor"))
    good, vision["page"] = vision["page"], ocr.OcrError("down")
    read_now(app)
    assert get(client, office, sent)["readingState"] == "waiting"
    read_now(app)  # not its turn yet
    assert vision["calls"] == 1
    vision["page"] = good
    another_try(app)
    assert get(client, office, sent)["vendor"] == VENDOR

    other = send(client, login("supervisor"))
    vision["page"] = ocr.OcrError("down")
    for _ in range(readings.MAX_TRIES + 2):
        another_try(app)
    assert vision["calls"] == 2 + readings.MAX_TRIES
    assert get(client, office, other)["readingState"] == "failed"
    with app.app_context():
        assert Notification.query.filter(Notification.link.endswith(f"/{other['id']}")).one().body.endswith("Vendor not entered")


def test_a_bill_the_office_filled_in_first_is_left_alone(app, client, login, vision):
    office = login("accountant")
    sent = send(client, login("supervisor"))
    url = f"/api/deliveries/{sent['id']}"
    # Only the payment priority: still to be read.
    assert client.patch(url, json={"paymentPriority": "low"}, headers=office).status_code == 200
    assert get(client, office, sent)["readingState"] == "waiting"

    def office_saves_meanwhile(photo):
        assert client.patch(url, json={"vendor": "Typed", "invoiceNumber": ""}, headers=office).status_code == 200
        return CHALLAN

    ocr._google_vision = office_saves_meanwhile  # the fixture's monkeypatch puts the real one back
    read_now(app)
    bill = get(client, office, sent)
    assert (bill["vendor"], bill["invoiceNumber"], bill["items"], bill["readingState"]) == ("Typed", None, [], None)
    with app.app_context():
        assert Notification.query.filter_by(kind="bill_new").one().body == "KH-PRJ-014 · Typed"


def test_a_photo_with_no_writing_is_marked_unclear(app, client, login, vision):
    vision["page"] = page(cell(10, 10, "a 1"))
    sent = send(client, login("supervisor"))
    read_now(app)
    bill = get(client, login("accountant"), sent)
    assert (bill["readingState"], bill["photoUnclear"], bill["vendor"]) == ("failed", True, "")


def test_pages_added_after_a_reading_are_read_too(app, client, login, vision, monkeypatch):
    """Page 1 was read on the phone, then the signal went: what that reading filled in may be
    replaced by the reading of every page, but not what the supervisor changed."""
    supervisor = login("supervisor")
    vision["page"] = page(*CHALLAN.lines[:-2], cell(520, 230, "Vehicle No: MH04"))
    scan = client.post(
        "/api/ocr/bill", data={"photo": (io.BytesIO(b"x"), "b.jpg")}, headers=supervisor, content_type="multipart/form-data"
    ).get_json()
    assert scan["fields"]["delivered"]["value"] == 480
    fuller = ocr.Reading("google", "enough words on this bill here", {
        **scan["fields"],
        "vendor": {"value": "Another Name", "confidence": 0.9},
        "items": {"value": [{"description": "Sand", "quantity": 5, "unit": None, "rate": None, "amount": None, "confidence": 0.9}], "confidence": 0.9},
    })
    monkeypatch.setattr(ocr, "read_bill_pages", lambda photos: (fuller, []))
    sent = send(
        client, supervisor, vendor="Corrected", ocrScanId=str(scan["scanId"]),
        items='[{"description": "OPC 53 Grade Cement 50kg", "quantity": "480", "unit": "Bags"}]',
    )
    read_now(app)
    bill = get(client, login("accountant"), sent)
    assert (bill["vendor"], bill["item"], bill["delivered"]) == ("Corrected", "Sand", 5)


def test_over_the_monthly_limit_nothing_is_read(app, client, login, vision):
    app.config["OCR_MONTHLY_LIMIT"] = 0
    sent = send(client, login("supervisor"))
    read_now(app)
    assert vision["calls"] == 0
    assert get(client, login("accountant"), sent)["readingState"] == "failed"


@pytest.mark.parametrize("configured", [True, False])
def test_older_apps_and_servers_without_a_reader_are_as_before(app, client, login, vision, configured):
    if not configured:
        app.config["GOOGLE_VISION_API_KEY"] = ""
    sent = send(client, login("supervisor"), readOnArrival="" if configured else "1")
    assert sent["readingState"] is None
    read_now(app)
    assert vision["calls"] == 0


def test_values_the_reader_was_unsure_of_are_marked_until_the_office_saves(app, client, login, vision):
    office = login("accountant")
    faint = [cell(100, 300, "OPC 53 Grade Cement 50kg", conf=0.5) if line.text.startswith("OPC") else line for line in CHALLAN.lines]
    faint = [cell(520, 170, "Challan No: 1187", conf=0.5) if line.text.startswith("Challan No") else line for line in faint]
    vision["page"] = page(*faint)
    sent = send(client, login("supervisor"))
    read_now(app)
    unsure = get(client, office, sent)["unsureFields"]
    assert "invoiceNumber" in unsure and "items.1" in unsure and "vendor" not in unsure
    url = f"/api/deliveries/{sent['id']}"
    client.patch(url, json={"paymentPriority": "low"}, headers=office)
    assert get(client, office, sent)["unsureFields"] == unsure
    client.patch(url, json={"invoiceNumber": "1188"}, headers=office)
    assert get(client, office, sent)["unsureFields"] == []


def test_the_same_waiting_bill_is_taken_once(app, client, login, vision):
    send(client, login("supervisor"))
    with app.app_context():
        assert readings._claim() is not None
        assert readings._claim() is None
