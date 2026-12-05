from flask import Blueprint, current_app, g, jsonify, redirect, request
from sqlalchemy import func

from .. import drive
from ..access import assigned_project_ids, filter_by_visible_projects
from ..auth import generate_password, require_role
from .auth import MIN_PASSWORD_LENGTH
from ..extensions import db
from ..phones import find_user, match_key, tidy
from ..seed import DEMO_ACCOUNTS
from ..password_copy import unseal
from ..models import Delivery, PasswordResetRequest, Project, ProjectAssignment, User, iso_utc, utcnow

bp = Blueprint("admin", __name__, url_prefix="/api/admin")

VALID_ROLES = {"supervisor", "accountant", "admin"}
VALID_ACCENTS = {"accent", "forest", "clay"}


@bp.get("/overview")
@require_role("admin")
def overview():
    visible = assigned_project_ids(g.current_user)
    project_count = len(visible) if visible is not None else Project.query.count()
    delivery_count = filter_by_visible_projects(Delivery.query, g.current_user).count()
    return jsonify(
        {
            "userCounts": {
                "supervisor": User.active().filter_by(role="supervisor").count(),
                "accountant": User.active().filter_by(role="accountant").count(),
                "admin": User.active().filter_by(role="admin").count(),
            },
            "projectCount": project_count,
            "deliveryCount": delivery_count,
            "pendingPasswordResets": PasswordResetRequest.query.filter_by(status="PENDING").count(),
        }
    )


@bp.get("/deliveries")
@require_role("admin")
def list_all_deliveries():
    deliveries = filter_by_visible_projects(Delivery.query, g.current_user).order_by(Delivery.uploaded_at.desc()).all()
    result = []
    for d in deliveries:
        data = d.to_dict()
        data["project"] = {"code": d.project.code, "name": d.project.name, "accent": d.project.accent}
        result.append(data)
    return jsonify({"deliveries": result})


@bp.get("/users")
@require_role("admin")
def list_users():
    stats = {
        user_id: (projects, bills)
        for user_id, projects, bills in db.session.query(
            Delivery.uploaded_by_id,
            func.count(func.distinct(Delivery.project_id)),
            func.count(Delivery.id),
        )
        .group_by(Delivery.uploaded_by_id)
        .all()
    }
    assigned = {}
    for a in ProjectAssignment.query.all():
        assigned.setdefault(a.user_id, []).append(a.project_id)
    result = []
    for user in User.query.order_by(User.role, User.name).all():
        data = user.to_admin_dict()
        data["projectsUploadedTo"], data["deliveryCount"] = stats.get(user.id, (0, 0))
        if user.role == "supervisor":
            data["projectIds"] = sorted(assigned.get(user.id, []))
        data["removedAt"] = iso_utc(user.removed_at)
        demo = DEMO_ACCOUNTS.get(match_key(user.phone))
        data["isDemo"] = demo is not None
        if demo:
            data["demoNote"] = demo
        result.append(data)
    return jsonify({"users": result})


@bp.post("/users")
@require_role("admin")
def create_user():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    phone = tidy(data.get("phone") or "")
    role = data.get("role")
    initials = "".join(part[0].upper() for part in name.split()[:2]) or "?"

    if not name or not phone:
        return jsonify({"error": "Name and phone number are required"}), 400
    if role not in VALID_ROLES:
        return jsonify({"error": f"Role must be one of {', '.join(sorted(VALID_ROLES))}"}), 400
    existing = find_user(phone, include_removed=True)
    if existing is not None:
        if existing.removed_at is not None:
            return jsonify(
                {"error": f"That number belonged to {existing.name}, who was removed. Restore them under “Removed” instead."}
            ), 409
        return jsonify({"error": "A user with that phone number already exists"}), 409
    project_ids, problem = _project_ids(data.get("projectIds"))
    if problem:
        return jsonify({"error": problem}), 400

    password = generate_password()
    user = User(name=name, initials=initials, phone=phone, role=role)
    user.set_password(password)
    db.session.add(user)
    db.session.flush()
    if role == "supervisor":
        _set_projects(user, project_ids)
    db.session.commit()

    data = user.to_admin_dict()
    if role == "supervisor":
        data["projectIds"] = sorted(project_ids)
    return jsonify({"user": data, "temporaryPassword": password}), 201


def _project_ids(raw):
    """(the project ids asked for, an error message): every id must be an existing project."""
    if raw is None:
        return [], None
    if not isinstance(raw, list) or not all(isinstance(x, str) for x in raw):
        return [], "projectIds must be a list of project ids"
    ids = list(dict.fromkeys(raw))
    known = {p.id for p in Project.query.filter(Project.id.in_(ids))} if ids else set()
    missing = [x for x in ids if x not in known]
    if missing:
        return [], f"Unknown project: {', '.join(missing)}"
    return ids, None


def _set_projects(user, project_ids):
    ProjectAssignment.query.filter_by(user_id=user.id).delete()
    for project_id in project_ids:
        db.session.add(ProjectAssignment(user_id=user.id, project_id=project_id))


