"""The payment register: a Google Sheet the payment manager pays from.

The office approves a matched bill for payment and it becomes one row there: Pay ID, date,
site, category, payee, bank details, the bill amount and what's held back, with the payable
amount and a duplicate warning as sheet formulas. The payment manager's columns (Status, Pay
Receipts) are never written: they set PAID, paste the UTR and attach the slip themselves.

Writes go through the Google account connected for Drive (drive.py), which needs the
spreadsheets permission. The sheet is found by its column headings, so it can be laid out with
title rows above the table and the columns in any order.
"""

import re
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

from flask import current_app
from google.auth.exceptions import RefreshError

from . import drive
from .access import DEMO_PROJECT_IDS
from .bills import PRIORITY_LABELS  # Urgent, This Week, This Month, Later
from .extensions import db
from .models import DUE_SOON_DAYS, URGENT_DAYS, Delivery, PaymentApproval, PaymentSheet

SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets"
SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets"
GOOGLE_TIMEOUT = 30  # seconds without an answer

# The headings the app reads or writes (matched case-insensitively, ignoring symbols like "⚠").
PAY_ID = "pay id"
DATE_ADDED = "date added"
SITE = "site"
CATEGORY = "category"
PAYEE = "payee name"
BANK = "bank details"
BILL_AMOUNT = "bill amount"
HOLD = "amount on hold"
ADVANCE = "advance"
TDS = "tds"
PAYABLE = "payable amount"
PDF_REF = "pdf ref"
VIEW_INVOICES = "view invoices"
DUPLICATE = "duplicate check"
# Paying in order (optional: filled in when the sheet has these headings). Priority and Due Date are
# the office's, kept in step when they change; Days Left and Urgency are live formulas.
PRIORITY = "priority"
DUE_DATE = "due date"
DAYS_LEFT = "days left"
URGENCY = "urgency"
# The payment manager's columns: never written, only used to colour the rows and read back (a bill
# marked Paid there is paid).
STATUS = "status"
RECEIPTS = "pay receipts"
REQUIRED = (PAY_ID, DATE_ADDED, SITE, CATEGORY, PAYEE, BANK, BILL_AMOUNT, HOLD, ADVANCE, TDS, PAYABLE)
OPTIONAL = (PDF_REF, VIEW_INVOICES, DUPLICATE, STATUS, RECEIPTS, PRIORITY, DUE_DATE, DAYS_LEFT, URGENCY)
# Other headings that mean the same column.
ALIASES = {"payment priority": PRIORITY, "days remaining": DAYS_LEFT, "payment urgency": URGENCY}

# The Status dropdown, and what the row colours mean (shown as a note on the Status heading).
STATUSES = ("Pending", "On hold", "Paid", "Rejected")
COLOUR_KEY = (
    "Row colours\n"
    "Yellow: new bill, awaiting payment\n"
    "Brown: Pending\n"
    "Orange: On hold\n"
    "Green: Paid, with the receipt attached\n"
    "Grey: Rejected\n"
    "A red Pay Receipts cell: marked Paid but no receipt attached yet."
)

CATEGORIES = ("Material", "Labour", "Transport", "Equipment hire", "Services", "Other")
IST = timezone(timedelta(hours=5, minutes=30))
LINK = re.compile(r"/spreadsheets/d/([A-Za-z0-9_-]{20,})(?:.*?[#&?]gid=(\d+))?")


class SheetError(Exception):
    """A problem with the sheet or the connection; the message is shown to whoever acted."""


def get_sheet() -> PaymentSheet | None:
    return PaymentSheet.query.first()


def _heading(text):
    return re.sub(r"[^a-z0-9 ]", "", str(text).lower()).strip()


def _columns(found):
    """The app's columns among a heading row's {heading: index}."""
    for alias, name in ALIASES.items():
        if alias in found and name not in found:
            found[name] = found[alias]
    return {name: found[name] for name in REQUIRED + OPTIONAL if name in found}


def _letter(index):
    letters = ""
    index += 1
    while index:
        index, rem = divmod(index - 1, 26)
        letters = chr(65 + rem) + letters
    return letters


# ── Google calls (small, so tests can replace them) ─────────────────────────────────────────────


