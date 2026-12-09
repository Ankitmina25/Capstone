"""
routes/auth_routes.py
Authentication endpoints for Patient & Admin portals:
  - Registration with Email OTP (Admin OTP goes to ADMIN_APPROVAL_EMAIL)
  - Email + Password Login
  - Firebase Google Sign-In (Patient Portal)
  - Forgot Password with Email OTP
  - Current User profile & public auth configuration
"""

from datetime import timedelta
import secrets
from flask import Blueprint, current_app, g, jsonify, request
from extensions import db, limiter
from models.db_models import OtpCode, PredictionHistory, User, hash_password, utcnow_naive
from services.auth_service import (
    VALID_ROLES,
    create_access_token,
    is_valid_email,
    normalize_email,
    token_required,
    validate_password,
    verify_firebase_id_token,
)
from services.email_service import mask_email, send_otp_email

auth_bp = Blueprint("auth", __name__)
MAX_OTP_ATTEMPTS = 5


def _generate_otp() -> str:
    return f"{secrets.randbelow(1000000):06d}"


@auth_bp.route("/auth/config", methods=["GET"])
def get_auth_config():
    """Return safe public auth configuration hints for the login/register UI."""
    approval_email = current_app.config.get("ADMIN_APPROVAL_EMAIL", "")
    return jsonify({
        "admin_approval_email_masked": mask_email(approval_email) if approval_email else None,
        "firebase_enabled": bool(current_app.config.get("FIREBASE_PROJECT_ID")),
        "otp_expiry_minutes": int(current_app.config.get("OTP_EXPIRY_MINUTES", 10)),
    }), 200


@auth_bp.route("/auth/me", methods=["GET"])
@token_required
def get_current_user():
    """Return the authenticated user's profile."""
    return jsonify({"user": g.current_user.to_dict()}), 200


@auth_bp.route("/auth/register/request-otp", methods=["POST"])
@limiter.limit("10 per minute")
def request_register_otp():
    """
    Step 1 of Registration:
    Validate user details, store pending registration + hashed OTP, and send OTP.
    Account is NOT created until OTP is verified.
    - Patient OTP -> patient's own email
    - Admin OTP   -> ADMIN_APPROVAL_EMAIL
    """
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    email = normalize_email(data.get("email", ""))
    password = data.get("password") or ""
    role = (data.get("role") or "patient").strip().lower()

    if role not in VALID_ROLES:
        return jsonify({"error": "Invalid role. Choose 'patient' or 'admin'."}), 422
    if not name or len(name) < 2:
        return jsonify({"error": "Full name must be at least 2 characters."}), 422
    if not is_valid_email(email):
        return jsonify({"error": "Please provide a valid email address."}), 422

    pw_err = validate_password(password)
    if pw_err:
        return jsonify({"error": pw_err}), 422

    if User.query.filter_by(email=email).first():
        return jsonify({"error": "An account with this email already exists."}), 409

    if role == "admin":
        delivery_email = normalize_email(current_app.config.get("ADMIN_APPROVAL_EMAIL", ""))
        if not is_valid_email(delivery_email):
            return jsonify({"error": "ADMIN_APPROVAL_EMAIL is not configured properly."}), 500
    else:
        delivery_email = email

    # Invalidate any previous unused registration OTPs for this email & role
    OtpCode.query.filter_by(
        email=email, role=role, purpose="register", is_used=False
    ).update({"is_used": True})

    otp_code = _generate_otp()
    expiry_minutes = int(current_app.config.get("OTP_EXPIRY_MINUTES", 10))

    record = OtpCode(
        email=email,
        delivery_email=delivery_email,
        role=role,
        purpose="register",
        pending_name=name,
        pending_password_hash=hash_password(password),
        expires_at=utcnow_naive() + timedelta(minutes=expiry_minutes),
    )
    record.set_otp(otp_code)
    db.session.add(record)

    try:
        delivery = send_otp_email(
            to_email=delivery_email,
            otp_code=otp_code,
            purpose="register",
            role=role,
            applicant_name=name,
            applicant_email=email,
        )
        db.session.commit()
    except RuntimeError as exc:
        db.session.rollback()
        return jsonify({"error": str(exc)}), 502

    masked_target = mask_email(delivery_email)
    if role == "admin":
        msg = (
            f"Admin approval OTP sent to owner email ({masked_target}). "
            "Enter the OTP to create the admin account."
        )
    else:
        msg = f"Verification OTP sent to {masked_target}. Enter the OTP to create your account."

    resp = {
        "message": msg,
        "email": email,
        "role": role,
        "delivery_email_masked": masked_target,
        "expires_in_minutes": expiry_minutes,
        "delivery_mode": delivery["delivery_mode"],
    }
    if delivery["delivery_mode"] == "dev_fallback":
        resp["dev_otp"] = otp_code

    return jsonify(resp), 200


