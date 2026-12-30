import re
import uuid

from flask import Blueprint, current_app, g, jsonify, request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import joinedload
from werkzeug.utils import secure_filename

from .. import bills, drive, notify, ocr, payment_queue, payment_sheet, readings, storage
from ..access import NOT_ASSIGNED, can_use_project, filter_by_visible_projects, world_project_ids
from ..auth import login_required, require_role
from ..extensions import db
from ..models import BillChange, Delivery, OcrScan, Project

bp = Blueprint("deliveries", __name__, url_prefix="/api")

ALLOWED_STATUSES = {"PENDING", "REVIEW", "MATCHED"}
TEXT_FIELDS = {"vendor": "vendor", "item": "item", "poNumber": "po_number", "note": "note"}
# The longest each can be (its column's size): Postgres refuses anything longer.
TEXT_LIMITS = {"vendor": 200, "item": 300, "poNumber": 50}
NUMBER_FIELDS = ("ordered", "delivered")
# Pages one bill can have (each is a photo of about 0.5–1 MB once the app has shrunk it).
MAX_BILL_PAGES = 10
# The id a phone gives a bill before sending it (a UUID, or the phone app's own form of one).
CLIENT_ID = re.compile(r"[A-Za-z0-9-]{8,64}")


def _visible_to_current_user(delivery):
    """Supervisors only ever see the bills they sent themselves; everyone stays within demo/real."""
    user = g.current_user
    if delivery.project_id not in world_project_ids(user):
        return False
    return user.role != "supervisor" or delivery.uploaded_by_id == user.id


@bp.get("/deliveries")
@login_required
def list_deliveries_across_projects():
    """Bills across every project, newest first, each with its project's code/name.
    Supervisors only ever see their own; ?mine=1 narrows anyone else to theirs."""
    user = g.current_user
    query = filter_by_visible_projects(Delivery.query.options(joinedload(Delivery.project)), user)
    if user.role == "supervisor" or request.args.get("mine") == "1":
        query = query.filter(Delivery.uploaded_by_id == user.id)
    status_param = request.args.get("status")
    if status_param:
        query = query.filter(Delivery.status.in_(status_param.split(",")))

    result = []
    for d in query.order_by(Delivery.uploaded_at.desc()).all():
        data = d.to_dict()
        data["project"] = {"code": d.project.code, "name": d.project.name, "accent": d.project.accent}
        result.append(data)
    return jsonify({"deliveries": result})


def _already_sent(client_id):
    """The answer for a bill that arrived before (the phone never heard so, and sent it again)."""
    delivery = Delivery.query.filter_by(client_id=client_id).first() if client_id else None
    if delivery is None:
        return None
    # Another login on the same phone may be the one sending it again: it's told no more than that.
    details = delivery.to_dict() if _visible_to_current_user(delivery) else {"id": delivery.id}
    return jsonify({"delivery": details, "alreadySent": True})


def _discard_photos(filenames):
    for name in filenames:
        try:
            storage.delete_photo(name)
        except Exception:  # a leftover photo is harmless
            current_app.logger.warning("Couldn't remove the unused photo %s", name)


