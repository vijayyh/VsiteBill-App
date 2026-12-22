"""Reading a bill photo (OCR): vendor, item, quantity delivered and PO number.

Two layers, so the reading service can be swapped without touching anything else:

- A *provider* turns a photo into words with their positions. Today that's Google Cloud Vision
  (OCR_PROVIDER=google); a home-grown model can be added later as another provider.
- The *parser* (`parse_page`) turns those words into the four bill fields, each with a confidence
  between 0 and 1. It only sees words and boxes, so it works the same whichever provider read them.

The bill form calls this through POST /api/ocr/bill and fills in the fields the supervisor hasn't
typed yet; the supervisor always checks them before sending.
"""

import base64
import datetime
import json
import math
import re
import statistics
import urllib.error
import urllib.request
from dataclasses import dataclass, field

from flask import current_app

from . import bank

# Below this, a field the bill form fills in is marked "check this", and a quantity kept as read
# shows the office the DOUBLE-CHECK badge.
LOW_CONFIDENCE = 0.85

VISION_URL = "https://vision.googleapis.com/v1/images:annotate"
# Vision accepts up to 10 MB of JSON per request; base64 makes the photo a third bigger.
MAX_PHOTO_BYTES = 7 * 1024 * 1024


class OcrError(Exception):
    """The reading service failed (network, quota, bad key, unreadable image)."""


@dataclass
class Word:
    text: str
    confidence: float
    x0: float
    y0: float
    x1: float
    y1: float
    # Whether the reader saw a space after this word ("KH/PO/4471" comes back as five words).
    space_after: bool = True

    @property
    def cx(self):
        return (self.x0 + self.x1) / 2

    @property
    def cy(self):
        return (self.y0 + self.y1) / 2

    @property
    def h(self):
        return max(1.0, self.y1 - self.y0)


@dataclass
class Line:
    """A line of text as the reader grouped it (in reading order, so a table row's cells may be
    separate lines)."""

    words: list[Word]

    @property
    def text(self):
        return _join(self.words)

    @property
    def y0(self):
        return min(w.y0 for w in self.words)

    @property
    def y1(self):
        return max(w.y1 for w in self.words)

    @property
    def x0(self):
        return min(w.x0 for w in self.words)

    @property
    def x1(self):
        return max(w.x1 for w in self.words)

    @property
    def cy(self):
        return (self.y0 + self.y1) / 2

    @property
    def height(self):
        return statistics.median(w.h for w in self.words)

    @property
    def confidence(self):
        return _mean_confidence(self.words)


@dataclass
class Page:
    lines: list[Line] = field(default_factory=list)
    text: str = ""

    @property
    def words(self):
        return [w for line in self.lines for w in line.words]


@dataclass
class Reading:
    """What was read off one photo. Each field is {"value": …, "confidence": 0–1} or None."""

    provider: str
    text: str
    fields: dict


# ── Provider ────────────────────────────────────────────────────────────────────────────────────


def configured() -> bool:
    c = current_app.config
    return c["OCR_PROVIDER"] == "google" and bool(c["GOOGLE_VISION_API_KEY"])


def read_bill(photo: bytes) -> Reading:
    """Reads a bill photo with the configured provider. Raises OcrError if the reading fails."""
    if len(photo) > MAX_PHOTO_BYTES:
        raise OcrError("Photo too large to read")
    page = _google_vision(photo)
    return Reading(provider="google", text=page.text, fields=parse_page(page))


def read_bill_pages(photos: list[bytes]) -> tuple[Reading, list[int]]:
    """Reads the pages of one bill (page order kept) and combines them into one reading (see
    parse_pages). Returns the reading and the numbers (1-based) of the pages that couldn't be read;
    the reading covers the rest. Raises OcrError if no page could be read."""
    if len(photos) == 1:
        return read_bill(photos[0]), []
    results = [OcrError("Photo too large to read") if len(p) > MAX_PHOTO_BYTES else None for p in photos]
    to_read = [i for i, result in enumerate(results) if result is None]
    for i, page in zip(to_read, _google_vision_pages([photos[i] for i in to_read])):
        results[i] = page
    read = [(number, page) for number, page in enumerate(results, start=1) if isinstance(page, Page)]
    if not read:
        raise OcrError(f"No page could be read: {results[0]}")
    text = "\n\n".join(f"--- Page {number} ---\n{page.text}" for number, page in read)
    failed = [number for number, page in enumerate(results, start=1) if not isinstance(page, Page)]
    return Reading(provider="google", text=text, fields=parse_pages([page for _, page in read])), failed


def _google_vision(photo: bytes) -> Page:
    page = _google_vision_pages([photo])[0]
    if isinstance(page, OcrError):
        raise page
    return page


def _google_vision_pages(photos: list[bytes]) -> list:
    """Each photo read by Vision, in order: a Page, or the OcrError that page failed with. As few
    requests as fit under Vision's 10 MB request limit (one, for a few shrunk photos)."""
    results = []
    batch, size = [], 0
    for photo in photos:
        if batch and size + len(photo) > MAX_PHOTO_BYTES:
            results += _vision_request(batch)
            batch, size = [], 0
        batch.append(photo)
        size += len(photo)
    if batch:
        results += _vision_request(batch)
    return results


def _vision_request(photos: list[bytes]) -> list:
    body = {
        "requests": [
            {
                "image": {"content": base64.b64encode(photo).decode("ascii")},
                # Document mode reads dense printed text (bills) better than plain TEXT_DETECTION.
                "features": [{"type": "DOCUMENT_TEXT_DETECTION"}],
            }
            for photo in photos
        ]
    }
    request = urllib.request.Request(
        VISION_URL,
        data=json.dumps(body).encode(),
        # The key goes in a header, not the URL, so it never shows up in request logs.
        headers={"Content-Type": "application/json", "X-Goog-Api-Key": current_app.config["GOOGLE_VISION_API_KEY"]},
        method="POST",
    )
    # A few seconds more for each extra page in the same request.
    timeout = current_app.config["OCR_TIMEOUT_SECONDS"] + 5 * (len(photos) - 1)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as res:
            data = json.load(res)
    except urllib.error.HTTPError as e:
        try:
            message = json.load(e).get("error", {}).get("message", "")
        except ValueError:
            message = ""
        error = OcrError(f"Vision API returned {e.code}: {message}")
        return [error] * len(photos)
    except (urllib.error.URLError, TimeoutError, ValueError) as e:
        return [OcrError(f"Vision API request failed: {e}")] * len(photos)

    responses = data.get("responses") or []
    pages = []
    for i in range(len(photos)):
        response = responses[i] if i < len(responses) else {"error": {"message": "no response for this page"}}
        if "error" in response:
            pages.append(OcrError(f"Vision API error: {response['error'].get('message', '')}"))
        else:
            pages.append(page_from_vision(response.get("fullTextAnnotation") or {}))
    return pages


def page_from_vision(annotation: dict) -> Page:
    """Turns Vision's fullTextAnnotation into lines of positioned words, straightened so text runs
    left to right on a level page even if the photo was taken sideways or a little crooked."""
    lines = []
    for page in (annotation.get("pages") or [])[:1]:
        for block in page.get("blocks", []):
            for paragraph in block.get("paragraphs", []):
                current = []
                for word in paragraph.get("words", []):
                    symbols = word.get("symbols", [])
                    text = "".join(s.get("text", "") for s in symbols)
                    vertices = [(v.get("x", 0), v.get("y", 0)) for v in word.get("boundingBox", {}).get("vertices", [])]
                    if not text or len(vertices) != 4:
                        continue
                    ends = symbols[-1].get("property", {}).get("detectedBreak", {}).get("type") if symbols else None
                    current.append((text, word.get("confidence", 1.0), vertices, ends is not None and ends != "HYPHEN"))
                    if ends in ("LINE_BREAK", "EOL_SURE_SPACE"):
                        lines.append(current)
                        current = []
                if current:
                    lines.append(current)

    # Vision lists each word's corners starting at the top-left *of the text*, so the first edge
    # gives the direction the text runs. Rotating everything by the median of those angles turns a
    # sideways or tilted photo upright.
    angles = [math.atan2(v[1][1] - v[0][1], v[1][0] - v[0][0]) for line in lines for _, _, v, _ in line]
    angle = statistics.median(angles) if angles else 0.0
    cos, sin = math.cos(-angle), math.sin(-angle)

    def upright(vertices):
        xs = [x * cos - y * sin for x, y in vertices]
        ys = [x * sin + y * cos for x, y in vertices]
        return min(xs), min(ys), max(xs), max(ys)

    page = Page(
        lines=[Line([Word(text, conf, *upright(v), spaced) for text, conf, v, spaced in line]) for line in lines],
        text=annotation.get("text", ""),
    )
    return page


# ── Parser ──────────────────────────────────────────────────────────────────────────────────────

