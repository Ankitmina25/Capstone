"""
config.py
Application configuration for different environments with security defaults.
"""

import os
import secrets
from urllib.parse import quote_plus
from dotenv import load_dotenv

_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(_BACKEND_DIR, ".env"))

_WEAK_SECRET_MARKERS = {
    "",
    "dev-secret-key-change-in-production",
    "change-in-production-secret-key",
    "replace-with-64-char-random-hex-secret",
    "secret",
    "changeme",
}


def _resolve_secret_key(require_strong: bool = False) -> str:
    raw = (os.getenv("SECRET_KEY") or "").strip()
    is_weak = raw in _WEAK_SECRET_MARKERS or len(raw) < 32
    if is_weak:
        if require_strong:
            raise RuntimeError(
                "SECRET_KEY must be set to a strong random value (at least 32 characters) in production."
            )
        # Generate an ephemeral cryptographic key in dev/test rather than using a hardcoded static secret.
        return secrets.token_hex(32)
    return raw


def _build_mysql_uri() -> str:
    """Build SQLAlchemy MySQL URI from environment variables."""
    user = quote_plus(os.getenv("MYSQL_USER", "root"))
    password = quote_plus(os.getenv("MYSQL_PASSWORD", ""))
    host = os.getenv("MYSQL_HOST", "127.0.0.1")
    port = os.getenv("MYSQL_PORT", "3306")
    db_name = os.getenv("MYSQL_DB", "diabetes_db")
    auth = f"{user}:{password}" if password else user
    return f"mysql+pymysql://{auth}@{host}:{port}/{db_name}?charset=utf8mb4"


class Config:
    """Base configuration shared across all environments."""
    SECRET_KEY = _resolve_secret_key(require_strong=False)
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
        "pool_recycle": 3600,
    }
    MODEL_DIR = os.getenv("MODEL_DIR", "saved_models/")
    CORS_ORIGIN = os.getenv("CORS_ORIGIN", "http://localhost:3000")

    # Request Size & Rate Limiting
    MAX_CONTENT_LENGTH = 1 * 1024 * 1024  # 1 MB hard request limit
    RATELIMIT_ENABLED = os.getenv("RATELIMIT_ENABLED", "true").strip().lower() in ("1", "true", "yes")
    RATELIMIT_STORAGE_URI = os.getenv("RATELIMIT_STORAGE_URI", "memory://")
    RATELIMIT_HEADERS_ENABLED = True

    # Authentication & JWT
    JWT_EXPIRY_HOURS = int(os.getenv("JWT_EXPIRY_HOURS", "24"))

    # Email OTP & Admin Approval
    ADMIN_APPROVAL_EMAIL = os.getenv("ADMIN_APPROVAL_EMAIL", "ankitmina2512@gmail.com")
    OTP_EXPIRY_MINUTES = int(os.getenv("OTP_EXPIRY_MINUTES", "10"))
    OTP_DEV_FALLBACK = os.getenv("OTP_DEV_FALLBACK", "true").strip().lower() in ("1", "true", "yes")

    # SMTP Settings
    SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
    SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER = os.getenv("SMTP_USER", "")
    SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
    SMTP_FROM_EMAIL = os.getenv("SMTP_FROM_EMAIL", os.getenv("SMTP_USER", ""))

    # Firebase Google Auth (Patient Portal)
    FIREBASE_PROJECT_ID = os.getenv("FIREBASE_PROJECT_ID", "")


class DevelopmentConfig(Config):
    """Development environment configuration."""
    DEBUG = True
    SQLALCHEMY_DATABASE_URI = os.getenv("DATABASE_URL") or _build_mysql_uri()


class ProductionConfig(Config):
    """Production environment configuration."""
    DEBUG = False
    SQLALCHEMY_DATABASE_URI = os.getenv("DATABASE_URL") or _build_mysql_uri()

    def __init__(self):
        self.SECRET_KEY = _resolve_secret_key(require_strong=True)


# Map environment name to config class
config_map = {
    "development": DevelopmentConfig,
    "production": ProductionConfig,
}


def get_config():
    env = os.getenv("FLASK_ENV", "development")
    cls = config_map.get(env, DevelopmentConfig)
    return cls()
