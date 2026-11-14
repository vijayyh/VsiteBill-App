"""Paying in order: the office's payment priority and due date, the payment queue (pending, due
soon, past due, completed) and reading Paid back from the payment sheet."""

import re
from datetime import date, timedelta

import pytest

from siteverify import payment_queue, payment_sheet
from siteverify.bills import due_date_for
from siteverify.extensions import db
from siteverify.models import DEFAULT_CREDIT_DAYS, PaymentApproval
from test_payment_sheet import APPROVAL, approve, connect, matched_bill, sheet  # noqa: F401 (fixture)

TODAY = date(2026, 11, 10)
PAYING_HEADINGS = ["Priority", "Due Date", "Days Left", "Urgency"]


@pytest.fixture
def register(sheet, monkeypatch):  # noqa: F811
    """The payment register, readable in batches like Google Sheets, with today fixed."""

    def batch_get(spreadsheet_id, ranges):
        found = []
        for cell_range in ranges:
            whole_row = re.search(r"!(\d+):(\d+)$", cell_range)
            if whole_row:
                found.append([sheet.rows.get(int(whole_row.group(1)), [])])
                continue
            letter, first = re.search(r"!([A-Z]+)(\d+):[A-Z]+$", cell_range).groups()
            index = ord(letter) - ord("A")
            column = []
            for number in sorted(n for n in sheet.rows if n >= int(first)):
                row = sheet.rows[number]
                value = row[index] if index < len(row) else None
                column.append([value] if value not in (None, "") else [])
            found.append(column)
        return found

    monkeypatch.setattr(payment_sheet, "_batch_get", batch_get)
    monkeypatch.setattr(payment_queue, "today", lambda: TODAY)
    payment_queue._last_read["at"] = None
    return sheet


def approved_bill(client, login, **fields):
    bill = matched_bill(client, login, **fields)
    assert approve(client, login, bill).status_code == 200
    return bill


def set_paying(client, login, bill, role="accountant", **fields):
    return client.patch(f"/api/deliveries/{bill['id']}", json=fields, headers=login(role))


def queue(client, login, role="accountant"):
    res = client.get("/api/payments?refresh=1", headers=login(role))
    assert res.status_code == 200
    return res.get_json()


def row_of(sheet, pay_id):
    return next(n for n, row in sheet.rows.items() if row and row[0] == pay_id)


def set_status(sheet, pay_id, status, receipt=""):
    """The payment manager marks a row in the sheet (Status is column M, Pay Receipts column O)."""
    row = sheet.rows[row_of(sheet, pay_id)]
    row.extend([None] * (16 - len(row)))
    row[12], row[14] = status, receipt


# ── Priority and due date ───────────────────────────────────────────────────────────────────────


def test_the_office_sets_a_priority_and_due_date_that_persist(client, login, register):
    connect(client, login)
    bill = approved_bill(client, login, billDate="2026-10-20")
    assert bill["paymentPriority"] is None
    # No due date set: the bill date plus the credit period, marked as the default.
    assert bill["dueDate"] == (date(2026, 10, 20) + timedelta(days=DEFAULT_CREDIT_DAYS)).isoformat()
    assert bill["dueDateDefault"] is True

    res = set_paying(client, login, bill, paymentPriority="critical", dueDate="2026-11-12")
    assert res.status_code == 200
    again = client.get(f"/api/deliveries/{bill['id']}", headers=login("accountant")).get_json()["delivery"]
    assert (again["paymentPriority"], again["dueDate"], again["dueDateDefault"]) == ("critical", "2026-11-12", False)

    # Clearing the due date goes back to the default; the change is in the bill's history.
    set_paying(client, login, bill, dueDate="")
    again = client.get(f"/api/deliveries/{bill['id']}", headers=login("accountant")).get_json()["delivery"]
    assert again["dueDateDefault"] is True
    history = client.get(f"/api/deliveries/{bill['id']}/changes", headers=login("accountant")).get_json()["changes"]
    fields = [c["field"] for entry in history for c in entry["changes"]]
    assert "paymentPriority" in fields and "dueDate" in fields


@pytest.mark.parametrize("body", [{"paymentPriority": "urgent"}, {"paymentPriority": 3}, {"dueDate": "next week"}])
def test_bad_priorities_and_due_dates_are_refused(client, login, register, body):
    connect(client, login)
    bill = approved_bill(client, login)
    assert set_paying(client, login, bill, **body).status_code == 400


def test_only_the_office_sets_priority_or_sees_the_queue(client, login, register):
    connect(client, login)
    bill = approved_bill(client, login)
    assert set_paying(client, login, bill, role="supervisor", paymentPriority="high").status_code == 403
    assert client.get("/api/payments", headers=login("supervisor")).status_code == 403
    assert queue(client, login, role="admin")["payments"][0]["deliveryId"] == bill["id"]


# ── The queue ───────────────────────────────────────────────────────────────────────────────────


