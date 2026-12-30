"""Reading bill photos: the month's limit and the kept readings (shared with POST /api/ocr/bill), and
reading a bill after it arrived.

A bill photographed without signal reaches the server unread, often with nothing but its photo and
priority. It's stored at once (the phone gets its answer without waiting), with a WaitingReading
row, and a background thread then reads it and fills in what the supervisor left empty. The row
stays until the reading is done or given up, so a restart or an outage of the reader only delays it:
`kick` starts the thread again when a bill arrives, when the office opens a waiting bill, and on
every keep-alive ping.
"""

import threading
from datetime import timedelta

from flask import current_app
from sqlalchemy import func

from . import bills, notify, ocr, storage
from .extensions import db
from .models import BillChange, Delivery, OcrScan, WaitingReading, utcnow

# Google counts Vision's free 1,000 a month by the Pacific-time month. A fixed UTC-8 starts our
# month at the same moment (PST) or an hour after Google's (PDT), so it never counts a reading
# into a new month that Google still bills to the old one.
GOOGLE_MONTH_OFFSET = timedelta(hours=-8)

# Even a small handwritten slip has more words than this.
MIN_WORDS = 5

# Tries before the office is asked to type the bill in, and the least time between two. It's also
# how long a server that stopped halfway holds a bill, so it must be longer than one reading takes.
MAX_TRIES = 4
TRY_AGAIN_AFTER = timedelta(minutes=5)

TEXT_COLUMNS = {"vendor": 200, "invoiceNumber": 60, "poNumber": 50}


def _now():
    """Now as the database stores it: naive UTC."""
    return utcnow().replace(tzinfo=None)


def monthly_limit_reached(pages=1):
    """Whether reading `pages` more would go over this month's limit. Every page of a kept reading
    is one Vision charged for; failed calls aren't kept, and aren't charged."""
    google_now = utcnow() + GOOGLE_MONTH_OFFSET
    month_start = google_now.replace(day=1, hour=0, minute=0, second=0, microsecond=0) - GOOGLE_MONTH_OFFSET
    # created_at is stored as naive UTC.
    used = (
        db.session.query(func.coalesce(func.sum(OcrScan.pages), 0))
        .filter(OcrScan.created_at >= month_start.replace(tzinfo=None))
        .scalar()
    )
    return used + pages > current_app.config["OCR_MONTHLY_LIMIT"]


def new_scan(user_id, reading, pages, delivery_id=None):
    """The record kept of a reading (added to the session, not committed)."""
    fields = reading.fields
    scan = OcrScan(
        user_id=user_id,
        delivery_id=delivery_id,
        provider=reading.provider,
        pages=pages,
        text=reading.text,
        # Cut to their columns: a bill with many items gives a long item summary, and Postgres
        # (unlike the local SQLite) refuses text longer than its column.
        vendor=_cut(_value(fields, "vendor"), 200),
        item=_cut(_value(fields, "item"), 300),
        delivered=_value(fields, "delivered"),
        po_number=_cut(_value(fields, "poNumber"), 50),
        confidence={key: f["confidence"] for key, f in fields.items() if f},
        reading=fields,
    )
    db.session.add(scan)
    return scan


def unreadable(reading):
    """Next to no writing found on any page: the photo itself is no good."""
    return len((reading.text or "").split()) < MIN_WORDS


def _cut(value, limit):
    return value[:limit] if isinstance(value, str) else value


def _value(fields, key):
    found = (fields or {}).get(key)
    return found["value"] if found else None


# ── Bills that arrived unread ───────────────────────────────────────────────────────────────────


def wait_for_reading(delivery, type_chosen):
    """Marks a bill just stored to be read (nothing when this server can't read). Not committed."""
    if not ocr.configured():
        return
    delivery.reading_state = "waiting"
    db.session.add(WaitingReading(delivery_id=delivery.id, type_chosen=type_chosen, due_at=_now()))


def cancel(delivery):
    """The office is filling the bill in itself: whatever is still being read is left out. The
    bill is loaded again, as the reading may have landed a moment ago."""
    WaitingReading.query.filter_by(delivery_id=delivery.id).delete()
    db.session.expire(delivery)
    if delivery.reading_state == "waiting":
        delivery.reading_state = None


_lock = threading.Lock()
_running = False
_wanted = False


def kick():
    """Reads the waiting bills in the background, if there are any. One thread at a time (each
    reading holds a bill's photos in memory). The tests call read_waiting themselves."""
    global _running, _wanted
    app = current_app._get_current_object()
    if app.config.get("TESTING"):
        return
    with _lock:
        _wanted = True
        if _running:
            return  # it looks again before it ends
        _running = True
    threading.Thread(target=_run, args=(app,), name="bill-readings", daemon=True).start()


def _run(app):
    global _running, _wanted
    while True:
        with _lock:
            if not _wanted:
                _running = False
                return
            _wanted = False
        try:
            with app.app_context():
                read_waiting()
        except Exception:  # e.g. the database is away: the next kick tries again
            app.logger.exception("Reading the waiting bills stopped")


def read_waiting():
    """Reads every waiting bill whose turn it is, one after the other."""
    while (delivery_id := _claim()) is not None:
        try:
            _read(delivery_id)
        except Exception:
            db.session.rollback()
            current_app.logger.exception("Reading bill %s after it arrived failed", delivery_id)
            _give_up_after_last_try(delivery_id)


