from flask import Blueprint, g, jsonify, request

from .. import notify, throttle
from ..phones import find_user, match_key
from ..auth import issue_token, login_required
from ..extensions import db
from ..models import PasswordResetRequest, User

bp = Blueprint("auth", __name__, url_prefix="/api/auth")


@bp.post("/login")
def login():
    data = request.get_json(silent=True) or {}
    phone = (data.get("phone") or "").strip()
    password = data.get("password") or ""
    key = match_key(phone)

    wait = throttle.seconds_locked(key)
    if wait:
        return _locked(wait)

    # Unknown numbers count too, so the answer never shows which numbers have accounts.
    user = find_user(phone)
    if user is None or not user.check_password(password):
        left = throttle.record_failure(key)
        if left == 0:
            return _locked(throttle.LOCK_MINUTES * 60)
        message = "Incorrect phone number or password."
        if left <= 2:
            message += f" {left} {'try' if left == 1 else 'tries'} left, then a {throttle.LOCK_MINUTES}-minute wait."
        return jsonify({"error": message}), 401

    throttle.record_success(key)
    user.remember_password(password)
    db.session.commit()
    return jsonify({"token": issue_token(user), "user": user.to_dict()})


def _locked(seconds: int):
    minutes = max(1, (seconds + 59) // 60)
    res = jsonify(
        {
            "error": f"Too many wrong passwords. Try again in {minutes} minute{'s' if minutes != 1 else ''}, "
            "or use “Forgot password?”.",
            "retryAfter": seconds,
        }
    )
    res.headers["Retry-After"] = str(seconds)
    return res, 429


def _pending_request(user: User):
    return PasswordResetRequest.query.filter_by(user_id=user.id, status="PENDING").first()


@bp.get("/me")
@login_required
def me():
    user = g.current_user
    return jsonify(
        {"user": {**user.to_dict(), "phone": user.phone, "passwordRequestPending": _pending_request(user) is not None}}
    )


MIN_PASSWORD_LENGTH = 8


@bp.post("/change-password")
@login_required
def change_password():
    data = request.get_json(silent=True) or {}
    current = data.get("currentPassword") or ""
    new = data.get("newPassword") or ""
    user = g.current_user

    if user.role == "supervisor":
        # Supervisors' passwords are set by the admin (sites share phones): they ask for a new one.
        return jsonify({"error": "Ask your admin for a new password (Profile → Request a new password)"}), 403
    if not user.check_password(current):
        return jsonify({"error": "Your current password is incorrect"}), 400
    if len(new) < MIN_PASSWORD_LENGTH:
        return jsonify({"error": f"The new password must be at least {MIN_PASSWORD_LENGTH} characters"}), 400
    if new == current:
        return jsonify({"error": "The new password must be different from the current one"}), 400

    user.replace_password(new)
    db.session.commit()
    # Every other login with the old password has ended; this one carries on with a new token.
    return jsonify({"message": "Password changed", "token": issue_token(user)})


@bp.post("/request-password")
@login_required
def request_password():
    """A logged-in user (a supervisor, from Profile) asks the admin for a new password. The admin
    is alerted, sets one, and sends it to them by WhatsApp outside the app."""
    user = g.current_user
    if _pending_request(user) is None:
        db.session.add(PasswordResetRequest(user_id=user.id, note="Asked from Profile"))
        notify.password_reset_requested(user)
        db.session.commit()
    return jsonify({"message": "Your admin has been asked for a new password.", "pending": True})


@bp.post("/forgot-password")
def forgot_password():
    """Records a reset request for an admin to action — this app has no SMS/email
    provider, so "forgot password" is admin-mediated rather than self-service."""
    data = request.get_json(silent=True) or {}
    phone = (data.get("phone") or "").strip()
    note = (data.get("note") or "").strip()[:300] or None

    user = find_user(phone)
    if user is not None:
        if _pending_request(user) is None:
            db.session.add(PasswordResetRequest(user_id=user.id, note=note))
            notify.password_reset_requested(user)
            db.session.commit()

    # Same response whether or not the phone matched an account, so this can't
    # be used to probe which phone numbers have accounts.
    return jsonify(
        {"message": "If that phone number has an account, an admin will be in touch to reset it."}
    )