def _call(method, spreadsheet_id, path="", **kwargs):
    """One request to the Google Sheets API; returns its answer.

    Plain requests on purpose, not googleapiclient: building its Sheets client takes about 50 MB and
    0.5 s of CPU, and approving one bill built it six times. On Render's free server (512 MB, a
    fraction of a CPU) that made every screen unreachable while a bill was being approved."""
    account = drive.get_account()
    if account is None:
        raise SheetError("Connect a Google account first (Admin → Google Drive)")
    if not account.has_scope(SHEETS_SCOPE):
        raise SheetError("Connect Google again to allow the payment sheet (Admin → Google Drive → Reconnect)")
    who = account.email
    try:
        res = drive.google_session(account).request(
            method, f"{SHEETS_API}/{quote(spreadsheet_id, safe='')}{path}", timeout=GOOGLE_TIMEOUT, **kwargs
        )
        if res.ok:
            return res.json()
    except RefreshError:
        # The connection was revoked, expired, or the server's Google keys changed.
        current_app.logger.exception("Google sign-in for the payment sheet failed")
        raise SheetError(f"Google sign-in for {who} no longer works. Connect Google again (Admin → Google Drive).") from None
    except Exception:
        current_app.logger.exception("Google Sheets request failed")
        raise SheetError("Couldn't reach Google Sheets. Try again in a minute.") from None
    if res.status_code == 403:
        raise SheetError(f"{who} can't edit this sheet. Share it with that account as an editor.")
    if res.status_code == 404:
        raise SheetError("That sheet wasn't found. Check the link.")
    current_app.logger.error("Google Sheets answered %s: %s", res.status_code, res.text[:500])
    raise SheetError("Google Sheets didn't respond properly. Try again in a minute.")


def _conditional_formats(spreadsheet_id, gid):
    """The colour rules already on the tab."""
    meta = _call("GET", spreadsheet_id, params={"fields": "sheets(properties.sheetId,conditionalFormats)"})
    for tab in meta.get("sheets", []):
        if tab.get("properties", {}).get("sheetId") == gid:
            return tab.get("conditionalFormats", [])
    return []


def _batch(spreadsheet_id, requests):
    _call("POST", spreadsheet_id, ":batchUpdate", json={"requests": requests})


def _metadata(spreadsheet_id):
    return _call("GET", spreadsheet_id, params={"fields": "properties.title,sheets.properties"})


def _read(spreadsheet_id, cell_range):
    return _call("GET", spreadsheet_id, f"/values/{quote(cell_range, safe='')}").get("values", [])


def _batch_get(spreadsheet_id, ranges, formulas=False):
    """Several ranges in one request: a list of each range's rows (with formulas: as typed, not what
    they work out to)."""
    params = {"ranges": ranges, "valueRenderOption": "FORMULA" if formulas else "FORMATTED_VALUE"}
    result = _call("GET", spreadsheet_id, "/values:batchGet", params=params)
    return [vr.get("values", []) for vr in result.get("valueRanges", [])]


def _append(spreadsheet_id, cell_range, row):
    """Writes the row into the first empty row under the table; returns the row number used."""
    result = _call(
        "POST",
        spreadsheet_id,
        f"/values/{quote(cell_range, safe='')}:append",
        params={"valueInputOption": "USER_ENTERED", "insertDataOption": "OVERWRITE"},
        json={"values": [row]},
    )
    updated = result.get("updates", {}).get("updatedRange", "")
    match = re.search(r"![A-Z]+(\d+)", updated)
    return int(match.group(1)) if match else None


def _clear(spreadsheet_id, ranges):
    """Blanks cells: ["'Sheet1'!A7", …]."""
    _call("POST", spreadsheet_id, "/values:batchClear", json={"ranges": ranges})


def _update(spreadsheet_id, cells):
    """Sets cells: {"K7": "=G7-H7", …}."""
    data = [{"range": cell, "values": [[value]]} for cell, value in cells.items()]
    _call("POST", spreadsheet_id, "/values:batchUpdate", json={"valueInputOption": "USER_ENTERED", "data": data})


# ── Connecting the sheet ────────────────────────────────────────────────────────────────────────