def test_the_queue_is_in_paying_order(client, login, register):
    connect(client, login)
    bills = {}
    for name, priority, due in [
        ("low-early", "low", "2026-11-01"),
        ("unassigned", None, "2026-10-01"),
        ("critical-late", "critical", "2026-12-20"),
        ("high", "high", "2026-11-15"),
        ("critical-early", "critical", "2026-11-11"),
        ("critical-no-date", "critical", None),
    ]:
        bill = approved_bill(client, login, vendor=name, billDate="")
        set_paying(client, login, bill, paymentPriority=priority, dueDate=due)
        bills[bill["id"]] = name
    order = [bills[p["deliveryId"]] for p in queue(client, login)["payments"]]
    # Priority first (Critical … Low, then Unassigned), then the earliest due date; no due date last.
    assert order == ["critical-early", "critical-late", "critical-no-date", "high", "low-early", "unassigned"]


def test_due_soon_and_past_due_are_worked_out_from_the_dates(client, login, register):
    connect(client, login)
    names = {}
    for name, due in [
        ("overdue", "2026-11-01"),
        ("today", "2026-11-10"),
        ("urgent", "2026-11-13"),
        ("upcoming", "2026-11-17"),
        ("later", "2026-12-30"),
        ("no date", None),
    ]:
        bill = approved_bill(client, login, vendor=name, billDate="")
        set_paying(client, login, bill, dueDate=due)
        names[bill["id"]] = name
    found = {names[p["deliveryId"]]: (p["daysLeft"], p["urgency"]) for p in queue(client, login)["payments"]}
    assert found == {
        "overdue": (-9, "overdue"),  # 9 days overdue
        "today": (0, "today"),
        "urgent": (3, "urgent"),
        "upcoming": (7, "upcoming"),
        "later": (50, "normal"),
        "no date": (None, None),  # a bill without any date doesn't break the queue
    }
    # Nothing was stored as "overdue": the bill itself is unchanged.
    with client.application.app_context():
        assert all(a.sheet_status is None for a in PaymentApproval.query.all())


# ── Paid, read from the sheet ───────────────────────────────────────────────────────────────────


def test_a_bill_marked_paid_in_the_sheet_is_completed(app, client, login, register):
    connect(client, login)
    bill = approved_bill(client, login, billDate="2026-10-01")  # due 31 Oct: past due
    pay_id = "PAY-0001"
    assert queue(client, login)["payments"][0]["urgency"] == "overdue"

    set_status(register, pay_id, "Paid", "UTR 4458 9921 0034")
    entry = queue(client, login)["payments"][0]
    assert entry["paid"] is True
    assert entry["urgency"] is None and entry["daysLeft"] is None  # off Pending, Due soon and Past due
    assert entry["paymentReference"] == "UTR 4458 9921 0034"
    assert entry["dueDate"] == "2026-10-31"  # the original due date is kept
    paid_at = entry["paidAt"]
    assert paid_at

    # Read again: still paid on the same date (the first time it was seen Paid).
    assert queue(client, login)["payments"][0]["paidAt"] == paid_at
    detail = client.get(f"/api/deliveries/{bill['id']}", headers=login("accountant")).get_json()["delivery"]
    assert detail["payment"]["sheetStatus"] == "Paid" and detail["payment"]["paidAt"] == paid_at


def test_other_statuses_stay_in_the_queue_and_paid_set_back_is_unpaid(client, login, register):
    connect(client, login)
    approved_bill(client, login)
    set_status(register, "PAY-0001", "Paid", "slip.pdf")
    assert queue(client, login)["payments"][0]["paid"] is True
    set_status(register, "PAY-0001", "On hold")
    entry = queue(client, login)["payments"][0]
    assert (entry["paid"], entry["sheetStatus"], entry["paidAt"]) == (False, "On hold", None)


def test_rejected_bills_go_last_and_are_never_urgent(client, login, register):
    connect(client, login)
    first = approved_bill(client, login, billDate="2026-10-01")
    second = approved_bill(client, login, billDate="")
    set_paying(client, login, first, paymentPriority="critical")
    set_status(register, "PAY-0001", "Rejected")
    payments = queue(client, login)["payments"]
    assert [p["deliveryId"] for p in payments] == [second["id"], first["id"]]
    assert payments[1]["rejected"] is True and payments[1]["urgency"] is None


def test_an_unreadable_sheet_shows_what_was_last_read(client, login, register, monkeypatch):
    connect(client, login)
    approved_bill(client, login)
    set_status(register, "PAY-0001", "Paid", "UTR 1")
    queue(client, login)

    def broken(spreadsheet_id, ranges):
        raise payment_sheet.SheetError("Google Sheets didn't respond properly. Try again in a minute.")

    monkeypatch.setattr(payment_sheet, "_batch_get", broken)
    body = queue(client, login)
    assert body["sheetError"].startswith("Google Sheets didn't respond")
    assert body["payments"][0]["paid"] is True


def test_the_sheet_is_read_at_most_once_a_minute(client, login, register, monkeypatch):
    connect(client, login)
    approved_bill(client, login)
    reads = []
    real = payment_sheet._batch_get
    monkeypatch.setattr(payment_sheet, "_batch_get", lambda *a: reads.append(1) or real(*a))
    for _ in range(3):
        client.get("/api/payments", headers=login("accountant"))
    assert len(reads) == 1


