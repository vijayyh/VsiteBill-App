from flask import Blueprint, current_app, g, jsonify, request
from sqlalchemy.exc import IntegrityError

from .. import bank, bills, drive, payment_queue, payment_sheet
from ..access import DEMO_PROJECT_IDS, assigned_project_ids, can_use_project
from ..auth import require_role
from ..extensions import db
from ..models import (
    DEFAULT_CREDIT_DAYS,
    DUE_SOON_DAYS,
    URGENT_DAYS,
    BillChange,
    Delivery,
    OcrScan,
    PaymentApproval,
    PaymentSheet,
    VendorBankDetails,
)

bp = Blueprint("payments", __name__, url_prefix="/api")


def _remembered(vendor):
    """The vendor's remembered bank details (the last saved, if the loose name matches several)."""
    key = bank.vendor_key(vendor)
    if not key:
        return None
    rows = VendorBankDetails.query.order_by(VendorBankDetails.updated_at.desc()).all()
    return next((row for row in rows if row.vendor_key == key or bank.vendor_key(row.vendor) == key), None)


def _photo_bank(delivery):
    """The bank details read off the bill photo, if any (boxes, as bank.FIELDS)."""
    scan = OcrScan.query.filter_by(delivery_id=delivery.id).order_by(OcrScan.id.desc()).first()
    found = (scan.reading or {}).get("bank") if scan else None
    if not found or not isinstance(found.get("value"), dict):
        return None
    fields = {key: str(found["value"].get(key) or "") for key in bank.FIELDS}
    if not fields["accountName"] and (fields["accountNumber"] or fields["ifsc"]):
        # "Company's Bank Details" on a bill are the seller's own account.
        fields["accountName"] = delivery.vendor or ""
    return None if bank.is_empty(fields) else fields


@bp.get("/payment-sheet")
@require_role("accountant", "admin")
def sheet_status():
    """Whether bills can be approved for payment, and where the sheet is."""
    account = drive.get_account()
    sheet = payment_sheet.get_sheet()
    return jsonify(
        {
            "googleConnected": account is not None,
            "googleEmail": account.email if account else None,
            "sheetsAllowed": bool(account and account.has_scope(payment_sheet.SHEETS_SCOPE)),
            "sheet": sheet.to_dict() if sheet else None,
            "categories": list(payment_sheet.CATEGORIES),
        }
    )


@bp.post("/payment-sheet")
@require_role("admin")
def connect_sheet():
    data = request.get_json(silent=True) or {}
    try:
        sheet = payment_sheet.connect(data.get("link"), g.current_user)
    except payment_sheet.SheetError as e:
        return jsonify({"error": str(e)}), 400
    return jsonify({"sheet": sheet.to_dict()})


@bp.delete("/payment-sheet")
@require_role("admin")
def disconnect_sheet():
    payment_sheet.disconnect()
    return jsonify({"ok": True})


@bp.get("/payments")
@require_role("accountant", "admin")
def list_payments():
    """The payment queue: every bill approved for payment, unpaid ones in paying order (priority,
    then due date), each with its days left and urgency; paid ones (Paid in the sheet) after them.
    Reads the sheet's Status first (at most once a minute; ?refresh=1 reads it now)."""
    sheet_error = payment_queue.sync_from_sheet(force=request.args.get("refresh") == "1")
    visible = assigned_project_ids(g.current_user)
    queue = payment_queue.payment_queue()
    if visible is not None:
        queue = [entry for entry in queue if entry["projectId"] in visible]
    return jsonify(
        {
            "payments": queue,
            "today": payment_queue.today().isoformat(),
            "dueSoonDays": DUE_SOON_DAYS,
            "urgentDays": URGENT_DAYS,
            "creditDays": DEFAULT_CREDIT_DAYS,
            "sheetConnected": payment_sheet.get_sheet() is not None,
            "sheetError": sheet_error,
        }
    )


@bp.get("/deliveries/<int:delivery_id>/payment")
@require_role("accountant", "admin")
def payment_defaults(delivery_id):
    """What the approval form starts from: the vendor's bank details as last entered, or else as
    read off the bill photo. photoBank is what the photo shows, so the form can offer it when it
    differs from what was remembered (a vendor who changed bank)."""
    delivery = db.session.get(Delivery, delivery_id)
    if delivery is None or not can_use_project(g.current_user, delivery.project_id):
        return jsonify({"error": "Delivery not found"}), 404
    remembered = _remembered(delivery.vendor)
    photo = _photo_bank(delivery)
    if remembered:
        boxes = {**bank.empty(), **(remembered.fields or bank.from_text(remembered.bank_details))}
        source = "remembered"
    elif photo:
        boxes, source = photo, "photo"
    else:
        boxes, source = bank.empty(), None
    return jsonify(
        {
            "payment": delivery.payment.to_dict() if delivery.payment else None,
            # One block of text, for app versions from before the boxes.
            "bankDetails": remembered.bank_details if remembered else (bank.as_text(photo) or "" if photo else ""),
            "bank": boxes,
            "bankSource": source,
            "photoBank": photo,
        }
    )


