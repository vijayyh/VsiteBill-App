"""Bank details in boxes (remembered per vendor, or read off the bill photo), the TDS rate, and
telling a goods bill from a service bill. Names and numbers are made up."""

import pytest

from siteverify import bank
from siteverify.extensions import db
from siteverify.models import OcrScan, PaymentApproval, User, VendorBankDetails
from siteverify.ocr import parse_page

from test_ocr import cell, page, value
from test_payment_sheet import APPROVAL, approve, connect, matched_bill, sheet  # noqa: F401 (fixture)

BOXES = {
    "accountName": "Shree Ganesh Traders",
    "accountNumber": "5020 0012 3456 78",
    "ifsc": "hdfc0001234",
    "bankName": "HDFC Bank",
    "branch": "Andheri East",
}
WITH_BOXES = {"category": "Labour", "bank": BOXES, "amountOnHold": "", "tds": "7114", "tdsRate": 1}


def defaults(client, login, bill):
    return client.get(f"/api/deliveries/{bill['id']}/payment", headers=login("accountant")).get_json()


# ── The bank module ─────────────────────────────────────────────────────────────────────────────


def test_vendors_are_matched_on_a_loose_name():
    assert bank.vendor_key("M/s. Mehta Trading Co.") == "mehta trading"
    assert bank.vendor_key("  MEHTA   TRADING  ") == "mehta trading"
    assert bank.vendor_key("UltraTech Cement Ltd") == bank.vendor_key("ultratech cement")
    assert bank.vendor_key("Om Sai Pvt. Ltd.") == "om sai"
    assert bank.vendor_key("Co") == "co"  # nothing left after the ending: the name stays


def test_boxes_are_tidied_and_wrong_numbers_refused():
    tidy = bank.clean(BOXES)
    assert tidy["accountNumber"] == "50200012345678"
    assert tidy["ifsc"] == "HDFC0001234"
    with pytest.raises(bank.BankError, match="IFSC"):
        bank.clean({**BOXES, "ifsc": "HDFC1234"})
    with pytest.raises(bank.BankError, match="account number"):
        bank.clean({**BOXES, "accountNumber": "12 34"})
    assert bank.is_empty(bank.clean({}))


def test_details_typed_as_one_block_are_split_into_the_boxes():
    fields = bank.from_text("HDFC 50200012345678, IFSC HDFC0001234")
    assert fields["accountNumber"] == "50200012345678"
    assert fields["ifsc"] == "HDFC0001234"
    assert fields["bankName"] == "HDFC Bank"
    assert fields["accountName"] == "HDFC"  # what's left is kept, nothing typed is lost


# ── Approving with the boxes ────────────────────────────────────────────────────────────────────


def test_the_boxes_go_to_the_sheet_as_one_cell_and_are_remembered_for_the_vendor(app, client, login, sheet):
    connect(client, login)
    first = matched_bill(client, login, vendor="M/s. Shree Ganesh Traders")
    res = approve(client, login, first, WITH_BOXES)
    assert res.status_code == 200
    assert res.get_json()["delivery"]["payment"]["tdsRate"] == 1
    cells = [c for c in sheet.rows[4] if isinstance(c, str) and "A/c no" in c]
    assert cells == [
        "'Name: Shree Ganesh Traders\nA/c no: 50200012345678\nIFSC: HDFC0001234\nBank: HDFC Bank, Andheri East"
    ]

    # The same vendor, written differently on the next bill.
    second = matched_bill(client, login, vendor="SHREE GANESH TRADERS")
    found = defaults(client, login, second)
    assert found["bankSource"] == "remembered"
    assert found["bank"] == bank.clean(BOXES)
    with app.app_context():
        assert VendorBankDetails.query.count() == 1


def test_details_saved_as_one_block_before_the_boxes_still_fill_them(app, client, login, sheet):
    connect(client, login)
    approve(client, login, matched_bill(client, login))  # an older app: one block of text
    found = defaults(client, login, matched_bill(client, login, vendor="UltraTech Cement Ltd."))
    assert found["bankDetails"] == APPROVAL["bankDetails"]
    assert found["bank"]["accountNumber"] == "50200012345678"
    assert found["bank"]["ifsc"] == "HDFC0001234"
    assert found["bankSource"] == "remembered"


def test_a_wrong_ifsc_is_refused_before_anything_is_written(app, client, login, sheet):
    connect(client, login)
    bill = matched_bill(client, login)
    res = approve(client, login, bill, {**WITH_BOXES, "bank": {**BOXES, "ifsc": "HDFC000123"}})
    assert res.status_code == 400
    assert "IFSC" in res.get_json()["error"]
    assert not any(sheet.rows.get(4, []))
    with app.app_context():
        assert PaymentApproval.query.count() == 0


def test_a_tds_rate_out_of_range_is_refused(client, login, sheet):
    connect(client, login)
    res = approve(client, login, matched_bill(client, login), {**WITH_BOXES, "tdsRate": 45})
    assert res.status_code == 400