@bp.post("/projects/<project_id>/deliveries")
@login_required
def create_delivery(project_id):
    project = db.session.get(Project, project_id)
    if project is None:
        return jsonify({"error": "Project not found"}), 404
    sent_id = request.form.get("clientId", "")
    client_id = sent_id if CLIENT_ID.fullmatch(sent_id) else None
    already = _already_sent(client_id)
    if already:
        return already
    # Before any photo is stored. The apps keep a refused bill on the phone (it isn't dropped), so a
    # bill photographed before the admin changed this supervisor's projects sends once reassigned.
    if not can_use_project(g.current_user, project_id):
        return jsonify({"error": NOT_ASSIGNED}), 403

    # One "photo" part per page of the bill, in page order (apps that send one photo send one part).
    photos = [photo for photo in request.files.getlist("photo") if photo.filename]
    if not photos:
        return jsonify({"error": "A photo file is required"}), 400
    if len(photos) > MAX_BILL_PAGES:
        return jsonify({"error": f"A bill can have at most {MAX_BILL_PAGES} pages"}), 400

    filenames = []
    for photo in photos:
        ext = secure_filename(photo.filename).rsplit(".", 1)[-1].lower() if "." in photo.filename else "jpg"
        filenames.append(f"{uuid.uuid4().hex}.{ext}")
        try:
            storage.save_photo(photo, filenames[-1])
        except Exception:
            # The photo store is down for a moment: the phone keeps the bill and sends it again.
            current_app.logger.exception("Storing a bill photo failed")
            _discard_photos(filenames)
            res = jsonify({"error": "Photos can't be saved for a moment. The bill will be sent again."})
            res.headers["Retry-After"] = "30"
            return res, 503

    # Sending is lenient: a bill can arrive long after it was photographed (from a phone's offline
    # queue), and rejecting it would lose it. A value that can't be read is simply left empty.
    def lenient(read, *args):
        try:
            return read(*args)
        except bills.BillError:
            return None

    form = request.form
    delivery = Delivery(
        project_id=project.id,
        uploaded_by_id=g.current_user.id,
        client_id=client_id,
        vendor=form.get("vendor", "")[: TEXT_LIMITS["vendor"]],
        po_number=form.get("poNumber", "")[: TEXT_LIMITS["poNumber"]] or None,
        invoice_number=lenient(bills.text, form.get("invoiceNumber"), "invoiceNumber", 60),
        bill_date=lenient(bills.bill_date, form.get("billDate")),
        status="PENDING",
        # Goods unless the supervisor said it's a service bill (older apps don't say).
        bill_type=lenient(bills.bill_type, form.get("billType")) or "goods",
        # How soon the supervisor says it should be paid, and the due date that means (counted from
        # today; the office can change both).
        payment_priority=lenient(bills.priority, form.get("paymentPriority")),
        photo_filename=filenames[0],
        more_photo_filenames=filenames[1:],
        photo_unclear=form.get("photoUnclear") == "1",
    )
    for key, column in bills.AMOUNT_FIELDS.items():
        setattr(delivery, column, lenient(bills.number, form.get(key), key))
    delivery.due_date = bills.due_date_for(delivery.payment_priority, payment_queue.today())
    rows = lenient(bills.items, form.get("items")) if form.get("items") else None
    if not rows:
        # A bill from an app without the items table: its one item and quantity become one row.
        delivered = lenient(bills.number, form.get("delivered"), "delivered")
        item = form.get("item", "")[: TEXT_LIMITS["item"]]
        rows = [{"description": item, "quantity": delivered, "unit": None, "rate": None, "amount": None}]
        rows = rows if item or delivered is not None else []
    bills.apply_items(delivery, rows)
    db.session.add(delivery)
    try:
        db.session.flush()  # assigns delivery.id for the notification link
    except IntegrityError:
        # The same bill arrived twice at the same moment, and the other one was stored first.
        db.session.rollback()
        already = _already_sent(client_id)
        if already is None:
            raise
        _discard_photos(filenames)
        return already
    scan = _attach_ocr_scan(delivery, request.form.get("ocrScanId"))
    db.session.add(
        BillChange(
            delivery_id=delivery.id,
            user_id=g.current_user.id,
            action="sent",
            from_reading=scan is not None,
            # What the supervisor changed from what the photo said (nothing to compare without one).
            changes=bills.differences(bills.reading_values(scan.reading), bills.snapshot(delivery)) if scan else [],
        )
    )
    # Photographed without signal (or sent before its photo was read): the apps ask for it to be
    # read here. Older apps don't; their supervisors typed the bill in.
    if form.get("readOnArrival") == "1":
        readings.wait_for_reading(delivery, type_chosen=bool(form.get("billType")))
    notify.bill_uploaded(delivery)
    db.session.commit()
    if delivery.reading_state == "waiting":
        readings.kick()

    return jsonify({"delivery": delivery.to_dict()}), 201


def _attach_ocr_scan(delivery, scan_id):
    """Links the reading the bill form filled itself in from (if any) to the bill, and marks the
    quantity for a double-check when it was kept as an uncertain reading. Returns the reading."""
    try:
        scan = db.session.get(OcrScan, int(scan_id)) if scan_id else None
    except ValueError:
        return None
    # Only the sender's own, not-yet-used reading: a stray or replayed id changes nothing.
    if scan is None or scan.user_id != delivery.uploaded_by_id or scan.delivery_id is not None:
        return None
    scan.delivery_id = delivery.id
    kept_as_read = scan.delivered is not None and delivery.delivered == scan.delivered
    if kept_as_read and scan.confidence.get("delivered", 0.0) < ocr.LOW_CONFIDENCE:
        delivery.quantity_low_confidence = True
    return scan


@bp.get("/deliveries/<int:delivery_id>/changes")
@require_role("accountant", "admin")
def list_bill_changes(delivery_id):
    """The bill's history, newest first: who sent it (and what they changed from the photo
    reading), and every later save by the office, with each value from → to."""
    delivery = db.session.get(Delivery, delivery_id)
    if delivery is None or not _visible_to_current_user(delivery):
        return jsonify({"error": "Delivery not found"}), 404
    entries = (
        BillChange.query.filter_by(delivery_id=delivery.id)
        .order_by(BillChange.created_at.desc(), BillChange.id.desc())
        .all()
    )
    return jsonify({"changes": [entry.to_dict() for entry in entries]})


@bp.get("/deliveries/<int:delivery_id>")
@login_required
def get_delivery(delivery_id):
    delivery = db.session.get(Delivery, delivery_id)
    # Same 404 for "not yours" as for "doesn't exist", so ids can't be probed.
    if delivery is None or not _visible_to_current_user(delivery):
        return jsonify({"error": "Delivery not found"}), 404
    if delivery.reading_state == "waiting":
        readings.kick()  # someone is looking at it: try now, if an earlier try failed
    return jsonify({"delivery": {**delivery.to_dict(), "unsureFields": readings.unsure_fields(delivery)}})


