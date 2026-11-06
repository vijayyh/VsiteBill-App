"""Phone numbers as people type them: "+91 98200 00001", "9820000001", "+919820000001" and
"098200 00001" are the same number. Accounts are matched on the last 10 digits."""

import re

from .extensions import db
from .models import User


def digits(raw: str) -> str:
    return re.sub(r"\D", "", raw or "")


def match_key(raw: str) -> str:
    """The part that identifies the number: its last 10 digits (all of them if shorter)."""
    d = digits(raw)
    return d[-10:] if len(d) >= 10 else d


def tidy(raw: str) -> str:
    """The stored form: "+91 98200 00001" for an Indian mobile number, else as typed."""
    d = digits(raw)
    if len(d) == 12 and d.startswith("91"):
        d = d[2:]
    elif len(d) == 11 and d.startswith("0"):
        d = d[1:]
    if len(d) == 10:
        return f"+91 {d[:5]} {d[5:]}"
    return (raw or "").strip()


def find_user(raw: str, include_removed: bool = False):
    """The account with this phone number, however it was typed (or stored), or None. Removed
    users only count with include_removed (so the number can't be given to someone else)."""
    user = _find(raw)
    if user is not None and user.removed_at is not None and not include_removed:
        return None
    return user


def _find(raw: str):
    key = match_key(raw)
    if len(key) < 10:
        return User.query.filter_by(phone=(raw or "").strip()).first() if raw and raw.strip() else None
    exact = User.query.filter_by(phone=tidy(raw)).first()
    if exact is not None:
        return exact
    # Numbers an admin stored in another form ("9820000001"): few users, so compare them all.
    for user_id, phone in User.query.with_entities(User.id, User.phone):
        if match_key(phone) == key:
            return db.session.get(User, user_id)
    return None