@bp.put("/users/<int:user_id>/projects")
@require_role("admin")
def set_user_projects(user_id):
    """Sets the projects a supervisor works on (the whole list: projects left out are removed)."""
    user = db.session.get(User, user_id)
    if user is None:
        return jsonify({"error": "User not found"}), 404
    if user.role != "supervisor":
        return jsonify({"error": "Only supervisors are assigned projects; the office and admins see them all"}), 400
    project_ids, problem = _project_ids((request.get_json(silent=True) or {}).get("projectIds"))
    if problem:
        return jsonify({"error": problem}), 400
    _set_projects(user, project_ids)
    db.session.commit()
    return jsonify({"projectIds": sorted(project_ids)})


@bp.post("/users/<int:user_id>/reset-password")
@require_role("admin")
def reset_user_password(user_id):
    user = db.session.get(User, user_id)
    if user is None:
        return jsonify({"error": "User not found"}), 404

    password, problem = _chosen_password()
    if problem:
        return jsonify({"error": problem}), 400
    user.replace_password(password)
    _close_requests(user)
    db.session.commit()
    return jsonify({"temporaryPassword": password})


def _chosen_password():
    """(the new password, an error): the one the admin typed, or a generated one if they left it
    empty. Same rule as changing your own password: at least 8 characters."""
    typed = ((request.get_json(silent=True) or {}).get("password") or "").strip()
    if not typed:
        return generate_password(), None
    if len(typed) < MIN_PASSWORD_LENGTH:
        return None, f"The new password must be at least {MIN_PASSWORD_LENGTH} characters"
    if len(typed) > 128:
        return None, "The new password is too long"
    return typed, None


def _close_requests(user: User) -> None:
    """A new password answers any request the user had open."""
    for open_request in PasswordResetRequest.query.filter_by(user_id=user.id, status="PENDING"):
        open_request.status = "RESOLVED"
        open_request.resolved_at = utcnow()
        open_request.resolved_by_id = g.current_user.id


@bp.get("/users/<int:user_id>/password")
@require_role("admin")
def view_password(user_id):
    """A supervisor's or accountant's current password, for the admin. Unknown (None) until it is
    set, reset or used to log in after copies were first kept."""
    user = db.session.get(User, user_id)
    if user is None:
        return jsonify({"error": "User not found"}), 404
    if user.role == "admin":
        return jsonify({"error": "Admins' passwords are never shown."}), 403
    return jsonify({"password": unseal(user.password_copy)})


@bp.delete("/users/<int:user_id>")
@require_role("admin")
def remove_user(user_id):
    """Removes a user: logged out everywhere and unable to log in. Their bills, reviews and history
    stay (with their name), so it can be undone with restore."""
    user = db.session.get(User, user_id)
    if user is None:
        return jsonify({"error": "User not found"}), 404
    if user.id == g.current_user.id:
        return jsonify({"error": "You can't remove yourself."}), 400
    if user.removed_at is not None:
        return jsonify({"error": "Already removed"}), 409
    if user.role == "admin" and User.active().filter_by(role="admin").count() <= 1:
        return jsonify({"error": "This is the last admin: add another admin first."}), 400
    user.removed_at = utcnow()
    user.token_version = (user.token_version or 0) + 1  # ends every login on every phone
    _close_requests(user)
    db.session.commit()
    return jsonify({"user": {**user.to_admin_dict(), "removedAt": iso_utc(user.removed_at)}})


@bp.post("/users/<int:user_id>/restore")
@require_role("admin")
def restore_user(user_id):
    user = db.session.get(User, user_id)
    if user is None:
        return jsonify({"error": "User not found"}), 404
    user.removed_at = None
    db.session.commit()
    return jsonify({"user": {**user.to_admin_dict(), "removedAt": None}})


@bp.get("/password-resets")
@require_role("admin")
def list_password_resets():
    status = request.args.get("status", "PENDING")
    query = PasswordResetRequest.query
    if status != "all":
        query = query.filter_by(status=status)
    requests_ = query.order_by(PasswordResetRequest.created_at.desc()).all()
    return jsonify({"requests": [r.to_dict() for r in requests_]})


@bp.post("/password-resets/<int:request_id>/resolve")
@require_role("admin")
def resolve_password_reset(request_id):
    reset_request = db.session.get(PasswordResetRequest, request_id)
    if reset_request is None:
        return jsonify({"error": "Request not found"}), 404
    if reset_request.status == "RESOLVED":
        return jsonify({"error": "Already resolved"}), 409

    password, problem = _chosen_password()
    if problem:
        return jsonify({"error": problem}), 400
    reset_request.user.replace_password(password)
    _close_requests(reset_request.user)
    db.session.commit()

    return jsonify({"temporaryPassword": password, "request": reset_request.to_dict()})


