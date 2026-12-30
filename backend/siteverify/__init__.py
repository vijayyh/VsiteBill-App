import os

from flask import Flask, Response, abort, jsonify, send_from_directory
from markupsafe import escape
from flask_cors import CORS
from sqlalchemy import text

from . import readings, storage
from .auth import login_required
from .config import Config
from .extensions import db, migrate
from .seed import seed_if_empty


DEFAULT_JWT_SECRET = "dev-secret-change-me"


def _refuse_a_weak_secret(app: Flask) -> None:
    """On the live server (Render sets RENDER), logins are signed with JWT_SECRET: without a real
    one anybody could make a valid login, so the server refuses to start instead."""
    if os.environ.get("RENDER") and app.config.get("JWT_SECRET", "") in ("", DEFAULT_JWT_SECRET):
        raise RuntimeError("JWT_SECRET is not set on this server: set it in Render → Environment.")


def create_app(test_config: dict | None = None) -> Flask:
    app = Flask(__name__)
    app.config.from_object(Config)
    if test_config:
        app.config.update(test_config)
    _refuse_a_weak_secret(app)

    CORS(app, resources={r"/api/*": {"origins": "*"}, r"/uploads/*": {"origins": "*"}})

    db.init_app(app)
    migrate.init_app(app, db)

    from .routes.admin import bp as admin_bp
    from .routes.auth import bp as auth_bp
    from .routes.deliveries import bp as deliveries_bp
    from .routes.notifications import bp as notifications_bp
    from .routes.ocr import bp as ocr_bp
    from .routes.payments import bp as payments_bp
    from .routes.office import bp as office_bp
    from .routes.projects import bp as projects_bp

    app.register_blueprint(auth_bp)
    app.register_blueprint(projects_bp)
    app.register_blueprint(deliveries_bp)
    app.register_blueprint(notifications_bp)
    app.register_blueprint(office_bp)
    app.register_blueprint(admin_bp)
    app.register_blueprint(ocr_bp)
    app.register_blueprint(payments_bp)

    @app.get("/uploads/<path:filename>")
    @login_required
    def uploaded_file(filename):
        # A photo never changes once stored (each has its own random name), so the phone may keep
        # it for a week instead of downloading it again each time a list is opened.
        cache = "private, max-age=604800, immutable"
        if storage.configured():
            try:
                photo = storage.open_photo(filename)
            except Exception:
                # The bucket itself is failing (it answered "Internal Server Error" for a while on
                # 2026-11-14). That passes: say so, and the apps try the photo again by themselves.
                app.logger.exception("Photo storage failed for %s", filename)
                res = jsonify({"error": "Photos are unavailable for a moment. Try again shortly."})
                res.status_code = 503
                res.headers["Retry-After"] = "5"
                return res
            if photo is None:
                abort(404)
            chunks, content_type, size = photo
            res = Response(chunks, content_type=content_type)
            if size is not None:
                res.headers["Content-Length"] = str(size)
            res.headers["Cache-Control"] = cache
            return res
        res = send_from_directory(app.config["UPLOAD_DIR"], filename)
        res.headers["Cache-Control"] = cache
        return res

    @app.get("/api/health")
    def health():
        return jsonify({"status": "ok"})

    @app.get("/api/keepalive")
    def keepalive():
        # Called every 10 minutes by the live server itself (keepalive.py) so the free plans don't
        # sleep: the request keeps Render awake, the one-line query keeps the database active.
        db.session.execute(text("SELECT 1"))
        db.session.rollback()
        readings.kick()  # bills whose reading failed earlier (or was cut off by a restart)
        return jsonify({"status": "ok"})

    @app.get("/")
    def index():
        # This server is only the API; opening its address in a browser (the dev preview does)
        # used to show Flask's bare "Not Found". Point people at the actual app instead.
        frontend = escape(app.config["FRONTEND_URL"])
        return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SiteVerify API</title></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
  background:#eef2f7;font-family:system-ui,sans-serif;color:#1e2320">
  <div style="text-align:center;padding:24px">
    <div style="font-size:22px;font-weight:700">SiteVerify API is running</div>
    <p style="color:#6b6f6b;font-size:14px;margin:8px 0 20px">
      This is the server behind the app. The app itself is at the link below.</p>
    <a href="{frontend}" style="display:inline-block;background:#1a3c5e;color:#fff;font-weight:700;
      text-decoration:none;border-radius:999px;padding:12px 22px">Open SiteVerify</a>
  </div>
</body></html>"""

    from sqlalchemy import inspect

    with app.app_context():
        if inspect(db.engine).has_table("users"):
            seed_if_empty()

    return app