def connect(link, admin):
    """Remembers the sheet at `link` after checking it has the payment register's columns."""
    match = LINK.search(link or "")
    if not match:
        raise SheetError("Paste the sheet's link (it starts with https://docs.google.com/spreadsheets/d/…)")
    spreadsheet_id, gid = match.group(1), int(match.group(2) or 0)

    meta = _metadata(spreadsheet_id)
    tabs = [s["properties"] for s in meta.get("sheets", [])]
    tab = next((t for t in tabs if t.get("sheetId") == gid), tabs[0] if tabs else None)
    if tab is None:
        raise SheetError("That sheet has no tabs.")
    quoted = "'" + tab["title"].replace("'", "''") + "'"

    rows = _read(spreadsheet_id, f"{quoted}!A1:AZ15")
    header_row, columns = None, {}
    for number, row in enumerate(rows, start=1):
        found = {_heading(cell): i for i, cell in enumerate(row) if _heading(cell)}
        if all(name in found for name in REQUIRED):
            header_row = number
            columns = _columns(found)
            break
    if header_row is None:
        raise SheetError(
            "Couldn't find the payment register's headings (Pay ID, Date Added, Site, Category, Payee Name, "
            "Bank Details, Bill Amount, Amount on hold, Advance, TDS, Payable Amount) in the first 15 rows."
        )

    # Carry on the Pay ID numbering from what the sheet already holds.
    numbers = _pay_numbers(spreadsheet_id, quoted, columns, header_row)

    sheet = get_sheet() or PaymentSheet(connected_by_id=admin.id)
    sheet.spreadsheet_id = spreadsheet_id
    sheet.gid = tab.get("sheetId", 0)
    sheet.tab_title = tab["title"]
    sheet.title = meta.get("properties", {}).get("title", "Payment sheet")
    sheet.header_row = header_row
    sheet.columns = columns
    sheet.next_pay_number = max(numbers, default=0) + 1
    sheet.connected_by_id = admin.id
    sheet.connected_at = datetime.now(timezone.utc)

    row_count = tab.get("gridProperties", {}).get("rowCount", 1000)
    _batch(spreadsheet_id, format_requests(sheet, row_count, _conditional_formats(spreadsheet_id, sheet.gid)))

    if sheet.id is None:
        db.session.add(sheet)
    db.session.commit()
    return sheet


# ── How the sheet looks ─────────────────────────────────────────────────────────────────────────


def _colour(hex_code):
    return {"red": int(hex_code[0:2], 16) / 255, "green": int(hex_code[2:4], 16) / 255, "blue": int(hex_code[4:6], 16) / 255}


YELLOW, BROWN, ORANGE, GREEN, GREY, RED = (
    _colour(c) for c in ("FFF4C2", "EBD9C6", "FDE2C8", "D7EED8", "ECECEC", "F8D2D2")
)
GREY_TEXT, RED_TEXT = _colour("8A8A8A"), _colour("9B1C1C")


def colour_rules(sheet):
    """The colour rules, most specific first (in Google Sheets the first rule that matches a cell
    wins): (column name or None for the whole row, formula, format)."""
    col = {name: _letter(index) for name, index in sheet.columns.items()}
    first = sheet.header_row + 1
    has_bill = f'${col[PAY_ID]}{first}<>""'
    rules = []
    if STATUS in col:
        status = f"LOWER(TRIM(${col[STATUS]}{first}))"
        if RECEIPTS in col:
            receipt = f'${col[RECEIPTS]}{first}<>""'
            rules.append((RECEIPTS, f'=AND({has_bill},{status}="paid",${col[RECEIPTS]}{first}="")', {"backgroundColor": RED}))
            done = f'=AND({has_bill},{status}="paid",{receipt})'
        else:
            done = f'=AND({has_bill},{status}="paid")'
    if DUPLICATE in col:
        rules.append(
            (
                DUPLICATE,
                f'=AND({has_bill},LEFT(${col[DUPLICATE]}{first},1)="⚠")',
                {"backgroundColor": RED, "textFormat": {"bold": True, "foregroundColor": RED_TEXT}},
            )
        )
    if STATUS in col:
        rules += [
            (None, done, {"backgroundColor": GREEN}),
            (None, f'=AND({has_bill},{status}="rejected")', {"backgroundColor": GREY, "textFormat": {"foregroundColor": GREY_TEXT}}),
            (None, f'=AND({has_bill},{status}="on hold")', {"backgroundColor": ORANGE}),
            (None, f'=AND({has_bill},{status}="pending")', {"backgroundColor": BROWN}),
        ]
    rules.append((None, f"={has_bill}", {"backgroundColor": YELLOW}))
    return rules


def format_requests(sheet, row_count, existing):
    """Colours rows by their status, gives Status a dropdown, freezes the headings and adds the
    colour key. Running it again replaces the app's own colour rules and leaves anyone else's."""
    gid, width = sheet.gid, max(sheet.columns.values()) + 1
    data = {"sheetId": gid, "startRowIndex": sheet.header_row, "endRowIndex": max(row_count, sheet.header_row + 1)}

    def cells(name=None):
        if name is None:
            return {**data, "startColumnIndex": 0, "endColumnIndex": width}
        return {**data, "startColumnIndex": sheet.columns[name], "endColumnIndex": sheet.columns[name] + 1}

    rules = colour_rules(sheet)
    ours = {formula for _, formula, _ in rules}

    def formula_of(rule):
        values = rule.get("booleanRule", {}).get("condition", {}).get("values", [])
        return values[0].get("userEnteredValue") if values else None

    requests = [
        {"deleteConditionalFormatRule": {"sheetId": gid, "index": index}}
        for index in sorted((i for i, rule in enumerate(existing) if formula_of(rule) in ours), reverse=True)
    ]
    requests += [
        {
            "addConditionalFormatRule": {
                "index": index,
                "rule": {
                    "ranges": [cells(name)],
                    "booleanRule": {"condition": {"type": "CUSTOM_FORMULA", "values": [{"userEnteredValue": formula}]}, "format": fmt},
                },
            }
        }
        for index, (name, formula, fmt) in enumerate(rules)
    ]
    requests.append(
        {
            "updateSheetProperties": {
                "properties": {"sheetId": gid, "gridProperties": {"frozenRowCount": sheet.header_row}},
                "fields": "gridProperties.frozenRowCount",
            }
        }
    )
    # Headings added for paying in order look like the register's own: the Pay ID heading's style.
    heading = {"sheetId": gid, "startRowIndex": sheet.header_row - 1, "endRowIndex": sheet.header_row}
    pay_id = sheet.columns[PAY_ID]
    for name in PAYING_COLUMNS:
        if name in sheet.columns:
            column = sheet.columns[name]
            requests.append(
                {
                    "copyPaste": {
                        "source": {**heading, "startColumnIndex": pay_id, "endColumnIndex": pay_id + 1},
                        "destination": {**heading, "startColumnIndex": column, "endColumnIndex": column + 1},
                        "pasteType": "PASTE_FORMAT",
                    }
                }
            )
    if STATUS in sheet.columns:
        requests.append(
            {
                "setDataValidation": {
                    "range": cells(STATUS),
                    "rule": {
                        "condition": {"type": "ONE_OF_LIST", "values": [{"userEnteredValue": s} for s in STATUSES]},
                        "showCustomUi": True,
                        "strict": False,
                        "inputMessage": "Pick the payment status. Paid turns the row green once the receipt is attached.",
                    },
                }
            }
        )
        column = sheet.columns[STATUS]
        requests.append(
            {
                "updateCells": {
                    "range": {
                        "sheetId": gid,
                        "startRowIndex": sheet.header_row - 1,
                        "endRowIndex": sheet.header_row,
                        "startColumnIndex": column,
                        "endColumnIndex": column + 1,
                    },
                    "rows": [{"values": [{"note": COLOUR_KEY}]}],
                    "fields": "note",
                }
            }
        )
    return requests


def restyle(sheet: PaymentSheet):
    """Styles the sheet again after headings were added: row colours across the new columns too,
    and the new headings like the others."""
    tabs = [s["properties"] for s in _metadata(sheet.spreadsheet_id).get("sheets", [])]
    tab = next((t for t in tabs if t.get("sheetId") == sheet.gid), {})
    row_count = tab.get("gridProperties", {}).get("rowCount", 1000)
    _batch(sheet.spreadsheet_id, format_requests(sheet, row_count, _conditional_formats(sheet.spreadsheet_id, sheet.gid)))


def disconnect():
    sheet = get_sheet()
    if sheet:
        db.session.delete(sheet)
        db.session.commit()


# ── A bill's row ────────────────────────────────────────────────────────────────────────────────


def _text(value):
    # A leading apostrophe keeps text as text ("2025/1" would otherwise become a date).
    return "'" + value if value else ""


def _quote(title: str) -> str:
    return "'" + title.replace("'", "''") + "'"


