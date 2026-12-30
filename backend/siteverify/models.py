from datetime import datetime, timedelta, timezone

from werkzeug.security import check_password_hash, generate_password_hash

from .extensions import db

# A bill with no due date of its own is due this many days after its bill date (the usual credit
# period); the office can set a different due date on any bill.
DEFAULT_CREDIT_DAYS = 30
# An unpaid bill is "due soon" within this many days of its due date, "urgent" within URGENT_DAYS
# (the Payments tabs and the payment sheet's Urgency column use the same numbers).
DUE_SOON_DAYS = 7
URGENT_DAYS = 3


def utcnow():
    return datetime.now(timezone.utc)


def drive_folder_url(folder_id):
    return f"https://drive.google.com/drive/folders/{folder_id}" if folder_id else None


def iso_utc(dt):
    # Timestamps are written in UTC but the DateTime columns are timezone-naive,
    # so they read back without an offset — and a browser parses an offset-less
    # ISO string as *local* time (5h30m off in IST). Mark them as UTC explicitly.
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    initials = db.Column(db.String(4), nullable=False)
    phone = db.Column(db.String(20), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False)  # 'supervisor' | 'accountant' | 'admin'
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    # Goes up by one on every password change or reset; a login (token) made before that carries
    # the old number and is refused, so a reset logs the old password out on every phone.
    token_version = db.Column(db.Integer, nullable=False, default=0, server_default="0")
    # Supervisors' and accountants' password, encrypted, for the admin to read (password_copy.py).
    password_copy = db.Column(db.Text, nullable=True)
    # Set when an admin removes the user: they can't log in, but their bills keep their name.
    removed_at = db.Column(db.DateTime, nullable=True)

    @classmethod
    def active(cls):
        """Users who haven't been removed."""
        return cls.query.filter(cls.removed_at.is_(None))

    def set_password(self, password: str) -> None:
        from .password_copy import seal

        self.password_hash = generate_password_hash(password)
        # Admins' own passwords are never kept readable.
        self.password_copy = seal(password) if self.role in ("supervisor", "accountant") else None

    def remember_password(self, password: str) -> None:
        """After a correct login: keep a readable copy if there isn't a current one (passwords set
        before copies existed become visible to the admin this way)."""
        from .password_copy import seal, unseal

        if self.role in ("supervisor", "accountant") and unseal(self.password_copy) != password:
            self.password_copy = seal(password)

    def replace_password(self, password: str) -> None:
        """A new password that also ends every login made with the old one."""
        self.set_password(password)
        self.token_version = (self.token_version or 0) + 1

    def check_password(self, password: str) -> bool:
        return check_password_hash(self.password_hash, password)

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "initials": self.initials,
            "role": self.role,
        }

    def to_admin_dict(self):
        return {
            **self.to_dict(),
            "phone": self.phone,
            "createdAt": iso_utc(self.created_at),
        }


class ProjectAssignment(db.Model):
    """A supervisor's project, set by an admin: supervisors see and send bills to these projects only
    (the office and admins see every project)."""

    __tablename__ = "project_assignments"

    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), primary_key=True)
    project_id = db.Column(db.String(20), db.ForeignKey("projects.id"), primary_key=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)


class Project(db.Model):
    __tablename__ = "projects"

    id = db.Column(db.String(20), primary_key=True)  # e.g. "kh-014"
    code = db.Column(db.String(30), unique=True, nullable=False)  # e.g. "KH-PRJ-014"
    name = db.Column(db.String(200), nullable=False)
    accent = db.Column(db.String(10), nullable=False, default="accent")

    drive_folder_id = db.Column(db.String(100), nullable=True)
    drive_next_sequence = db.Column(db.Integer, nullable=False, default=1)

    deliveries = db.relationship("Delivery", backref="project", lazy="dynamic")

    def to_dict(self):
        return {
            "id": self.id,
            "code": self.code,
            "name": self.name,
            "accent": self.accent,
        }