@auth_bp.route("/auth/register/verify-otp", methods=["POST"])
@limiter.limit("15 per minute")
def verify_register_otp():
    """
    Step 2 of Registration:
    Verify the 6-digit OTP and create the Patient or Admin account in MySQL.
    """
    data = request.get_json(silent=True) or {}
    email = normalize_email(data.get("email", ""))
    otp = str(data.get("otp") or "").strip()
    role = (data.get("role") or "patient").strip().lower()

    if role not in VALID_ROLES:
        return jsonify({"error": "Invalid role."}), 422
    if not is_valid_email(email):
        return jsonify({"error": "Valid email is required."}), 422
    if not otp or len(otp) != 6 or not otp.isdigit():
        return jsonify({"error": "Please enter the 6-digit OTP code."}), 422

    record = (
        OtpCode.query.filter_by(email=email, role=role, purpose="register", is_used=False)
        .order_by(OtpCode.created_at.desc(), OtpCode.id.desc())
        .first()
    )
    if not record:
        return jsonify({"error": "No pending registration found. Please request a new OTP."}), 400
    if record.is_expired():
        record.is_used = True
        db.session.commit()
        return jsonify({"error": "OTP has expired. Please request a new one."}), 400
    if record.attempts >= MAX_OTP_ATTEMPTS:
        record.is_used = True
        db.session.commit()
        return jsonify({"error": "Too many incorrect attempts. Please request a new OTP."}), 429

    if not record.check_otp(otp):
        record.attempts += 1
        db.session.commit()
        remaining = max(0, MAX_OTP_ATTEMPTS - record.attempts)
        return jsonify({"error": f"Invalid OTP code. {remaining} attempt(s) remaining."}), 400

    if User.query.filter_by(email=email).first():
        record.is_used = True
        db.session.commit()
        return jsonify({"error": "An account with this email already exists."}), 409

    user = User(
        name=record.pending_name or email.split("@")[0],
        email=email,
        password_hash=record.pending_password_hash,
        role=role,
        auth_provider="email",
        is_verified=True,
        is_active=True,
        last_login_at=utcnow_naive(),
    )
    record.is_used = True
    db.session.add(user)
    db.session.commit()

    token = create_access_token(user)
    return jsonify({
        "message": f"{role.capitalize()} account verified and created successfully.",
        "token": token,
        "user": user.to_dict(),
    }), 201


@auth_bp.route("/auth/login", methods=["POST"])
@limiter.limit("10 per minute")
def login():
    """Sign in with email & password for Patient or Admin portal."""
    data = request.get_json(silent=True) or {}
    email = normalize_email(data.get("email", ""))
    password = data.get("password") or ""
    portal_role = (data.get("role") or "").strip().lower()

    if portal_role and portal_role not in VALID_ROLES:
        return jsonify({"error": "Invalid role specified."}), 422
    if not is_valid_email(email) or not password:
        return jsonify({"error": "Email and password are required."}), 422

    user = User.query.filter_by(email=email).first()
    if not user:
        return jsonify({"error": "Invalid email or password."}), 401

    if portal_role and user.role != portal_role:
        return jsonify({
            "error": (
                f"This email is registered under the {user.role.capitalize()} Portal. "
                f"Please switch to {user.role.capitalize()} Login."
            )
        }), 403

    if not user.is_active:
        return jsonify({"error": "This account has been deactivated by an administrator."}), 403

    if user.auth_provider == "google" and not user.password_hash:
        return jsonify({
            "error": "This account uses Google Sign-In. Click 'Continue with Google' or use Forgot Password to set a password."
        }), 400

    if not user.check_password(password):
        return jsonify({"error": "Invalid email or password."}), 401

    user.last_login_at = utcnow_naive()
    db.session.commit()

    token = create_access_token(user)
    return jsonify({
        "message": "Signed in successfully.",
        "token": token,
        "user": user.to_dict(),
    }), 200


