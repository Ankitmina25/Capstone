"""
models/db_models.py
SQLAlchemy ORM models for users, OTP verification, and prediction history.
"""

import json
from datetime import datetime, timezone
import bcrypt
from werkzeug.security import check_password_hash
from extensions import db


def hash_password(raw_password: str) -> str:
    """Hash a password or OTP securely using bcrypt."""
    return bcrypt.hashpw(raw_password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")


def verify_password(raw_password: str, stored_hash: str) -> bool:
    """Verify bcrypt hashes (and legacy Werkzeug hashes if any exist)."""
    if not raw_password or not stored_hash:
        return False
    if stored_hash.startswith(("$2a$", "$2b$", "$2y$")):
        return bcrypt.checkpw(raw_password.encode("utf-8"), stored_hash.encode("utf-8"))
    return check_password_hash(stored_hash, raw_password)


def utcnow_naive() -> datetime:
    """Return current UTC time as naive datetime for SQLite/MySQL compatibility."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(db.Model):
    """Registered Patient or Admin user account."""

    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(255), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=True)
    role = db.Column(db.String(20), nullable=False, default="patient", index=True)  # patient | admin
    auth_provider = db.Column(db.String(20), nullable=False, default="email")        # email | google
    firebase_uid = db.Column(db.String(128), unique=True, nullable=True)
    avatar_url = db.Column(db.String(500), nullable=True)
    is_verified = db.Column(db.Boolean, nullable=False, default=True)
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow_naive)
    last_login_at = db.Column(db.DateTime, nullable=True)

    def set_password(self, raw_password: str) -> None:
        self.password_hash = hash_password(raw_password)

    def check_password(self, raw_password: str) -> bool:
        return verify_password(raw_password, self.password_hash or "")

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "email": self.email,
            "role": self.role,
            "auth_provider": self.auth_provider,
            "avatar_url": self.avatar_url,
            "is_verified": self.is_verified,
            "is_active": self.is_active,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "last_login_at": self.last_login_at.isoformat() if self.last_login_at else None,
        }

    def __repr__(self):
        return f"<User id={self.id} email={self.email} role={self.role}>"


class OtpCode(db.Model):
    """
    One-Time Passwords for:
      - Patient registration (OTP sent to patient's email; account created only after verify)
      - Admin registration (OTP sent to ADMIN_APPROVAL_EMAIL; account created only after verify)
      - Forgot-password reset (OTP sent to registered account email)
    """

    __tablename__ = "otp_codes"

    id = db.Column(db.Integer, primary_key=True)
    email = db.Column(db.String(255), nullable=False, index=True)
    delivery_email = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False, default="patient")
    purpose = db.Column(db.String(30), nullable=False)  # register | reset_password
    otp_hash = db.Column(db.String(255), nullable=False)
    pending_name = db.Column(db.String(120), nullable=True)
    pending_password_hash = db.Column(db.String(255), nullable=True)
    pending_firebase_uid = db.Column(db.String(128), nullable=True)
    pending_avatar_url = db.Column(db.String(500), nullable=True)
    attempts = db.Column(db.Integer, nullable=False, default=0)
    is_used = db.Column(db.Boolean, nullable=False, default=False)
    expires_at = db.Column(db.DateTime, nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow_naive)

    def set_otp(self, code: str) -> None:
        self.otp_hash = bcrypt.hashpw(code.encode("utf-8"), bcrypt.gensalt(rounds=10)).decode("utf-8")

    def check_otp(self, code: str) -> bool:
        return verify_password(code, self.otp_hash or "")

    def is_expired(self) -> bool:
        return utcnow_naive() > self.expires_at


class PredictionHistory(db.Model):
    """
    Stores every diabetes risk prediction made through the web app.
    Each record contains the input health parameters, the model output,
    the SHAP explanation as a JSON string, and optional owning user_id.
    """

    __tablename__ = "prediction_history"

    id = db.Column(db.Integer, primary_key=True)
    timestamp = db.Column(db.DateTime, nullable=False, default=utcnow_naive)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True, index=True)

    # ── Input Health Parameters ───────────────────────────────────────────────
    pregnancies             = db.Column(db.Float, nullable=False)
    glucose                 = db.Column(db.Float, nullable=False)
    blood_pressure          = db.Column(db.Float, nullable=False)
    skin_thickness          = db.Column(db.Float, nullable=True)
    insulin                 = db.Column(db.Float, nullable=True)
    bmi                     = db.Column(db.Float, nullable=False)
    diabetes_pedigree       = db.Column(db.Float, nullable=False)
    age                     = db.Column(db.Float, nullable=False)

    # ── Prediction Output ─────────────────────────────────────────────────────
    prediction              = db.Column(db.Integer, nullable=False)    # 0 or 1
    probability             = db.Column(db.Float, nullable=False)      # 0–100
    risk_label              = db.Column(db.String(20), nullable=False)
    risk_category           = db.Column(db.String(10), nullable=False) # low/moderate/high

    # ── Explainability ────────────────────────────────────────────────────────
    shap_json               = db.Column(db.Text, nullable=True)        # JSON string

    user = db.relationship("User", backref=db.backref("predictions", lazy="dynamic"))

    def to_dict(self) -> dict:
        """Serialize model instance to a JSON-safe dictionary."""
        return {
            "id":            self.id,
            "timestamp":     self.timestamp.isoformat(),
            "user_id":       self.user_id,
            "patient_name":  self.user.name if self.user else None,
            "patient_email": self.user.email if self.user else None,
            "inputs": {
                "pregnancies":              self.pregnancies,
                "glucose":                  self.glucose,
                "bloodPressure":            self.blood_pressure,
                "skinThickness":            self.skin_thickness,
                "insulin":                  self.insulin,
                "bmi":                      self.bmi,
                "diabetesPedigreeFunction": self.diabetes_pedigree,
                "age":                      self.age,
            },
            "prediction":       self.prediction,
            "probability":      self.probability,
            "risk_label":       self.risk_label,
            "risk_category":    self.risk_category,
            "shap_values":      json.loads(self.shap_json) if self.shap_json else {},
        }

    def __repr__(self):
        return f"<Prediction id={self.id} risk={self.risk_label} prob={self.probability}%>"