class Delivery(db.Model):
    __tablename__ = "deliveries"
    __table_args__ = (
        # Every gallery query is "this project's bills, newest first".
        db.Index("ix_deliveries_project_uploaded_at", "project_id", "uploaded_at"),
        db.Index("ix_deliveries_uploaded_by_id", "uploaded_by_id"),
        db.Index("ix_deliveries_status", "status"),
        db.Index("ix_deliveries_client_id", "client_id", unique=True),
    )

    id = db.Column(db.Integer, primary_key=True)
    project_id = db.Column(db.String(20), db.ForeignKey("projects.id"), nullable=False)
    uploaded_by_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)
    # The id the phone gave this bill before sending it. A bill sent again (the signal dropped
    # before the phone heard it had arrived) is recognised by it and not stored twice. Empty for
    # bills from apps older than 2.8.0.
    client_id = db.Column(db.String(64), nullable=True)

    vendor = db.Column(db.String(200), nullable=False, default="")
    item = db.Column(db.String(300), nullable=False, default="")
    status = db.Column(db.String(20), nullable=False, default="PENDING")  # PENDING | REVIEW | MATCHED
    # What the bill is for: "goods" (materials delivered) or "service" (labour, hire, repairs).
    # The supervisor says which when sending; the office can correct it. A service bill's rows
    # also carry a number of workers, and their quantity is days or hours.
    bill_type = db.Column(db.String(10), nullable=False, default="goods", server_default="goods")

    po_number = db.Column(db.String(50), nullable=True)
    ordered = db.Column(db.Float, nullable=True)
    delivered = db.Column(db.Float, nullable=True)
    quantity_low_confidence = db.Column(db.Boolean, nullable=False, default=False)
    note = db.Column(db.Text, nullable=True)

    # What the bill itself says beyond its goods (all optional; any bill format).
    invoice_number = db.Column(db.String(60), nullable=True)  # invoice / bill / challan no.
    bill_date = db.Column(db.Date, nullable=True)
    taxable_amount = db.Column(db.Float, nullable=True)
    cgst = db.Column(db.Float, nullable=True)
    sgst = db.Column(db.Float, nullable=True)
    igst = db.Column(db.Float, nullable=True)
    total_amount = db.Column(db.Float, nullable=True)

    # Paying the bill (set by the office). The priority is the office's choice, never derived; the
    # due date, when not set, is the bill date plus the usual credit period (see payments.py).
    payment_priority = db.Column(db.String(10), nullable=True)  # critical | high | medium | low
    due_date = db.Column(db.Date, nullable=True)

    photo_filename = db.Column(db.String(255), nullable=True)
    # A bill photographed in several pages: page 1 is `photo_filename` (so everything that shows
    # or archives "the photo" keeps working), the pages after it are these stored names, in order.
    more_photo_filenames = db.Column(db.JSON, nullable=False, default=list, server_default="[]")
    # The phone's photo check found it hard to read, and the supervisor sent it anyway (after retakes).
    photo_unclear = db.Column(db.Boolean, nullable=False, default=False, server_default=db.false())
    # A bill that arrived unread (see readings.py): waiting | done | failed. Empty for the others.
    reading_state = db.Column(db.String(10), nullable=True)
    uploaded_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    drive_file_id = db.Column(db.String(100), nullable=True)
    drive_web_view_link = db.Column(db.String(500), nullable=True)
    drive_synced_at = db.Column(db.DateTime, nullable=True)

    uploaded_by = db.relationship("User")
    # The goods on the bill, one row each. `item` and `delivered` above are their summary (names
    # and total quantity), which the lists show and the office compares with the PO.
    items = db.relationship(
        "DeliveryItem", order_by="DeliveryItem.position", cascade="all, delete-orphan", lazy="selectin"
    )
    # Set once the office approves the bill for payment (a row in the payment sheet).
    payment = db.relationship("PaymentApproval", uselist=False, lazy="selectin")

    def to_dict(self):
        return {
            "id": self.id,
            "projectId": self.project_id,
            "vendor": self.vendor,
            "item": self.item,
            "status": self.status,
            "billType": self.bill_type,
            "poNumber": self.po_number,
            "ordered": self.ordered,
            "delivered": self.delivered,
            "quantityLowConfidence": self.quantity_low_confidence,
            "note": self.note,
            "photoUrl": f"/uploads/{self.photo_filename}" if self.photo_filename else None,
            # Every page of the bill, in order (the first is photoUrl).
            "photoUrls": [f"/uploads/{name}" for name in self.photo_filenames()],
            "photoUnclear": self.photo_unclear,
            "readingState": self.reading_state,
            "uploadedBy": self.uploaded_by.name if self.uploaded_by else None,
            "uploadedAt": iso_utc(self.uploaded_at),
            "driveFileId": self.drive_file_id,
            "driveWebViewLink": self.drive_web_view_link,
            "driveSyncedAt": iso_utc(self.drive_synced_at),
            "items": [i.to_dict() for i in self.items],
            "payment": self.payment.to_dict() if self.payment else None,
            "invoiceNumber": self.invoice_number,
            "billDate": self.bill_date.isoformat() if self.bill_date else None,
            "taxableAmount": self.taxable_amount,
            "cgst": self.cgst,
            "sgst": self.sgst,
            "igst": self.igst,
            "totalAmount": self.total_amount,
            "paymentPriority": self.payment_priority,
            # The due date set by the office, or (dueDateDefault) the bill date + the credit period.
            "dueDate": self.effective_due_date().isoformat() if self.effective_due_date() else None,
            "dueDateDefault": self.due_date is None and self.bill_date is not None,
        }

    def effective_due_date(self):
        """The due date set by the office, else the bill date plus the usual credit period."""
        if self.due_date:
            return self.due_date
        if self.bill_date:
            return self.bill_date + timedelta(days=DEFAULT_CREDIT_DAYS)
        return None

    def photo_filenames(self):
        """The stored photo of every page, page 1 first."""
        return ([self.photo_filename] if self.photo_filename else []) + list(self.more_photo_filenames or [])


