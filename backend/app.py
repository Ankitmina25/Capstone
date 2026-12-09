"""
app.py
Flask application factory — entry point for the backend API.
Includes security hardening: strict CORS, rate limiting, 1 MB payload limit,
OWASP HTTP security headers, and safe error handlers.
"""

import os
from flask import Flask, jsonify, request
from flask_cors import CORS
from sqlalchemy import inspect, text
from sqlalchemy.engine.url import make_url
from config import get_config
from extensions import db, limiter


def _parse_cors_origins(raw_origins: str) -> list[str]:
    """Parse strict CORS allowlist (never allow wildcard '*')."""
    origins = [
        o.strip().rstrip("/")
        for o in (raw_origins or "").split(",")
        if o.strip() and o.strip() != "*"
    ]
    return origins or ["http://localhost:3000"]


def _ensure_mysql_database(uri: str) -> None:
    """Create the target MySQL database if it does not already exist."""
    if not uri.startswith("mysql+pymysql://"):
        return
    import pymysql

    url = make_url(uri)
    if not url.database:
        return
    conn = pymysql.connect(
        host=url.host or "127.0.0.1",
        port=url.port or 3306,
        user=url.username or "root",
        password=url.password or "",
        charset="utf8mb4",
    )
    try:
        with conn.cursor() as cur:
            db_name = url.database.replace("`", "``")
            cur.execute(
                f"CREATE DATABASE IF NOT EXISTS `{db_name}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
        conn.commit()
    finally:
        conn.close()


def _ensure_schema_migrations() -> None:
    """Add new columns to pre-existing tables without dropping data."""
    inspector = inspect(db.engine)
    tables = set(inspector.get_table_names())

    if "users" in tables:
        user_cols = {col["name"] for col in inspector.get_columns("users")}
        if "avatar_url" not in user_cols:
            db.session.execute(text("ALTER TABLE users ADD COLUMN avatar_url VARCHAR(500) NULL"))
        if "is_active" not in user_cols:
            db.session.execute(text("ALTER TABLE users ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT 1"))
        if "last_login_at" not in user_cols:
            db.session.execute(text("ALTER TABLE users ADD COLUMN last_login_at DATETIME NULL"))
        db.session.commit()

    if "otp_codes" in tables:
        otp_cols = {col["name"] for col in inspector.get_columns("otp_codes")}
        if "pending_firebase_uid" not in otp_cols:
            db.session.execute(text("ALTER TABLE otp_codes ADD COLUMN pending_firebase_uid VARCHAR(128) NULL"))
        if "pending_avatar_url" not in otp_cols:
            db.session.execute(text("ALTER TABLE otp_codes ADD COLUMN pending_avatar_url VARCHAR(500) NULL"))
        db.session.commit()

    if "prediction_history" in tables:
        columns = {col["name"] for col in inspector.get_columns("prediction_history")}
        if "user_id" not in columns:
            db.session.execute(
                text("ALTER TABLE prediction_history ADD COLUMN user_id INTEGER NULL")
            )
            try:
                db.session.execute(
                    text("CREATE INDEX ix_prediction_history_user_id ON prediction_history (user_id)")
                )
            except Exception:
                pass
            db.session.commit()


def create_app(config_override: dict = None):
    """Create and configure the Flask application."""
    app = Flask(__name__)

    # Load configuration
    app.config.from_object(get_config())
    if config_override:
        app.config.update(config_override)

    # Initialize extensions
    db.init_app(app)
    limiter.enabled = bool(app.config.get("RATELIMIT_ENABLED", True))
    limiter.init_app(app)

    allowed_origins = _parse_cors_origins(app.config.get("CORS_ORIGIN", "http://localhost:3000"))
    CORS(
        app,
        resources={r"/api/*": {"origins": allowed_origins}},
        methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
        supports_credentials=True,
        max_age=600,
    )

    # Security Headers
    @app.after_request
    def apply_security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
        response.headers["Content-Security-Policy"] = "default-src 'self'; frame-ancestors 'none'"
        response.headers["Cross-Origin-Resource-Policy"] = "same-site"
        if request.path.startswith("/api/auth") or request.path.startswith("/api/history"):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
            response.headers["Pragma"] = "no-cache"
        if not app.debug and not app.testing:
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response

    # Register route blueprints
    from routes.auth_routes import auth_bp
    from routes.admin_routes import admin_bp
    from routes.predict_routes import predict_bp
    from routes.history_routes import history_bp
    from routes.model_routes import model_bp
    from routes.custom_predict_routes import custom_predict_bp

    app.register_blueprint(auth_bp, url_prefix="/api")
    app.register_blueprint(admin_bp, url_prefix="/api")
    app.register_blueprint(predict_bp, url_prefix="/api")
    app.register_blueprint(history_bp, url_prefix="/api")
    app.register_blueprint(model_bp, url_prefix="/api")
    app.register_blueprint(custom_predict_bp, url_prefix="/api")

    # Health check endpoint
    @app.route("/api/health")
    @limiter.exempt
    def health():
        return jsonify({"status": "ok", "service": "diabetes-prediction-api", "version": "1.0.0"})

    # Safe global error handlers (never leak stack traces or internal details)
    @app.errorhandler(400)
    def bad_request(e):
        return jsonify({"error": "Invalid request payload."}), 400

    @app.errorhandler(404)
    def not_found(e):
        return jsonify({"error": "Resource not found."}), 404

    @app.errorhandler(405)
    def method_not_allowed(e):
        return jsonify({"error": "Method not allowed."}), 405

    @app.errorhandler(413)
    def payload_too_large(e):
        return jsonify({"error": "Request payload too large. Maximum allowed size is 1 MB."}), 413

    @app.errorhandler(429)
    def rate_limit_exceeded(e):
        return jsonify({"error": "Too many requests. Please slow down and try again shortly."}), 429

    @app.errorhandler(500)
    def server_error(e):
        app.logger.exception("Unhandled internal error: %s", e)
        return jsonify({"error": "Internal server error."}), 500

    # Create database (if MySQL), tables, and additive migrations
    _ensure_mysql_database(app.config["SQLALCHEMY_DATABASE_URI"])
    with app.app_context():
        import models.db_models  # noqa: F401
        db.create_all()
        _ensure_schema_migrations()

    return app


if __name__ == "__main__":
    app = create_app()
    port = int(os.getenv("PORT", 5001))
    app.run(debug=True, host="127.0.0.1", port=port)
