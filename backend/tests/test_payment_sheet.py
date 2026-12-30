import json
import re

import pytest
import requests
from google.auth.exceptions import RefreshError
from sqlalchemy.orm import Session

from siteverify import drive, payment_sheet
from siteverify.extensions import db
from siteverify.models import Delivery, GoogleDriveAccount, PaymentApproval, PaymentSheet
from test_deliveries import upload_bill

HEADINGS = [
    "Pay ID", "Date Added", "Site", "Category", "Payee Name", "Bank Details", "Bill Amount", "Amount on hold",
    "Advance", "TDS", "Payable Amount", "PDF Ref", "Status", "View Invoices", "Pay Receipts", "⚠ Duplicate Check",
]
LINK = "https://docs.google.com/spreadsheets/d/1Kxrw73xCv1Y5fSE8TqCH_TESTSHEET01/edit?pli=1&gid=0#gid=0"


class FakeSheet:
    """A payment register laid out like the real one: a title, a colour legend, headings in row 3."""

    def __init__(self, existing=()):
        self.rows = {1: ["PAYMENT REGISTER"], 2: ["Yellow = site/accountant fills"], 3: list(HEADINGS)}
        for row in existing:
            self.rows[max(self.rows) + 1] = row
        self.formulas = {}
        self.fail = False
        self.rules = []  # conditional formatting, in priority order
        self.requests = []

    def metadata(self, spreadsheet_id):
        return {"properties": {"title": "SiteVerify_Demo_Register"}, "sheets": [{"properties": {"sheetId": 0, "title": "Sheet1"}}]}

    def read(self, spreadsheet_id, cell_range):
        if cell_range.endswith("A1:AZ15"):
            return [self.rows.get(n, []) for n in range(1, 16)]
        first = int(re.search(r"A(\d+):A$", cell_range).group(1))
        return [[self.rows[n][0]] if self.rows[n] else [] for n in sorted(self.rows) if n >= first]

    def append(self, spreadsheet_id, cell_range, row):
        if self.fail:
            raise payment_sheet.SheetError("Google Sheets didn't respond properly. Try again in a minute.")
        number = max(self.rows) + 1
        self.rows[number] = row
        return number

    def update(self, spreadsheet_id, cells):
        for cell, value in cells.items():
            self.formulas[cell] = value
            if str(value).startswith("=") and "HYPERLINK" not in str(value):
                continue
            letter, number = re.search(r"!([A-Z]+)(\d+)$", cell).groups()
            row, index = self.rows[int(number)], ord(letter) - ord("A")
            row.extend([None] * (index + 1 - len(row)))
            row[index] = value

    def batch_get(self, spreadsheet_id, ranges, formulas=False):
        found = []
        for cell_range in ranges:
            whole_row = re.search(r"!(\d+):(\d+)$", cell_range)
            if whole_row:
                found.append([self.rows.get(int(whole_row.group(1)), [])])
                continue
            letter, first = re.search(r"!([A-Z]+)(\d+):[A-Z]+$", cell_range).groups()
            index = ord(letter) - ord("A")
            values = [row[index] if index < len(row) else None for n, row in sorted(self.rows.items()) if n >= int(first)]
            found.append([[value] if value not in (None, "") else [] for value in values])
        return found

    def clear(self, spreadsheet_id, ranges):
        for cell in ranges:
            letter, number = re.search(r"!([A-Z]+)(\d+)$", cell).groups()
            row, index = self.rows[int(number)], ord(letter) - ord("A")
            if index < len(row):
                row[index] = ""
            self.formulas.pop(cell, None)

    def conditional_formats(self, spreadsheet_id, gid):
        return list(self.rules)

    def batch(self, spreadsheet_id, requests):
        for request in requests:
            if "deleteConditionalFormatRule" in request:
                del self.rules[request["deleteConditionalFormatRule"]["index"]]
            elif "addConditionalFormatRule" in request:
                add = request["addConditionalFormatRule"]
                self.rules.insert(add["index"], add["rule"])
            else:
                self.requests.append(request)