class DeliveryItem(db.Model):
    """One line of a bill: goods, or (on a service bill) a piece of work, where `quantity` is
    the days or hours and `workers` how many people."""

    __tablename__ = "delivery_items"

    id = db.Column(db.Integer, primary_key=True)
    delivery_id = db.Column(db.Integer, db.ForeignKey("deliveries.id"), nullable=False, index=True)
    position = db.Column(db.Integer, nullable=False, default=0)
    description = db.Column(db.String(300), nullable=False, default="")
    quantity = db.Column(db.Float, nullable=True)
    unit = db.Column(db.String(20), nullable=True)
    rate = db.Column(db.Float, nullable=True)
    amount = db.Column(db.Float, nullable=True)
    workers = db.Column(db.Float, nullable=True)  # service bills only

    def to_dict(self):
        return {
            "description": self.description,
            "workers": self.workers,
            "quantity": self.quantity,
            "unit": self.unit,
            "rate": self.rate,
            "amount": self.amount,
        }


class OcrScan(db.Model):
    """One reading of a bill photo, kept next to the bill it became (if it was sent), so what the
    OCR read can be compared with what the office finally confirmed: every matched bill is a
    labelled example for tuning or training a reader later."""

    __tablename__ = "ocr_scans"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    delivery_id = db.Column(db.Integer, db.ForeignKey("deliveries.id"), nullable=True, index=True)
    provider = db.Column(db.String(20), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    # Pages read for this reading: each one is a Vision reading charged for (the monthly limit).
    pages = db.Column(db.Integer, nullable=False, default=1, server_default="1")

    text = db.Column(db.Text, nullable=False, default="")  # everything the reader found on the photo
    vendor = db.Column(db.String(200), nullable=True)
    item = db.Column(db.String(300), nullable=True)
    delivered = db.Column(db.Float, nullable=True)
    po_number = db.Column(db.String(50), nullable=True)
    confidence = db.Column(db.JSON, nullable=False, default=dict)  # {"vendor": 0.97, …}
    reading = db.Column(db.JSON, nullable=False, default=dict)  # everything read, as the bill form gets it

    def fields(self):
        """The reading as the bill form uses it: {"vendor": {"value", "confidence"} | None, …}."""
        return self.reading


class WaitingReading(db.Model):
    """A bill that arrived unread and is still to be read (see readings.py). The row goes once it's
    read, given up, or filled in by the office."""

    __tablename__ = "waiting_readings"

    delivery_id = db.Column(db.Integer, db.ForeignKey("deliveries.id"), primary_key=True, autoincrement=False)
    # The supervisor said goods or service themselves: the reading doesn't change it.
    type_chosen = db.Column(db.Boolean, nullable=False, default=False)
    tries = db.Column(db.Integer, nullable=False, default=0)
    due_at = db.Column(db.DateTime, nullable=False, default=utcnow, index=True)


class BillChange(db.Model):
    """One save of a bill and what it changed: who, when, and each value from → to. Rows are only
    ever added, never edited or deleted, so they show how a bill came to say what it says.

    "sent" is the supervisor sending it; its changes are what they changed from the photo reading.
    "read" is the photo being read after the bill arrived; its changes are where what the supervisor
    typed differs from it. "edited" is the office (or an admin) saving it."""

    __tablename__ = "bill_changes"

    id = db.Column(db.Integer, primary_key=True)
    delivery_id = db.Column(db.Integer, db.ForeignKey("deliveries.id"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    action = db.Column(db.String(20), nullable=False)  # sent | read | edited
    from_reading = db.Column(db.Boolean, nullable=False, default=False)  # filled in from the photo
    changes = db.Column(db.JSON, nullable=False, default=list)  # [{"field", "from", "to"}, …]
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    user = db.relationship("User")

    def to_dict(self):
        return {
            "id": self.id,
            "action": self.action,
            "fromReading": self.from_reading,
            "changes": self.changes,
            "by": {"name": self.user.name, "role": self.user.role},
            "at": iso_utc(self.created_at),
        }


class PasswordResetRequest(db.Model):
    __tablename__ = "password_reset_requests"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    status = db.Column(db.String(20), nullable=False, default="PENDING")  # PENDING | RESOLVED
    note = db.Column(db.String(300), nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    resolved_at = db.Column(db.DateTime, nullable=True)
    resolved_by_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True)

    user = db.relationship("User", foreign_keys=[user_id])
    resolved_by = db.relationship("User", foreign_keys=[resolved_by_id])

    def to_dict(self):
        return {
            "id": self.id,
            "status": self.status,
            "note": self.note,
            "createdAt": iso_utc(self.created_at),
            "resolvedAt": iso_utc(self.resolved_at),
            "user": {
                "id": self.user.id,
                "name": self.user.name,
                "phone": self.user.phone,
                "role": self.user.role,
            },
            "resolvedBy": self.resolved_by.name if self.resolved_by else None,
        }


class LoginLock(db.Model):
    """Wrong-password count for one phone number (its last 10 digits), and the wait after too many
    (see throttle.py). The row goes when the number logs in correctly."""

    __tablename__ = "login_locks"

    key = db.Column(db.String(40), primary_key=True)
    failures = db.Column(db.Integer, nullable=False, default=0)
    locked_until = db.Column(db.DateTime, nullable=True)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow)


class Notification(db.Model):
    """An in-app alert for one user (shown on the Alerts tab, counted on the bell)."""

    __tablename__ = "notifications"
    __table_args__ = (db.Index("ix_notifications_user_created_at", "user_id", "created_at"),)

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    kind = db.Column(db.String(30), nullable=False)  # bill_new | bill_flagged | bill_matched | password_reset
    title = db.Column(db.String(200), nullable=False)
    body = db.Column(db.String(300), nullable=True)
    link = db.Column(db.String(200), nullable=True)  # an in-app path to open when tapped
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    read_at = db.Column(db.DateTime, nullable=True)

    def to_dict(self):
        return {
            "id": self.id,
            "kind": self.kind,
            "title": self.title,
            "body": self.body,
            "link": self.link,
            "createdAt": iso_utc(self.created_at),
            "read": self.read_at is not None,
        }


class GoogleDriveAccount(db.Model):
    """Single-row table: the one Google account the admin has connected for Drive
    sync. Every accountant's "Save to Drive" writes through this same account —
    there's no per-user Google login here, by design (see the app's Drive-sync plan)."""

    __tablename__ = "google_drive_account"

    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(255), nullable=False)
    refresh_token = db.Column(db.Text, nullable=False)
    root_folder_id = db.Column(db.String(100), nullable=True)
    shared_drive_id = db.Column(db.String(100), nullable=True)
    shared_drive_name = db.Column(db.String(255), nullable=True)
    # The permissions Google granted, space-separated. Empty for accounts connected before this was
    # recorded: those need connecting again for anything beyond Drive (the payment sheet).
    scopes = db.Column(db.Text, nullable=True)
    connected_by_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    connected_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    connected_by = db.relationship("User")

    def has_scope(self, scope):
        return scope in (self.scopes or "").split()

    def to_dict(self):
        return {
            "email": self.email,
            "connectedBy": self.connected_by.name if self.connected_by else None,
            "connectedAt": iso_utc(self.connected_at),
            "sharedDriveId": self.shared_drive_id,
            "sharedDriveName": self.shared_drive_name,
            "rootFolderUrl": drive_folder_url(self.root_folder_id),
        }


class PaymentSheet(db.Model):
    """Single-row table: the Google Sheet the payment manager pays from (the payment register).
    The office approves a matched bill for payment and it becomes a row there, written through
    the Google account connected for Drive."""

    __tablename__ = "payment_sheet"

    id = db.Column(db.Integer, primary_key=True)
    spreadsheet_id = db.Column(db.String(100), nullable=False)
    gid = db.Column(db.Integer, nullable=False, default=0)  # which tab
    tab_title = db.Column(db.String(255), nullable=False)
    title = db.Column(db.String(255), nullable=False)
    header_row = db.Column(db.Integer, nullable=False)
    columns = db.Column(db.JSON, nullable=False, default=dict)  # heading -> 0-based column index
    next_pay_number = db.Column(db.Integer, nullable=False, default=1)
    connected_by_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    connected_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    connected_by = db.relationship("User")

    @property
    def url(self):
        return f"https://docs.google.com/spreadsheets/d/{self.spreadsheet_id}/edit#gid={self.gid}"

    def to_dict(self):
        return {
            "title": self.title,
            "tabTitle": self.tab_title,
            "url": self.url,
            "connectedBy": self.connected_by.name if self.connected_by else None,
            "connectedAt": iso_utc(self.connected_at),
        }


class PaymentApproval(db.Model):
    """A bill approved for payment: what the office entered and where its sheet row is. One per
    bill; the sheet row is never written again by the app (the payment manager owns it after)."""

    __tablename__ = "payment_approvals"

    id = db.Column(db.Integer, primary_key=True)
    delivery_id = db.Column(db.Integer, db.ForeignKey("deliveries.id"), nullable=False, unique=True, index=True)
    pay_id = db.Column(db.String(20), nullable=False)
    category = db.Column(db.String(40), nullable=False)
    bank_details = db.Column(db.Text, nullable=True)
    bill_amount = db.Column(db.Float, nullable=False)
    amount_on_hold = db.Column(db.Float, nullable=False, default=0)
    advance = db.Column(db.Float, nullable=False, default=0)
    tds = db.Column(db.Float, nullable=False, default=0)
    tds_rate = db.Column(db.Float, nullable=True)  # the % picked, if the TDS was worked out from one
    sheet_row = db.Column(db.Integer, nullable=True)
    approved_by_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    approved_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    # What the payment manager set in the sheet (read back, never written): its Status, when the
    # app first saw it Paid, and the receipt / UTR they put in Pay Receipts.
    sheet_status = db.Column(db.String(20), nullable=True)
    paid_at = db.Column(db.DateTime, nullable=True)
    payment_reference = db.Column(db.String(200), nullable=True)

    approved_by = db.relationship("User")

    def to_dict(self):
        return {
            "payId": self.pay_id,
            "category": self.category,
            "billAmount": self.bill_amount,
            "amountOnHold": self.amount_on_hold,
            "advance": self.advance,
            "tds": self.tds,
            "tdsRate": self.tds_rate,
            "payable": round(self.bill_amount - self.amount_on_hold - self.advance - self.tds, 2),
            "sheetRow": self.sheet_row,
            "approvedBy": self.approved_by.name if self.approved_by else None,
            "approvedAt": iso_utc(self.approved_at),
            "sheetStatus": self.sheet_status,
            "paidAt": iso_utc(self.paid_at),
            "paymentReference": self.payment_reference,
        }


class VendorBankDetails(db.Model):
    """A vendor's bank details as the office last entered them, to fill in the next approval.
    vendor_key is bank.vendor_key (loose, so "M/s. ABC Co." and "ABC" are one vendor); rows saved
    before that have the plain lower-case name, and are matched on the vendor name instead."""

    __tablename__ = "vendor_bank_details"

    id = db.Column(db.Integer, primary_key=True)
    vendor_key = db.Column(db.String(200), nullable=False, unique=True)
    vendor = db.Column(db.String(200), nullable=False)
    bank_details = db.Column(db.Text, nullable=False)
    # The boxes (bank.FIELDS); None for details saved as one block of text before the boxes.
    fields = db.Column(db.JSON, nullable=True)
    updated_by_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)


class DriveOAuthState(db.Model):
    """Short-lived handoff row bridging the two separate HTTP requests in the
    OAuth dance (/drive/connect and /drive/callback): carries the PKCE code
    verifier and which admin started the flow, keyed by the random "state"
    value round-tripped through Google. Rows are deleted as soon as they're
    consumed."""

    __tablename__ = "drive_oauth_state"

    state = db.Column(db.String(64), primary_key=True)
    code_verifier = db.Column(db.String(255), nullable=False)
    admin_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