# ── The payment sheet's Priority / Due Date / Days Left / Urgency columns ──────────────────────


def test_approving_fills_in_the_paying_columns_when_the_sheet_has_them(client, login, register):
    register.rows[3] += PAYING_HEADINGS  # columns Q, R, S, T
    connect(client, login)
    bill = matched_bill(client, login, billDate="2026-10-20")
    set_paying(client, login, bill, paymentPriority="high")
    approve(client, login, bill)
    row = register.rows[4]
    # "This Week": due on this week's Sunday (counted from the day it was chosen).
    assert row[16] == "This Week" and row[17] == due_date_for("high", payment_queue.today()).isoformat()
    assert register.formulas["'Sheet1'!S4"] == '=IF(OR(R4="",LOWER(TRIM(M4))="paid"),"",(R4-TODAY()))'
    assert register.formulas["'Sheet1'!T4"].startswith('=IF(LOWER(TRIM(M4))="paid","Paid",IF(R4="","",IF((R4-TODAY())<0,"Past due"')


def test_changing_priority_or_due_date_updates_the_sheet(client, login, register):
    connect(client, login)
    bill = approved_bill(client, login)
    # Headings added to the sheet after it was connected are picked up when it's next read.
    register.rows[3] += PAYING_HEADINGS
    queue(client, login)
    register.formulas.clear()
    set_paying(client, login, bill, paymentPriority="critical", dueDate="2026-11-12")
    assert register.formulas["'Sheet1'!Q4"] == "Urgent"
    assert register.formulas["'Sheet1'!R4"] == "2026-11-12"  # a due date given with it wins
    assert "'Sheet1'!S4" in register.formulas and "'Sheet1'!T4" in register.formulas


def test_headings_added_later_are_filled_in_for_bills_already_there(client, login, register, monkeypatch):
    connect(client, login)
    first = approved_bill(client, login, billDate="2026-10-01")
    second = approved_bill(client, login, billDate="2026-10-20")
    set_paying(client, login, second, paymentPriority="critical")
    register.rows[3] += PAYING_HEADINGS
    register.formulas.clear()

    # Writing fails the first time: nothing is lost, the next read tries again.
    real = payment_sheet._update

    def broken(spreadsheet_id, cells):
        raise payment_sheet.SheetError("Google Sheets didn't respond properly. Try again in a minute.")

    monkeypatch.setattr(payment_sheet, "_update", broken)
    assert queue(client, login)["sheetError"]
    monkeypatch.setattr(payment_sheet, "_update", real)

    queue(client, login)
    one, two = row_of(register, "PAY-0001"), row_of(register, "PAY-0002")  # first, second
    assert register.formulas[f"'Sheet1'!R{one}"] == "2026-10-31"
    assert register.formulas[f"'Sheet1'!Q{one}"] == ""
    assert register.formulas[f"'Sheet1'!Q{two}"] == "Urgent"
    assert register.formulas[f"'Sheet1'!R{two}"] == payment_queue.today().isoformat()  # Urgent: due the day it was chosen
    assert f"'Sheet1'!S{two}" in register.formulas and f"'Sheet1'!T{two}" in register.formulas

    # Styled like the rest of the sheet: row colours reach column T, headings copy Pay ID's style.
    assert all(rule["ranges"][0]["endColumnIndex"] == 20 for rule in register.rules if rule["ranges"][0]["startColumnIndex"] == 0)
    pasted = [r["copyPaste"] for r in register.requests if "copyPaste" in r]
    assert [p["destination"]["startColumnIndex"] for p in pasted[-4:]] == [16, 17, 18, 19]
    assert all(p["source"]["startColumnIndex"] == 0 and p["source"]["startRowIndex"] == 2 for p in pasted)
    assert len(register.rules) == 7  # the app's rules replaced, not piled up

    # Only once: later reads don't rewrite the whole sheet.
    register.formulas.clear()
    queue(client, login)
    assert register.formulas == {}


def test_a_sheet_without_those_columns_is_left_as_it_was(client, login, register):
    connect(client, login)
    bill = approved_bill(client, login)
    register.formulas.clear()
    assert set_paying(client, login, bill, paymentPriority="low").status_code == 200
    assert register.formulas == {}


def test_a_sheet_that_cant_be_updated_doesnt_undo_the_change(client, login, register, monkeypatch):
    register.rows[3] += PAYING_HEADINGS
    connect(client, login)
    bill = approved_bill(client, login)

    def broken(spreadsheet_id, cells):
        raise payment_sheet.SheetError("Google Sheets didn't respond properly. Try again in a minute.")

    monkeypatch.setattr(payment_sheet, "_update", broken)
    assert set_paying(client, login, bill, paymentPriority="critical").status_code == 200
    detail = client.get(f"/api/deliveries/{bill['id']}", headers=login("accountant")).get_json()["delivery"]
    assert detail["paymentPriority"] == "critical"