@bp.patch("/deliveries/<int:delivery_id>")
@require_role("accountant", "admin")
def update_delivery(delivery_id):
    """Reviewing a bill (editing it, flagging, matching) is the office's job, not the supervisor's."""
    delivery = db.session.get(Delivery, delivery_id)
    if delivery is None or not _visible_to_current_user(delivery):
        return jsonify({"error": "Delivery not found"}), 404

    data = request.get_json(silent=True) or {}
    filled_in = delivery.reading_state == "waiting" and bool(set(data) - {"paymentPriority", "dueDate"})
    if filled_in:
        readings.cancel(delivery)
    previous_status = delivery.status
    before = bills.snapshot(delivery)

    # Validate everything before changing anything, so a bad field never half-applies.
    try:
        rows = bills.items(data["items"]) if "items" in data else None
        details = {}
        if "invoiceNumber" in data:
            details["invoice_number"] = bills.text(data["invoiceNumber"], "invoiceNumber", 60)
        if "billDate" in data:
            details["bill_date"] = bills.bill_date(data["billDate"])
        if "billType" in data:
            details["bill_type"] = bills.bill_type(data["billType"])
        for key, column in bills.AMOUNT_FIELDS.items():
            if key in data:
                details[column] = bills.number(data[key], key)
        if "paymentPriority" in data:
            details["payment_priority"] = bills.priority(data["paymentPriority"])
        if "dueDate" in data:  # empty: back to the bill date + the credit period
            details["due_date"] = bills.bill_date(data["dueDate"], "The due date")
        elif "paymentPriority" in data:
            # A new priority means a new due date (counted from today), unless one was given with it.
            details["due_date"] = bills.due_date_for(details["payment_priority"], payment_queue.today())
        numbers = {key: bills.number(data[key], key) for key in NUMBER_FIELDS if key in data}
    except bills.BillError as e:
        return jsonify({"error": str(e)}), 400
    for key in TEXT_FIELDS:
        if key in data and data[key] is not None and not isinstance(data[key], str):
            return jsonify({"error": f"{key} must be text"}), 400
    if "status" in data and data["status"] not in ALLOWED_STATUSES:
        return jsonify({"error": "Invalid status"}), 400

    for key, column in TEXT_FIELDS.items():
        if key in data:
            value = data[key]
            setattr(delivery, column, value[: TEXT_LIMITS[key]] if value and key in TEXT_LIMITS else value)
    for key, value in numbers.items():
        setattr(delivery, key, value)
    for column, value in details.items():
        setattr(delivery, column, value)
    if rows is not None:
        bills.apply_items(delivery, rows)
    elif ("item" in data or "delivered" in numbers) and len(delivery.items) <= 1:
        # An app without the items table edited the one item: keep its row in step.
        row = delivery.items[0].to_dict() if delivery.items else {"unit": None, "rate": None, "amount": None}
        row.update(description=delivery.item, quantity=delivery.delivered)
        bills.apply_items(delivery, [row] if delivery.item or delivery.delivered is not None else [])
    if rows is not None or "delivered" in numbers:
        delivery.quantity_low_confidence = False  # the office has now checked the quantity itself
    if "status" in data:
        delivery.status = data["status"]

    changes = bills.differences(before, bills.snapshot(delivery))
    if changes:
        db.session.add(
            BillChange(delivery_id=delivery.id, user_id=g.current_user.id, action="edited", changes=changes)
        )
    if delivery.status != previous_status:
        notify.bill_status_changed(delivery, g.current_user)
    if filled_in:
        notify.bill_read(delivery)
    db.session.commit()
    paying = {"paymentPriority", "dueDate", "billDate"}
    if delivery.payment and any(change["field"] in paying for change in changes):
        # Keep the payment sheet's Priority / Due Date in step (when it has those columns). The
        # bill is saved either way: a sheet that can't be reached doesn't undo the change.
        try:
            payment_sheet.update_payment_cells(delivery)
        except payment_sheet.SheetError:
            current_app.logger.exception("Couldn't update the payment sheet for %s", delivery.payment.pay_id)
    return jsonify({"delivery": delivery.to_dict()})


@bp.post("/deliveries/<int:delivery_id>/save-to-drive")
@require_role("accountant", "admin")
def save_delivery_to_drive(delivery_id):
    delivery = db.session.get(Delivery, delivery_id)
    if delivery is None or not _visible_to_current_user(delivery):
        return jsonify({"error": "Delivery not found"}), 404
    if delivery.drive_file_id:
        return jsonify({"error": "This delivery is already saved to Drive", "delivery": delivery.to_dict()}), 409

    project = db.session.get(Project, delivery.project_id)

    try:
        delivery = drive.upload_delivery_photo(project, delivery)
    except drive.DriveNotConnected:
        return jsonify({"error": "No Google account is connected yet — ask an admin to connect one"}), 409
    except FileNotFoundError:
        return jsonify({"error": "The original photo file is missing on the server"}), 500
    except Exception as exc:  # Google API errors, network issues, etc.
        current_app.logger.exception("Drive upload failed")
        return jsonify({"error": f"Could not save to Drive: {exc}"}), 502

    return jsonify({"delivery": delivery.to_dict()})