@pytest.fixture
def sheet(app, monkeypatch):
    fake = FakeSheet()
    monkeypatch.setattr(payment_sheet, "_metadata", fake.metadata)
    monkeypatch.setattr(payment_sheet, "_read", fake.read)
    monkeypatch.setattr(payment_sheet, "_batch_get", fake.batch_get)
    monkeypatch.setattr(payment_sheet, "_append", fake.append)
    monkeypatch.setattr(payment_sheet, "_update", fake.update)
    monkeypatch.setattr(payment_sheet, "_clear", fake.clear)
    monkeypatch.setattr(payment_sheet, "_conditional_formats", fake.conditional_formats)
    monkeypatch.setattr(payment_sheet, "_batch", fake.batch)

    def fake_upload(project, delivery):
        delivery.drive_file_id = f"file{delivery.id}"
        delivery.drive_web_view_link = f"https://drive.google.com/file/d/file{delivery.id}/view"
        db.session.commit()
        return delivery

    monkeypatch.setattr(drive, "upload_delivery_photo", fake_upload)
    with app.app_context():
        db.session.add(
            GoogleDriveAccount(
                email="accounts@example.com",
                refresh_token="test",
                scopes=f"{payment_sheet.SHEETS_SCOPE} https://www.googleapis.com/auth/drive.file",
                connected_by_id=3,
            )
        )
        db.session.commit()
    return fake


def connect(client, login):
    return client.post("/api/payment-sheet", json={"link": LINK}, headers=login("admin"))


def matched_bill(client, login, **fields):
    bill = upload_bill(client, login("supervisor"), invoiceNumber="MRL/26-27/158", **fields).get_json()["delivery"]
    res = client.patch(
        f"/api/deliveries/{bill['id']}",
        json={"status": "MATCHED", "totalAmount": 711450, "ordered": 480},
        headers=login("accountant"),
    )
    assert res.status_code == 200
    return res.get_json()["delivery"]


APPROVAL = {"category": "Material", "bankDetails": "HDFC 50200012345678, IFSC HDFC0001234", "amountOnHold": "1,000", "tds": "7114.50"}


def approve(client, login, bill, body=APPROVAL, role="accountant"):
    return client.post(f"/api/deliveries/{bill['id']}/payment", json=body, headers=login(role))


# ── Connecting the sheet ────────────────────────────────────────────────────────────────────────


def test_the_admin_connects_the_sheet_by_its_link(client, login, sheet):
    res = connect(client, login)
    assert res.status_code == 200
    assert res.get_json()["sheet"]["title"] == "SiteVerify_Demo_Register"
    assert res.get_json()["sheet"]["tabTitle"] == "Sheet1"
    status = client.get("/api/payment-sheet", headers=login("accountant")).get_json()
    assert status["sheetsAllowed"] is True
    assert status["sheet"]["url"].startswith("https://docs.google.com/spreadsheets/d/1Kxrw73xCv1Y5fSE8TqCH_TESTSHEET01")
    assert "Material" in status["categories"]


def test_pay_ids_carry_on_from_the_sheet(app, client, login, sheet):
    sheet.rows[4] = ["PAY-0004", "2026-10-01"]
    sheet.rows[5] = ["PAY-0007"]
    connect(client, login)
    with app.app_context():
        assert PaymentSheet.query.one().next_pay_number == 8


def test_a_sheet_without_the_registers_headings_is_refused(client, login, sheet):
    sheet.rows[3] = ["Name", "Amount"]
    res = connect(client, login)
    assert res.status_code == 400
    assert "headings" in res.get_json()["error"]


def test_a_link_that_isnt_a_sheet_is_refused(client, login, sheet):
    res = client.post("/api/payment-sheet", json={"link": "https://example.com/x"}, headers=login("admin"))
    assert res.status_code == 400


def test_only_an_admin_connects_or_disconnects_the_sheet(client, login, sheet):
    assert client.post("/api/payment-sheet", json={"link": LINK}, headers=login("accountant")).status_code == 403
    assert client.delete("/api/payment-sheet", headers=login("accountant")).status_code == 403
    assert client.get("/api/payment-sheet", headers=login("supervisor")).status_code == 403