NUMBER = re.compile(r"^\d{1,3}(?:,\d{2,3})+(?:\.\d+)?$|^\d+(?:\.\d+)?$")
UNITS = (
    r"BAGS?|NOS?\.?|NUMBERS?|MT|M\.T\.?|TONS?|TONNES?|KGS?|KG\.|CUM|CU\.?\s?M|M3|CFT|BRASS|LTRS?|"
    r"LITRES?|LITERS?|PCS|PIECES|SQ\.?\s?FT|SQFT|SQM|RMT|MTRS?|METERS?|METRES?|BUNDLES?|BOXES|BOX|"
    r"TRUCKS?|LOADS?|TRIPS?|BUCKETS?|DRUMS?|ROLLS?|SETS?|PAIRS?|UNITS?"
)
QTY_WITH_UNIT = re.compile(rf"(?<![\w.])(\d{{1,3}}(?:,\d{{2,3}})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*({UNITS})(?![A-Z])", re.I)
QTY_LABEL = re.compile(r"\b(?:QTY|QUANTITY|QNTY)\b\.?\s*(?:\([^)]*\))?\s*[:\-=]?\s*(\d[\d,]*(?:\.\d+)?)", re.I)
ITEM_LABEL = re.compile(
    r"\b(?:MATERIAL|ITEM|DESCRIPTION|PARTICULARS|GOODS)(?:\s+(?:NAME|DESCRIPTION|DETAILS))?\s*[:\-]\s*(.{3,})", re.I
)
PO_STRONG = re.compile(
    r"(?:(?<![A-Z])P\s?\.?\s?O(?![A-Z])\.?|PURCHASE\s+ORDER)(?!\s*\.?\s*(?:DATE|DT)\b)"
    r"\s*(?:NO|NUMBER|NUM|REF|#)?\.?\s*[:#\-–]?",
    re.I,
)
# "Order No." is often the seller's own order number, so it only counts when no PO label is printed.
PO_WEAK = re.compile(r"\bORDER\s*(?:NO|NUMBER|#)\.?\s*[:#\-–]?", re.I)
INVOICE_LABELS = [
    re.compile(p, re.I)
    for p in (
        r"\b(?:TAX\s+)?INVOICE\s*(?:NO|NUMBER|#)\.?\s*[:#\-–]?|\bINV\.?\s*NO\.?\s*[:#\-–]?",
        r"\bBILL\s*(?:NO|NUMBER|#)\.?\s*[:#\-–]?|\bMEMO\s*NO\.?\s*[:#\-–]?",
        r"\b(?:DELIVERY\s+)?CHALLAN\s*(?:NO|NUMBER|#)\.?\s*[:#\-–]?|\bD\.?\s?C\.?\s*NO\.?\s*[:#\-–]?",
    )
]
DATE_LABELS = [
    re.compile(p, re.I)
    for p in (
        r"\b(?:INVOICE|BILL|CHALLAN|D\.?\s?C\.?)\s*DATE\b\.?\s*[:\-–]?",
        r"\bDATED?\b\.?\s*[:\-–]?",
    )
]
# A plain "Date" next to one of these belongs to another document (the PO, an e-invoice receipt).
OTHER_DATE = re.compile(r"(?:\bP\.?\s?O\.?|ORDER|ACK|DUE|DELIVERY|SUPPLY)\s*$", re.I)
DATE_LIKE = re.compile(r"^\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}$")
MONTHS = {m: i for i, m in enumerate(["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"], 1)}
QTY_HEADER = re.compile(r"^(?:QTY|QUANTITY|QNTY|QUANT)\b", re.I)
# A service bill (labour, hire) counts days or hours instead: used only when there is no Qty heading.
TIME_HEADER = re.compile(r"^(?:DAYS?|MAN\s*-?\s*DAYS?|HOURS?|HRS|SHIFTS?)\b", re.I)
TOTAL_ROW = re.compile(r"\b(?:TOTAL|SUB\s*TOTAL|GRAND)\b", re.I)
# Vision often reads the rupee sign as R, Z, ? or `.
CURRENCY = re.compile(r"^(?:₹|RS\.?|INR|R|Z|\?|`)\s*(?=\d)", re.I)
TAX_LINE = re.compile(
    r"^(?:ADD\s*[:\-]?\s*)?(?:@?\s*\d{1,2}(?:\.\d+)?\s*%\s*)?(?:OUTPUT\s+)?"
    r"(CGST|SGST|UTGST|IGST|(?:CENTRAL|STATE|INTEGRATED)\s+(?:GST|TAX))\b",
    re.I,
)
# Which amount a TAX_LINE fills in, by the first letter of its tax ("Central GST" is CGST).
TAX_KEY = {"C": "cgst", "S": "sgst", "U": "sgst", "I": "igst"}
GRAND_TOTAL = re.compile(
    r"\b(?:TOTAL\s+(?:INVOICE\s+)?(?:AMOUNT|VALUE)|GRAND\s+TOTAL|NET\s+(?:AMOUNT|PAYABLE|TOTAL)|"
    r"INVOICE\s+(?:TOTAL|VALUE|AMOUNT)|AMOUNT\s+PAYABLE|BILL\s+AMOUNT)\b",
    re.I,
)
TAXABLE_LABEL = re.compile(r"\b(?:TAXABLE\s+(?:VALUE|AMOUNT)|SUB\s*-?\s*TOTAL)\b", re.I)
SELLER_LABEL = re.compile(
    r"^(?:SOLD\s+BY|SELLER|SUPPLIER|VENDOR|PAYEE|(?:LABOU?R\s+|SUB[\s-]?)?CONTRACTOR|"
    r"(?:PARTY|CONTRACTOR|SUPPLIER|VENDOR)(?:'?S)?\s+NAME|NAME\s+OF\s+(?:THE\s+)?(?:CONTRACTOR|SUPPLIER|VENDOR|PARTY))"
    r"\b\s*[:\-]?\s*",
    re.I,
)

# The seller's name is the prominent line at the top that isn't a document title, a tagline, an
# address or contact line, or the buyer (us).
COMPANY_WORDS = re.compile(
    r"\b(?:LTD|LIMITED|PVT|PRIVATE|LLP|TRADERS?|TRADING|TRADELINKS?|ENTERPRISES?|INDUSTRIES|INDUSTRY|"
    r"CORPORATION|CORP|AGENC(?:Y|IES)|SUPPLIERS?|SUPPLY|COMPANY|CO|SONS|BROTHERS|BROS|ASSOCIATES|"
    r"STEELS?|CEMENTS?|HARDWARES?|MATERIALS?|BUILDERS?|ENGINEERING|ENGINEERS|WORKS|CONSTRUCTIONS?|INFRA|"
    r"MINERALS|CHEMICALS|PAINTS|ELECTRICALS?|ELECTRIC|ELECTRONICS|SANITARY|PLUMBING|TILES|TIMBERS?|PLY|"
    r"PLYWOOD|GLASS|ALUMINI?UM|FABRICATORS?|CONTRACTORS?|SERVICES|SOLUTIONS|SYSTEMS|TECHNOLOG(?:Y|IES)|"
    r"MART|STORES?|CENT(?:RE|ER)|DEPOT|EMPORIUM|LOGISTICS|TRANSPORTS?|CARRIERS|CONCRETE|RMC|AGGREGATES|"
    r"BRICKS|EXPORTS?|IMPORTS?|OVERSEAS|INTERNATIONAL)\b",
    re.I,
)
NOT_A_NAME = re.compile(
    r"\b(?:CHALLAN|INVOICE|BILL\s+OF\s+SUPPLY|ESTIMATE|QUOTATION|ORIGINAL|DUPLICATE|TRIPLICATE|COPY|"
    r"RECIPIENT|TRANSPORTER|GSTIN|GST|PAN|CIN|PHONE|PH|MOB|MOBILE|TEL|FAX|EMAIL|E-MAIL|WEBSITE|WWW|"
    r"ADDRESS|ROAD|RD|STREET|NAGAR|MARG|DIST|DISTRICT|TALUKA|PIN|PINCODE|STATE|CODE|DATE|NO|SUBJECT|"
    r"JURISDICTION|SPECIALIST|AUTHORISED|AUTHORIZED|IRN|ACK|E-WAY|NOTE|TERMS|PAYMENT|REFERENCES?|DISPATCH|"
    r"DESTINATION|VEHICLE|LADING|CONTACT)\b",
    re.I,
)
# A tagline under the name says what the seller does, never who it is, even with trade words in it:
# "(We Supply the all type electrical Materials)", "Dealers in Cement & Steel".
TAGLINE = re.compile(
    r"^\(.*\)$|\bWE\s+(?:SUPPLY|DEAL|ARE|SPECIALI[SZ]E)\b|\bDEAL(?:S|ERS?)\s+(?:IN|OF)\b|"
    r"\bSUPPLIERS?\s+OF\b|\bMANUFACTURERS?\s+(?:OF|&)|\bALL\s+(?:TYPES?|KINDS?)\b|\bSPECIALISTS?\s+IN\b|"
    r"\bSTOCKISTS?\b|\bAUTHORI[SZ]ED\s+(?:DEALER|DISTRIBUTOR)",
    re.I,
)
BUYER_MARKER = re.compile(r"^(?:TO\b|CONSIGNEE|BUYER|BILL\s+TO|SHIP\s+TO|DELIVER(?:Y|ED)\s+TO|RECEIVER|CUSTOMER)", re.I)
# "M/s." comes before a name: the buyer's on a challan ("To, M/s KH Group"), the seller's own on
# many e-invoices ("M/s.Mehta Trading Co."), so it is dropped from the name, never taken as a marker.
MESSRS = re.compile(r"^M\s*/\s*S\b\.?\s*", re.I)
SIGNATURE = re.compile(r"^\s*FOR\s*[,:]?\s*(?:M/?S\.?\s*)?(.{3,})$", re.I)


