"""A bill is a goods bill or a service bill (labour, hire, repairs). The supervisor says which when
sending; the office sees it and can correct it. A service bill's rows also carry workers."""

import json

from siteverify.ocr import parse_page

from test_ocr import cell, page, value
from tests.test_deliveries import upload_bill

LABOUR = [
    {"description": "Plastering labour, 2nd floor", "workers": 6, "quantity": 12, "unit": "Days", "rate": 800, "amount": 57600},
    {"description": "JCB hire", "workers": None, "quantity": 9, "unit": "Hours", "rate": 1200, "amount": 10800},
]


def test_a_bill_is_a_goods_bill_unless_said_otherwise(client, login):
    bill = upload_bill(client, login("supervisor")).get_json()["delivery"]
    assert bill["billType"] == "goods"
    assert bill["items"][0]["workers"] is None


def test_a_service_bill_keeps_its_type_and_workers(client, login):
    res = upload_bill(client, login("supervisor"), billType="service", items=json.dumps(LABOUR))
    assert res.status_code == 201
    bill = res.get_json()["delivery"]
    assert bill["billType"] == "service"
    assert bill["items"] == LABOUR
    # The summary works as for goods: the names, and the days/hours added up.
    assert bill["item"] == "Plastering labour, 2nd floor, JCB hire"
    assert bill["delivered"] == 21
    # The office sees the same.
    seen = client.get(f"/api/deliveries/{bill['id']}", headers=login("accountant")).get_json()["delivery"]
    assert seen["billType"] == "service"
    assert seen["items"][0]["workers"] == 6


def test_an_unknown_type_from_the_phone_is_a_goods_bill(client, login):
    # Sending is lenient (a bill is never lost over a bad value).
    bill = upload_bill(client, login("supervisor"), billType="nonsense").get_json()["delivery"]
    assert bill["billType"] == "goods"


def test_the_office_can_correct_the_type_and_it_is_recorded(client, login):
    bill = upload_bill(client, login("supervisor")).get_json()["delivery"]
    office = login("accountant")
    res = client.patch(f"/api/deliveries/{bill['id']}", json={"billType": "service", "items": LABOUR}, headers=office)
    assert res.status_code == 200
    assert res.get_json()["delivery"]["billType"] == "service"
    changes = client.get(f"/api/deliveries/{bill['id']}/changes", headers=office).get_json()["changes"][0]["changes"]
    assert {"field": "billType", "from": "goods", "to": "service"} in changes
    assert {"field": "items.1.workers", "from": None, "to": 6} in changes


def test_the_office_cannot_save_an_unknown_type(client, login):
    bill = upload_bill(client, login("supervisor")).get_json()["delivery"]
    res = client.patch(f"/api/deliveries/{bill['id']}", json={"billType": "other"}, headers=login("accountant"))
    assert res.status_code == 400
    assert client.get(f"/api/deliveries/{bill['id']}", headers=login("accountant")).get_json()["delivery"]["billType"] == "goods"


def test_workers_must_be_a_number(client, login):
    bill = upload_bill(client, login("supervisor")).get_json()["delivery"]
    rows = [{"description": "Labour", "workers": "six", "quantity": 2}]
    res = client.patch(f"/api/deliveries/{bill['id']}", json={"items": rows}, headers=login("accountant"))
    assert res.status_code == 400


# ── Reading a service bill's photo ──────────────────────────────────────────────────────────────

LABOUR_BILL = (
    cell(40, 30, "OM SAI LABOUR CONTRACTOR", h=26),
    cell(40, 70, "Shop 3, Kurla West, Mumbai 400070"),
    cell(40, 120, "To, M/s KH Group"),
    cell(520, 120, "Bill No: 214"),
    cell(520, 140, "Date: 05/11/2026"),
    cell(40, 200, "Sr"),
    cell(100, 200, "Description of Work"),
    cell(380, 200, "Workers"),
    cell(480, 200, "Days"),
    cell(560, 200, "Rate"),
    cell(650, 200, "Amount"),
    cell(40, 230, "1"),
    cell(100, 230, "Plastering labour"),
    cell(380, 230, "6"),
    cell(480, 230, "12"),
    cell(560, 230, "800"),
    cell(650, 230, "57600"),
    cell(40, 260, "2"),
    cell(100, 260, "Shuttering helpers"),
    cell(380, 260, "4"),
    cell(480, 260, "5"),
    cell(560, 260, "650"),
    cell(650, 260, "13000"),
    cell(100, 300, "Total"),
    cell(650, 300, "70600"),
)


def test_a_labour_bill_table_is_read_with_its_workers_and_days(app):
    with app.app_context():
        fields = parse_page(page(*LABOUR_BILL))
    rows = value(fields, "items")
    assert [(r["description"], r.get("workers"), r["quantity"], r["rate"], r["amount"]) for r in rows] == [
        ("Plastering labour", 6, 12, 800, 57600),
        ("Shuttering helpers", 4, 5, 650, 13000),
    ]


def test_credit_days_are_not_a_table(app):
    # "Days" with no description heading beside it is not a column of days worked.
    with app.app_context():
        fields = parse_page(
            page(
                cell(40, 30, "PATIL HARDWARE", h=26),
                cell(40, 120, "To, M/s KH Group"),
                cell(40, 200, "Payment within 30"),
                cell(220, 200, "Days"),
                cell(220, 230, "45"),
            )
        )
    assert value(fields, "items") is None


def test_a_goods_reading_has_no_workers(app):
    from test_ocr import CHALLAN

    with app.app_context():
        fields = parse_page(CHALLAN)
    assert all("workers" not in row for row in value(fields, "items"))