def test_google_connected_before_sheets_needs_connecting_again(app, client, login, sheet):
    with app.app_context():
        GoogleDriveAccount.query.one().scopes = None
        db.session.commit()
    assert client.get("/api/payment-sheet", headers=login("admin")).get_json()["sheetsAllowed"] is False


# ── Approving a bill for payment ────────────────────────────────────────────────────────────────


def test_approving_a_matched_bill_adds_its_row(app, client, login, sheet):
    connect(client, login)
    bill = matched_bill(client, login)
    res = approve(client, login, bill)
    assert res.status_code == 200
    payment = res.get_json()["delivery"]["payment"]
    assert payment["payId"] == "PAY-0001"
    assert payment["payable"] == 711450 - 1000 - 7114.5
    assert payment["sheetRow"] == 4
    assert payment["approvedBy"] == "Priya Deshmukh"

    row = sheet.rows[4]
    cell = dict(zip(HEADINGS, row))
    assert cell["Pay ID"] == "PAY-0001"
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", cell["Date Added"])
    assert cell["Site"] == "'KH-PRJ-014 · Andheri Metro Depot, Phase 2"
    assert cell["Category"] == "'Material"
    assert cell["Payee Name"] == "'UltraTech Cement"
    assert cell["Bank Details"] == "'HDFC 50200012345678, IFSC HDFC0001234"
    assert (cell["Bill Amount"], cell["Amount on hold"], cell["Advance"], cell["TDS"]) == (711450, 1000, 0, 7114.5)
    assert cell["PDF Ref"] == "'MRL/26-27/158"
    assert cell["View Invoices"] == f'=HYPERLINK("https://drive.google.com/file/d/file{bill["id"]}/view","View bill")'
    # The payment manager's columns are left alone.
    assert cell["Status"] is None and cell["Pay Receipts"] is None
    assert sheet.formulas["'Sheet1'!K4"] == "=G4-H4-I4-J4"
    assert sheet.formulas["'Sheet1'!P4"].startswith('=IF(AND(L4<>"",COUNTIF(L$4:L,L4)>1),"⚠ Same bill no."')

    history = client.get(f"/api/deliveries/{bill['id']}/changes", headers=login("admin")).get_json()["changes"]
    assert history[0]["action"] == "payment"
    assert history[0]["changes"] == [{"field": "payment", "from": None, "to": "PAY-0001"}]


def test_the_vendors_bank_details_are_remembered(client, login, sheet):
    connect(client, login)
    approve(client, login, matched_bill(client, login))
    second = matched_bill(client, login, vendor="  ultratech   CEMENT ")
    defaults = client.get(f"/api/deliveries/{second['id']}/payment", headers=login("accountant")).get_json()
    assert defaults["bankDetails"] == APPROVAL["bankDetails"]
    assert approve(client, login, second).get_json()["delivery"]["payment"]["payId"] == "PAY-0002"


def test_a_bill_is_approved_only_once(client, login, sheet):
    connect(client, login)
    bill = matched_bill(client, login)
    approve(client, login, bill)
    res = approve(client, login, bill)
    assert res.status_code == 409
    assert "PAY-0001" in res.get_json()["error"]
    assert len([n for n in sheet.rows if n > 3]) == 1


def meanwhile_another_request(monkeypatch, sheet, approves):
    """Just after this request has checked the bill and read the payment sheet, another request
    approves `approves` (a bill id) and commits, on its own database connection: what a second tap
    on Approve does."""
    get_sheet = payment_sheet.get_sheet

    def then_another_request():
        found = get_sheet()
        monkeypatch.setattr(payment_sheet, "get_sheet", get_sheet)  # only the first time
        with Session(db.engine) as other:
            register = other.query(PaymentSheet).one()
            pay_id = f"PAY-{register.next_pay_number:04d}"
            other.add(PaymentApproval(delivery_id=approves, pay_id=pay_id, category="Material", bill_amount=711450, approved_by_id=3))
            register.next_pay_number += 1
            other.commit()
        sheet.append(None, None, [pay_id])
        return found

    monkeypatch.setattr(payment_sheet, "get_sheet", then_another_request)


