"""Slows down password guessing: after MAX_TRIES wrong passwords for one phone number, that number
must wait LOCK_MINUTES. Kept in the database so a server restart doesn't reset it."""

from datetime import timedelta

from sqlalchemy.exc import IntegrityError

from .extensions import db
from .models import LoginLock, utcnow

MAX_TRIES = 5
LOCK_MINUTES = 15

# The two demo-button accounts: their password is shown to everyone, so locking them would only
# let a stranger switch the demo off for others.
EXEMPT_KEYS = {"9820000001", "9820000002"}


def _now():
    # Naive UTC, like the stored times (the database hands them back without a timezone).
    return utcnow().replace(tzinfo=None)


def _naive(moment):
    return moment.replace(tzinfo=None) if moment is not None and moment.tzinfo else moment


def seconds_locked(key: str) -> int:
    """How long this number must still wait (0 = it may try)."""
    lock = db.session.get(LoginLock, key)
    if lock is None or lock.locked_until is None:
        return 0
    left = (_naive(lock.locked_until) - _now()).total_seconds()
    return max(0, int(left + 0.999))


def record_failure(key: str) -> int:
    """Counts a wrong password; returns the tries left before the wait (0 = now locked)."""
    if key in EXEMPT_KEYS:
        return MAX_TRIES
    lock = db.session.get(LoginLock, key)
    if lock is None:
        lock = LoginLock(key=key, failures=0)
        db.session.add(lock)
    if lock.locked_until is not None and _naive(lock.locked_until) <= _now():
        lock.locked_until = None  # an old wait that has run out: start counting again
        lock.failures = 0
    lock.failures += 1
    lock.updated_at = _now()
    left = MAX_TRIES - lock.failures
    if left <= 0:
        lock.locked_until = _now() + timedelta(minutes=LOCK_MINUTES)
        lock.failures = 0
        left = 0
    try:
        db.session.commit()
    except IntegrityError:
        # Two wrong tries for a new number at the same moment: the other one made the row.
        db.session.rollback()
    return left


def record_success(key: str) -> None:
    lock = db.session.get(LoginLock, key)
    if lock is not None:
        db.session.delete(lock)
        db.session.commit()