def test_no_rate_is_kept_without_a_tds(client, login, sheet):
    connect(client, login)
    res = approve(client, login, matched_bill(client, login), {**WITH_BOXES, "tds": "", "tdsRate": 1})
    assert res.get_json()["delivery"]["payment"]["tdsRate"] is None


def test_bank_details_read_off_the_bill_fill_the_form_for_a_new_vendor(app, client, login, sheet):
    bill = matched_bill(client, login, vendor="Patil Hardware Co")
    read = {"accountName": "", "accountNumber": "31234500098765", "ifsc": "SBIN0004321", "bankName": "State Bank of India", "branch": "Vashi"}
    with app.app_context():
        supervisor = User.query.filter_by(role="supervisor").first()
        db.session.add(
            OcrScan(user_id=supervisor.id, delivery_id=bill["id"], provider="test", reading={"bank": {"value": read, "confidence": 0.9}})
        )
        db.session.commit()
    found = defaults(client, login, bill)
    assert found["bankSource"] == "photo"
    assert found["bank"] == {**read, "accountName": "Patil Hardware Co"}  # the seller's own account
    assert found["photoBank"] == found["bank"]


def test_with_nothing_remembered_or_read_the_boxes_are_empty(client, login, sheet):
    found = defaults(client, login, matched_bill(client, login, vendor="Someone New"))
    assert found["bankSource"] is None
    assert bank.is_empty(found["bank"])
    assert found["photoBank"] is None


# ── Reading the bill ────────────────────────────────────────────────────────────────────────────


def read(app, *cells):
    with app.app_context():
        return parse_page(page(*cells))


def test_the_sellers_bank_block_is_read(app):
    fields = read(
        app,
        cell(40, 30, "SHREE GANESH TRADERS", h=24),
        cell(400, 700, "Company's Bank Details", h=11),
        cell(400, 715, "Bank Name", h=9),
        cell(520, 716, ": State Bank of India - CA A/c 31234567890", h=10),
        cell(400, 730, "A/c No.", h=9),
        cell(520, 731, ": 31234567890", h=10),
        cell(400, 745, "Branch & IFS Code: Vashi & SBIN0001234", h=10),
        cell(40, 760, "PAN : ABCPG1234K", h=10),
    )
    assert value(fields, "bank") == {
        "accountName": "",
        "accountNumber": "31234567890",
        "ifsc": "SBIN0001234",
        "bankName": "State Bank of India",
        "branch": "Vashi",
    }


def test_a_word_shaped_like_an_ifsc_is_not_one(app):
    fields = read(
        app,
        cell(40, 30, "SHREE GANESH TRADERS", h=24),
        cell(40, 60, "MUNICIPAL CORPORATION ROAD", h=12),
        cell(40, 80, "A/c No: 31234567890  IFSC SBIN0001234", h=12),
    )
    assert value(fields, "bank")["ifsc"] == "SBIN0001234"


def test_a_bill_without_bank_details_has_none(app):
    fields = read(app, cell(40, 30, "SHREE GANESH TRADERS", h=24), cell(40, 60, "Phone 0000000000", h=12))
    assert value(fields, "bank") is None


def table(*lines):
    """A goods table with the given item names, one row each."""
    cells = [
        cell(40, 30, "OM SAI CONSTRUCTION SERVICES", h=24),
        cell(40, 100, "Sr", h=11),
        cell(80, 100, "Description", h=11),
        cell(400, 100, "Qty", h=11),
        cell(470, 100, "Rate", h=11),
        cell(560, 100, "Amount", h=11),
    ]
    for i, name in enumerate(lines):
        y = 125 + 22 * i
        cells += [cell(40, y, str(i + 1)), cell(80, y, name), cell(400, y, "10"), cell(470, y, "900"), cell(560, y, "9000")]
    return cells


def test_a_labour_bill_is_a_service_bill(app):
    fields = read(app, *table("Mason work", "Helper", "Bar bender labour"))
    assert value(fields, "billType") == "service"
    assert fields["billType"]["confidence"] >= 0.85


def test_a_materials_bill_with_a_transport_line_is_a_goods_bill(app):
    fields = read(app, *table("OPC 53 Cement", "TMT Bar 12mm", "River Sand", "Transport Charges"))
    assert value(fields, "billType") == "goods"


def test_goods_and_services_in_the_heading_doesnt_make_a_service_bill(app):
    fields = read(app, cell(80, 80, "Description of Goods and Services", h=11), *table("PVC Pipe 4 inch", "Elbow 4 inch"))
    assert value(fields, "billType") == "goods"


def test_without_a_table_labour_words_still_tell(app):
    fields = read(
        app,
        cell(40, 30, "RAMESH KUMAR", h=24),
        cell(40, 70, "LABOUR PAYMENT BILL", h=16),
        cell(40, 100, "Total man days: 42   Wages paid for the week", h=12),
    )
    assert value(fields, "billType") == "service"
