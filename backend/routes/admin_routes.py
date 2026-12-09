"""
routes/admin_routes.py
Admin-only management endpoints:
  - Platform overview & 14-day screening trends
  - High-risk patient triage queue
  - User account management (search, filter, role switch, status toggle, delete)
  - Custom ML CSV model training from UI
  - Security posture & OTP audit logs
"""

from datetime import timedelta
import os
import tempfile
from flask import Blueprint, current_app, g, jsonify, request
from sqlalchemy import func, text

from extensions import db, limiter
from ml.custom_predict_service import (
    DEFAULT_MODEL_PATH,
    clear_custom_model_cache,
    get_custom_model_metadata,
)
from ml.predict import AVAILABLE_MODELS, resolve_model_dir
from ml.train_custom import train_and_save
from models.db_models import OtpCode, PredictionHistory, User, utcnow_naive
from services.auth_service import role_required, token_required
from services.email_service import mask_email

admin_bp = Blueprint("admin", __name__)


@admin_bp.route("/admin/overview", methods=["GET"])
@token_required
@role_required("admin")
def admin_overview():
    """Return high-level user & screening counts for the Admin Dashboard."""
    total_users = User.query.count()
    total_patients = User.query.filter_by(role="patient").count()
    total_admins = User.query.filter_by(role="admin").count()
    total_predictions = PredictionHistory.query.count()
    high_risk_count = PredictionHistory.query.filter_by(risk_category="high").count()
    pending_otps = OtpCode.query.filter(
        OtpCode.is_used.is_(False), OtpCode.expires_at > utcnow_naive()
    ).count()

    return jsonify({
        "total_users": total_users,
        "total_patients": total_patients,
        "total_admins": total_admins,
        "total_predictions": total_predictions,
        "high_risk_count": high_risk_count,
        "pending_otps": pending_otps,
    }), 200


@admin_bp.route("/admin/users", methods=["GET"])
@token_required
@role_required("admin")
def list_users():
    """List registered Patients and Admins with search, role, status filters and screening counts."""
    role_filter = (request.args.get("role") or "").strip().lower()
    status_filter = (request.args.get("status") or "").strip().lower()
    search = (request.args.get("search") or "").strip().lower()

    query = User.query
    if role_filter in ("patient", "admin"):
        query = query.filter_by(role=role_filter)
    if status_filter == "active":
        query = query.filter_by(is_active=True)
    elif status_filter == "disabled":
        query = query.filter_by(is_active=False)
    if search:
        like_term = f"%{search}%"
        query = query.filter(
            db.or_(User.name.ilike(like_term), User.email.ilike(like_term))
        )

    users = query.order_by(User.created_at.desc()).all()
    counts = dict(
        db.session.query(PredictionHistory.user_id, func.count(PredictionHistory.id))
        .filter(PredictionHistory.user_id.isnot(None))
        .group_by(PredictionHistory.user_id)
        .all()
    )

    payload = []
    for u in users:
        item = u.to_dict()
        item["prediction_count"] = int(counts.get(u.id, 0))
        payload.append(item)

    return jsonify({"users": payload, "total": len(payload)}), 200


@admin_bp.route("/admin/users/<int:user_id>/status", methods=["PATCH"])
@token_required
@role_required("admin")
def toggle_user_status(user_id: int):
    """Enable or disable a user account (cannot deactivate yourself)."""
    if user_id == g.current_user.id:
        return jsonify({"error": "You cannot deactivate your own active admin account."}), 400

    user = db.session.get(User, user_id)
    if not user:
        return jsonify({"error": "User not found."}), 404

    data = request.get_json(silent=True) or {}
    if "is_active" in data:
        user.is_active = bool(data["is_active"])
    else:
        user.is_active = not user.is_active

    db.session.commit()
    return jsonify({"message": "User status updated.", "user": user.to_dict()}), 200