@bp.post("/deliveries/<int:delivery_id>/payment")
@require_role("accountant", "admin")
def approve_payment(delivery_id):
    """Approves a matched bill for payment: it becomes a row in the payment sheet (once)."""
    # Locked, so a second tap on Approve waits here for the first to finish (and then gets 409)
    # instead of saving the photo to Drive a second time. FOR NO KEY UPDATE (key_share), not FOR
    # UPDATE: saving an approval checks the bill still exists, and with FOR UPDATE that check would
    # wait on the second tap's lock while the second tap waits on the first: a deadlock.
    delivery = db.session.get(Delivery, delivery_id, with_for_update={"key_share": True})
    if delivery is None or not can_use_project(g.current_user, delivery.project_id):
        return jsonify({"error": "Delivery not found"}), 404
    if delivery.payment:
        return jsonify({"error": f"Already approved for payment as {delivery.payment.pay_id}"}), 409
    if delivery.status != "MATCHED":
        return jsonify({"error": "Only a matched bill can be approved for payment"}), 409
    if delivery.total_amount is None:
        return jsonify({"error": "Enter the bill's total amount under Amounts and save it first"}), 409

    data = request.get_json(silent=True) or {}
    category = data.get("category")
    if category not in payment_sheet.CATEGORIES:
        return jsonify({"error": "Pick a category"}), 400
    try:
        held = {
            "amount_on_hold": bills.number(data.get("amountOnHold"), "Amount on hold") or 0.0,
            "advance": bills.number(data.get("advance"), "Advance") or 0.0,
            "tds": bills.number(data.get("tds"), "TDS") or 0.0,
        }
        tds_rate = bills.number(data.get("tdsRate"), "TDS rate")
        if "bank" in data:
            boxes = bank.clean(data.get("bank"))
            bank_details = bank.as_text(boxes)
        else:
            # An app from before the boxes: one block of text, kept as typed.
            boxes = None
            bank_details = bills.text(data.get("bankDetails"), "Bank details", 500)
    except (bills.BillError, bank.BankError) as e:
        return jsonify({"error": str(e)}), 400
    if tds_rate is not None and not 0 <= tds_rate <= 30:
        return jsonify({"error": "The TDS rate should be between 0 and 30%"}), 400
    if sum(held.values()) > delivery.total_amount + 0.005:
        return jsonify({"error": "More is held back than the bill amount"}), 400
    if payment_sheet.get_sheet() is None:
        return jsonify({"error": "The payment sheet isn't connected yet. Ask an admin to connect it."}), 409

    # The sheet links to the bill photo in Drive, so it goes there first if it isn't already.
    if not delivery.drive_file_id and delivery.photo_filename:
        try:
            drive.upload_delivery_photo(delivery.project, delivery)
        except drive.DriveNotConnected:
            return jsonify({"error": "Connect Google Drive first (Admin → Google Drive)"}), 409
        except Exception:
            current_app.logger.exception("Saving the bill photo to Drive failed")
            return jsonify({"error": "Couldn't save the bill photo to Drive. Try again."}), 502

    # One approval at a time. populate_existing: the sheet was loaded above, and without it the
    # lock would hand back that copy, with a Pay ID number another approval may have used since.
    sheet = PaymentSheet.query.with_for_update().populate_existing().first()
    if PaymentApproval.query.filter_by(delivery_id=delivery.id).first() is not None:
        db.session.rollback()
        return jsonify({"error": "This bill was just approved for payment"}), 409
    try:
        # A row this bill already has in the sheet, from a try that stopped halfway, is used again.
        leftover = payment_sheet.leftover_row(sheet, delivery)
        number = leftover[1] if leftover else payment_sheet.next_pay_number(sheet)
    except payment_sheet.SheetError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 502
    approval = PaymentApproval(
        delivery_id=delivery.id,
        pay_id=f"PAY-{number:04d}",
        category=category,
        bank_details=bank_details,
        tds_rate=tds_rate if held["tds"] else None,
        bill_amount=delivery.total_amount,
        approved_by_id=g.current_user.id,
        **held,
    )
    sheet.next_pay_number = max(sheet.next_pay_number, number + 1)
    # Saved (not yet committed) before the sheet is written, so a clash ends here, not in the sheet.
    db.session.add(approval)
    try:
        db.session.flush()
    except IntegrityError:
        db.session.rollback()
        return jsonify({"error": "This bill was just approved for payment"}), 409
    try:
        row = payment_sheet.add_bill(delivery, approval, leftover[0] if leftover else None)
    except payment_sheet.SheetError as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 502

    try:
        approval.sheet_row = row
        key = bank.vendor_key(delivery.vendor)
        if bank_details and key:
            remembered = _remembered(delivery.vendor)
            if remembered is None:
                remembered = VendorBankDetails(vendor_key=key)
            elif remembered.vendor_key != key and not VendorBankDetails.query.filter_by(vendor_key=key).first():
                remembered.vendor_key = key  # saved before the loose key: moved over to it
            remembered.vendor = delivery.vendor
            remembered.bank_details = bank_details
            remembered.fields = boxes
            remembered.updated_by_id = g.current_user.id
            db.session.add(remembered)
        db.session.add(
            BillChange(
                delivery_id=delivery.id,
                user_id=g.current_user.id,
                action="payment",
                changes=[{"field": "payment", "from": None, "to": approval.pay_id}],
            )
        )
        db.session.commit()
    except Exception:
        # The row is in the sheet but the approval isn't saved: take the row out again, so trying
        # again doesn't leave the bill in the sheet twice.
        current_app.logger.exception("Saving the approval of bill %s failed after its sheet row was written", delivery.id)
        if row:
            try:
                payment_sheet.clear_row(sheet, row, demo=delivery.project_id in DEMO_PROJECT_IDS)
            except Exception:
                current_app.logger.exception("Couldn't blank payment sheet row %s", row)
        db.session.rollback()
        return jsonify({"error": "Couldn't save the approval. Try again."}), 500
    db.session.refresh(delivery)
    return jsonify({"delivery": delivery.to_dict()})
