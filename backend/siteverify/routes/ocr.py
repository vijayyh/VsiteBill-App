from flask import Blueprint, current_app, g, jsonify, request

from .. import ocr, readings
from ..auth import login_required
from ..extensions import db
from .deliveries import MAX_BILL_PAGES

bp = Blueprint("ocr", __name__, url_prefix="/api/ocr")


@bp.get("/status")
@login_required
def status():
    """Whether this server can read bills, so the form knows whether to try."""
    return jsonify({"enabled": ocr.configured() and not readings.monthly_limit_reached()})


@bp.post("/bill")
@login_required
def read_bill():
    """Reads a bill photo: the vendor, bill number and date, PO number, the goods table and the
    amounts. A bill in several pages is sent as one "photo" part per page, in order, and read as
    one bill. The reading is kept (with the bill it becomes, once sent) so it can later be
    compared with what the office confirmed."""
    if not ocr.configured():
        return jsonify({"error": "Reading bills isn't set up on this server"}), 503

    photos = [data for data in (photo.read() for photo in request.files.getlist("photo")) if data]
    if not photos:
        return jsonify({"error": "A photo file is required"}), 400
    if len(photos) > MAX_BILL_PAGES:
        return jsonify({"error": f"A bill can have at most {MAX_BILL_PAGES} pages"}), 400
    if readings.monthly_limit_reached(len(photos)):
        return jsonify({"error": "This month's free bill readings are used up. Type the details in."}), 503

    try:
        reading, failed_pages = ocr.read_bill_pages(photos)
    except ocr.OcrError:
        current_app.logger.exception("Reading a bill photo failed")
        return jsonify({"error": "Couldn't read the bill. Type the details in."}), 502
    if failed_pages:
        current_app.logger.warning("Reading bill pages %s failed; the rest were read", failed_pages)

    scan = readings.new_scan(g.current_user.id, reading, len(photos) - len(failed_pages))
    db.session.commit()
    return jsonify(
        {
            "scanId": scan.id,
            "fields": scan.fields(),
            "lowConfidence": ocr.LOW_CONFIDENCE,
            # Pages that couldn't be read (1-based): the fields cover the other pages only.
            "failedPages": failed_pages,
            # Next to no writing found on any page: the photo itself is no good, take it again.
            "unreadable": readings.unreadable(reading),
        }
    )
