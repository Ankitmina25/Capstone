"""
tests/test_api.py
Integration tests for all Flask API endpoints.
"""

import pytest
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import create_app, db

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
def client():
    """Create a test Flask client using an in-memory SQLite database."""
    app = create_app({
        "TESTING": True,
        "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
    })

    with app.test_client() as client:
        with app.app_context():
            db.create_all()
        yield client


# ── Health Endpoint ────────────────────────────────────────────────────────────

def test_health_check(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["status"] == "ok"


# ── Predict Endpoint ───────────────────────────────────────────────────────────

def _saved_models_ready() -> bool:
    backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return os.path.exists(os.path.join(backend_dir, "saved_models", "XGBoost_model.pkl"))


def test_predict_valid(client):
    """Valid input should return 200 with a complete prediction + consensus response."""
    if not _saved_models_ready():
        pytest.skip("Models not trained — run python ml/train.py first.")

    resp = client.post(
        "/api/predict",
        data=json.dumps(VALID_PAYLOAD),
        content_type="application/json",
    )
    assert resp.status_code == 200
    data = resp.get_json()

    # Required fields in response
    assert "prediction"    in data
    assert "probability"   in data
    assert "risk_label"    in data
    assert "risk_category" in data
    assert "shap_values"   in data
    assert "top_factors"   in data
    assert "recommendation" in data
    assert "model_consensus" in data
    assert "consensus_summary" in data
    assert data["saved"] is True
    assert "record_id" in data

    # Probability must be 0–100
    assert 0 <= data["probability"] <= 100

    # Prediction must be binary
    assert data["prediction"] in (0, 1)

    # SHAP values must cover all 8 features
    assert len(data["shap_values"]) == 8
    assert len(data["model_consensus"]) == 5


def test_predict_simulate_does_not_save_and_supports_model_switch(client):
    """What-If mode (save=false) and alternate model selection should not persist records."""
    if not _saved_models_ready():
        pytest.skip("Models not trained — run python ml/train.py first.")

    before_total = client.get("/api/history/stats").get_json()["total"]
    resp = client.post(
        "/api/predict",
        data=json.dumps({**VALID_PAYLOAD, "model": "RandomForest", "save": False}),
        content_type="application/json",
    )
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["model_used"] == "RandomForest"
    assert data["saved"] is False
    assert "record_id" not in data

    after_total = client.get("/api/history/stats").get_json()["total"]
    assert after_total == before_total


def test_predict_unsupported_model(client):
    """Unsupported model name should return 422."""
    resp = client.post(
        "/api/predict",
        data=json.dumps({**VALID_PAYLOAD, "model": "UnknownModel"}),
        content_type="application/json",
    )
    assert resp.status_code == 422


def test_batch_csv_upload(client):
    """Batch CSV endpoint should process valid rows and flag invalid rows."""
    if not _saved_models_ready():
        pytest.skip("Models not trained — run python ml/train.py first.")

    import io
    csv_content = (
        "Pregnancies,Glucose,BloodPressure,SkinThickness,Insulin,BMI,DiabetesPedigreeFunction,Age\n"
        "2,148,72,35,0,33.6,0.627,50\n"
        "1,89,66,23,94,28.1,0.167,21\n"
        "1,999,66,23,94,28.1,0.167,21\n"
    )
    resp = client.post(
        "/api/predict/batch",
        data={"file": (io.BytesIO(csv_content.encode("utf-8")), "patients.csv"), "model": "XGBoost"},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["total_rows"] == 3
    assert data["processed_count"] == 2
    assert data["error_count"] == 1
    assert len(data["results"]) == 2
    assert "distribution" in data["summary"]


def test_history_stats_and_export(client):
    """History stats and CSV export endpoints should reflect saved records."""
    stats_resp = client.get("/api/history/stats")
    assert stats_resp.status_code == 200
    stats = stats_resp.get_json()
    assert "total" in stats
    assert "distribution" in stats

    export_resp = client.get("/api/history/export")
    assert export_resp.status_code == 200
    assert "text/csv" in export_resp.content_type
    assert "Glucose,BloodPressure" in export_resp.get_data(as_text=True)


def test_global_feature_importance(client):
    """Global feature importance endpoint should return ranked features."""
    if not _saved_models_ready():
        pytest.skip("Models not trained — run python ml/train.py first.")

    resp = client.get("/api/models/feature-importance")
    assert resp.status_code == 200
    data = resp.get_json()
    assert len(data["features"]) == 8
    assert "XGBoost" in data["features"][0]
    assert "RandomForest" in data["features"][0]


def test_predict_missing_required_field(client):
    """Missing a required field should return 422 Unprocessable Entity."""
    payload = {"glucose": 148, "bmi": 33.6}   # many required fields missing
    resp = client.post(
        "/api/predict",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert resp.status_code == 422
    data = resp.get_json()
    assert "error" in data
    assert "details" in data


def test_predict_out_of_range(client):
    """Out-of-range glucose value should return 422."""
    payload = {**VALID_PAYLOAD, "glucose": 999}
    resp = client.post(
        "/api/predict",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert resp.status_code == 422


def test_predict_non_numeric(client):
    """Non-numeric value should return 422."""
    payload = {**VALID_PAYLOAD, "glucose": "not-a-number"}
    resp = client.post(
        "/api/predict",
        data=json.dumps(payload),
        content_type="application/json",
    )
    assert resp.status_code == 422


def test_predict_empty_body(client):
    """Empty body should return 400."""
    resp = client.post("/api/predict", data="", content_type="application/json")
    assert resp.status_code == 400


# ── History Endpoint ───────────────────────────────────────────────────────────

def test_history_empty(client):
    """History should return an empty list on a fresh database."""
    resp = client.get("/api/history")
    assert resp.status_code == 200
    data = resp.get_json()
    assert "predictions" in data
    assert isinstance(data["predictions"], list)


def test_history_pagination(client):
    """Pagination parameters should be respected."""
    resp = client.get("/api/history?page=1&limit=5")
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["limit"] == 5


# ── Model Metrics Endpoint ─────────────────────────────────────────────────────

def test_models_endpoint_no_file(client):
    """Should return 404 if metrics_report.json hasn't been generated yet."""
    resp = client.get("/api/models")
    # Either 200 (if trained) or 404 (if not trained)
    assert resp.status_code in (200, 404)

