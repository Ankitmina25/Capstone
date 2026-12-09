"""
tests/test_admin_panel.py
Integration & authorization tests for the expanded Admin Control Center endpoints:
  - User search/status filtering, role updates, user deletion (with self-protection)
  - High-risk triage queue & 14-day screening trends
  - OTP audit logs (no secret hashes leaked) & system health
  - Admin CSV custom model training endpoint
"""

import io
import os
import sys
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import create_app, db
from models.db_models import OtpCode, PredictionHistory, User, utcnow_naive
from services.auth_service import create_access_token


@pytest.fixture()
def admin_ctx(tmp_path, monkeypatch):
    monkeypatch.setenv("CUSTOM_MODEL_PATH", str(tmp_path / "admin_custom.joblib"))
    app = create_app({
        "TESTING": True,
        "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
        "RATELIMIT_ENABLED": False,
    })
    with app.app_context():
        db.create_all()
        adm = User(name="Chief Admin", email="chief@admin.local", role="admin", is_verified=True)
        adm.set_password("AdminPass123!")
        pat = User(name="John Patient", email="john@patient.local", role="patient", is_verified=True)
        pat.set_password("PatientPass123!")
        db.session.add_all([adm, pat])
        db.session.commit()

        rec = PredictionHistory(
            user_id=pat.id, pregnancies=3, glucose=185, blood_pressure=82,
            skin_thickness=32, insulin=160, bmi=36.5, diabetes_pedigree=0.85,
            age=52, prediction=1, probability=88.4, risk_label="High Risk",
            risk_category="high", shap_json="{}",
        )
        otp = OtpCode(
            email="john@patient.local", delivery_email="john@patient.local",
            role="patient", purpose="register", is_used=True,
            expires_at=utcnow_naive(),
        )
        otp.set_otp("123456")
        db.session.add_all([rec, otp])
        db.session.commit()

        adm_headers = {"Authorization": f"Bearer {create_access_token(adm)}"}
        pat_headers = {"Authorization": f"Bearer {create_access_token(pat)}"}
        ids = {"adm_id": adm.id, "pat_id": pat.id, "rec_id": rec.id}

    with app.test_client() as client:
        yield app, client, adm_headers, pat_headers, ids


def test_patient_blocked_from_all_new_admin_endpoints(admin_ctx):
    _, client, _, pat_headers, ids = admin_ctx
    pat_id = ids["pat_id"]

    assert client.get("/api/admin/high-risk", headers=pat_headers).status_code == 403
    assert client.get("/api/admin/trends", headers=pat_headers).status_code == 403
    assert client.get("/api/admin/otp-logs", headers=pat_headers).status_code == 403
    assert client.get("/api/admin/system-health", headers=pat_headers).status_code == 403
    assert client.patch(f"/api/admin/users/{pat_id}/role", json={"role": "admin"}, headers=pat_headers).status_code == 403
    assert client.delete(f"/api/admin/users/{pat_id}", headers=pat_headers).status_code == 403
    assert client.post("/api/admin/models/train-custom", headers=pat_headers).status_code == 403


def test_admin_user_search_role_and_delete(admin_ctx):
    app, client, adm_headers, _, ids = admin_ctx
    adm_id, pat_id = ids["adm_id"], ids["pat_id"]

    # Search filter
    s = client.get("/api/admin/users?search=john&status=active", headers=adm_headers)
    assert s.status_code == 200
    assert s.get_json()["total"] == 1
    assert s.get_json()["users"][0]["email"] == "john@patient.local"

    # Cannot change own role or delete self
    assert client.patch(f"/api/admin/users/{adm_id}/role", json={"role": "patient"}, headers=adm_headers).status_code == 400
    assert client.delete(f"/api/admin/users/{adm_id}", headers=adm_headers).status_code == 400

    # Promote patient to admin then delete
    promo = client.patch(f"/api/admin/users/{pat_id}/role", json={"role": "admin"}, headers=adm_headers)
    assert promo.status_code == 200
    assert promo.get_json()["user"]["role"] == "admin"

    deleted = client.delete(f"/api/admin/users/{pat_id}", headers=adm_headers)
    assert deleted.status_code == 200
    with app.app_context():
        assert db.session.get(User, pat_id) is None
        assert PredictionHistory.query.filter_by(user_id=pat_id).count() == 0


def test_admin_triage_trends_otp_logs_and_health(admin_ctx):
    _, client, adm_headers, _, _ = admin_ctx

    hr = client.get("/api/admin/high-risk", headers=adm_headers)
    assert hr.status_code == 200
    assert hr.get_json()["total"] == 1
    assert hr.get_json()["records"][0]["probability"] == 88.4

    tr = client.get("/api/admin/trends?days=7", headers=adm_headers)
    assert tr.status_code == 200
    assert len(tr.get_json()["series"]) == 7
    assert sum(d["high"] for d in tr.get_json()["series"]) == 1

    logs = client.get("/api/admin/otp-logs", headers=adm_headers)
    assert logs.status_code == 200
    first_log = logs.get_json()["logs"][0]
    assert first_log["status"] == "used"
    assert "otp_hash" not in first_log

    health = client.get("/api/admin/system-health", headers=adm_headers)
    assert health.status_code == 200
    assert health.get_json()["database_connected"] is True


def test_admin_train_custom_model_from_csv(admin_ctx):
    _, client, adm_headers, _, _ = admin_ctx

    csv_text = (
        "Age,Glucose,BMI,Outcome\n"
        "22,90,22.5,0\n"
        "45,170,33.2,1\n"
        "29,105,24.1,0\n"
        "54,185,35.8,1\n"
        "33,112,26.0,0\n"
        "49,176,34.0,1\n"
        "25,95,23.1,0\n"
        "58,192,36.4,1\n"
        "31,108,25.2,0\n"
        "51,168,31.9,1\n"
    )
    resp = client.post(
        "/api/admin/models/train-custom",
        data={
            "file": (io.BytesIO(csv_text.encode("utf-8")), "custom_train.csv"),
            "target_column": "Outcome",
            "test_size": "0.2",
        },
        content_type="multipart/form-data",
        headers=adm_headers,
    )
    assert resp.status_code == 200
    meta = resp.get_json()["metadata"]
    assert meta["target_column"] == "Outcome"
    assert "accuracy" in meta["evaluation_metrics"]

    # Newly trained model is immediately active via /api/models/custom
    info = client.get("/api/models/custom")
    assert info.status_code == 200