@admin_bp.route("/admin/users/<int:user_id>/role", methods=["PATCH"])
@token_required
@role_required("admin")
def update_user_role(user_id: int):
    """Promote a patient to admin or demote an admin to patient (cannot change own role)."""
    if user_id == g.current_user.id:
        return jsonify({"error": "You cannot change your own role."}), 400

    user = db.session.get(User, user_id)
    if not user:
        return jsonify({"error": "User not found."}), 404

    data = request.get_json(silent=True) or {}
    next_role = (data.get("role") or "").strip().lower()
    if next_role not in ("patient", "admin"):
        return jsonify({"error": "Role must be 'patient' or 'admin'."}), 422

    user.role = next_role
    db.session.commit()
    return jsonify({
        "message": f"User role updated to {next_role}.",
        "user": user.to_dict(),
    }), 200


@admin_bp.route("/admin/users/<int:user_id>", methods=["DELETE"])
@token_required
@role_required("admin")
def delete_user(user_id: int):
    """Permanently delete a user account and its associated records (cannot delete self)."""
    if user_id == g.current_user.id:
        return jsonify({"error": "You cannot delete your own active admin account."}), 400

    user = db.session.get(User, user_id)
    if not user:
        return jsonify({"error": "User not found."}), 404

    PredictionHistory.query.filter_by(user_id=user.id).delete()
    OtpCode.query.filter_by(email=user.email).delete()
    db.session.delete(user)
    db.session.commit()
    return jsonify({"message": f"User '{user.email}' and associated records deleted."}), 200


@admin_bp.route("/admin/high-risk", methods=["GET"])
@token_required
@role_required("admin")
def high_risk_queue():
    """Return recent high-risk patient screenings for clinical triage."""
    limit = min(request.args.get("limit", 25, type=int), 100)
    records = (
        PredictionHistory.query.filter_by(risk_category="high")
        .order_by(PredictionHistory.timestamp.desc())
        .limit(limit)
        .all()
    )
    return jsonify({
        "records": [r.to_dict() for r in records],
        "total": len(records),
    }), 200


@admin_bp.route("/admin/trends", methods=["GET"])
@token_required
@role_required("admin")
def screening_trends():
    """Return daily screening counts over the last 14 days."""
    days = min(max(request.args.get("days", 14, type=int), 7), 30)
    now = utcnow_naive()
    start = (now - timedelta(days=days - 1)).replace(hour=0, minute=0, second=0, microsecond=0)

    rows = PredictionHistory.query.filter(PredictionHistory.timestamp >= start).all()
    buckets = {}
    for i in range(days):
        day = (start + timedelta(days=i)).strftime("%Y-%m-%d")
        buckets[day] = {"date": day, "low": 0, "moderate": 0, "high": 0, "total": 0}

    for r in rows:
        key = r.timestamp.strftime("%Y-%m-%d")
        if key in buckets:
            buckets[key]["total"] += 1
            if r.risk_category in ("low", "moderate", "high"):
                buckets[key][r.risk_category] += 1

    return jsonify({"days": days, "series": list(buckets.values())}), 200


@admin_bp.route("/admin/otp-logs", methods=["GET"])
@token_required
@role_required("admin")
def otp_audit_logs():
    """Return recent OTP verification attempts without exposing secret hashes."""
    limit = min(request.args.get("limit", 50, type=int), 100)
    rows = (
        OtpCode.query.order_by(OtpCode.created_at.desc(), OtpCode.id.desc())
        .limit(limit)
        .all()
    )
    now = utcnow_naive()
    logs = []
    for r in rows:
        if r.is_used:
            status = "used"
        elif now > r.expires_at:
            status = "expired"
        else:
            status = "pending"

        logs.append({
            "id": r.id,
            "email": r.email,
            "delivery_email_masked": mask_email(r.delivery_email),
            "role": r.role,
            "purpose": r.purpose,
            "attempts": r.attempts,
            "status": status,
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "expires_at": r.expires_at.isoformat() if r.expires_at else None,
        })

    return jsonify({"logs": logs, "total": len(logs)}), 200


