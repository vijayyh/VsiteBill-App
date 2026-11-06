"""A readable copy of supervisors' and accountants' passwords, for the admin (the owner wants admins
to see them, 2026-11-06). The login check itself still uses only the one-way hash.

The copy is encrypted (Fernet) with a key made from JWT_SECRET, so the database alone doesn't reveal
it. If JWT_SECRET changes, old copies can't be read any more and show as unknown until the next
login or reset.
"""

import base64
import hashlib

from cryptography.fernet import Fernet, InvalidToken
from flask import current_app


def _box() -> Fernet:
    secret = current_app.config["JWT_SECRET"].encode()
    key = hashlib.sha256(b"siteverify-password-copy:" + secret).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def seal(password: str) -> str:
    return _box().encrypt(password.encode()).decode()


def unseal(sealed: str | None) -> str | None:
    if not sealed:
        return None
    try:
        return _box().decrypt(sealed.encode()).decode()
    except (InvalidToken, ValueError):
        return None
