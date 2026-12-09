"""
tests/test_auth.py
End-to-end tests for Patient & Admin registration OTP flows, Login,
Forgot Password, Firebase Google Sign-In, and role-based data isolation.
"""

import json
import os
import sys
from unittest.mock import patch
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import create_app, db
from models.db_models import OtpCode, PredictionHistory, User


@pytest.fixture()
def app_client():
    app = create_app({
        "TESTING": True,
        "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
        "RATELIMIT_ENABLED": False,
        "ADMIN_APPROVAL_EMAIL": "ankitmina2512@gmail.com",
        "FIREBASE_PROJECT_ID": "lostandfound-dae5b",
        "OTP_DEV_FALLBACK": True,
    })
    with app.app_context():
        db.create_all()
        with app.test_client() as client:
            yield app, client


def test_patient_register_otp_creates_account_only_after_verify(app_client):
    app, client = app_client

    # 1. Request OTP
    res = client.post(
        "/api/auth/register/request-otp",
        json={
            "name": "Riya Patient",
            "email": "riya@example.com",
            "password": "password123",
            "role": "patient",
        },
    )
    assert res.status_code == 200
    data = res.get_json()
    assert data["role"] == "patient"
    otp = data["dev_otp"]
    assert len(otp) == 6

    # Account must NOT exist yet before verification
    with app.app_context():
        assert User.query.filter_by(email="riya@example.com").first() is None
        otp_row = OtpCode.query.filter_by(email="riya@example.com", purpose="register").first()
        assert otp_row is not None
        assert otp_row.delivery_email == "riya@example.com"

    # 2. Wrong OTP should fail and still not create account
    bad = client.post(
        "/api/auth/register/verify-otp",
        json={"email": "riya@example.com", "otp": "000000", "role": "patient"},
    )
    assert bad.status_code == 400
    with app.app_context():
        assert User.query.filter_by(email="riya@example.com").first() is None

    # 3. Valid OTP creates patient account & issues token
    ok = client.post(
        "/api/auth/register/verify-otp",
        json={"email": "riya@example.com", "otp": otp, "role": "patient"},
    )
    assert ok.status_code == 201
    ok_data = ok.get_json()
    assert ok_data["user"]["role"] == "patient"
    assert ok_data["user"]["email"] == "riya@example.com"
    assert "token" in ok_data


def test_admin_register_sends_otp_to_approval_email_and_creates_only_after_verify(app_client):
    app, client = app_client

    captured = {}

    def fake_send(**kwargs):
        captured.update(kwargs)
        return {"sent": True, "delivery_mode": "smtp"}

    with patch("routes.auth_routes.send_otp_email", side_effect=fake_send):
        res = client.post(
            "/api/auth/register/request-otp",
            json={
                "name": "Dr. Admin",
                "email": "newadmin@clinic.org",
                "password": "adminpass123",
                "role": "admin",
            },
        )
    assert res.status_code == 200
    body = res.get_json()
    # When SMTP succeeds, dev_otp is not exposed
    assert "dev_otp" not in body
    assert captured["to_email"] == "ankitmina2512@gmail.com"
    assert captured["applicant_email"] == "newadmin@clinic.org"
    otp = captured["otp_code"]

    # Admin user must NOT exist yet
    with app.app_context():
        assert User.query.filter_by(email="newadmin@clinic.org").first() is None

    # Verify OTP -> creates Admin user
    verify = client.post(
        "/api/auth/register/verify-otp",
        json={"email": "newadmin@clinic.org", "otp": otp, "role": "admin"},
    )
    assert verify.status_code == 201
    v_data = verify.get_json()
    assert v_data["user"]["role"] == "admin"
    assert "token" in v_data


def test_role_portal_isolation_and_forgot_password(app_client):
    app, client = app_client

    with app.app_context():
        p = User(name="Pat", email="pat@demo.com", role="patient", is_verified=True)
        p.set_password("oldpass123")
        a = User(name="Adm", email="adm@demo.com", role="admin", is_verified=True)
        a.set_password("adminold123")
        db.session.add_all([p, a])
        db.session.commit()

    # Patient cannot sign in on Admin portal
    cross = client.post(
        "/api/auth/login",
        json={"email": "pat@demo.com", "password": "oldpass123", "role": "admin"},
    )
    assert cross.status_code == 403

    # Admin Forgot Password flow
    fp = client.post(
        "/api/auth/forgot-password/request-otp",
        json={"email": "adm@demo.com", "role": "admin"},
    )
    assert fp.status_code == 200
    reset_otp = fp.get_json()["dev_otp"]

    reset = client.post(
        "/api/auth/forgot-password/reset",
        json={
            "email": "adm@demo.com",
            "otp": reset_otp,
            "new_password": "adminnew456",
            "role": "admin",
        },
    )
    assert reset.status_code == 200

    # Old password fails, new password succeeds
    fail_login = client.post(
        "/api/auth/login",
        json={"email": "adm@demo.com", "password": "adminold123", "role": "admin"},
    )
    assert fail_login.status_code == 401

    ok_login = client.post(
        "/api/auth/login",
        json={"email": "adm@demo.com", "password": "adminnew456", "role": "admin"},
    )
    assert ok_login.status_code == 200
    assert ok_login.get_json()["user"]["role"] == "admin"