@auth_bp.route("/auth/google", methods=["POST"])
@limiter.limit("15 per minute")
def google_login():
    """
    Verify a Firebase Google ID token for the Patient Portal:
      - Existing patient account -> signs in immediately.
      - New Google user -> stores pending registration & sends 6-digit Email OTP;
        account is created only after /api/auth/google/verify-otp succeeds.
    """
    data = request.get_json(silent=True) or {}
    id_token_str = data.get("id_token") or ""

    try:
        profile = verify_firebase_id_token(id_token_str)
    except RuntimeError as exc:
        return jsonify({"error": str(exc)}), 503
    except Exception as exc:
        return jsonify({"error": f"Google authentication failed: {exc}"}), 401

    user = User.query.filter(
        (User.firebase_uid == profile["uid"]) | (User.email == profile["email"])
    ).first()

    if user and user.role != "patient":
        return jsonify({
            "error": "Google Sign-In is only enabled for Patients. Admin accounts must use Admin email/password login."
        }), 403

    if user and not user.is_active:
        return jsonify({"error": "This account has been deactivated by an administrator."}), 403

    if user:
        if not user.firebase_uid:
            user.firebase_uid = profile["uid"]
        if profile["picture"] and not user.avatar_url:
            user.avatar_url = profile["picture"]
        user.is_verified = True
        user.last_login_at = utcnow_naive()
        db.session.commit()

        token = create_access_token(user)
        return jsonify({
            "requires_otp": False,
            "message": "Signed in with Google successfully.",
            "token": token,
            "user": user.to_dict(),
        }), 200

    # New user via Google -> require Email OTP verification before creating the account
    email = profile["email"]
    OtpCode.query.filter_by(
        email=email, role="patient", purpose="google_register", is_used=False
    ).update({"is_used": True})

    otp_code = _generate_otp()
    expiry_minutes = int(current_app.config.get("OTP_EXPIRY_MINUTES", 10))
    record = OtpCode(
        email=email,
        delivery_email=email,
        role="patient",
        purpose="google_register",
        pending_name=profile["name"],
        pending_firebase_uid=profile["uid"],
        pending_avatar_url=profile["picture"],
        expires_at=utcnow_naive() + timedelta(minutes=expiry_minutes),
    )
    record.set_otp(otp_code)
    db.session.add(record)

    try:
        delivery = send_otp_email(
            to_email=email,
            otp_code=otp_code,
            purpose="register",
            role="patient",
            applicant_name=profile["name"],
            applicant_email=email,
        )
        db.session.commit()
    except RuntimeError as exc:
        db.session.rollback()
        return jsonify({"error": str(exc)}), 502

    masked = mask_email(email)
    resp = {
        "requires_otp": True,
        "message": f"Verification OTP sent to {masked}. Verify to complete your Google registration.",
        "email": email,
        "role": "patient",
        "delivery_email_masked": masked,
        "expires_in_minutes": expiry_minutes,
        "delivery_mode": delivery["delivery_mode"],
    }
    if delivery["delivery_mode"] == "dev_fallback":
        resp["dev_otp"] = otp_code

    return jsonify(resp), 202


