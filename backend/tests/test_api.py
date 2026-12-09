"""
tests/test_api.py
Integration tests for Flask API endpoints (authenticated as Patient & Admin).
"""

import io
import json
import os
import sys
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import create_app, db
from models.db_models import User
from services.auth_service import create_access_token

VALID_PAYLOAD = {
    "pregnancies":              2,
    "glucose":                  148,
    "bloodPressure":            72,
    "skinThickness":            35,
    "insulin":                  0,
    "bmi":                      33.6,
    "diabetesPedigreeFunction": 0.627,
    "age":                      50,
}


@pytest.fixture(scope="module")
def app_ctx():
    """Create a test Flask app using an in-memory SQLite database."""
    app = create_app({
        "TESTING": True,
        "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
        "RATELIMIT_ENABLED": False,
    })
    with app.app_context():
        db.create_all()
        patient = User(name="Test Patient", email="patient@test.local", role="patient", is_verified=True)
        patient.set_password("secret123")
        admin = User(name="Test Admin", email="admin@test.local", role="admin", is_verified=True)
        admin.set_password("secret123")
        db.session.add_all([patient, admin])
        db.session.commit()

        patient_token = create_access_token(patient)
        admin_token = create_access_token(admin)

    return app, {"Authorization": f"Bearer {patient_token}"}, {"Authorization": f"Bearer {admin_token}"}


@pytest.fixture(scope="module")
def client(app_ctx):
    app, _, _ = app_ctx
    with app.test_client() as c:
        yield c


@pytest.fixture(scope="module")
def patient_headers(app_ctx):
    return app_ctx[1]


@pytest.fixture(scope="module")
def admin_headers(app_ctx):
    return app_ctx[2]


def _saved_models_ready() -> bool:
    backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return os.path.exists(os.path.join(backend_dir, "saved_models", "XGBoost_model.pkl"))


def test_health_check(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["status"] == "ok"


def test_unauthenticated_predict_rejected(client):
    resp = client.post("/api/predict", data=json.dumps(VALID_PAYLOAD), content_type="application/json")
    assert resp.status_code == 401


def test_predict_valid(client, patient_headers):
    if not _saved_models_ready():
        pytest.skip("Models not trained — run python ml/train.py first.")

    resp = client.post(
        "/api/predict",
        data=json.dumps(VALID_PAYLOAD),
        content_type="application/json",
        headers=patient_headers,
    )
    assert resp.status_code == 200
    data = resp.get_json()
    assert 0 <= data["probability"] <= 100
    assert data["prediction"] in (0, 1)
    assert len(data["shap_values"]) == 8
    assert len(data["model_consensus"]) == 5
    assert data["saved"] is True
    assert "record_id" in data


def test_predict_simulate_does_not_save_and_supports_model_switch(client, patient_headers):
    if not _saved_models_ready():
        pytest.skip("Models not trained — run python ml/train.py first.")

    before_total = client.get("/api/history/stats", headers=patient_headers).get_json()["total"]
    resp = client.post(
        "/api/predict",
        data=json.dumps({**VALID_PAYLOAD, "model": "RandomForest", "save": False}),
        content_type="application/json",
        headers=patient_headers,
    )
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["model_used"] == "RandomForest"
    assert data["saved"] is False
    assert "record_id" not in data

    after_total = client.get("/api/history/stats", headers=patient_headers).get_json()["total"]
    assert after_total == before_total


def test_predict_unsupported_model(client, patient_headers):
    resp = client.post(
        "/api/predict",
        data=json.dumps({**VALID_PAYLOAD, "model": "UnknownModel"}),
        content_type="application/json",
        headers=patient_headers,
    )
    assert resp.status_code == 422


def test_batch_csv_requires_admin_and_works_for_admin(client, patient_headers, admin_headers):
    if not _saved_models_ready():
        pytest.skip("Models not trained — run python ml/train.py first.")

    csv_content = (
        "Pregnancies,Glucose,BloodPressure,SkinThickness,Insulin,BMI,DiabetesPedigreeFunction,Age\n"
        "2,148,72,35,0,33.6,0.627,50\n"
        "1,89,66,23,94,28.1,0.167,21\n"
        "1,999,66,23,94,28.1,0.167,21\n"
    )
    # Patient denied
    denied = client.post(
        "/api/predict/batch",
        data={"file": (io.BytesIO(csv_content.encode("utf-8")), "patients.csv"), "model": "XGBoost"},
        content_type="multipart/form-data",
        headers=patient_headers,
    )
    assert denied.status_code == 403

    # Admin allowed
    resp = client.post(
        "/api/predict/batch",
        data={"file": (io.BytesIO(csv_content.encode("utf-8")), "patients.csv"), "model": "XGBoost"},
        content_type="multipart/form-data",
        headers=admin_headers,
    )
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["total_rows"] == 3
    assert data["processed_count"] == 2
    assert data["error_count"] == 1


def test_history_stats_and_export(client, patient_headers):
    stats_resp = client.get("/api/history/stats", headers=patient_headers)
    assert stats_resp.status_code == 200
    stats = stats_resp.get_json()
    assert "total" in stats
    assert "distribution" in stats

    export_resp = client.get("/api/history/export", headers=patient_headers)
    assert export_resp.status_code == 200
    assert "text/csv" in export_resp.content_type
    assert "Glucose,BloodPressure" in export_resp.get_data(as_text=True)


def test_global_feature_importance(client):
    if not _saved_models_ready():
        pytest.skip("Models not trained — run python ml/train.py first.")

    resp = client.get("/api/models/feature-importance")
    assert resp.status_code == 200
    data = resp.get_json()
    assert len(data["features"]) == 8


def test_predict_missing_required_field(client, patient_headers):
    payload = {"glucose": 148, "bmi": 33.6}
    resp = client.post(
        "/api/predict",
        data=json.dumps(payload),
        content_type="application/json",
        headers=patient_headers,
    )
    assert resp.status_code == 422


def test_predict_out_of_range(client, patient_headers):
    payload = {**VALID_PAYLOAD, "glucose": 999}
    resp = client.post(
        "/api/predict",
        data=json.dumps(payload),
        content_type="application/json",
        headers=patient_headers,
    )
    assert resp.status_code == 422


def test_predict_non_numeric(client, patient_headers):
    payload = {**VALID_PAYLOAD, "glucose": "not-a-number"}
    resp = client.post(
        "/api/predict",
        data=json.dumps(payload),
        content_type="application/json",
        headers=patient_headers,
    )
    assert resp.status_code == 422


def test_predict_empty_body(client, patient_headers):
    resp = client.post("/api/predict", data="", content_type="application/json", headers=patient_headers)
    assert resp.status_code == 400


def test_history_pagination(client, patient_headers):
    resp = client.get("/api/history?page=1&limit=5", headers=patient_headers)
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["limit"] == 5
    assert isinstance(data["predictions"], list)


def test_models_endpoint(client):
    resp = client.get("/api/models")
    assert resp.status_code in (200, 404)
