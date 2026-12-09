"""
tests/test_security.py
Cybersecurity verification tests covering:
  1. Input validation (empty, null, boolean, non-number, NaN, Infinity, out-of-range)
  2. bcrypt password hashing & JWT enforcement
  3. IDOR protection (GET & DELETE 403 for other users' records)
  4. Rate limiting (429), 1 MB size limit (413), strict CORS, security headers, safe errors
  5. Strong SECRET_KEY enforcement
"""

import json
import os
import sys
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import create_app, db
from config import _resolve_secret_key
from ml.predict import validate_input
from models.db_models import PredictionHistory, User
from services.auth_service import create_access_token

BASE_PAYLOAD = {
    "pregnancies": 2,
    "glucose": 120,
    "bloodPressure": 72,
    "skinThickness": 20,
    "insulin": 80,
    "bmi": 26.5,
    "diabetesPedigreeFunction": 0.45,
    "age": 35,
}


@pytest.fixture()
def sec_app():
    app = create_app({
        "TESTING": True,
        "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
        "RATELIMIT_ENABLED": True,
    })
    with app.app_context():
        db.create_all()
        u1 = User(name="Alice", email="alice@sec.local", role="patient", is_verified=True)
        u1.set_password("StrongPass123!")
        u2 = User(name="Bob", email="bob@sec.local", role="patient", is_verified=True)
        u2.set_password("StrongPass456!")
        db.session.add_all([u1, u2])
        db.session.commit()

        rec_bob = PredictionHistory(
            user_id=u2.id, pregnancies=1, glucose=150, blood_pressure=80,
            skin_thickness=25, insulin=100, bmi=30.0, diabetes_pedigree=0.5,
            age=42, prediction=1, probability=72.0, risk_label="High Risk",
            risk_category="high", shap_json="{}",
        )
        db.session.add(rec_bob)
        db.session.commit()

        tok1 = create_access_token(u1)
        bob_rec_id = rec_bob.id
        u1_hash = u1.password_hash

    with app.test_client() as client:
        yield app, client, {"Authorization": f"Bearer {tok1}"}, bob_rec_id, u1_hash


def test_input_validation_blocks_nan_infinity_null_bool_empty_and_range(sec_app):
    _, client, headers, _, _ = sec_app

    # Unit-level NaN & Infinity checks (Python float('nan') / float('inf'))
    assert validate_input({**BASE_PAYLOAD, "glucose": float("nan")})
    assert validate_input({**BASE_PAYLOAD, "glucose": float("inf")})
    assert validate_input({**BASE_PAYLOAD, "glucose": float("-inf")})
    assert validate_input({**BASE_PAYLOAD, "glucose": True})
    assert validate_input({**BASE_PAYLOAD, "skinThickness": ""})
    assert validate_input({**BASE_PAYLOAD, "insulin": None})

    # HTTP-level checks on /api/predict
    bad_cases = [
        {**BASE_PAYLOAD, "glucose": "NaN"},
        {**BASE_PAYLOAD, "glucose": "Infinity"},
        {**BASE_PAYLOAD, "bmi": "-Infinity"},
        {**BASE_PAYLOAD, "glucose": None},
        {**BASE_PAYLOAD, "glucose": ""},
        {**BASE_PAYLOAD, "age": True},
        {**BASE_PAYLOAD, "glucose": "abc"},
        {**BASE_PAYLOAD, "glucose": 9999},
        {**BASE_PAYLOAD, "skinThickness": None},
    ]
    for payload in bad_cases:
        resp = client.post(
            "/api/predict",
            data=json.dumps(payload),
            content_type="application/json",
            headers=headers,
        )
        assert resp.status_code == 422, f"Expected 422 for payload={payload}, got {resp.status_code}"


def test_bcrypt_password_storage_and_idor_get_delete_blocked(sec_app):
    _, client, alice_headers, bob_rec_id, alice_hash = sec_app

    # Password stored with bcrypt ($2b$)
    assert alice_hash.startswith("$2b$")

    # IDOR: Alice cannot GET or DELETE Bob's prediction
    get_resp = client.get(f"/api/history/{bob_rec_id}", headers=alice_headers)
    assert get_resp.status_code == 403

    del_resp = client.delete(f"/api/history/{bob_rec_id}", headers=alice_headers)
    assert del_resp.status_code == 403


def test_security_headers_cors_and_1mb_limit(sec_app):
    _, client, headers, _, _ = sec_app

    # Security headers & no-store on auth routes
    resp = client.get("/api/auth/config", headers={"Origin": "http://localhost:3000"})
    assert resp.status_code == 200
    assert resp.headers.get("X-Content-Type-Options") == "nosniff"
    assert resp.headers.get("X-Frame-Options") == "DENY"
    assert resp.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"
    assert "default-src 'self'" in (resp.headers.get("Content-Security-Policy") or "")
    assert "no-store" in (resp.headers.get("Cache-Control") or "")
    assert resp.headers.get("Access-Control-Allow-Origin") == "http://localhost:3000"

    # Strict CORS rejects untrusted origins
    evil = client.get("/api/auth/config", headers={"Origin": "https://evil.example.com"})
    assert evil.headers.get("Access-Control-Allow-Origin") is None

    # 1 MB size limit blocks oversized payloads with 413
    oversized = json.dumps({"data": "x" * (1024 * 1024 + 100)})
    too_big = client.post(
        "/api/predict",
        data=oversized,
        content_type="application/json",
        headers=headers,
    )
    assert too_big.status_code == 413
    assert "1 MB" in too_big.get_json()["error"]


def test_rate_limiting_enforced_on_login(sec_app):
    _, client, _, _, _ = sec_app

    statuses = []
    for _ in range(12):
        r = client.post(
            "/api/auth/login",
            json={"email": "alice@sec.local", "password": "wrong-password", "role": "patient"},
        )
        statuses.append(r.status_code)

    assert 429 in statuses


def test_weak_secret_rejected_in_production(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", "dev-secret-key-change-in-production")
    with pytest.raises(RuntimeError):
        _resolve_secret_key(require_strong=True)

    monkeypatch.setenv("SECRET_KEY", "a" * 64)
    assert _resolve_secret_key(require_strong=True) == "a" * 64