def _tab_titles(sheet: PaymentSheet) -> tuple[str, str | None]:
    """Resolves the Real and Demo tab titles in the connected spreadsheet."""
    tabs = [s["properties"] for s in _metadata(sheet.spreadsheet_id).get("sheets", [])]
    real_tab = (
        next((t["title"] for t in tabs if t["title"].strip().lower() == "real"), None)
        or next((t["title"] for t in tabs if t.get("sheetId") == sheet.gid), None)
        or sheet.tab_title
    )
    demo_tab = next((t["title"] for t in tabs if t["title"].strip().lower() == "demo"), None)
    return real_tab, demo_tab


def _tab_for(sheet: PaymentSheet, demo: bool) -> str:
    real_tab, demo_tab = _tab_titles(sheet)
    return (demo_tab or real_tab) if demo else real_tab


def _pay_numbers(spreadsheet_id, quoted, columns, header_row):
    """The numbers of the Pay IDs in the sheet (PAY-0007 → 7)."""
    pay_ids = _read(spreadsheet_id, f"{quoted}!{_letter(columns[PAY_ID])}{header_row + 1}:{_letter(columns[PAY_ID])}")
    return [int(m.group(1)) for row in pay_ids if row for m in [re.match(r"PAY-(\d+)$", str(row[0]))] if m]


def next_pay_number(sheet: PaymentSheet) -> int:
    """The next Pay ID's number: the app's own count, or past the highest Pay ID in the sheet if that's
    higher (left by an approval that wrote its row but stopped before it was saved), so no Pay ID is
    ever used twice."""
    real_tab, demo_tab = _tab_titles(sheet)
    used = _pay_numbers(sheet.spreadsheet_id, _quote(real_tab), sheet.columns, sheet.header_row)
    if demo_tab:
        used += _pay_numbers(sheet.spreadsheet_id, _quote(demo_tab), sheet.columns, sheet.header_row)
    return max([sheet.next_pay_number, *(n + 1 for n in used)])


def leftover_row(sheet: PaymentSheet, delivery: Delivery):
    """(row number, Pay ID's number) of a row this bill already has from an approval that stopped
    before it was saved (the server restarted, or Google's answer never came), or None. Found by the
    bill's own Drive link, with a Pay ID no approval has. Approving again writes over that row, so the
    bill is never in the sheet twice."""
    if not delivery.drive_web_view_link or VIEW_INVOICES not in sheet.columns:
        return None
    quoted = _quote(_tab_for(sheet, delivery.project_id in DEMO_PROJECT_IDS))
    first = sheet.header_row + 1
    ranges = [f"{quoted}!{_letter(sheet.columns[name])}{first}:{_letter(sheet.columns[name])}" for name in (PAY_ID, VIEW_INVOICES)]
    pay_ids, links = _batch_get(sheet.spreadsheet_id, ranges, formulas=True)
    for i, (pay_id, link) in enumerate(zip(pay_ids, links)):
        match = re.match(r"PAY-(\d+)$", str(pay_id[0])) if pay_id else None
        if match and link and f'"{delivery.drive_web_view_link}"' in str(link[0]):
            if PaymentApproval.query.filter_by(pay_id=pay_id[0]).first() is None:
                return first + i, int(match.group(1))
    return None


def clear_row(sheet: PaymentSheet, number: int, demo: bool = False):
    """Blanks the cells the app wrote in a row, for an approval that failed after writing it (the
    payment manager's columns are left alone)."""
    quoted = _quote(_tab_for(sheet, demo))
    ours = [index for name, index in sheet.columns.items() if name not in (STATUS, RECEIPTS)]
    _clear(sheet.spreadsheet_id, [f"{quoted}!{_letter(index)}{number}" for index in sorted(ours)])