@bp.post("/projects")
@require_role("admin")
def create_project():
    data = request.get_json(silent=True) or {}
    code = (data.get("code") or "").strip()
    name = (data.get("name") or "").strip()
    accent = data.get("accent", "accent")

    if not code or not name:
        return jsonify({"error": "Project code and name are required"}), 400
    if accent not in VALID_ACCENTS:
        accent = "accent"

    project_id = code.lower().replace(" ", "-")
    if db.session.get(Project, project_id) is not None or Project.query.filter_by(code=code).first() is not None:
        return jsonify({"error": "A project with that code already exists"}), 409

    project = Project(id=project_id, code=code, name=name, accent=accent)
    db.session.add(project)
    db.session.commit()

    try:
        drive.ensure_project_folder_now(project)
    except Exception:
        # Project creation itself must not fail just because Drive is briefly
        # unreachable — the folder gets created lazily on the first "Save to
        # Drive" for this project if this eager attempt doesn't go through.
        current_app.logger.exception("Could not eagerly create Drive folder for new project")

    return jsonify({"project": project.to_dict()}), 201


@bp.patch("/projects/<project_id>")
@require_role("admin")
def update_project(project_id):
    project = db.session.get(Project, project_id)
    if project is None:
        return jsonify({"error": "Project not found"}), 404

    data = request.get_json(silent=True) or {}
    if "name" in data and data["name"].strip():
        project.name = data["name"].strip()
    if "accent" in data and data["accent"] in VALID_ACCENTS:
        project.accent = data["accent"]

    db.session.commit()
    return jsonify({"project": project.to_dict()})


@bp.post("/drive/convert-to-pdf")
@require_role("admin")
def convert_drive_bills_to_pdf():
    """One-off tidy-up: bills saved to Drive as separate page images become one PDF each. Works in
    small batches so a request never hits the server's time limit: each call handles up to `limit`
    bills after bill id `after`; call again with the returned `after` until `remaining` is 0."""
    data = request.get_json(silent=True) or {}
    limit = min(max(int(data.get("limit") or 5), 1), 20)
    after = int(data.get("after") or 0)
    saved = Delivery.query.filter(Delivery.drive_file_id.isnot(None), Delivery.id > after).order_by(Delivery.id)
    batch = saved.limit(limit).all()
    results = []
    for delivery in batch:
        try:
            outcome = drive.convert_bill_to_pdf(delivery)
        except drive.DriveNotConnected:
            return jsonify({"error": "No Google account is connected"}), 409
        except Exception as exc:  # one bill's problem must not stop the rest
            current_app.logger.exception("Couldn't convert bill %s to PDF", delivery.id)
            db.session.rollback()
            outcome = f"failed: {exc}"
        results.append({"id": delivery.id, "vendor": delivery.vendor, "outcome": outcome})
    last = batch[-1].id if batch else after
    remaining = Delivery.query.filter(Delivery.drive_file_id.isnot(None), Delivery.id > last).count()
    return jsonify({"results": results, "after": last, "remaining": remaining})


@bp.get("/drive/status")
@require_role("admin")
def drive_status():
    account = drive.get_account()
    configured = bool(current_app.config["GOOGLE_CLIENT_ID"] and current_app.config["GOOGLE_CLIENT_SECRET"])
    return jsonify(
        {
            "configured": configured,
            "connected": account is not None,
            "account": account.to_dict() if account else None,
        }
    )


@bp.get("/drive/connect")
@require_role("admin")
def drive_connect():
    if not (current_app.config["GOOGLE_CLIENT_ID"] and current_app.config["GOOGLE_CLIENT_SECRET"]):
        return jsonify({"error": "Google Drive credentials are not configured on the server yet"}), 400
    url = drive.get_authorization_url(admin_id=g.current_user.id)
    return jsonify({"authUrl": url})


@bp.get("/drive/callback")
def drive_callback():
    # Google redirects the admin's browser here directly — no Authorization
    # header available. Which admin gets credited, and the PKCE code_verifier
    # needed to complete the exchange, both travel via the DriveOAuthState row
    # that /drive/connect stashed, keyed by this "state" value.
    code = request.args.get("code")
    state = request.args.get("state")
    frontend_url = current_app.config["FRONTEND_URL"]

    if not code or not state:
        return redirect(f"{frontend_url}/admin?drive=error")

    try:
        drive.exchange_code(code, state)
    except Exception:
        current_app.logger.exception("Google Drive connect failed")
        return redirect(f"{frontend_url}/admin?drive=error")

    return redirect(f"{frontend_url}/admin?drive=connected")


@bp.post("/drive/disconnect")
@require_role("admin")
def drive_disconnect():
    drive.disconnect()
    return jsonify({"ok": True})


@bp.get("/drive/shared-drives")
@require_role("admin")
def drive_shared_drives():
    try:
        drives = drive.list_shared_drives()
    except drive.DriveNotConnected:
        return jsonify({"error": "Connect a Google account first"}), 409
    return jsonify({"sharedDrives": [{"id": d["id"], "name": d["name"]} for d in drives]})


@bp.post("/drive/shared-drive")
@require_role("admin")
def drive_set_shared_drive():
    data = request.get_json(silent=True) or {}
    drive_id = data.get("id") or None
    name = data.get("name") or None
    try:
        account = drive.set_shared_drive(drive_id, name)
    except drive.DriveNotConnected:
        return jsonify({"error": "Connect a Google account first"}), 409
    return jsonify({"account": account.to_dict()})