def in_drive(client, login, bill):
    """Saves the bill to Drive first, so approving it has no Drive step in between."""
    assert client.post(f"/api/deliveries/{bill['id']}/save-to-drive", headers=login("accountant")).status_code == 200
    return bill


def test_a_second_tap_on_approve_adds_no_second_row(app, client, login, sheet, monkeypatch):
    connect(client, login)
    bill = in_drive(client, login, matched_bill(client, login))
    meanwhile_another_request(monkeypatch, sheet, approves=bill["id"])
    res = approve(client, login, bill)
    assert res.status_code == 409
    assert [sheet.rows[n][0] for n in sheet.rows if n > 3] == ["PAY-0001"]  # only the other request's row
    with app.app_context():
        assert PaymentApproval.query.count() == 1
        assert PaymentSheet.query.one().next_pay_number == 2


def test_a_pay_id_is_never_used_twice(app, client, login, sheet, monkeypatch):
    connect(client, login)
    other_bill = matched_bill(client, login)
    bill = in_drive(client, login, matched_bill(client, login))
    meanwhile_another_request(monkeypatch, sheet, approves=other_bill["id"])
    res = approve(client, login, bill)
    assert res.get_json()["delivery"]["payment"]["payId"] == "PAY-0002"
    assert [sheet.rows[n][0] for n in sheet.rows if n > 3] == ["PAY-0001", "PAY-0002"]
    with app.app_context():
        assert PaymentSheet.query.one().next_pay_number == 3


def test_a_pay_id_already_in_the_sheet_is_never_used_again(app, client, login, sheet):
    connect(client, login)
    bill = matched_bill(client, login)
    # An earlier try wrote PAY-0001 into the sheet but stopped before the approval was saved.
    sheet.append(None, None, ["PAY-0001", "2026-10-13"])
    assert approve(client, login, bill).get_json()["delivery"]["payment"]["payId"] == "PAY-0002"
    with app.app_context():
        assert PaymentSheet.query.one().next_pay_number == 3


def test_if_saving_fails_after_the_row_is_written_the_row_is_taken_out(app, client, login, sheet, monkeypatch):
    from siteverify.routes import payments

    connect(client, login)
    bill = matched_bill(client, login)

    remembered = payments._remembered

    def broken(vendor):  # something after the sheet write fails
        raise RuntimeError("database went away")

    monkeypatch.setattr(payments, "_remembered", broken)
    res = approve(client, login, bill)
    assert res.status_code == 500
    assert "Try again" in res.get_json()["error"]
    assert not any(sheet.rows[4][:12]) and sheet.formulas == {}  # the row is blank again
    with app.app_context():
        assert PaymentApproval.query.count() == 0
        assert PaymentSheet.query.one().next_pay_number == 1

    monkeypatch.setattr(payments, "_remembered", remembered)
    assert approve(client, login, bill).get_json()["delivery"]["payment"]["payId"] == "PAY-0001"


def bill_rows(sheet):
    return [sheet.rows[n] for n in sorted(sheet.rows) if n > 3 and any(sheet.rows[n])]


def test_a_row_left_by_a_try_that_stopped_halfway_is_used_again(app, client, login, sheet, monkeypatch):
    connect(client, login)
    other = matched_bill(client, login)
    bill = matched_bill(client, login)

    # The server stops right after writing the row: nothing is saved, nothing is tidied up.
    class ServerStopped(BaseException):
        pass

    def stops(sheet_id, cells):
        raise ServerStopped

    monkeypatch.setattr(payment_sheet, "_update", stops)
    with pytest.raises(ServerStopped):
        approve(client, login, bill)
    monkeypatch.setattr(payment_sheet, "_update", sheet.update)
    assert [row[0] for row in bill_rows(sheet)] == ["PAY-0001"]

    # Another bill is approved meanwhile, and the payment manager has looked at the first one.
    assert approve(client, login, other).get_json()["delivery"]["payment"]["payId"] == "PAY-0002"
    sheet.rows[4][12] = "On hold"

    payment = approve(client, login, bill, {**APPROVAL, "category": "Labour"}).get_json()["delivery"]["payment"]
    assert (payment["payId"], payment["sheetRow"]) == ("PAY-0001", 4)
    assert [row[0] for row in bill_rows(sheet)] == ["PAY-0001", "PAY-0002"]
    assert sheet.rows[4][3] == "'Labour" and sheet.rows[4][12] == "On hold"  # ours written again, theirs kept
    assert "'Sheet1'!K4" in sheet.formulas
    with app.app_context():
        assert PaymentSheet.query.one().next_pay_number == 3