def add_bill(delivery: Delivery, approval, number=None):
    """Writes the bill's row; returns its row number (None if Google didn't say). `number`: write over
    this row (see leftover_row) instead of adding one."""
    sheet = get_sheet()
    if sheet is None:
        raise SheetError("The payment sheet isn't connected yet. Ask an admin to connect it.")
    columns = sheet.columns
    width = max(columns.values()) + 1
    row = [None] * width  # None leaves a cell as it is (the payment manager's columns stay theirs)

    def put(name, value):
        if name in columns:
            row[columns[name]] = value

    project = delivery.project
    put(PAY_ID, approval.pay_id)
    put(DATE_ADDED, datetime.now(IST).date().isoformat())
    put(SITE, _text(f"{project.code} · {project.name}"))
    put(CATEGORY, _text(approval.category))
    put(PAYEE, _text(delivery.vendor))
    put(BANK, _text(approval.bank_details or ""))
    put(BILL_AMOUNT, approval.bill_amount)
    put(HOLD, approval.amount_on_hold)
    put(ADVANCE, approval.advance)
    put(TDS, approval.tds)
    put(PAYABLE, round(approval.bill_amount - approval.amount_on_hold - approval.advance - approval.tds, 2))
    put(PDF_REF, _text(delivery.invoice_number or ""))
    put(PRIORITY, PRIORITY_LABELS.get(delivery.payment_priority, ""))
    due = delivery.effective_due_date()
    put(DUE_DATE, due.isoformat() if due else "")
    if delivery.drive_web_view_link:
        put(VIEW_INVOICES, f'=HYPERLINK("{delivery.drive_web_view_link}","View bill")')

    quoted = _quote(_tab_for(sheet, delivery.project_id in DEMO_PROJECT_IDS))
    first, last = _letter(0), _letter(width - 1)
    if number:
        cells = {f"{quoted}!{_letter(i)}{number}": value for i, value in enumerate(row) if value is not None}
        _update(sheet.spreadsheet_id, {**cells, **_formulas(sheet, quoted, number)})
        return number
    number = _append(sheet.spreadsheet_id, f"{quoted}!{first}{sheet.header_row}:{last}", row)
    if number:
        try:
            _update(sheet.spreadsheet_id, _formulas(sheet, quoted, number))
        except SheetError:
            # The row is in with the payable amount as a number; only the live formulas are missing.
            current_app.logger.exception("Couldn't add the payment sheet formulas to row %s", number)
    return number


def _formulas(sheet, quoted, number):
    """The payable amount and the duplicate warning as formulas, so the sheet keeps them right
    when someone changes the hold, advance or TDS there."""
    col = {name: _letter(index) for name, index in sheet.columns.items()}
    first = sheet.header_row + 1
    cells = {}
    if PAYABLE in col:
        cells[f"{quoted}!{col[PAYABLE]}{number}"] = (
            f"={col[BILL_AMOUNT]}{number}-{col[HOLD]}{number}-{col[ADVANCE]}{number}-{col[TDS]}{number}"
        )
    if DUPLICATE in col:
        payee, amount = col[PAYEE], col[BILL_AMOUNT]
        same_payee_amount = f"COUNTIFS({payee}${first}:{payee},{payee}{number},{amount}${first}:{amount},{amount}{number})>1"
        if PDF_REF in col:
            ref = col[PDF_REF]
            same_ref = f'AND({ref}{number}<>"",COUNTIF({ref}${first}:{ref},{ref}{number})>1)'
            cells[f"{quoted}!{col[DUPLICATE]}{number}"] = (
                f'=IF({same_ref},"⚠ Same bill no.",IF({same_payee_amount},"⚠ Same payee and amount",""))'
            )
        else:
            cells[f"{quoted}!{col[DUPLICATE]}{number}"] = f'=IF({same_payee_amount},"⚠ Same payee and amount","")'
    cells.update(_due_formulas(col, quoted, number))
    return cells


def _due_formulas(col, quoted, number):
    """Days Left and Urgency, worked out by the sheet from the Due Date each day (empty once Paid),
    with the same thresholds as the app's Payments tabs."""
    if DUE_DATE not in col:
        return {}
    due = f"{col[DUE_DATE]}{number}"
    paid = f'LOWER(TRIM({col[STATUS]}{number}))="paid"' if STATUS in col else "FALSE"
    days = f"({due}-TODAY())"
    cells = {}
    if DAYS_LEFT in col:
        cells[f"{quoted}!{col[DAYS_LEFT]}{number}"] = f'=IF(OR({due}="",{paid}),"",{days})'
    if URGENCY in col:
        cells[f"{quoted}!{col[URGENCY]}{number}"] = (
            f'=IF({paid},"Paid",IF({due}="","",IF({days}<0,"Past due",IF({days}=0,"Due today",'
            f'IF({days}<={URGENT_DAYS},"Urgent",IF({days}<={DUE_SOON_DAYS},"Upcoming","Normal"))))))'
        )
    return cells