def test_firebase_google_login_patient_only(app_client):
    app, client = app_client

    fake_claims = {
        "iss": "https://securetoken.google.com/lostandfound-dae5b",
        "aud": "lostandfound-dae5b",
        "sub": "firebase-uid-123",
        "user_id": "firebase-uid-123",
        "email": "google.patient@gmail.com",
        "name": "Google Patient",
        "picture": "https://example.com/avatar.png",
        "email_verified": True,
    }

    # 1. New Google user triggers OTP flow and does NOT create account yet
    with patch("services.auth_service.google_id_token.verify_firebase_token", return_value=fake_claims):
        res = client.post("/api/auth/google", json={"id_token": "mock-firebase-jwt"})
    assert res.status_code == 202
    data = res.get_json()
    assert data["requires_otp"] is True
    assert "token" not in data
    otp = data["dev_otp"]
    with app.app_context():
        assert User.query.filter_by(email="google.patient@gmail.com").first() is None

    # 2. Resend OTP works for pending Google registration
    resend = client.post("/api/auth/google/resend-otp", json={"email": "google.patient@gmail.com"})
    assert resend.status_code == 200
    otp = resend.get_json()["dev_otp"]

    # 3. Wrong OTP fails
    bad = client.post(
        "/api/auth/google/verify-otp",
        json={"email": "google.patient@gmail.com", "otp": "000000"},
    )
    assert bad.status_code == 400

    # 4. Valid OTP creates Patient account and returns JWT
    verified = client.post(
        "/api/auth/google/verify-otp",
        json={"email": "google.patient@gmail.com", "otp": otp},
    )
    assert verified.status_code == 201
    v_data = verified.get_json()
    assert v_data["user"]["role"] == "patient"
    assert v_data["user"]["auth_provider"] == "google"
    assert "token" in v_data

    # 5. Subsequent Google login for existing verified user signs in directly
    with patch("services.auth_service.google_id_token.verify_firebase_token", return_value=fake_claims):
        again = client.post("/api/auth/google", json={"id_token": "mock-firebase-jwt"})
    assert again.status_code == 200
    again_data = again.get_json()
    assert again_data["requires_otp"] is False
    assert "token" in again_data

    # 6. Admin account cannot use Google login
    with app.app_context():
        adm = User(name="Admin Google Block", email="boss@clinic.org", role="admin", is_verified=True)
        adm.set_password("secret123")
        db.session.add(adm)
        db.session.commit()

    admin_claims = {**fake_claims, "email": "boss@clinic.org", "sub": "uid-boss", "user_id": "uid-boss"}
    with patch("services.auth_service.google_id_token.verify_firebase_token", return_value=admin_claims):
        blocked = client.post("/api/auth/google", json={"id_token": "mock-firebase-jwt"})
    assert blocked.status_code == 403


def test_history_ownership_and_admin_endpoints(app_client):
    app, client = app_client

    with app.app_context():
        p1 = User(name="P1", email="p1@demo.com", role="patient", is_verified=True)
        p1.set_password("secret123")
        p2 = User(name="P2", email="p2@demo.com", role="patient", is_verified=True)
        p2.set_password("secret123")
        adm = User(name="Adm", email="adm2@demo.com", role="admin", is_verified=True)
        adm.set_password("secret123")
        db.session.add_all([p1, p2, adm])
        db.session.commit()

        rec1 = PredictionHistory(
            user_id=p1.id, pregnancies=1, glucose=100, blood_pressure=70,
            skin_thickness=20, insulin=80, bmi=24.0, diabetes_pedigree=0.2,
            age=28, prediction=0, probability=12.0, risk_label="Low Risk",
            risk_category="low", shap_json=json.dumps({}),
        )
        rec2 = PredictionHistory(
            user_id=p2.id, pregnancies=4, glucose=180, blood_pressure=85,
            skin_thickness=30, insulin=150, bmi=35.0, diabetes_pedigree=0.8,
            age=49, prediction=1, probability=82.0, risk_label="High Risk",
            risk_category="high", shap_json=json.dumps({}),
        )
        db.session.add_all([rec1, rec2])
        db.session.commit()
        r1_id, r2_id = rec1.id, rec2.id

    p1_tok = client.post("/api/auth/login", json={"email": "p1@demo.com", "password": "secret123", "role": "patient"}).get_json()["token"]
    adm_tok = client.post("/api/auth/login", json={"email": "adm2@demo.com", "password": "secret123", "role": "admin"}).get_json()["token"]

    # Patient 1 sees only own record
    p1_hist = client.get("/api/history", headers={"Authorization": f"Bearer {p1_tok}"}).get_json()
    assert p1_hist["total"] == 1
    assert p1_hist["predictions"][0]["id"] == r1_id

    # Patient 1 cannot view Patient 2 record
    forbidden = client.get(f"/api/history/{r2_id}", headers={"Authorization": f"Bearer {p1_tok}"})
    assert forbidden.status_code == 403

    # Patient 1 cannot access Admin users list
    adm_denied = client.get("/api/admin/users", headers={"Authorization": f"Bearer {p1_tok}"})
    assert adm_denied.status_code == 403

    # Admin sees all records & users
    adm_hist = client.get("/api/history", headers={"Authorization": f"Bearer {adm_tok}"}).get_json()
    assert adm_hist["total"] == 2
    users_resp = client.get("/api/admin/users", headers={"Authorization": f"Bearer {adm_tok}"})
    assert users_resp.status_code == 200
    assert users_resp.get_json()["total"] == 3


def test_patient_delete_account_with_otp_removes_user_and_predictions(app_client):
    app, client = app_client

    with app.app_context():
        p = User(name="Delete Me", email="deleteme@demo.com", role="patient", is_verified=True)
        p.set_password("secret123")
        a = User(name="Keep Admin", email="keepadmin@demo.com", role="admin", is_verified=True)
        a.set_password("secret123")
        db.session.add_all([p, a])
        db.session.commit()

        rec = PredictionHistory(
            user_id=p.id, pregnancies=1, glucose=110, blood_pressure=70,
            skin_thickness=20, insulin=80, bmi=24.0, diabetes_pedigree=0.2,
            age=30, prediction=0, probability=15.0, risk_label="Low Risk",
            risk_category="low", shap_json="{}",
        )
        db.session.add(rec)
        db.session.commit()
        p_id, r_id = p.id, rec.id

    p_tok = client.post("/api/auth/login", json={"email": "deleteme@demo.com", "password": "secret123", "role": "patient"}).get_json()["token"]
    a_tok = client.post("/api/auth/login", json={"email": "keepadmin@demo.com", "password": "secret123", "role": "admin"}).get_json()["token"]

    # Admin cannot self-delete via patient deletion route
    adm_block = client.post("/api/auth/delete-account/request-otp", headers={"Authorization": f"Bearer {a_tok}"})
    assert adm_block.status_code == 403

    # 1. Patient requests deletion OTP
    req = client.post("/api/auth/delete-account/request-otp", headers={"Authorization": f"Bearer {p_tok}"})
    assert req.status_code == 200
    otp = req.get_json()["dev_otp"]

    # 2. Wrong OTP must NOT delete user or records
    bad = client.post(
        "/api/auth/delete-account/confirm",
        json={"otp": "000000"},
        headers={"Authorization": f"Bearer {p_tok}"},
    )
    assert bad.status_code == 400
    with app.app_context():
        assert User.query.get(p_id) is not None
        assert PredictionHistory.query.get(r_id) is not None

    # 3. Valid OTP deletes user, predictions, and OTPs from DB
    ok = client.post(
        "/api/auth/delete-account/confirm",
        json={"otp": otp},
        headers={"Authorization": f"Bearer {p_tok}"},
    )
    assert ok.status_code == 200
    with app.app_context():
        assert User.query.get(p_id) is None
        assert PredictionHistory.query.get(r_id) is None
        assert OtpCode.query.filter_by(email="deleteme@demo.com").count() == 0

    # 4. Old token is now rejected
    me_after = client.get("/api/auth/me", headers={"Authorization": f"Bearer {p_tok}"})
    assert me_after.status_code == 401
