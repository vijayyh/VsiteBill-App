"""A vendor's bank account, as the payment form shows it: holder's name, account number, IFSC,
bank and branch, each in its own box. The payment sheet gets them as one cell (one line each).

Bank details are remembered per vendor (VendorBankDetails). Vendors' names are written slightly
differently from bill to bill ("M/s. Mehta Trading Co." / "Mehta Trading Co"), so they're matched
on a loose key: lower case, no "M/s", punctuation or "Pvt Ltd / Co" endings."""

import re

FIELDS = ("accountName", "accountNumber", "ifsc", "bankName", "branch")
LABELS = {
    "accountName": "A/c name",
    "accountNumber": "A/c no.",
    "ifsc": "IFSC",
    "bankName": "Bank",
    "branch": "Branch",
}
LIMITS = {"accountName": 120, "accountNumber": 20, "ifsc": 11, "bankName": 80, "branch": 80}

IFSC = re.compile(r"^[A-Z]{4}0[A-Z0-9]{6}$")
IFSC_IN_TEXT = re.compile(r"\b([A-Z]{4})([0O])([A-Z0-9]{6})\b")
ACCOUNT_IN_TEXT = re.compile(r"(?<!\d)(\d[\d ]{7,22}\d)(?!\d)")

# The bank an IFSC's first four letters name: fills in the bank when a bill shows only the IFSC.
BANKS = {
    "SBIN": "State Bank of India",
    "HDFC": "HDFC Bank",
    "ICIC": "ICICI Bank",
    "UTIB": "Axis Bank",
    "KKBK": "Kotak Mahindra Bank",
    "BKID": "Bank of India",
    "BARB": "Bank of Baroda",
    "PUNB": "Punjab National Bank",
    "CNRB": "Canara Bank",
    "UBIN": "Union Bank of India",
    "IDIB": "Indian Bank",
    "IOBA": "Indian Overseas Bank",
    "MAHB": "Bank of Maharashtra",
    "CBIN": "Central Bank of India",
    "UCBA": "UCO Bank",
    "PSIB": "Punjab & Sind Bank",
    "YESB": "Yes Bank",
    "IDFB": "IDFC First Bank",
    "INDB": "IndusInd Bank",
    "FDRL": "Federal Bank",
    "SRCB": "Saraswat Bank",
    "COSB": "Cosmos Bank",
    "SVCB": "SVC Co-operative Bank",
    "RATN": "RBL Bank",
    "AUBL": "AU Small Finance Bank",
    "DBSS": "DBS Bank",
    "KARB": "Karnataka Bank",
    "KVBL": "Karur Vysya Bank",
    "SIBL": "South Indian Bank",
    "TMBL": "Tamilnad Mercantile Bank",
    "JAKA": "Jammu & Kashmir Bank",
    "DCBL": "DCB Bank",
    "CSBK": "CSB Bank",
    "ESFB": "Equitas Small Finance Bank",
    "UJVN": "Ujjivan Small Finance Bank",
    "BDBL": "Bandhan Bank",
    "IBKL": "IDBI Bank",
    "HSBC": "HSBC",
    "SCBL": "Standard Chartered Bank",
    "CITI": "Citibank",
}


class BankError(ValueError):
    pass


def empty():
    return {key: "" for key in FIELDS}


def bank_for_ifsc(ifsc):
    return BANKS.get((ifsc or "")[:4].upper(), "")


def clean(data):
    """The bank boxes as the office sent them, tidied: IFSC in capitals, the account number's
    spaces taken out. A number or IFSC that can't be right is refused (a payment would bounce)."""
    if data is None:
        return empty()
    if not isinstance(data, dict):
        raise BankError("Bank details must be the bank boxes")
    fields = {}
    for key in FIELDS:
        value = data.get(key)
        if value is not None and not isinstance(value, str):
            raise BankError(f"{LABELS[key]} must be text")
        fields[key] = re.sub(r"\s+", " ", (value or "").strip())[: LIMITS[key] + 10]
    fields["accountNumber"] = re.sub(r"[\s-]", "", fields["accountNumber"])
    fields["ifsc"] = fields["ifsc"].replace(" ", "").upper()
    number = fields["accountNumber"]
    if number and not re.fullmatch(r"[0-9A-Za-z]{6,20}", number):
        raise BankError("The account number should be 6 to 20 digits")
    if fields["ifsc"] and not IFSC.match(fields["ifsc"]):
        raise BankError("The IFSC should be 11 characters, like SBIN0001234 (the fifth is a zero)")
    return {key: value[: LIMITS[key]] for key, value in fields.items()}


def is_empty(fields):
    return not any((fields or {}).get(key) for key in FIELDS)


def as_text(fields):
    """One cell for the payment sheet: a line per box that's filled in."""
    if is_empty(fields):
        return None
    bank = ", ".join(part for part in (fields.get("bankName"), fields.get("branch")) if part)
    lines = [
        f"Name: {fields['accountName']}" if fields.get("accountName") else "",
        f"A/c no: {fields['accountNumber']}" if fields.get("accountNumber") else "",
        f"IFSC: {fields['ifsc']}" if fields.get("ifsc") else "",
        f"Bank: {bank}" if bank else "",
    ]
    return "\n".join(line for line in lines if line)


def from_text(text):
    """Bank details typed as one block before the boxes existed: the IFSC and account number are
    picked out, and whatever is left is kept as the name, so nothing typed is lost."""
    fields = empty()
    if not text:
        return fields
    rest = text
    found = IFSC_IN_TEXT.search(text.upper())
    if found:
        fields["ifsc"] = found.group(1) + "0" + found.group(3)
        rest = rest[: found.start()] + " " + rest[found.end() :]
    number = ACCOUNT_IN_TEXT.search(rest)
    if number and len(re.sub(r"\D", "", number.group(1))) >= 6:
        fields["accountNumber"] = re.sub(r"\D", "", number.group(1))
        rest = rest[: number.start()] + " " + rest[number.end() :]
    rest = re.sub(r"(?i)\b(?:name|a/?c(?:count)?\.?\s*(?:no|number|holder)?|ifs?c?\s*(?:code)?|bank|branch)\b\.?\s*[:\-]?", " ", rest)
    rest = re.sub(r"[\s,;:|/\-]+", " ", rest).strip()
    fields["accountName"] = rest[: LIMITS["accountName"]]
    fields["bankName"] = bank_for_ifsc(fields["ifsc"])
    return fields


VENDOR_ENDINGS = re.compile(
    r"(?:\s+(?:pvt|private|ltd|limited|llp|co|company|corp|corporation|and|&|inc|the|enterprises?))+$"
)


def vendor_key(vendor):
    """The loose key vendors are remembered by: "M/s. Mehta Trading Co." → "mehta trading"."""
    key = (vendor or "").lower()
    key = re.sub(r"^\s*m\s*/\s*s\b\.?", " ", key)
    key = re.sub(r"[^a-z0-9&]+", " ", key).strip()
    key = re.sub(r"\s+", " ", key)
    shorter = VENDOR_ENDINGS.sub("", key).strip()
    return shorter or key