# ── Paying: what the payment manager set, and the office's priority / due date ─────────────────


def _read_tab_statuses(sheet: PaymentSheet, tab_title: str, update_columns: bool = False):
    quoted = _quote(tab_title)
    ranges = [f"{quoted}!{sheet.header_row}:{sheet.header_row}"]
    first = sheet.header_row + 1
    for name in (PAY_ID, STATUS, RECEIPTS):
        if name in sheet.columns:
            letter = _letter(sheet.columns[name])
            ranges.append(f"{quoted}!{letter}{first}:{letter}")
    values = _batch_get(sheet.spreadsheet_id, ranges)

    if update_columns:
        heading_row = values[0][0] if values and values[0] else []
        columns = _columns({_heading(cell): i for i, cell in enumerate(heading_row) if _heading(cell)})
        if all(name in columns for name in REQUIRED) and columns != sheet.columns:
            sheet.columns = columns  # saved with the caller's commit

    def column(name):
        if name not in sheet.columns:
            return []
        index = 1 + [n for n in (PAY_ID, STATUS, RECEIPTS) if n in sheet.columns].index(name)
        return [cells[0] if cells else "" for cells in values[index]] if index < len(values) else []

    pay_ids, statuses, receipts = column(PAY_ID), column(STATUS), column(RECEIPTS)
    found = {}
    for i, pay_id in enumerate(pay_ids):
        pay_id = str(pay_id).strip()
        if pay_id:
            status = str(statuses[i]).strip() if i < len(statuses) else ""
            receipt = str(receipts[i]).strip() if i < len(receipts) else ""
            found[pay_id] = (status, receipt)
    return found


def read_payment_statuses(sheet: PaymentSheet):
    """Each Pay ID's Status and Pay Receipts as the payment manager left them: {pay_id: (status,
    receipt)}. Reads both Real and Demo tabs when present."""
    real_tab, demo_tab = _tab_titles(sheet)
    if real_tab != sheet.tab_title:
        sheet.tab_title = real_tab
    found = _read_tab_statuses(sheet, real_tab, update_columns=True)
    if demo_tab:
        found.update(_read_tab_statuses(sheet, demo_tab, update_columns=False))
    return found


def update_payment_cells(delivery: Delivery):
    """Writes a bill's Priority and Due Date into its row (and Days Left / Urgency formulas), when
    the sheet has those columns. Finds the row by its Pay ID, so it's right even if the payment
    manager sorted the sheet."""
    sheet = get_sheet()
    approval = delivery.payment
    if sheet is None or approval is None:
        return
    fill_paying_columns(sheet, [delivery])


PAYING_COLUMNS = (PRIORITY, DUE_DATE, DAYS_LEFT, URGENCY)


def fill_paying_columns(sheet: PaymentSheet, deliveries):
    """Writes these approved bills' Priority, Due Date, Days Left and Urgency into their rows, in one
    request per tab. Used when one bill changes, and for every bill when those headings are added later."""
    col = {name: _letter(index) for name, index in sheet.columns.items()}
    if PRIORITY not in col and DUE_DATE not in col:
        return
    first = sheet.header_row + 1
    for is_demo in (False, True):
        group = [d for d in deliveries if (d.project_id in DEMO_PROJECT_IDS) == is_demo]
        if not group:
            continue
        quoted = _quote(_tab_for(sheet, is_demo))
        pay_ids = _read(sheet.spreadsheet_id, f"{quoted}!{col[PAY_ID]}{first}:{col[PAY_ID]}")
        row_of = {}
        for i, cells in enumerate(pay_ids):
            if cells and str(cells[0]).strip():
                row_of.setdefault(str(cells[0]).strip(), first + i)
        cells = {}
        for delivery in group:
            number = row_of.get(delivery.payment.pay_id) if delivery.payment else None
            if number is None:
                continue
            if PRIORITY in col:
                cells[f"{quoted}!{col[PRIORITY]}{number}"] = PRIORITY_LABELS.get(delivery.payment_priority, "")
            if DUE_DATE in col:
                due = delivery.effective_due_date()
                cells[f"{quoted}!{col[DUE_DATE]}{number}"] = due.isoformat() if due else ""
            cells.update(_due_formulas(col, quoted, number))
        if cells:
            _update(sheet.spreadsheet_id, cells)