@auth_bp.route("/auth/google/verify-otp", methods=["POST"])
@limiter.limit("15 per minute")
def verify_google_otp():
    """Verify the 6-digit Email OTP for a new Google Patient registration and create the account."""
    data = request.get_json(silent=True) or {}
    email = normalize_email(data.get("email", ""))
    otp = str(data.get("otp") or "").strip()

    if not is_valid_email(email):
        return jsonify({"error": "Valid email is required."}), 422
    if not otp or len(otp) != 6 or not otp.isdigit():
        return jsonify({"error": "Please enter the 6-digit OTP code."}), 422

    record = (
        OtpCode.query.filter_by(email=email, role="patient", purpose="google_register", is_used=False)
        .order_by(OtpCode.created_at.desc(), OtpCode.id.desc())
        .first()
    )
    if not record:
        return jsonify({"error": "No pending Google registration found. Please sign in with Google again."}), 400
    if record.is_expired():
        record.is_used = True
        db.session.commit()
        return jsonify({"error": "OTP has expired. Please request a new code."}), 400
    if record.attempts >= MAX_OTP_ATTEMPTS:
        record.is_used = True
        db.session.commit()
        return jsonify({"error": "Too many incorrect attempts. Please request a new code."}), 429

    if not record.check_otp(otp):
        record.attempts += 1
        db.session.commit()
        remaining = max(0, MAX_OTP_ATTEMPTS - record.attempts)
        return jsonify({"error": f"Invalid OTP code. {remaining} attempt(s) remaining."}), 400

    existing = User.query.filter(
        (User.email == email) | (User.firebase_uid == record.pending_firebase_uid)
    ).first()
    if existing:
        record.is_used = True
        db.session.commit()
        return jsonify({"error": "An account with this email already exists."}), 409

    user = User(
        name=record.pending_name or email.split("@")[0],
        email=email,
        role="patient",
        auth_provider="google",
        firebase_uid=record.pending_firebase_uid,
        avatar_url=record.pending_avatar_url,
        is_verified=True,
        is_active=True,
        last_login_at=utcnow_naive(),
    )
    record.is_used = True
    db.session.add(user)
    db.session.commit()

    token = create_access_token(user)
    return jsonify({
        "message": "Google account verified and created successfully.",
        "token": token,
        "user": user.to_dict(),
    }), 201


@auth_bp.route("/auth/google/resend-otp", methods=["POST"])
@limiter.limit("10 per minute")
def resend_google_otp():
    """Resend a fresh 6-digit OTP for a pending Google Patient registration."""
    data = request.get_json(silent=True) or {}
    email = normalize_email(data.get("email", ""))

    if not is_valid_email(email):
        return jsonify({"error": "Valid email is required."}), 422

    if User.query.filter_by(email=email).first():
        return jsonify({"error": "Account already exists. Please sign in with Google."}), 409

    prev = (
        OtpCode.query.filter_by(email=email, role="patient", purpose="google_register")
        .order_by(OtpCode.created_at.desc(), OtpCode.id.desc())
        .first()
    )
    if not prev or not prev.pending_firebase_uid:
        return jsonify({"error": "No pending Google registration found. Please click Continue with Google again."}), 400

    OtpCode.query.filter_by(
        email=email, role="patient", purpose="google_register", is_used=False
    ).update({"is_used": True})

    otp_code = _generate_otp()
    expiry_minutes = int(current_app.config.get("OTP_EXPIRY_MINUTES", 10))
    record = OtpCode(
        email=email,
        delivery_email=email,
        role="patient",
        purpose="google_register",
        pending_name=prev.pending_name,
        pending_firebase_uid=prev.pending_firebase_uid,
        pending_avatar_url=prev.pending_avatar_url,
        expires_at=utcnow_naive() + timedelta(minutes=expiry_minutes),
    )
    record.set_otp(otp_code)
    db.session.add(record)

    try:
        delivery = send_otp_email(
            to_email=email,
            otp_code=otp_code,
            purpose="register",
            role="patient",
            applicant_name=prev.pending_name or "",
            applicant_email=email,
        )
        db.session.commit()
    except RuntimeError as exc:
        db.session.rollback()
        return jsonify({"error": str(exc)}), 502

    masked = mask_email(email)
    resp = {
        "requires_otp": True,
        "message": f"New verification OTP sent to {masked}.",
        "email": email,
        "role": "patient",
        "delivery_email_masked": masked,
        "expires_in_minutes": expiry_minutes,
        "delivery_mode": delivery["delivery_mode"],
    }
    if delivery["delivery_mode"] == "dev_fallback":
        resp["dev_otp"] = otp_code

    return jsonify(resp), 200


@auth_bp.route("/auth/forgot-password/request-otp", methods=["POST"])
@limiter.limit("10 per minute")
def forgot_password_request_otp():
    """Send a 6-digit password reset OTP to the registered Patient or Admin email."""
    data = request.get_json(silent=True) or {}
    email = normalize_email(data.get("email", ""))
    role = (data.get("role") or "patient").strip().lower()

    if role not in VALID_ROLES:
        return jsonify({"error": "Invalid role."}), 422
    if not is_valid_email(email):
        return jsonify({"error": "Please enter a valid email address."}), 422

    user = User.query.filter_by(email=email).first()
    if not user:
        return jsonify({"error": f"No {role} account found with this email address."}), 404
    if user.role != role:
        return jsonify({
            "error": (
                f"This email belongs to a {user.role.capitalize()} account. "
                f"Please use the {user.role.capitalize()} Forgot Password tab."
            )
        }), 403
    if not user.is_active:
        return jsonify({"error": "This account has been deactivated."}), 403

    OtpCode.query.filter_by(
        email=email, role=role, purpose="reset_password", is_used=False
    ).update({"is_used": True})

    otp_code = _generate_otp()
    expiry_minutes = int(current_app.config.get("OTP_EXPIRY_MINUTES", 10))
    record = OtpCode(
        email=email,
        delivery_email=email,
        role=role,
        purpose="reset_password",
        expires_at=utcnow_naive() + timedelta(minutes=expiry_minutes),
    )
    record.set_otp(otp_code)
    db.session.add(record)

    try:
        delivery = send_otp_email(
            to_email=email,
            otp_code=otp_code,
            purpose="reset_password",
            role=role,
            applicant_name=user.name,
            applicant_email=email,
        )
        db.session.commit()
    except RuntimeError as exc:
        db.session.rollback()
        return jsonify({"error": str(exc)}), 502

    masked = mask_email(email)
    resp = {
        "message": f"Password reset OTP sent to {masked}.",
        "email": email,
        "role": role,
        "delivery_email_masked": masked,
        "expires_in_minutes": expiry_minutes,
        "delivery_mode": delivery["delivery_mode"],
    }
    if delivery["delivery_mode"] == "dev_fallback":
        resp["dev_otp"] = otp_code

    return jsonify(resp), 200


@auth_bp.route("/auth/forgot-password/reset", methods=["POST"])
@limiter.limit("10 per minute")
def forgot_password_reset():
    """Verify password reset OTP and update the user's password."""
    data = request.get_json(silent=True) or {}
    email = normalize_email(data.get("email", ""))
    otp = str(data.get("otp") or "").strip()
    new_password = data.get("new_password") or ""
    role = (data.get("role") or "patient").strip().lower()

    if role not in VALID_ROLES:
        return jsonify({"error": "Invalid role."}), 422
    if not is_valid_email(email):
        return jsonify({"error": "Valid email is required."}), 422
    if not otp or len(otp) != 6 or not otp.isdigit():
        return jsonify({"error": "Please enter the 6-digit OTP code."}), 422

    pw_err = validate_password(new_password)
    if pw_err:
        return jsonify({"error": pw_err}), 422

    record = (
        OtpCode.query.filter_by(email=email, role=role, purpose="reset_password", is_used=False)
        .order_by(OtpCode.created_at.desc(), OtpCode.id.desc())
        .first()
    )
    if not record:
        return jsonify({"error": "No active password reset request found. Request a new OTP."}), 400
    if record.is_expired():
        record.is_used = True
        db.session.commit()
        return jsonify({"error": "OTP has expired. Please request a new one."}), 400
    if record.attempts >= MAX_OTP_ATTEMPTS:
        record.is_used = True
        db.session.commit()
        return jsonify({"error": "Too many incorrect attempts. Please request a new OTP."}), 429

    if not record.check_otp(otp):
        record.attempts += 1
        db.session.commit()
        remaining = max(0, MAX_OTP_ATTEMPTS - record.attempts)
        return jsonify({"error": f"Invalid OTP code. {remaining} attempt(s) remaining."}), 400

    user = User.query.filter_by(email=email, role=role).first()
    if not user:
        return jsonify({"error": "Account not found."}), 404

    user.set_password(new_password)
    user.is_verified = True
    record.is_used = True
    db.session.commit()

    return jsonify({
        "message": "Password reset successfully. You can now sign in with your new password."
    }), 200