FIELD_NAMES = (
    "vendor",
    "invoiceNumber",
    "billDate",
    "poNumber",
    "items",
    "item",
    "delivered",
    "taxableAmount",
    "cgst",
    "sgst",
    "igst",
    "totalAmount",
    "billType",
    "bank",
)
ROW_KEYS = ("description", "quantity", "unit", "rate", "amount")
ADDS_UP = 0.95  # the confidence of amounts that check out against each other


def parse_page(page: Page, printed_amounts: set | None = None) -> dict:
    """Everything read off a page of positioned words. Each field is {"value", "confidence"} or
    None. "items" is the goods table (a list of rows); "item" and "delivered" are its summary (the
    names, and the total quantity the office compares with the PO). `printed_amounts`, if given, gets
    the amounts read off a labelled line rather than worked out (see _amounts)."""
    fields = {key: None for key in FIELD_NAMES}
    if not page.words:
        return fields
    table = _goods_table(page)
    rows = table.rows if table else _rows_without_table(page)

    fields["vendor"] = _vendor(page)
    fields["invoiceNumber"] = _labelled(page, INVOICE_LABELS, _reference)
    fields["billDate"] = _labelled(page, DATE_LABELS, _date, before=OTHER_DATE)
    fields["poNumber"] = _po_number(page)
    if rows:
        fields["items"] = _field(
            [
                {
                    **{key: row[key] for key in ROW_KEYS},
                    **({"workers": row["workers"]} if row.get("workers") is not None else {}),
                    "confidence": round(row["confidence"], 3),
                }
                for row in rows
            ],
            min(row["confidence"] for row in rows),
        )
        named = [row for row in rows if row["description"]]
        if named:
            fields["item"] = _field(", ".join(r["description"] for r in named), min(r["name_confidence"] for r in named))
        counted = [row for row in rows if row["quantity"] is not None]
        if counted:
            total = round(sum(row["quantity"] for row in counted), 3)
            confidence = min(row["quantity_confidence"] for row in counted)
            printed = table.totals.get("qty") if table else None
            if printed is not None and abs(printed[0] - total) > 0.001:
                confidence *= 0.7  # the rows don't add up to the printed total: something was misread
            fields["delivered"] = _field(total, confidence)
    fields.update(_amounts(page, table, rows, printed_amounts))
    fields["billType"] = _bill_type(_page_text(page), fields["items"]["value"] if fields["items"] else [])
    fields["bank"] = _bank(page)
    return fields


HEADER_FIELDS = ("vendor", "invoiceNumber", "billDate", "poNumber")
TAX_FIELDS = ("cgst", "sgst", "igst")


def parse_pages(pages: list[Page]) -> dict:
    """The pages of one bill, read as one bill. Each page is read on its own (each photo has its
    own scale and tilt), then combined in page order:

    - the vendor, bill no., date and PO number come from the first page that shows them;
    - the goods rows of every page, one after the other (a continuation page needs its own column
      headings to be read as a table, which printed bills repeat on each page);
    - an amount printed on a labelled line ("Taxable Value", "CGST", "Grand Total") comes from the
      last page that prints it, since a bill's totals are at its end. Otherwise it is worked out
      from all the pages: the rows' amounts added up, and the total as taxable + GST (marked for
      checking, as on a single page).

    One page reads exactly as parse_page reads it."""
    if len(pages) == 1:
        return parse_page(pages[0])
    readings = []
    for page in pages:
        printed = set()
        readings.append((parse_page(page, printed), printed))

    fields = {key: None for key in FIELD_NAMES}
    for key in HEADER_FIELDS:
        fields[key] = next((f[key] for f, _ in readings if f[key]), None)

    rows = [row for f, _ in readings if f["items"] for row in f["items"]["value"]]
    if rows:
        fields["items"] = _field(rows, min(f["items"]["confidence"] for f, _ in readings if f["items"]))
        named = [row for row in rows if row["description"]]
        names = [f["item"] for f, _ in readings if f["item"]]
        if named and names:
            fields["item"] = _field(", ".join(r["description"] for r in named), min(n["confidence"] for n in names))
        counted = [row for row in rows if row["quantity"] is not None]
        quantities = [f["delivered"] for f, _ in readings if f["delivered"]]
        if counted and quantities:
            total = round(sum(row["quantity"] for row in counted), 3)
            fields["delivered"] = _field(total, min(q["confidence"] for q in quantities))

    def last_printed(key):
        return next((f[key] for f, printed in reversed(readings) if key in printed and f[key]), None)

    def page_shares(key):
        return [f[key] for f, printed in readings if key not in printed and f[key]]

    for key in TAX_FIELDS:
        shares = page_shares(key)  # a GST column in each page's goods table
        fields[key] = last_printed(key) or (
            _field(round(sum(s["value"] for s in shares), 2), min(s["confidence"] for s in shares) * 0.9) if shares else None
        )
    taxable = last_printed("taxableAmount")
    if not taxable and rows and all(row["amount"] is not None for row in rows):
        taxable = _field(round(sum(row["amount"] for row in rows), 2), min(row["confidence"] for row in rows) * 0.9)
    elif not taxable and page_shares("taxableAmount"):
        shares = page_shares("taxableAmount")
        taxable = _field(round(sum(s["value"] for s in shares), 2), min(s["confidence"] for s in shares) * 0.9)
    fields["taxableAmount"] = taxable

    fields["bank"] = next((f["bank"] for f, _ in readings if f["bank"]), None)
    fields["billType"] = _bill_type("\n".join(_page_text(page) for page in pages), rows)

    taxes = [fields[key] for key in TAX_FIELDS if fields[key]]
    fields["totalAmount"] = last_printed("totalAmount")
    if not fields["totalAmount"] and taxable:
        # Worked out, not read: always asks to be checked (as _amounts does for one page).
        confidence = min([taxable["confidence"]] + [t["confidence"] for t in taxes]) * 0.9
        taxed = taxable["value"] + sum(t["value"] for t in taxes)
        fields["totalAmount"] = _field(round(taxed, 2), min(confidence, LOW_CONFIDENCE - 0.01))
    return fields


def _page_text(page):
    return page.text or "\n".join(line.text for line in page.lines)


# What a service bill's lines are for (labour, hire, transport), and words only a labour or hire
# bill uses anywhere on it. "Services" alone isn't one: e-invoices head their table "Description of
# Goods and Services", and the HSN/SAC column is on every bill.
SERVICE_ROW = re.compile(
    r"\b(?:labou?r\w*|man\s*-?\s*(?:days?|power|hours?)|mandays?|masons?|mistr[iy]s?|helpers?|coolies?|"
    r"carpent\w*|bar\s*bend\w*|fitters?|plumb(?:er|ing)s?|electricians?|welders?|painters?|wages?|"
    r"excavation|hire|hiring|rent(?:al)?|transport\w*|freight|cartage|services?\s+charges?|work\s*done|"
    r"installation)\b",
    re.I,
)
SERVICE_TEXT = re.compile(
    r"\b(?:labou?r(?:ers?)?|man\s*-?\s*days?|mandays?|manpower|wages|masons?|mistr[iy]s?|helpers|"
    r"hire\s*charges|labou?r\s*contract\w*)\b",
    re.I,
)


def _bill_type(text, rows):
    """Goods (materials delivered) or service (labour, hire): from what the item lines are for,
    or, with no item lines, from labour words on the bill. Sure only when the lines say so."""
    if not text.strip() and not rows:
        return None
    if any(row.get("workers") for row in rows):
        return _field("service", 0.95)  # a workers column: a labour bill
    named = [row for row in rows if row.get("description")]
    strong = len(SERVICE_TEXT.findall(text))
    if named:
        share = sum(1 for row in named if SERVICE_ROW.search(row["description"])) / len(named)
        if share >= 0.5:
            return _field("service", 0.92 if share >= 0.75 else 0.8)
        if strong >= 3 and share > 0:
            return _field("service", 0.7)
        return _field("goods", 0.92 if share == 0 and strong == 0 else 0.86)
    if strong:
        return _field("service", 0.8 if strong >= 2 else 0.7)
    return _field("goods", 0.6)


ACCOUNT_LABEL = re.compile(r"\b(?:A\s*/\s*C|ACC(?:OUN)?T)\.?\s*(?:NO|NUMBER|NUM)\b\.?\s*[:\-]?\s*", re.I)
ACCOUNT_INLINE = re.compile(r"\bA\s*/\s*C\.?\s*(?:NO\.?)?\s*[:\-]?\s*(\d[\d\s-]{7,22}\d)", re.I)
BANK_LABEL = re.compile(r"\bBANK\s*NAME\b\s*[:\-]?\s*", re.I)
BRANCH_LABEL = re.compile(r"\bBRANCH\b(?:\s*(?:&|AND)\s*IFS\w*(?:\s*CODE)?)?\s*[:\-]?\s*", re.I)
HOLDER_LABEL = re.compile(
    r"\b(?:(?:A\s*/\s*C|ACCOUNT)\s*(?:HOLDER'?S?\s*)?NAME|BENEFICIARY(?:\s*NAME)?)\b\s*[:\-]?\s*", re.I
)
ACCOUNT_KIND = re.compile(r"\s*[-\u2013,]?\s*(?:(?:OD|CC|CA|SB|CURRENT|SAVINGS?)\s*)?(?:A\s*/\s*C|ACCOUNT)\b.*$", re.I)


def _labelled_value(page, label):
    """The text a label points at: after it on its own line ("Bank Name : Bank of India"), or the
    nearest piece of the same row to its right (a two-column block). (text, confidence) or None."""
    lines = sorted(page.lines, key=lambda line: (line.cy, line.x0))
    for line in lines:
        found = label.search(line.text)
        if not found:
            continue
        tail = line.text[found.end() :].strip(" :-")
        if tail:
            return tail, line.confidence
        beside = [
            other
            for other in lines
            if other is not line
            and other.x0 >= line.x1 - 2
            and abs(other.cy - line.cy) <= 0.8 * max(line.height, other.height)
        ]
        if beside:
            other = min(beside, key=lambda o: (abs(o.cy - line.cy), o.x0))
            return other.text.strip(" :-"), other.confidence
        return None
    return None


def _bank(page):
    """The seller's bank account printed on the bill ("Company's Bank Details"): holder's name,
    account number, IFSC, bank and branch. The first account, if a bill prints two. None unless an
    account number or an IFSC was found."""
    confidences = []
    number = None
    value = _labelled_value(page, ACCOUNT_LABEL)
    if value:
        digits = re.sub(r"[\s-]", "", re.sub(r"^[^\d]*", "", value[0]))
        digits = re.match(r"\d+", digits)
        if digits and 9 <= len(digits.group()) <= 18:
            number = digits.group()
            confidences.append(value[1])
    if number is None:
        for line in sorted(page.lines, key=lambda line: line.cy):
            inline = ACCOUNT_INLINE.search(line.text)
            digits = re.sub(r"\D", "", inline.group(1)) if inline else ""
            if 9 <= len(digits) <= 18:
                number = digits
                confidences.append(line.confidence)
                break

    # An IFSC has digits in its last six ("CORPORATION" fits the letters but isn't one); one on
    # the line labelled IFS comes first.
    codes = [
        (not re.search(r"IFS", line.text, re.I), line.cy, found.group(1) + "0" + found.group(3), line.confidence)
        for line in page.lines
        for found in bank.IFSC_IN_TEXT.finditer(line.text.upper())
        if sum(c.isdigit() for c in found.group(3)) >= 2
    ]
    ifsc = None
    if codes:
        _, _, ifsc, confidence = min(codes)
        confidences.append(confidence)
    if number is None and ifsc is None:
        return None

    name = _labelled_value(page, BANK_LABEL)
    bank_name = ACCOUNT_KIND.sub("", name[0]).strip(" :-,") if name else ""
    branch = _labelled_value(page, BRANCH_LABEL)
    branch_name = ""
    if branch:
        branch_name = re.sub(r"\b[A-Z]{4}[0O][A-Z0-9]{6}\b", "", branch[0], flags=re.I).strip(" :-&,")
    holder = _labelled_value(page, HOLDER_LABEL)
    fields = {
        "accountName": holder[0][:120] if holder else "",
        "accountNumber": number or "",
        "ifsc": ifsc or "",
        "bankName": (bank_name or bank.bank_for_ifsc(ifsc))[:80],
        "branch": branch_name[:80],
    }
    return _field(fields, min(confidences))


def _field(value, confidence):
    return {"value": value, "confidence": round(max(0.0, min(1.0, confidence)), 3)}


def _join(words):
    return "".join(w.text + (" " if w.space_after else "") for w in words).strip()


def _mean_confidence(words):
    return sum(w.confidence for w in words) / len(words) if words else 0.0


def _to_number(text):
    """A quantity: a plain number, not too long to be one."""
    text = text.strip().rstrip(".")
    if not NUMBER.match(text):
        return None
    value = float(text.replace(",", ""))
    # Quantities are counts or weights; a long run of digits is a reference or phone number.
    return value if 0 < value < 1_000_000 else None


def _money(text):
    """An amount of money: "₹1,750.94", "Rs. 711,450.00", "54263.13", "2,000/-"."""
    text = CURRENCY.sub("", text.strip()).rstrip(".").removesuffix("/-")
    # A comma misread as a dot: "3.996.20" is 3,996.20. Only one such group, so two amounts read as
    # one word ("315.182.066.12") stay unreadable.
    if re.fullmatch(r"\d{1,2}\.\d{3}\.\d{2}", text):
        text = text[:-3].replace(".", ",") + text[-3:]
    if not NUMBER.match(text):
        return None
    return float(text.replace(",", ""))


def _clean(text):
    return re.sub(r"\s+", " ", text).strip(" .,:;-–|")


# ── Labelled values: invoice number, date, PO number ────────────────────────────────────────────


def _words_in_span(line, start, end):
    """The words of a line that make up characters start..end of its text."""
    picked, offset = [], 0
    for w in line.words:
        if offset < end and offset + len(w.text) > start:
            picked.append(w)
        offset += len(w.text) + (1 if w.space_after else 0)
    return picked or line.words


def _reference(text):
    """A document number: the first token, with at least one digit, that isn't a date."""
    token = (text.strip(" :-–#.").split() or [""])[0].strip(".,;:")
    if 2 <= len(token) <= 40 and any(c.isdigit() for c in token) and not DATE_LIKE.match(token):
        return token
    return None


def _date(text):
    """A bill date as YYYY-MM-DD, read day-first (as Indian bills are written)."""
    text = text.strip(" :-–.")
    match = re.match(r"(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})\b", text)
    if match:
        day, month, year = (int(g) for g in match.groups())
    else:
        match = re.match(r"(\d{1,2})[\s\-/.]*([A-Za-z]{3,9})[\s\-/.,]*(\d{2,4})\b", text)
        if not match or match.group(2)[:3].upper() not in MONTHS:
            return None
        day, month, year = int(match.group(1)), MONTHS[match.group(2)[:3].upper()], int(match.group(3))
    year += 2000 if year < 100 else 0
    try:
        return datetime.date(year, month, day).isoformat()
    except ValueError:
        return None


def _beside(page, label_words, accept):
    """A value printed next to a label rather than after it on the same line: to its right on the
    same row, or just below it ("Invoice No." above "MRL/26-27/158")."""
    lx0, lx1 = min(w.x0 for w in label_words), max(w.x1 for w in label_words)
    ly1 = max(w.y1 for w in label_words)
    lcy = sum(w.cy for w in label_words) / len(label_words)
    h = max(w.h for w in label_words)
    right = [l for l in page.lines if l.x0 >= lx1 - 2 and l.x0 - lx1 < 15 * h and abs(l.cy - lcy) <= 0.9 * h]

    def under(line):
        """The words of a line below that sit under the label: "282264874489 12-Aug-26" under
        "e-Way Bill No.  Dated" has the date under "Dated"."""
        words = [w for w in line.words if lx0 - 2 * h <= w.cx <= lx1 + 6 * h]
        return words if words and len(words) < len(line.words) else None

    column = [l for l in page.lines if l.y0 >= ly1 - 2 and min(l.x1, lx1 + 2 * h) - max(l.x0, lx0 - 2 * h) > 0]
    below = [l for l in column if l.y0 - ly1 <= 2.5 * h]
    for line in sorted(right, key=lambda l: l.x0) + sorted(below, key=lambda l: l.y0):
        for words in filter(None, (line.words, under(line))):
            value = accept(_join(words))
            if value:
                return _field(value, _mean_confidence(words))
    # In a boxed header the value can sit further down its box ("INVOICE NO-" at the top of the
    # box, "SSVE/0594" at the bottom): then it is the very next thing below the label.
    nearest = min((l for l in column if l.y0 - ly1 <= 7 * h), key=lambda l: l.y0, default=None)
    if nearest:
        for words in filter(None, (nearest.words, under(nearest))):
            value = accept(_join(words))
            if value:
                return _field(value, _mean_confidence(words) * 0.95)
    return None


def _labelled(page, patterns, accept, before=None):
    """The value of the first label (in order of preference) that has one."""
    lines = sorted(page.lines, key=lambda l: (l.y0, l.x0))
    for pattern in patterns:
        for line in lines:
            text = line.text
            for match in pattern.finditer(text):
                if before and before.search(text[: match.start()]):
                    continue
                rest = text[match.end() :]
                value = accept(rest) if rest.strip() else None
                if value:
                    return _field(value, _mean_confidence(_words_in_span(line, match.end(), len(text))))
                found = _beside(page, _words_in_span(line, match.start(), match.end()), accept)
                if found:
                    return found
    return None


def _po_number(page):
    strong = _labelled(page, [PO_STRONG], _reference)
    if strong:
        return strong
    # A PO box printed but left empty means the bill has no PO number, whatever else it says.
    if any(PO_STRONG.search(line.text) for line in page.lines):
        return None
    return _labelled(page, [PO_WEAK], _reference)


# ── The seller ──────────────────────────────────────────────────────────────────────────────────


def _buyer_names():
    return [n.strip().lower() for n in current_app.config.get("OCR_BUYER_NAMES", "").split(",") if n.strip()]


def _vendor(page):
    lines = page.lines
    top, bottom = min(l.y0 for l in lines), max(l.y1 for l in lines)
    span = max(1.0, bottom - top)
    buyer_names = _buyer_names()

    def is_buyer(text):
        lowered = text.lower()
        return any(name in lowered for name in buyer_names)

    def a_name(text):
        text = _clean(MESSRS.sub("", _clean(text)))
        return text if sum(c.isalpha() for c in text) >= 3 and not is_buyer(text) else None

    # "Sold By: Buildingshop.in" names the seller outright.
    for line in sorted(lines, key=lambda l: l.y0):
        match = SELLER_LABEL.match(line.text)
        if match:
            named = a_name(line.text[match.end() :])
            if named:
                return _field(named, line.confidence)
            found = _beside(page, _words_in_span(line, 0, match.end()), a_name)
            if found:
                return found

    # The buyer's block ("To, M/s KH Group …") starts where the seller's header ends.
    buyer_start = min(
        (l.y0 for l in lines if BUYER_MARKER.match(l.text.strip()) or (MESSRS.match(l.text.strip()) and is_buyer(l.text))),
        default=bottom,
    )
    heights = sorted(l.height for l in lines)
    typical = heights[len(heights) // 2]

    best, best_score = None, 0.0
    for line in lines:
        text = _clean(MESSRS.sub("", _clean(line.text)))
        letters = sum(c.isalpha() for c in text)
        if line.y0 > top + 0.4 * span or line.y0 >= buyer_start or letters < 4 or len(text) > 70:
            continue
        # Text printed sideways up the margin (a GSTIN, "Subject to … jurisdiction") reads as very
        # tall: never the name across the top.
        if line.y1 - line.y0 > 2 * (line.x1 - line.x0):
            continue
        if is_buyer(text) or TAGLINE.search(_clean(line.text)) or (NOT_A_NAME.search(text) and not COMPANY_WORDS.search(text)):
            continue
        if sum(c.isdigit() for c in text) > letters / 2:
            continue
        score = line.height / typical + (1.0 if COMPANY_WORDS.search(text) else 0.0) - (line.y0 - top) / span
        if score > best_score:
            best, best_score = (text, line), score

    # "For Shree Ganesh Traders / Authorised Signatory" at the foot names the seller too.
    signed = None
    for line in lines:
        match = SIGNATURE.match(line.text)
        if match and line.y0 > top + 0.5 * span and not is_buyer(match.group(1)):
            signed = (_clean(match.group(1)), line)

    if best and signed and _same_name(best[0], signed[0]):
        # The signature line often has the full name where the logo is shortened or split
        # ("ABS NAVDEEP" over "CONCRETE" at the top, "For ABS NAVDEEP CONCRETE" at the foot).
        fuller = signed if len(signed[0].split()) > len(best[0].split()) else best
        return _field(fuller[0], min(best[1].confidence, fuller[1].confidence))
    if best and COMPANY_WORDS.search(best[0]):
        return _field(best[0], best[1].confidence * 0.9)
    if signed:
        return _field(signed[0], signed[1].confidence * 0.85)
    if best:
        return _field(best[0], best[1].confidence * 0.7)
    return None


def _same_name(a, b):
    tokens_a = set(re.findall(r"[a-z0-9]+", a.lower()))
    tokens_b = set(re.findall(r"[a-z0-9]+", b.lower()))
    if not tokens_a or not tokens_b:
        return False
    return len(tokens_a & tokens_b) / min(len(tokens_a), len(tokens_b)) >= 0.6


# ── The goods table ─────────────────────────────────────────────────────────────────────────────


@dataclass
class Column:
    kind: str
    words: list
    left: float = -math.inf
    right: float = math.inf
    reach: float = math.inf  # how far right text written from this column's left can run

    @property
    def x0(self):
        return min(w.x0 for w in self.words)

    @property
    def x1(self):
        return max(w.x1 for w in self.words)

    def holds(self, word):
        return self.left <= word.cx < self.right


@dataclass
class Table:
    columns: list
    rows: list
    totals: dict  # column kind → (number, confidence) on the table's Total row
    top: float
    bottom: float
    slope: float = 0.0  # how its last rows tilt (a photo taken at an angle)


def _column_kind(text):
    t = text.upper()
    if re.search(r"\b(?:DESCRIPTION|PARTICULARS|ITEMS?|MATERIALS?|GOODS|PRODUCTS?|SERVICES?)\b", t):
        return "desc"
    if re.search(r"\b(?:QTY|QUANTITY|QNTY|QUANT)\b", t):
        return "qty"
    # "No. of Workers", "Labour", "Persons" on a service bill (not "Labour Charges" or "Labour Rate").
    if re.search(r"\b(?:WORKERS?|LABOU?RS?|LABOU?RERS?|PERSONS?|MANPOWER)\b", t) and not re.search(
        r"\b(?:AMOUNT|AMT|VALUE|RATE|PRICE|CHARGES?|TOTAL)\b", t
    ):
        return "workers"
    if re.search(r"\b(?:C?GST|SGST|IGST|UTGST|TAX|CESS)\b", t):
        if re.search(r"\bTYPE\b", t):
            return "tax_type"
        if re.search(r"\b(?:AMOUNT|AMT|VALUE)\b", t):
            return "tax_amount"
        return "tax_rate"
    if re.search(r"\b(?:RATE|PRICE|MRP)\b", t):
        return "rate"
    if re.search(r"\b(?:UNIT|UOM|U\.O\.M|PER)\b", t):
        return "unit"
    if re.search(r"\bTOTAL\b", t):
        return "line_total"
    if re.search(r"\b(?:AMOUNT|AMT|VALUE)\b", t):
        return "amount"
    return "other"


def _columns(band, h):
    """The table's columns from its heading words. Headings can be stacked over two lines ("Tax"
    over "Amount", "Unit" over "Price") with columns as close together as words, so words are
    grouped by what they sit over, and only unstacked words next to each other ("Description of
    Goods") are read as one heading."""
    words = sorted(band, key=lambda w: w.x0)
    parent = list(range(len(words)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i, a in enumerate(words):
        for j in range(i + 1, len(words)):
            b = words[j]
            overlap = min(a.x1, b.x1) - max(a.x0, b.x0)
            if abs(a.cy - b.cy) > 0.5 * h and overlap > 0.3 * min(a.x1 - a.x0, b.x1 - b.x0):
                parent[find(j)] = find(i)
    groups = {}
    for i, w in enumerate(words):
        groups.setdefault(find(i), []).append(w)
    ordered = sorted(groups.values(), key=lambda g: min(w.x0 for w in g))

    def stacked(group):
        return max(w.cy for w in group) - min(w.cy for w in group) > 0.5 * h

    merged = [ordered[0]] if ordered else []
    for group in ordered[1:]:
        last = merged[-1]
        gap = min(w.x0 for w in group) - max(w.x1 for w in last)
        same_row = abs(sum(w.cy for w in group) / len(group) - sum(w.cy for w in last) / len(last)) <= 0.5 * h
        if not stacked(group) and not stacked(last) and same_row and gap <= 0.6 * h:
            merged[-1] = last + group
        else:
            merged.append(group)

    columns = []
    for group in merged:
        text = _join(sorted(group, key=lambda w: (round(w.cy / h), w.x0)))
        columns.append(Column(_column_kind(text), group))
    for left, right in zip(columns, columns[1:]):
        boundary = (left.x1 + right.x0) / 2
        left.right, right.left = boundary, boundary
        # A description is written from the left and can run on past the middle of the gap, up to
        # the next heading.
        left.reach = max(boundary, right.x0 - 0.3 * h)
    return columns


def _on_row(w, anchor, slope):
    """Whether a word sits on the same table row as `anchor`."""
    return abs(w.cy - (anchor.cy + slope * (w.cx - anchor.cx))) <= 0.75 * max(w.h, anchor.h)


def _goods_table(page):
    """The goods table, found by its Qty heading: one row per quantity under it, each with what
    the other columns say on that row."""
    # A heading is a word on its own ("Qty"), not a label with its value after it ("Qty: 20").
    headings = [w for line in page.lines if not QTY_LABEL.search(line.text) for w in line.words]
    qty_header = next((w for w in headings if QTY_HEADER.match(w.text)), None)
    if not qty_header:
        # No Qty column: a service bill's table counts days or hours, read the same way. The heading
        # must sit level with a description heading, so "30 Days" of credit isn't taken for a table.
        named = [w for w in headings if DESC_HEADER_WORD.match(w.text)]
        qty_header = next(
            (
                w
                for w in headings
                if TIME_HEADER.match(w.text) and any(abs(d.cy - w.cy) <= 1.5 * max(d.h, w.h) for d in named)
            ),
            None,
        )
    if not qty_header:
        return None
    h = qty_header.h
    top, bottom = qty_header.y0 - 0.9 * h, qty_header.y1 + 1.0 * h
    # The heading row ends where the first quantity starts: a first row printed close under the
    # headings is a row, not part of them.
    first_qty = min(
        (
            w
            for w in page.words
            if w is not qty_header
            and qty_header.y1 - 0.25 * h <= w.y0 < qty_header.y1 + 2.5 * h
            and min(w.x1, qty_header.x1 + h) - max(w.x0, qty_header.x0 - h) > 0
            and _to_number(w.text) is not None
        ),
        key=lambda w: w.y0,
        default=None,
    )
    if first_qty:
        bottom = min(bottom, first_qty.y0 - 0.1 * h)
    # A heading's second line ("Description of" over "Goods and Services") can sit a little lower
    # than the band reaches: it is still heading, not the first item's name.
    limit = first_qty.y0 - 0.3 * h if first_qty else bottom + h
    for line in page.lines:
        line_words = [w for w in line.words if bottom < w.cy <= min(bottom + h, limit)]
        if line_words and len(line_words) == len(line.words) and _column_kind(line.text) != "other" and not any(
            _money(w.text) is not None for w in line_words
        ):
            bottom = max(bottom, max(w.cy for w in line_words) + 0.1 * h)
    # A "Label : value" line just above the table ("State Name : Maharashtra") is not a heading.
    not_heading = {
        id(w)
        for line in page.lines
        if re.search(r"\w\s*:\s*\S", line.text) and min(w.cy for w in line.words) < qty_header.cy - 0.5 * h
        for w in line.words
    }
    columns = _columns([w for w in page.words if top <= w.cy <= bottom and id(w) not in not_heading], h)
    qty_col = next(c for c in columns if qty_header in c.words)
    qty_col.kind = "qty"
    by_kind = {}
    for column in columns:
        by_kind.setdefault(column.kind, column)
    desc = by_kind.get("desc")
    # The heading word on the same line as "Qty" ("Description of" over "Goods and Services": the
    # first), so the heading row's tilt is measured along one line.
    desc_word = (
        min(
            [w for w in desc.words if DESC_HEADER_WORD.match(w.text)] or desc.words,
            key=lambda w: abs(w.cy - qty_header.cy),
        )
        if desc
        else None
    )
    serial_col = None
    if desc is not None and columns.index(desc) > 0:
        # Descriptions are written from the left edge of their column, which starts right after the
        # column before it (the Sr. No.), not halfway to a centred "Description" heading. Where the
        # serial numbers themselves end says it best ("Sr. No." can be printed wider than "12").
        serial_col = columns[columns.index(desc) - 1]
        left = serial_col.x1 + 0.1 * h
        serial_ends = sorted(
            w.x1
            for w in page.words
            if w.cx < desc.left and w.cy > bottom and w.x0 >= serial_col.left and re.fullmatch(r"\(?\d{1,3}[.)]?", w.text)
        )
        if serial_ends:
            left = min(left, serial_ends[len(serial_ends) // 2] + 0.1 * h)
        desc.left = min(desc.left, left)
        serial_col.right = desc.left

    # Rows run parallel to the heading row, which allows for a slightly tilted photo.
    dx = qty_header.cx - desc_word.cx if desc_word else 0
    slope = (qty_header.cy - desc_word.cy) / dx if abs(dx) > 1 else 0.0

    below = [w for w in page.words if w.cy > bottom and w.cy - bottom < 120 * h]
    total_word = min((w for w in below if TOTAL_ROW.search(w.text)), key=lambda w: w.cy, default=None)
    values = []
    for w in sorted(below, key=lambda w: w.cy):
        if not qty_col.holds(w):
            continue
        if total_word and (w.cy > total_word.cy or _on_row(w, total_word, slope)):
            break
        if _to_number(w.text) is None or (values and _on_row(w, values[-1], slope)):
            continue
        # A long table runs on row after row; a number well past the last row is something else.
        if values and w.cy - values[-1].cy > 10 * h:
            break
        # A number on a GST or rounding line ("CGST 9 %") is not a quantity of anything.
        label = _join(sorted((x for x in page.words if x.x1 <= w.x0 and _on_row(x, w, slope)), key=lambda x: x.x0))
        if TAX_IN_TABLE.search(label):
            continue
        values.append(w)
    if not values:
        return None

    end = total_word.y0 if total_word else values[-1].y1 + 2.5 * h

    # Charge lines ("Transport Charges" with an HSN code and an amount but no quantity) are rows of
    # their own, so they aren't read as part of the item above and their amount isn't lost.
    amount_col = by_kind.get("amount") or by_kind.get("line_total")
    charges = []
    if amount_col is not None and desc is not None:
        for w in sorted(page.words, key=lambda w: w.cy):
            if not (amount_col.holds(w) and values[0].cy + 0.5 * h < w.cy < end and _money(w.text) is not None):
                continue
            if any(_on_row(w, v, slope) for v in values) or any(_on_row(w, c, slope) for c in charges):
                continue
            named = _join(sorted((x for x in page.words if desc.holds(x) and _on_row(x, w, slope)), key=lambda x: x.x0))
            row_text = _join(sorted((x for x in page.words if x.x1 < amount_col.left and _on_row(x, w, slope)), key=lambda x: x.x0))
            if sum(c.isalpha() for c in named) >= 3 and not NOT_A_CHARGE.search(row_text):
                charges.append(w)
    quantity_of = {id(v): v for v in values}
    values = sorted(values + charges, key=lambda w: w.cy)
    # Descriptions printed above the first quantity mean quantities sit mid-row (multi-line rows);
    # otherwise each row starts at its quantity.
    centred = desc is not None and any(
        desc.holds(w) and bottom < w.cy < values[0].y0 - 0.3 * h for w in page.words
    )

    # A photo taken at an angle tilts rows more towards the foot of the page than the heading row
    # shows. A row's own serial number (left) and quantity (right) give its tilt.
    slopes = [slope] * len(values)
    serial_of = {}
    if serial_col is not None:
        serials = [
            w
            for w in page.words
            if serial_col.holds(w) and bottom < w.cy < end + h and re.fullmatch(r"\(?\d{1,3}[.)]?", w.text)
        ]
        matched = {}
        for i, value in enumerate(values):
            near = [
                s
                for s in serials
                if id(s) not in matched.values()
                and abs(s.cx - value.cx) > 1
                and abs(s.cy - (value.cy + slope * (s.cx - value.cx))) <= 1.2 * max(s.h, value.h)
            ]
            if near:
                s = min(near, key=lambda s: abs(s.cy - (value.cy + slope * (s.cx - value.cx))))
                # The serial number starts the row ("16 7 Cutting Wheel": 16, not 7).
                s = min((t for t in near if _on_row(t, s, slope)), key=lambda t: t.x0)
                matched[i] = id(s)
                serial_of[i] = s
                slopes[i] = (s.cy - value.cy) / (s.cx - value.cx)
        if matched:
            known = sorted(matched)
            for i in range(len(values)):
                if i not in matched:
                    slopes[i] = slopes[min(known, key=lambda k: abs(k - i))]

    def rel(w, i):
        """How far below row i's line a word sits."""
        return w.cy - (values[i].cy + slopes[i] * (w.cx - values[i].cx))

    def in_row(i):
        def holds(w):
            if not (bottom < w.cy and (i + 1 < len(values) or w.cy < end)):
                return False
            if centred:
                return all(abs(rel(w, i)) <= abs(rel(w, j)) for j in (i - 1, i + 1) if 0 <= j < len(values))
            top_of = lambda j: -(values[j].h / 2 + 0.3 * h)
            return (i == 0 or rel(w, i) > top_of(i)) and (i + 1 == len(values) or rel(w, i + 1) < top_of(i + 1))

        return holds

    def cell(column, anchor, row_slope=slope):
        if column is None:
            return []
        return sorted((w for w in page.words if column.holds(w) and _on_row(w, anchor, row_slope)), key=lambda w: w.x0)

    def money_in(column, anchor, row_slope=slope):
        """The amount in a column on a row, and how sure the reading is."""
        words = cell(column, anchor, row_slope)
        if not words:
            return None
        joined = _money("".join(w.text for w in words))
        if joined is not None:
            return joined, _mean_confidence(words)
        # A tall row's description can reach into the cell: take the number nearest the heading.
        numbers = [w for w in words if _money(w.text) is not None]
        if not numbers:
            return None
        best = min(numbers, key=lambda w: (max(0.0, column.x0 - w.x1, w.x0 - column.x1), abs(w.cy - anchor.cy)))
        return _money(best.text), best.confidence

    def amount_in(column, anchor, row_slope=slope):
        found = money_in(column, anchor, row_slope)
        return found[0] if found else None

    rows = []
    for i, value in enumerate(values):
        tilt = slopes[i]
        # On a tilted photo the column edge drifts down the page; the row's own serial number says
        # where its name starts.
        serial = serial_of.get(i)
        description, desc_words = _description(
            page,
            desc,
            desc_word,
            in_row(i),
            serials_apart=serial_col is not None,
            left=serial.x1 + 0.1 * h if serial is not None else None,
        )
        if id(value) not in quantity_of:
            # A charge line: its amount, nothing to count.
            name_confidence = _mean_confidence(desc_words) if desc_words else 0.7
            rows.append(
                {
                    "description": description,
                    "quantity": None,
                    "unit": None,
                    "rate": None,
                    "amount": _money(value.text),
                    "line_total": None,
                    "tax_amount": None,
                    "tax_type": "",
                    "name_confidence": name_confidence,
                    "quantity_confidence": value.confidence,
                    "confidence": min(name_confidence, value.confidence),
                }
            )
            continue
        unit_words = [w for w in cell(by_kind.get("unit"), value, tilt) if _money(w.text) is None]
        if not unit_words:
            # "480 Bags" in the quantity cell itself.
            unit_words = [w for w in cell(qty_col, value, tilt) if w is not value and _to_number(w.text) is None][:1]
        rate = money_in(by_kind.get("rate"), value, tilt)
        workers = next(
            (n for n in (_to_number(w.text) for w in cell(by_kind.get("workers"), value, tilt)) if n is not None), None
        )
        amount = money_in(by_kind.get("amount"), value, tilt)
        line_total = money_in(by_kind.get("line_total"), value, tilt)
        if amount is None and not any(k.startswith("tax") for k in by_kind):
            amount = line_total  # a single "Total" column with no tax columns is the line amount
        name_confidence = _mean_confidence(desc_words) if desc_words else 0.7
        rows.append(
            {
                "description": description,
                "workers": workers,
                "quantity": _to_number(value.text),
                "unit": _clean(_join(unit_words))[:20] or None,
                "rate": rate and rate[0],
                "amount": amount and amount[0],
                "line_total": line_total and line_total[0],
                "tax_amount": amount_in(by_kind.get("tax_amount"), value, tilt),
                "tax_type": _join(cell(by_kind.get("tax_type"), value, tilt)).upper(),
                "name_confidence": name_confidence,
                "quantity_confidence": value.confidence,
                # The row as a whole: the office should look again if any of it is uncertain.
                "confidence": min([name_confidence, value.confidence] + [found[1] for found in (rate, amount) if found]),
            }
        )

    # Some billing software (Tally among them) prints an item's quantity twice, one under the other
    # ("55 pc" billed over "55 pc" actual). The second, with no rate or amount of its own, belongs
    # to the item above: what sits beside it ("Batch : P") is more of that item's name.
    kept = []
    for value, row in zip(values, rows):
        prev = kept[-1] if kept else None
        if (
            prev is not None
            and row["quantity"] is not None
            and row["quantity"] == prev[1]["quantity"]
            and (row["unit"] or "").lower() == (prev[1]["unit"] or "").lower()
            and value.cy - prev[0].cy <= 2.5 * h
            and all(row[k] is None for k in ("rate", "amount", "line_total"))
            and (prev[1]["rate"] is not None or prev[1]["amount"] is not None)
        ):
            if row["description"]:
                prev[1]["description"] = _clean(f"{prev[1]['description']} {row['description']}")[:300]
            continue
        kept.append((value, row))
    rows = [row for _, row in kept]

    # A "charge line" whose amount is what the rows above it add up to is the table's total line,
    # read as a row because a curved or tilted photo lines its amount up with the last item.
    kept = []
    for row in rows:
        above = sum(r["amount"] or 0 for r in kept)
        if row["quantity"] is None and row["amount"] is not None and kept and abs(row["amount"] - above) <= max(1.0, 0.001 * above):
            continue
        kept.append(row)
    rows = kept

    # Below the table (its Total row, the GST lines) the rows keep the tilt of its last row.
    foot_slope = slopes[-1]
    totals = {}
    if total_word:
        for kind in ("qty", "amount", "line_total", "tax_amount"):
            column = qty_col if kind == "qty" else by_kind.get(kind)
            found = money_in(column, total_word, foot_slope) if column else None
            if found is not None:
                totals[kind] = found
    return Table(columns=columns, rows=rows, totals=totals, top=top, bottom=end, slope=foot_slope)


DESC_HEADER_WORD = re.compile(r"^(?:DESCRIPTION|PARTICULARS|ITEMS?|MATERIALS?|GOODS|PRODUCTS?|SERVICES?)\b", re.I)
# Lines inside a goods table that carry an amount but are not something bought.
NOT_A_CHARGE = re.compile(r"\b(?:ROUND(?:ED|ING)?\s*OFF|DISCOUNT|LESS|TOTAL|C?GST|SGST|IGST|UTGST|TAX|CESS|ADVANCE)\b", re.I)
# A GST or rounding line printed inside the goods table, under the items, whatever comes before the
# tax's name ("Output CGST @ 9% - BHW", "Add: SGST", "Round Off (Sale)"). Never part of an item.
TAX_IN_TABLE = re.compile(
    r"\b(?:CGST|SGST|IGST|UTGST|(?:CENTRAL|STATE|INTEGRATED)\s+(?:GST|TAX)|ROUND(?:ED|ING)?\s*OFF)\b", re.I
)
# An HSN/SAC code or GST rate at the end of an item's name: "Hsn @18%", "HSN: 996791", "SAC 9954 @ 18 %".
HSN_TAIL = re.compile(
    r"\s*\b(?:HSN|SAC)\b\s*(?:CODE\s*)?[:\-]?\s*(?:\d{4,8}\s*)?(?:(?:@|GST)\s*\d{1,2}(?:\.\d+)?\s*%)?\s*$", re.I
)


def _description(page, desc, desc_word, in_row, serials_apart=False, left=None):
    """A row's description: its lines in the Description column on that row (`in_row`), in
    reading order, without the serial number or an HSN/SAC code line. `left`: where this row's
    name starts, just after its serial number, when that is known."""
    if desc is None:
        return "", []
    start = desc.left if left is None else left
    picked, parts = [], []
    for line in sorted(page.lines, key=lambda l: (l.y0, l.x0)):
        words = []
        for w in line.words:
            if not (start <= w.cx < desc.reach and in_row(w)):
                continue
            # With no Sr. No. column of its own, a plain number starting the row left of the heading
            # is its serial number. With one, a number here is part of the name ("32 Amp Top").
            if not serials_apart and not words and w.x1 <= desc_word.x0 and re.fullmatch(r"\(?\d{1,3}[.)]?", w.text):
                continue
            # Past the middle of the gap, a number on its own is the next column's.
            if w.cx >= desc.right and _money(w.text) is not None and not (words and w.x0 - words[-1].x1 <= 0.5 * w.h):
                continue
            words.append(w)
        if not words or re.match(r"(?:HSN|SAC)\b", words[0].text, re.I):
            continue
        # "Round Off", "Less: Discount", "Output CGST" under the last item are not part of its name.
        if NOT_A_CHARGE.match(_join(words)) or TAX_IN_TABLE.search(_join(words)):
            continue
        picked += words
        parts.append(_join(words))
    text = _clean(" ".join(parts))
    # "Transport Charges Hsn @18%": the HSN code and GST rate printed after a name are not part of it.
    text = _clean(HSN_TAIL.sub("", text))[:300]
    # Codes like "M-10" (a concrete grade) count as an item; a bare number doesn't.
    if not any(c.isalpha() for c in text):
        return "", []
    return text, picked


def _rows_without_table(page):
    """A bill with no goods table: "Material: River Sand", "Quantity: 3 Brass", or a "480 Bags"
    on a line, as a single row."""
    item = None
    for line in page.lines:
        match = ITEM_LABEL.search(line.text)
        if match:
            text = _clean(QTY_WITH_UNIT.sub("", match.group(1)))
            if sum(c.isalpha() for c in text) >= 2:
                item = (text, line.confidence * 0.9)
                break

    quantity = None
    for line in page.lines:
        match = QTY_LABEL.search(line.text)
        if match and _to_number(match.group(1)):
            unit = QTY_WITH_UNIT.search(line.text[match.start(1) :])
            quantity = (_to_number(match.group(1)), unit.group(2) if unit else None, line.confidence * 0.9)
            break
    if quantity is None:
        for line in page.lines:
            match = QTY_WITH_UNIT.search(line.text)
            if match and _to_number(match.group(1)):
                # A bare "480 Bags" could also be a total or a previous balance: worth a second look.
                quantity = (_to_number(match.group(1)), match.group(2), line.confidence * 0.7)
                before = _clean(line.text[: match.start()])
                if item is None and sum(c.isalpha() for c in before) >= 2:
                    item = (before, line.confidence * 0.7)
                break

    if item is None and quantity is None:
        return []
    confidences = [c for c in (item and item[1], quantity and quantity[2]) if c]
    return [
        {
            "description": item[0] if item else "",
            "quantity": quantity[0] if quantity else None,
            "unit": quantity[1] if quantity else None,
            "rate": None,
            "amount": None,
            "line_total": None,
            "tax_amount": None,
            "tax_type": "",
            "name_confidence": item[1] if item else 0.0,
            "quantity_confidence": quantity[2] if quantity else 0.0,
            "confidence": min(confidences),
        }
    ]


# ── Money: taxable amount, GST, total ───────────────────────────────────────────────────────────


def _amount_beside(page, line, match, slope=0.0):
    """The amount printed on the same row as a label, to its right: the right-most number that
    isn't a percentage ("CGST  9.00%  54263.13"). On a photo taken at an angle the row tilts
    (`slope`), so the amount at the far right sits higher or lower than its label."""
    label = _words_in_span(line, match.start(), match.end())
    lx1, lcy = max(w.x1 for w in label), sum(w.cy for w in label) / len(label)
    lcx = sum(w.cx for w in label) / len(label)
    h = max(w.h for w in label)
    candidates = []
    for w in page.words:
        if w.x0 > lx1 - 1 and abs(w.cy - (lcy + slope * (w.cx - lcx))) <= 1.0 * h and "%" not in w.text:
            value = _money(w.text)
            if value is not None:
                candidates.append((w.x0, value, w.confidence))
    if not candidates:
        return None
    _, value, confidence = max(candidates)
    return _field(value, min(confidence, line.confidence))


def _unlabelled_total(page, line, match, slope, expected):
    """The amount on the row just below a label's row, to its right, if it is `expected`. A decimal
    point the reader saw as a space ("68788 10") is read back in."""
    label = _words_in_span(line, match.start(), match.end())
    lx1, h = max(w.x1 for w in label), max(w.h for w in label)
    lcx, lcy = sum(w.cx for w in label) / len(label), sum(w.cy for w in label) / len(label)
    near = sorted(
        (w for w in page.words if w.x0 > lx1 - 1 and 0.5 * h < w.cy - (lcy + slope * (w.cx - lcx)) <= 2.5 * h),
        key=lambda w: w.x0,
    )
    readings = []
    for w, nxt in zip(near, near[1:] + [None]):
        readings.append((_money(w.text), w.confidence))
        if (
            nxt is not None
            and re.fullmatch(r"\d[\d,]*", w.text)
            and re.fullmatch(r"\d{2}", nxt.text)
            and nxt.x0 - w.x1 < 1.5 * w.h
            and abs(nxt.cy - w.cy) < 0.5 * w.h
        ):
            readings.append((_money(f"{w.text}.{nxt.text}"), min(w.confidence, nxt.confidence)))
    close = [(value, confidence) for value, confidence in readings if value is not None and abs(value - expected) <= 1.0]
    if not close:
        return None
    value, confidence = min(close, key=lambda vc: abs(vc[0] - expected))
    return _field(value, max(confidence, ADDS_UP))


def _amounts(page, table, rows, printed=None):
    """The bill's amounts. `printed`, if given, gets the keys read off a labelled line of the bill
    ("Grand Total", "CGST @ 9%") rather than worked out from this page's goods table, which is what
    tells a multi-page bill's own totals from one page's share of them (see parse_pages)."""
    printed = set() if printed is None else printed
    found = {"taxableAmount": None, "cgst": None, "sgst": None, "igst": None, "totalAmount": None}
    outside = [l for l in page.lines if not (table and table.top <= l.cy <= table.bottom)]
    slope = table.slope if table else 0.0

    def in_table(line):
        return table is not None and table.top <= line.cy <= table.bottom

    # GST lines are read wherever they are printed: below the goods table, or inside it under the
    # items and above its Total row (Tally and many e-invoices print them there). Inside the table
    # such a line is written where the items' names are, left of the Qty column; "IGST" further
    # right is a row's Tax Type cell (the tax as columns of the table, read further down).
    qty_left = next((c.left for c in table.columns if c.kind == "qty"), None) if table else None
    tax_lines = []
    taxes_in_table = False
    beside = []  # GST lines right of the Qty column: a row's Tax Type cell, or the bill's summary
    for line in sorted(page.lines, key=lambda l: l.y0):
        match = TAX_LINE.match(line.text.strip())
        if match and in_table(line) and (qty_left is None or line.x0 >= qty_left):
            beside.append((line, match))
            continue
        if match:
            key = TAX_KEY[match.group(1)[0].upper()]
            if not found[key]:
                found[key] = _amount_beside(page, line, match, slope)
                if found[key] and in_table(line):
                    taxes_in_table = True
            if found[key]:
                printed.add(key)
            tax_lines.append((line, match))
    if table and not any(found[k] for k in ("cgst", "sgst", "igst")):
        # GST as a column of the goods table ("Tax Type: IGST", "Tax Amount: ₹315.18").
        amounts = [r["tax_amount"] for r in rows if r["tax_amount"] is not None]
        types = {r["tax_type"] for r in rows if r["tax_type"]}
        if amounts and types:
            if "tax_amount" in table.totals:
                tax = _field(*table.totals["tax_amount"])
            else:
                tax = _field(round(sum(amounts), 2), min(r["confidence"] for r in rows))
            if all("IGST" in t for t in types):
                found["igst"] = tax
            elif all("CGST" in t or "SGST" in t for t in types):
                # One tax column holding CGST and SGST together: they are always equal halves.
                half = round(tax["value"] / 2, 2)
                found["cgst"] = _field(half, tax["confidence"])
                found["sgst"] = _field(half, tax["confidence"])

    for line in outside:
        match = TAXABLE_LABEL.search(line.text)
        if match:
            found["taxableAmount"] = _amount_beside(page, line, match, slope)
            if found["taxableAmount"]:
                printed.add("taxableAmount")
                break
    taxes = [found[k] for k in ("cgst", "sgst", "igst") if found[k]]
    # With the GST lines inside the goods table, its Total row comes after them: that is the bill's
    # total, and the taxable amount is what the items add up to (or that total less the GST).
    table_total = table.totals.get("amount") if table and taxes_in_table else None
    if not found["taxableAmount"] and rows and table_total:
        if all(r["amount"] is not None for r in rows):
            items = round(sum(r["amount"] for r in rows), 2)
            confidence = min(r["confidence"] for r in rows) * 0.9
        else:
            items = round(table_total[0] - sum(t["value"] for t in taxes), 2)
            confidence = min(table_total[1], LOW_CONFIDENCE - 0.01)
        found["taxableAmount"] = _field(items, confidence)
    elif not found["taxableAmount"] and rows:
        if table and "amount" in table.totals:
            found["taxableAmount"] = _field(*table.totals["amount"])
        elif all(r["amount"] is not None for r in rows):
            found["taxableAmount"] = _field(round(sum(r["amount"] for r in rows), 2), min(r["confidence"] for r in rows) * 0.9)

    # The bill's final total is the lowest such line (after GST and rounding).
    for line in sorted(outside, key=lambda l: l.y0, reverse=True):
        match = GRAND_TOTAL.search(line.text)
        if match:
            found["totalAmount"] = _amount_beside(page, line, match, slope)
            if found["totalAmount"]:
                printed.add("totalAmount")
                break
    if not found["totalAmount"] and table_total:
        found["totalAmount"] = _field(*table_total)
        printed.add("totalAmount")
    if not found["totalAmount"] and found["taxableAmount"] and taxes and tax_lines:
        # The grand total printed on the row after the GST lines with no label of its own: taken
        # only when it is exactly the taxable amount plus the GST.
        expected = round(found["taxableAmount"]["value"] + sum(t["value"] for t in taxes), 2)
        last, match = max(tax_lines, key=lambda lm: lm[0].y0)
        total = _unlabelled_total(page, last, match, slope, expected)
        if total:
            found["totalAmount"] = total
            printed.add("totalAmount")
    worked_out = False
    if not found["totalAmount"] and rows:
        confidence = min(r["confidence"] for r in rows) * 0.9
        if table and "line_total" in table.totals:
            found["totalAmount"] = _field(*table.totals["line_total"])
        elif table and "line_total" in {c.kind for c in table.columns} and all(r["line_total"] is not None for r in rows):
            found["totalAmount"] = _field(round(sum(r["line_total"] for r in rows), 2), confidence)
    if not found["totalAmount"] and found["taxableAmount"]:
        # No final total printed (or none read): it is the taxable amount plus whatever GST was read,
        # so the total isn't left empty. Worked out, not read, so it always asks to be checked.
        taxed = found["taxableAmount"]["value"] + sum(t["value"] for t in taxes)
        confidence = min([found["taxableAmount"]["confidence"]] + [t["confidence"] for t in taxes]) * 0.9
        found["totalAmount"] = _field(round(taxed, 2), min(confidence, LOW_CONFIDENCE - 0.01))
        worked_out = True

    if found["taxableAmount"] and found["totalAmount"] and taxes and not worked_out:
        taxed = found["taxableAmount"]["value"] + sum(t["value"] for t in taxes)
        if abs(taxed - found["totalAmount"]["value"]) <= 1.0:
            # Read separately and adding up (to within the rounding off): very unlikely all misread.
            for f in [found["taxableAmount"], found["totalAmount"], *taxes]:
                f["confidence"] = max(f["confidence"], ADDS_UP)
    if beside and rows and not any(c.kind.startswith("tax") for c in table.columns):
        summary = _summary_under_table(page, table, rows, beside, found, slope)
        if summary:
            found.update(summary)
            printed.update(key for key, field in summary.items() if field)
        elif not taxes:
            # GST is printed but doesn't add up as read: whatever was filled in needs a look.
            for key in ("taxableAmount", "totalAmount"):
                if found[key]:
                    found[key]["confidence"] = min(found[key]["confidence"], LOW_CONFIDENCE - 0.01)
    return found


def _summary_under_table(page, table, rows, beside, found, slope):
    """The amounts of a summary printed under the right-hand columns ("Taxable Amount", "CGST 9%",
    "SGST 9%", "Total", one under the other). Its "Total" looks like the end of the goods table, so
    its GST lines look like part of the table. Taken only when it adds up: the items (or the printed
    taxable amount) plus the GST must be the printed total, to within the rounding off. Else None."""
    taxes = {}
    for line, match in beside:
        key = TAX_KEY[match.group(1)[0].upper()]
        if key not in taxes:
            amount = _amount_beside(page, line, match, slope)
            if amount:
                taxes[key] = amount
    if not taxes:
        return None
    for key in ("cgst", "sgst", "igst"):
        if found[key]:
            taxes.setdefault(key, found[key])
    first = min(line.cy for line, _ in beside)
    bases, totals = [], []
    for line in page.lines:
        match = TAXABLE_LABEL.search(line.text)
        if match and table.top <= line.cy < first:
            bases.append(_amount_beside(page, line, match, slope))
        match = GRAND_TOTAL.search(line.text) or TOTAL_ROW.search(line.text)
        if match and line.cy > first and not TAXABLE_LABEL.search(line.text):
            totals.append(_amount_beside(page, line, match, slope))
    if all(row["amount"] is not None for row in rows):
        bases.append(_field(round(sum(row["amount"] for row in rows), 2), min(row["confidence"] for row in rows)))
    gst = sum(tax["value"] for tax in taxes.values())
    for base in filter(None, bases):
        for total in filter(None, totals):
            if gst > 0 and abs(base["value"] + gst - total["value"]) <= 1.0:
                summary = {"taxableAmount": base, "cgst": None, "sgst": None, "igst": None, **taxes, "totalAmount": total}
                return {
                    key: field and {**field, "confidence": max(field["confidence"], ADDS_UP)}
                    for key, field in summary.items()
                }
    return None
