"""
services/auth_service.py
JWT issuance/verification, route auth decorators, and Firebase ID token verification.
"""

from datetime import datetime, timedelta, timezone
from functools import wraps
import re
import jwt
from flask import current_app, g, jsonify, request
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from models.db_models import User

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
VALID_ROLES = ("patient", "admin")


def normalize_email(email: str) -> str:
    return (email or "").strip().lower()


def is_valid_email(email: str) -> bool:
    return bool(email and len(email) <= 255 and EMAIL_REGEX.match(email))


def validate_password(password: str) -> str | None:
    if not password or not isinstance(password, str):
        return "Password is required."
    if len(password) < 6:
        return "Password must be at least 6 characters long."
    if len(password) > 128:
        return "Password must be at most 128 characters long."
    return None


def create_access_token(user: User) -> str:
    """Create a signed HS256 JWT for the authenticated user."""
    now = datetime.now(timezone.utc)
    hours = int(current_app.config.get("JWT_EXPIRY_HOURS", 24))
    payload = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "name": user.name,
        "iat": now,
        "exp": now + timedelta(hours=hours),
    }
    return jwt.encode(payload, current_app.config["SECRET_KEY"], algorithm="HS256")


def decode_access_token(token: str) -> dict:
    """Decode and validate an HS256 JWT."""
    return jwt.decode(token, current_app.config["SECRET_KEY"], algorithms=["HS256"])


def _extract_bearer_token() -> str | None:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header.split(" ", 1)[1].strip()
        if token:
            return token
    # Optional query token fallback for direct file downloads (e.g. CSV export)
    query_token = request.args.get("token", "").strip()
    return query_token or None


def authenticate_request() -> tuple[User | None, tuple | None]:
    """Resolve current user from JWT. Returns (user, error_response_tuple)."""
    token = _extract_bearer_token()
    if not token:
        return None, (jsonify({"error": "Authentication required. Please sign in."}), 401)

    try:
        payload = decode_access_token(token)
        user_id = int(payload["sub"])
    except jwt.ExpiredSignatureError:
        return None, (jsonify({"error": "Session expired. Please sign in again."}), 401)
    except (jwt.InvalidTokenError, KeyError, ValueError):
        return None, (jsonify({"error": "Invalid authentication token."}), 401)

    user = User.query.get(user_id)
    if not user:
        return None, (jsonify({"error": "User account not found."}), 401)
    if not user.is_active:
        return None, (jsonify({"error": "This account has been deactivated by an administrator."}), 403)

    return user, None


def token_required(fn):
    """Protect a Flask route with JWT bearer authentication."""
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user, err = authenticate_request()
        if err:
            return err
        g.current_user = user
        return fn(*args, **kwargs)

    return wrapper


def role_required(*allowed_roles: str):
    """Restrict a Flask route to specific user roles (requires @token_required or authenticates automatically)."""
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = getattr(g, "current_user", None)
            if user is None:
                user, err = authenticate_request()
                if err:
                    return err
                g.current_user = user
            if user.role not in allowed_roles:
                return jsonify({
                    "error": f"Access denied. Requires {', '.join(allowed_roles)} privileges."
                }), 403
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def verify_firebase_id_token(id_token_str: str) -> dict:
    """
    Verify a Firebase Auth ID token against Google's public keys and FIREBASE_PROJECT_ID.
    Returns normalized profile dict: {uid, email, name, picture, email_verified}.
    """
    project_id = (current_app.config.get("FIREBASE_PROJECT_ID") or "").strip()
    if not project_id:
        raise RuntimeError("FIREBASE_PROJECT_ID is not configured on the backend.")

    if not id_token_str or not isinstance(id_token_str, str):
        raise ValueError("Missing Firebase ID token.")

    req = google_requests.Request()
    claims = google_id_token.verify_firebase_token(id_token_str, req, audience=project_id)
    if not claims:
        raise ValueError("Invalid Firebase ID token.")

    expected_issuer = f"https://securetoken.google.com/{project_id}"
    if claims.get("iss") != expected_issuer:
        raise ValueError("Firebase token issuer mismatch.")

    email = normalize_email(claims.get("email", ""))
    uid = claims.get("user_id") or claims.get("sub")
    if not email or not uid:
        raise ValueError("Firebase token does not contain email or user ID.")

    return {
        "uid": uid,
        "email": email,
        "name": (claims.get("name") or email.split("@")[0]).strip(),
        "picture": claims.get("picture"),
        "email_verified": bool(claims.get("email_verified", False)),
    }