@admin_bp.route("/admin/system-health", methods=["GET"])
@token_required
@role_required("admin")
def system_health():
    """Return live backend, database, ML models, and security posture status."""
    db_ok = False
    try:
        db.session.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False

    model_dir = resolve_model_dir()
    ready_models = [
        name for name in AVAILABLE_MODELS
        if os.path.exists(os.path.join(model_dir, f"{name}_model.pkl"))
    ]

    custom_path = os.getenv("CUSTOM_MODEL_PATH", DEFAULT_MODEL_PATH)
    custom_meta = None
    try:
        custom_meta = get_custom_model_metadata(model_path=custom_path)
    except FileNotFoundError:
        custom_meta = None

    return jsonify({
        "database_connected": db_ok,
        "ml_models_ready": len(ready_models),
        "ml_models_total": len(AVAILABLE_MODELS),
        "custom_model_active": bool(custom_meta),
        "smtp_configured": bool(
            current_app.config.get("SMTP_HOST")
            and current_app.config.get("SMTP_USER")
            and current_app.config.get("SMTP_PASSWORD")
        ),
        "firebase_project_id": current_app.config.get("FIREBASE_PROJECT_ID") or None,
        "otp_dev_fallback": bool(current_app.config.get("OTP_DEV_FALLBACK", False)),
        "rate_limiting_enabled": bool(current_app.config.get("RATELIMIT_ENABLED", True)),
        "max_payload_mb": round(
            int(current_app.config.get("MAX_CONTENT_LENGTH", 1048576)) / (1024 * 1024), 2
        ),
        "cors_origin": current_app.config.get("CORS_ORIGIN"),
    }), 200


@admin_bp.route("/admin/models/train-custom", methods=["POST"])
@token_required
@role_required("admin")
@limiter.limit("5 per minute")
def train_custom_from_upload():
    """Train a custom LogisticRegression diabetes pipeline from an uploaded CSV file."""
    if "file" not in request.files:
        return jsonify({"error": "Please upload a CSV file."}), 400

    uploaded = request.files["file"]
    if not uploaded or not uploaded.filename:
        return jsonify({"error": "No CSV file selected."}), 400

    if not uploaded.filename.lower().endswith(".csv"):
        return jsonify({"error": "Only .csv files are supported."}), 422

    target_col = (request.form.get("target_column") or "Outcome").strip()
    if not target_col:
        return jsonify({"error": "Target column name is required."}), 422

    try:
        test_size = float(request.form.get("test_size", 0.2))
    except (TypeError, ValueError):
        return jsonify({"error": "Test split size must be a valid number."}), 422

    if not (0.1 <= test_size <= 0.4):
        return jsonify({"error": "Test split size must be between 0.1 and 0.4."}), 422

    output_path = os.getenv("CUSTOM_MODEL_PATH", DEFAULT_MODEL_PATH)
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(mode="wb", suffix=".csv", delete=False) as tmp:
            uploaded.save(tmp)
            tmp_path = tmp.name

        metadata = train_and_save(
            data_path=tmp_path,
            target_col=target_col,
            output_path=output_path,
            test_size=test_size,
            overwrite=True,
        )
        clear_custom_model_cache()
        return jsonify({
            "message": "Custom model trained and activated successfully.",
            "metadata": metadata,
        }), 200
    except (ValueError, UnicodeDecodeError) as exc:
        return jsonify({"error": str(exc)}), 422
    except Exception as exc:
        if "ParserError" in type(exc).__name__ or "EmptyDataError" in type(exc).__name__:
            return jsonify({"error": "Uploaded file is not a valid non-empty CSV."}), 422
        current_app.logger.exception("Custom model training failed: %s", exc)
        return jsonify({"error": "Custom model training failed due to an internal error."}), 500
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass
