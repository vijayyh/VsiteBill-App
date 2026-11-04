"""The office's payment queue: the bills approved for payment, in the order to pay them.

A bill is paid when the payment manager marks it Paid in the payment sheet (the app reads the
sheet's Status back; it never sets it). Whether an unpaid bill is due soon or past due is worked
out from its due date every time, never stored, so a bill paid late simply leaves the past-due list.
"""

from datetime import date, datetime, timedelta, timezone

from flask import current_app
from sqlalchemy.orm import joinedload

from . import payment_sheet
from .bills import PRIORITIES
from .extensions import db
from .models import DUE_SOON_DAYS, URGENT_DAYS, Delivery, PaymentApproval, utcnow

# The sheet is read at most this often (each open of the Payments tabs would otherwise read it).
READ_EVERY = timedelta(seconds=60)
IST = timezone(timedelta(hours=5, minutes=30))
_last_read = {"at": None}


def today() -> date:
    """Today on site (India), which decides whether a bill is due today or past due."""
    return datetime.now(IST).date()


def sync_from_sheet(force=False):
    """Reads each approved bill's Status (and receipt) from the payment sheet. Returns an error
    message when the sheet couldn't be read (the queue then shows what was last read)."""
    sheet = payment_sheet.get_sheet()
    if sheet is None:
        return None
    now = utcnow()
    if not force and _last_read["at"] and now - _last_read["at"] < READ_EVERY:
        return None
    columns_before = dict(sheet.columns or {})
    try:
        statuses = payment_sheet.read_payment_statuses(sheet)
        added = set(payment_sheet.PAYING_COLUMNS) & (set(sheet.columns) - set(columns_before))
        if added:
            # Priority / Due Date / Days Left / Urgency headings added to the sheet since the last read:
            # fill them in for the bills already there (new and changed bills fill their own row).
            approved = Delivery.query.join(PaymentApproval).all()
            try:
                payment_sheet.fill_paying_columns(sheet, approved)
                payment_sheet.restyle(sheet)
            except Exception:
                sheet.columns = columns_before  # not saved as seen, so the next read tries again
                raise
    except payment_sheet.SheetError as e:
        db.session.rollback()
        return str(e)
    except Exception:
        db.session.rollback()
        current_app.logger.exception("Reading the payment statuses failed")
        return "Couldn't read the payment sheet just now. Showing what it said last time."

    for approval in PaymentApproval.query.all():
        if approval.pay_id not in statuses:
            continue  # row not found (deleted or renamed in the sheet): keep what was last read
        status, receipt = statuses[approval.pay_id]
        approval.sheet_status = status[:20] or None
        if status.lower() == "paid":
            # Paid the first time it's seen Paid, and that date is kept (a later read doesn't move it).
            approval.paid_at = approval.paid_at or now
            approval.payment_reference = receipt[:200] or None
        else:
            # Set back from Paid (a slip in the sheet): it's waiting for payment again.
            approval.paid_at = None
            approval.payment_reference = None
    db.session.commit()
    _last_read["at"] = now
    return None


def urgency(days_left):
    """How soon an unpaid bill is due: overdue, today, urgent (≤ URGENT_DAYS), upcoming
    (≤ DUE_SOON_DAYS), normal, or None without a due date."""
    if days_left is None:
        return None
    if days_left < 0:
        return "overdue"
    if days_left == 0:
        return "today"
    if days_left <= URGENT_DAYS:
        return "urgent"
    if days_left <= DUE_SOON_DAYS:
        return "upcoming"
    return "normal"


def queue_entry(delivery: Delivery, on: date):
    approval = delivery.payment
    due = delivery.effective_due_date()
    paid = approval.paid_at is not None
    rejected = (approval.sheet_status or "").lower() == "rejected"
    days_left = (due - on).days if due and not paid else None
    return {
        "deliveryId": delivery.id,
        "projectId": delivery.project_id,
        "project": {"code": delivery.project.code, "name": delivery.project.name, "accent": delivery.project.accent},
        "vendor": delivery.vendor,
        "invoiceNumber": delivery.invoice_number,
        "billDate": delivery.bill_date.isoformat() if delivery.bill_date else None,
        "dueDate": due.isoformat() if due else None,
        "dueDateDefault": delivery.due_date is None and due is not None,
        "amount": approval.bill_amount,
        "payable": approval.to_dict()["payable"],
        "paymentPriority": delivery.payment_priority,
        "payId": approval.pay_id,
        "sheetStatus": approval.sheet_status,
        "paid": paid,
        "rejected": rejected,
        "daysLeft": days_left,
        "urgency": None if rejected else urgency(days_left),
        "paidAt": approval.to_dict()["paidAt"],
        "paymentReference": approval.payment_reference,
    }


def sort_key(entry):
    """Most urgent first: by priority (Critical … Low, then Unassigned), then the earliest due date
    (so within a priority the most overdue comes first), bills with no due date last in their
    priority; rejected bills (not to be paid) at the very end."""
    rank = PRIORITIES.index(entry["paymentPriority"]) if entry["paymentPriority"] in PRIORITIES else len(PRIORITIES)
    return (entry["rejected"], rank, entry["dueDate"] is None, entry["dueDate"] or "", entry["deliveryId"])


def payment_queue():
    """Every bill approved for payment: the unpaid ones in paying order, then the paid ones,
    most recently paid first."""
    on = today()
    deliveries = (
        Delivery.query.join(PaymentApproval, PaymentApproval.delivery_id == Delivery.id)
        .options(joinedload(Delivery.project))
        .all()
    )
    entries = [queue_entry(d, on) for d in deliveries]
    unpaid = sorted((e for e in entries if not e["paid"]), key=sort_key)
    paid = sorted((e for e in entries if e["paid"]), key=lambda e: (e["paidAt"] or "", e["deliveryId"]), reverse=True)
    return unpaid + paid