def test_an_approved_bills_row_is_never_taken_for_a_leftover(app, client, login, sheet):
    connect(client, login)
    bill = matched_bill(client, login)
    approve(client, login, bill)
    with app.app_context():
        assert payment_sheet.leftover_row(PaymentSheet.query.one(), db.session.get(Delivery, bill["id"])) is None


def test_only_matched_bills_with_a_total_can_be_approved(client, login, sheet):
    connect(client, login)
    pending = upload_bill(client, login("supervisor")).get_json()["delivery"]
    assert approve(client, login, pending).status_code == 409
    no_total = upload_bill(client, login("supervisor")).get_json()["delivery"]
    client.patch(f"/api/deliveries/{no_total['id']}", json={"status": "MATCHED"}, headers=login("accountant"))
    res = approve(client, login, no_total)
    assert res.status_code == 409
    assert "total amount" in res.get_json()["error"]


@pytest.mark.parametrize(
    "body",
    [
        {"category": "Snacks"},
        {"category": "Material", "tds": "12abc"},
        {"category": "Material", "advance": "-5"},
        {"category": "Material", "amountOnHold": "800000"},  # more than the bill
    ],
)
def test_bad_approvals_are_refused_and_add_nothing(app, client, login, sheet, body):
    connect(client, login)
    bill = matched_bill(client, login)
    assert approve(client, login, bill, body).status_code == 400
    assert len(sheet.rows) == 3
    with app.app_context():
        assert PaymentApproval.query.count() == 0


def test_approving_needs_the_sheet_connected(client, login, sheet):
    res = approve(client, login, matched_bill(client, login))
    assert res.status_code == 409
    assert "isn't connected" in res.get_json()["error"]


def test_if_the_sheet_fails_nothing_is_recorded(app, client, login, sheet):
    connect(client, login)
    bill = matched_bill(client, login)
    sheet.fail = True
    res = approve(client, login, bill)
    assert res.status_code == 502
    with app.app_context():
        assert PaymentApproval.query.count() == 0
        assert PaymentSheet.query.one().next_pay_number == 1  # the Pay ID isn't used up
    sheet.fail = False
    assert approve(client, login, bill).get_json()["delivery"]["payment"]["payId"] == "PAY-0001"


def test_supervisors_cant_approve_payments(client, login, sheet):
    connect(client, login)
    bill = matched_bill(client, login)
    assert approve(client, login, bill, role="supervisor").status_code == 403
    assert client.get(f"/api/deliveries/{bill['id']}/payment", headers=login("supervisor")).status_code == 403


def test_admins_can_approve_too(client, login, sheet):
    connect(client, login)
    assert approve(client, login, matched_bill(client, login), role="admin").status_code == 200


class FakeGoogle:
    """Stands in for the signed-in connection to Google; answers every request the same way."""

    def __init__(self, status=200, body=None, error=None):
        self.status, self.body, self.error, self.sent = status, body or {}, error, []

    def request(self, method, url, timeout=None, **kwargs):
        self.sent.append((method, url, timeout, kwargs))
        if self.error:
            raise self.error
        res = requests.Response()
        res.status_code, res._content = self.status, json.dumps(self.body).encode()
        return res


@pytest.mark.parametrize(
    "google, says",
    [
        (FakeGoogle(error=RefreshError("invalid_grant")), "no longer works"),
        (FakeGoogle(error=requests.Timeout()), "Couldn't reach Google Sheets"),
        (FakeGoogle(status=403), "Share it with that account"),
        (FakeGoogle(status=404), "wasn't found"),
        (FakeGoogle(status=500), "didn't respond properly"),
    ],
)
def test_problems_with_google_are_explained(app, sheet, monkeypatch, google, says):
    monkeypatch.setattr(drive, "google_session", lambda account: google)
    with app.app_context(), pytest.raises(payment_sheet.SheetError, match=says):
        payment_sheet._call("GET", "sheet1")


def test_what_is_sent_to_google_sheets(app, monkeypatch):
    """The requests themselves (every other test replaces these small functions)."""
    google = FakeGoogle(body={"updates": {"updatedRange": "'Real'!A9:P9"}, "values": [["PAY-0001"]], "valueRanges": [{"values": [["a"]]}, {}]})
    monkeypatch.setattr(drive, "google_session", lambda account: google)
    with app.app_context():
        db.session.add(GoogleDriveAccount(email="a@example.com", refresh_token="t", scopes=payment_sheet.SHEETS_SCOPE, connected_by_id=3))
        db.session.commit()
        assert payment_sheet._read("S", "'Real'!A4:A") == [["PAY-0001"]]
        assert payment_sheet._batch_get("S", ["'Real'!A4:A", "'Real'!N4:N"], formulas=True) == [[["a"]], []]
        assert payment_sheet._append("S", "'Real'!A3:P", ["PAY-0002", None]) == 9
        payment_sheet._update("S", {"'Real'!K9": "=G9"})
        payment_sheet._clear("S", ["'Real'!A9"])
        payment_sheet._batch("S", [{"x": 1}])
        payment_sheet._metadata("S")
    base = "https://sheets.googleapis.com/v4/spreadsheets/S"
    assert [(method, url) for method, url, _, _ in google.sent] == [
        ("GET", f"{base}/values/%27Real%27%21A4%3AA"),
        ("GET", f"{base}/values:batchGet"),
        ("POST", f"{base}/values/%27Real%27%21A3%3AP:append"),
        ("POST", f"{base}/values:batchUpdate"),
        ("POST", f"{base}/values:batchClear"),
        ("POST", f"{base}:batchUpdate"),
        ("GET", base),
    ]
    assert google.sent[1][3]["params"] == {"ranges": ["'Real'!A4:A", "'Real'!N4:N"], "valueRenderOption": "FORMULA"}
    assert google.sent[2][3]["params"] == {"valueInputOption": "USER_ENTERED", "insertDataOption": "OVERWRITE"}
    assert google.sent[2][3]["json"] == {"values": [["PAY-0002", None]]}
    assert google.sent[3][3]["json"] == {"valueInputOption": "USER_ENTERED", "data": [{"range": "'Real'!K9", "values": [["=G9"]]}]}
    assert all(timeout for _, _, timeout, _ in google.sent)  # never waits for Google for ever


def test_one_request_signs_in_to_google_once(app):
    with app.app_context():
        account = GoogleDriveAccount(email="a@example.com", refresh_token="t", connected_by_id=3)
        assert drive.google_session(account) is drive.google_session(account)
        assert drive.google_session(account).credentials is drive.credentials(account)
        first = drive.credentials(account)
        account.refresh_token = "connected again"
        assert drive.credentials(account) is not first and drive.google_session(account).credentials is not first


def test_connecting_google_records_the_permissions_and_allows_a_slow_clock(app, monkeypatch):
    # The real flow: Google's token comes back with the granted permissions; its "issued at" time
    # can be a few seconds ahead of the server's clock.
    from types import SimpleNamespace

    from siteverify.models import DriveOAuthState

    checked = {}

    class Flow:
        code_verifier = None
        credentials = SimpleNamespace(id_token="id-token", refresh_token="refresh", scopes=None)

        def fetch_token(self, code):
            return {"scope": ["openid", payment_sheet.SHEETS_SCOPE, "https://www.googleapis.com/auth/drive.file"]}

    def verify(token, request, audience, clock_skew_in_seconds=0):
        checked["skew"] = clock_skew_in_seconds
        return {"email": "accounts@example.com"}

    monkeypatch.setattr(drive, "_flow", lambda: Flow())
    monkeypatch.setattr(drive.google_id_token, "verify_oauth2_token", verify)
    monkeypatch.setattr(drive, "build", lambda *a, **k: None)
    monkeypatch.setattr(drive, "_ensure_root_folder", lambda service, account: "root")
    monkeypatch.setattr(drive, "_ensure_project_folder", lambda service, account, project: "folder")
    with app.app_context():
        db.session.add(DriveOAuthState(state="s1", code_verifier="v", admin_id=3))
        db.session.commit()
        account = drive.exchange_code("code", "s1")
        assert checked["skew"] >= 10
        assert account.email == "accounts@example.com"
        assert account.has_scope(payment_sheet.SHEETS_SCOPE)


# ── How the sheet looks ─────────────────────────────────────────────────────────────────────────


def formulas(sheet):
    return [rule["booleanRule"]["condition"]["values"][0]["userEnteredValue"] for rule in sheet.rules]


def test_connecting_colours_the_rows_by_status(client, login, sheet):
    connect(client, login)
    assert formulas(sheet) == [
        '=AND($A4<>"",LOWER(TRIM($M4))="paid",$O4="")',  # Paid without a receipt: the receipt cell turns red
        '=AND($A4<>"",LEFT($P4,1)="⚠")',  # a duplicate warning
        '=AND($A4<>"",LOWER(TRIM($M4))="paid",$O4<>"")',  # paid with the receipt: green row
        '=AND($A4<>"",LOWER(TRIM($M4))="rejected")',
        '=AND($A4<>"",LOWER(TRIM($M4))="on hold")',
        '=AND($A4<>"",LOWER(TRIM($M4))="pending")',  # brown row
        '=$A4<>""',  # any other bill: yellow until it's paid with a receipt
    ]
    receipt_rule, row_rule = sheet.rules[0], sheet.rules[-1]
    assert receipt_rule["ranges"][0]["startColumnIndex"] == 14  # just the Pay Receipts cell
    assert (row_rule["ranges"][0]["startRowIndex"], row_rule["ranges"][0]["startColumnIndex"]) == (3, 0)  # rows from 4, from A
    assert row_rule["booleanRule"]["format"]["backgroundColor"] == payment_sheet.YELLOW
    assert sheet.rules[5]["booleanRule"]["format"]["backgroundColor"] == payment_sheet.BROWN

    kinds = {next(iter(r)): r for r in sheet.requests}
    assert kinds["updateSheetProperties"]["updateSheetProperties"]["properties"]["gridProperties"]["frozenRowCount"] == 3
    dropdown = kinds["setDataValidation"]["setDataValidation"]
    assert dropdown["range"]["startColumnIndex"] == 12  # Status
    assert [v["userEnteredValue"] for v in dropdown["rule"]["condition"]["values"]] == ["Pending", "On hold", "Paid", "Rejected"]
    assert "Brown: Pending" in kinds["updateCells"]["updateCells"]["rows"][0]["values"][0]["note"]


def test_connecting_again_doesnt_pile_up_rules_or_touch_anyone_elses(client, login, sheet):
    theirs = {"ranges": [], "booleanRule": {"condition": {"type": "CUSTOM_FORMULA", "values": [{"userEnteredValue": "=$G4>100000"}]}}}
    sheet.rules.append(theirs)
    connect(client, login)
    connect(client, login)
    assert len(sheet.rules) == 8
    assert sheet.rules[-1] is theirs


def test_the_app_still_never_writes_the_payment_managers_columns(client, login, sheet):
    connect(client, login)
    approve(client, login, matched_bill(client, login))
    cell = dict(zip(HEADINGS, sheet.rows[4]))
    assert cell["Status"] is None and cell["Pay Receipts"] is None


def test_real_and_demo_bills_route_to_their_own_tabs(app, client, login, monkeypatch):
    demo_admin = login("admin")
    client.post("/api/admin/projects", json={"code": "REAL-01", "name": "Real Site"}, headers=demo_admin)
    real_acc_res = client.post(
        "/api/admin/users",
        json={"name": "Real Acc", "phone": "+91 90000 10011", "role": "accountant"},
        headers=demo_admin,
    )
    real_acc_tok = client.post(
        "/api/auth/login",
        json={"phone": "+91 90000 10011", "password": real_acc_res.get_json()["temporaryPassword"]},
    ).get_json()["token"]
    real_acc = {"Authorization": f"Bearer {real_acc_tok}"}

    real_sup_res = client.post(
        "/api/admin/users",
        json={"name": "Real Sup", "phone": "+91 90000 10012", "role": "supervisor", "projectIds": ["real-01"]},
        headers=demo_admin,
    )
    real_sup_tok = client.post(
        "/api/auth/login",
        json={"phone": "+91 90000 10012", "password": real_sup_res.get_json()["temporaryPassword"]},
    ).get_json()["token"]
    real_sup = {"Authorization": f"Bearer {real_sup_tok}"}

    tabs = {
        "Real": {1: ["PAYMENT REGISTER"], 2: ["Yellow"], 3: list(HEADINGS)},
        "Demo": {1: ["PAYMENT REGISTER"], 2: ["Yellow"], 3: list(HEADINGS)},
    }

    def tab_of(cell_range):
        name = cell_range.split("!")[0].strip("'")
        return tabs[name]

    monkeypatch.setattr(
        payment_sheet,
        "_metadata",
        lambda sid: {
            "properties": {"title": "Register"},
            "sheets": [
                {"properties": {"sheetId": 0, "title": "Real"}},
                {"properties": {"sheetId": 1, "title": "Demo"}},
            ],
        },
    )
    monkeypatch.setattr(
        payment_sheet,
        "_read",
        lambda sid, cr: [tab_of(cr).get(n, []) for n in range(1, 16)]
        if cr.endswith("A1:AZ15")
        else [[tab_of(cr)[n][0]] for n in sorted(tab_of(cr)) if n >= 4],
    )

    def append(sid, cr, row):
        t = tab_of(cr)
        n = max(t) + 1
        t[n] = row
        return n

    monkeypatch.setattr(payment_sheet, "_append", append)
    monkeypatch.setattr(payment_sheet, "_update", lambda sid, cells: None)
    monkeypatch.setattr(payment_sheet, "_conditional_formats", lambda sid, gid: [])
    monkeypatch.setattr(payment_sheet, "_batch", lambda sid, reqs: None)
    monkeypatch.setattr(drive, "_ensure_project_folder", lambda service, account, project: "folder")
    monkeypatch.setattr(drive, "upload_delivery_photo", lambda project, delivery: delivery)

    with app.app_context():
        admin_user = db.session.query(payment_sheet.PaymentSheet).first()
        assert admin_user is None
        from siteverify.models import User

        u = User.query.filter_by(role="admin").first()
        db.session.add(GoogleDriveAccount(email="b@e.com", refresh_token="r", scopes=payment_sheet.SHEETS_SCOPE, connected_by_id=u.id))
        db.session.commit()

    assert client.post("/api/payment-sheet", json={"link": LINK}, headers=demo_admin).status_code == 200

    # Demo bill goes to Demo tab; real bill goes to Real tab.
    demo_bill = matched_bill(client, login)
    approve(client, login, demo_bill)
    assert tabs["Demo"][4][0] == "PAY-0001"
    assert 4 not in tabs["Real"]

    real_bill = upload_bill(client, real_sup, project_id="real-01").get_json()["delivery"]["id"]
    client.patch(f"/api/deliveries/{real_bill}", json={"status": "MATCHED", "totalAmount": 5000}, headers=real_acc)
    res = client.post(
        f"/api/deliveries/{real_bill}/payment",
        json={"category": "Material"},
        headers=real_acc,
    )
    assert res.status_code == 200
    assert tabs["Real"][4][0] == "PAY-0002"