def _claim():
    """The next bill to read, taken so that no other server (two run during a deploy) reads it too:
    its next turn is put off before it's read, which is also when it's tried again if this fails."""
    now = _now()
    db.session.rollback()  # see what others have committed since
    for job in WaitingReading.query.filter(WaitingReading.due_at <= now).order_by(WaitingReading.due_at).limit(20).all():
        delivery_id, tries = job.delivery_id, job.tries
        taken = WaitingReading.query.filter_by(delivery_id=delivery_id, tries=tries).update(
            {"tries": tries + 1, "due_at": now + TRY_AGAIN_AFTER}, synchronize_session=False
        )
        db.session.commit()
        if taken:
            return delivery_id
    return None


def _read(delivery_id):
    delivery = db.session.get(Delivery, delivery_id)
    names, uploader_id = delivery.photo_filenames(), delivery.uploaded_by_id
    if monthly_limit_reached(len(names)):
        _finish(delivery_id, "failed")
        return
    db.session.rollback()  # don't hold a database connection while the photos are read
    photos = [storage.read_photo(name) for name in names]
    reading, failed_pages = ocr.read_bill_pages(photos)
    # Kept (and committed) whatever happens next: it was paid for, and counts towards the month.
    earlier = OcrScan.query.filter_by(delivery_id=delivery_id).order_by(OcrScan.id.desc()).first()
    earlier = earlier.reading if earlier else {}
    scan = new_scan(uploader_id, reading, len(photos) - len(failed_pages), delivery_id)
    db.session.commit()
    # Through JSON, as the form gets it.
    _finish(delivery_id, "failed" if unreadable(reading) else "done", scan.reading, earlier)


def _give_up_after_last_try(delivery_id):
    job = db.session.get(WaitingReading, delivery_id)
    if job is not None and job.tries >= MAX_TRIES:
        _finish(delivery_id, "failed")
    else:
        db.session.rollback()


def _finish(delivery_id, state, reading=None, earlier=None):
    """Takes the bill off the waiting list and fills it in, unless the office got there first:
    then its row is gone, and nothing is changed."""
    job = db.session.get(WaitingReading, delivery_id)
    type_chosen = job.type_chosen if job else False
    if not WaitingReading.query.filter_by(delivery_id=delivery_id).delete(synchronize_session=False):
        db.session.rollback()
        return
    delivery = db.session.get(Delivery, delivery_id, populate_existing=True)
    delivery.reading_state = state
    if state == "done":
        _fill(delivery, reading, earlier, type_chosen)
        db.session.flush()
        db.session.add(
            BillChange(
                delivery_id=delivery.id,
                user_id=delivery.uploaded_by_id,
                action="read",
                from_reading=True,
                # Where what the supervisor typed differs from what the photo says.
                changes=bills.differences(bills.reading_values(reading), bills.snapshot(delivery)),
            )
        )
    elif reading is not None:
        delivery.photo_unclear = True  # read, but there's next to no writing on it
    notify.bill_read(delivery)
    db.session.commit()


def _fill(delivery, reading, earlier, type_chosen):
    """Fills in what's empty on the bill, or still as an earlier reading (of fewer pages) left it.
    What the supervisor typed is never touched."""
    now, before = bills.snapshot(delivery), bills.reading_values(earlier)

    def free(key):
        return now[key] in (None, "", []) or (
            key in before and not bills.differences({key: before[key]}, {key: now[key]})
        )

    def found(key, read, *args):
        try:
            return read(_value(reading, key), *args)
        except bills.BillError:
            return None

    for key, column in (("vendor", "vendor"), ("invoiceNumber", "invoice_number"), ("poNumber", "po_number")):
        value = found(key, bills.text, key, TEXT_COLUMNS[key])
        if value and free(key):
            setattr(delivery, column, value)
    date = found("billDate", bills.bill_date)
    if date and free("billDate"):
        delivery.bill_date = date
    for key, column in bills.AMOUNT_FIELDS.items():
        value = found(key, bills.number, key)
        if value is not None and free(key):
            setattr(delivery, column, value)

    rows = found("items", lambda value: bills.items((value or [])[: bills.MAX_ITEMS])) or []
    if not type_chosen:
        # As the form does it: what the reader says, else a workers column means a labour bill.
        kind = _value(reading, "billType")
        if kind in bills.BILL_TYPES:
            delivery.bill_type = kind
        elif any(row["workers"] for row in rows):
            delivery.bill_type = "service"
    if rows and free("items"):
        if delivery.bill_type == "goods":
            rows = [{**row, "workers": None} for row in rows]
        bills.apply_items(delivery, rows)
        quantity = reading.get("delivered")
        if quantity and quantity["confidence"] < ocr.LOW_CONFIDENCE and delivery.delivered == quantity["value"]:
            delivery.quantity_low_confidence = True


def unsure_fields(delivery):
    """The values on a bill that still are what the photo reading said, and that it wasn't sure of
    ("vendor", "items.2"): the office's screen marks them CHECK. None once the office saved it."""
    saves = BillChange.query.filter_by(delivery_id=delivery.id, action="edited").all()
    if any(change["field"] not in ("paymentPriority", "dueDate") for save in saves for change in save.changes):
        return []
    scan = OcrScan.query.filter_by(delivery_id=delivery.id).order_by(OcrScan.id.desc()).first()
    if scan is None:
        return []
    now, read = bills.snapshot(delivery), bills.reading_values(scan.reading)
    unsure = []
    for key, field in scan.reading.items():
        if not field or key not in read or key not in now:
            continue
        if key == "items":
            for index, (row, as_read) in enumerate(zip(now["items"], field["value"]), start=1):
                same = not bills.differences({"items": [read["items"][index - 1]]}, {"items": [row]})
                if same and as_read.get("confidence", 1) < ocr.LOW_CONFIDENCE:
                    unsure.append(f"items.{index}")
        elif field["confidence"] < ocr.LOW_CONFIDENCE and not bills.differences({key: read[key]}, {key: now[key]}):
            unsure.append(key)
    return unsure
