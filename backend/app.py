"""
app.py
Flask application factory — entry point for the backend API.
"""

import os
from flask import Flask, jsonify
from flask_cors import CORS
from sqlalchemy.engine.url import make_url
from config import get_config
from extensions import db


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


def create_app(config_override: dict = None):
    """Create and configure the Flask application."""
    app = Flask(__name__)

    # Load configuration
    app.config.from_object(get_config())
    if config_override:
        app.config.update(config_override)

    # Initialize extensions
    db.init_app(app)
    CORS(app, resources={r"/api/*": {"origins": app.config["CORS_ORIGIN"]}})

    # Register route blueprints
    from routes.predict_routes import predict_bp
    from routes.history_routes import history_bp
    from routes.model_routes import model_bp
    from routes.custom_predict_routes import custom_predict_bp

    app.register_blueprint(predict_bp, url_prefix="/api")
    app.register_blueprint(history_bp, url_prefix="/api")
    app.register_blueprint(model_bp, url_prefix="/api")
    app.register_blueprint(custom_predict_bp, url_prefix="/api")

    # Health check endpoint
    @app.route("/api/health")
    def health():
        return jsonify({"status": "ok", "service": "diabetes-prediction-api", "version": "1.0.0"})

    # Global error handlers
    @app.errorhandler(404)
    def not_found(e):
        return jsonify({"error": "Resource not found."}), 404

    @app.errorhandler(500)
    def server_error(e):
        return jsonify({"error": "Internal server error."}), 500

    # Create database (if MySQL) and tables
    _ensure_mysql_database(app.config["SQLALCHEMY_DATABASE_URI"])
    with app.app_context():
        db.create_all()

    return app


if __name__ == "__main__":
    app = create_app()
    port = int(os.getenv("PORT", 5001))
    app.run(debug=True, host="127.0.0.1", port=port)