@auth_bp.route("/auth/delete-account/request-otp", methods=["POST"])
@token_required
@limiter.limit("5 per minute")
def request_delete_account_otp():
    """Send a 6-digit Email OTP to confirm permanent deletion of a Patient account."""
    user = g.current_user
    if user.role != "patient":
        return jsonify({
            "error": "Only Patient accounts can be self-deleted here."
        }), 403

    OtpCode.query.filter_by(
        email=user.email, role="patient", purpose="delete_account", is_used=False
    ).update({"is_used": True})

    otp_code = _generate_otp()
    expiry_minutes = int(current_app.config.get("OTP_EXPIRY_MINUTES", 10))
    record = OtpCode(
        email=user.email,
        delivery_email=user.email,
        role="patient",
        purpose="delete_account",
        expires_at=utcnow_naive() + timedelta(minutes=expiry_minutes),
    )
    record.set_otp(otp_code)
    db.session.add(record)

    try:
        delivery = send_otp_email(
            to_email=user.email,
            otp_code=otp_code,
            purpose="delete_account",
            role="patient",
            applicant_name=user.name,
            applicant_email=user.email,
        )
        db.session.commit()
    except RuntimeError as exc:
        db.session.rollback()
        return jsonify({"error": str(exc)}), 502

    masked = mask_email(user.email)
    resp = {
        "message": f"Account deletion OTP sent to {masked}. Enter the code to permanently delete your account.",
        "email": user.email,
        "delivery_email_masked": masked,
        "expires_in_minutes": expiry_minutes,
        "delivery_mode": delivery["delivery_mode"],
    }
    if delivery["delivery_mode"] == "dev_fallback":
        resp["dev_otp"] = otp_code

    return jsonify(resp), 200


@auth_bp.route("/auth/delete-account/confirm", methods=["POST"])
@token_required
@limiter.limit("5 per minute")
def confirm_delete_account():
    """Verify the 6-digit OTP and permanently delete the Patient account + data from DB."""
    user = g.current_user
    if user.role != "patient":
        return jsonify({
            "error": "Only Patient accounts can be self-deleted here."
        }), 403

    data = request.get_json(silent=True) or {}
    otp = str(data.get("otp") or "").strip()
    if not otp or len(otp) != 6 or not otp.isdigit():
        return jsonify({"error": "Please enter the 6-digit OTP code."}), 422

    record = (
        OtpCode.query.filter_by(
            email=user.email, role="patient", purpose="delete_account", is_used=False
        )
        .order_by(OtpCode.created_at.desc(), OtpCode.id.desc())
        .first()
    )
    if not record:
        return jsonify({"error": "No active deletion request found. Request a new OTP."}), 400
    if record.is_expired():
        record.is_used = True
        db.session.commit()
        return jsonify({"error": "OTP has expired. Please request a new one."}), 400
    if record.attempts >= MAX_OTP_ATTEMPTS:
        record.is_used = True
        db.session.commit()
        return jsonify({"error": "Too many incorrect attempts. Please request a new OTP."}), 429

    if not record.check_otp(otp):
        record.attempts += 1
        db.session.commit()
        remaining = max(0, MAX_OTP_ATTEMPTS - record.attempts)
        return jsonify({"error": f"Invalid OTP code. {remaining} attempt(s) remaining."}), 400

    # Permanently delete user's prediction history, OTP codes, and account from DB
    PredictionHistory.query.filter_by(user_id=user.id).delete()
    OtpCode.query.filter_by(email=user.email).delete()
    db.session.delete(user)
    db.session.commit()

    return jsonify({
        "message": "Your account and associated records have been permanently deleted."
    }), 200
