"""
tests/test_custom_training.py
Unit and integration tests for ml/train_custom.py, ml/custom_predict_service.py,
and /api/predict/custom + /api/models/custom endpoints.
"""

import json
import os
import sys

import pandas as pd
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import create_app
from ml.custom_predict_service import (
    clear_custom_model_cache,
    predict_with_custom_model,
)
from ml.train_custom import metadata_path_for, train_and_save


@pytest.fixture
def sample_csv(tmp_path):
    """Create a small temporary CSV dataset solely for automated testing."""
    df = pd.DataFrame({
        "Age": [22, 45, 31, 52, 28, 60, 38, 49, 25, 55, 42, 33],
        "Glucose": [90, 165, 110, 180, 95, 190, 130, 170, 88, 175, 140, 105],
        "Sex": ["F", "M", "F", "M", "F", "M", "F", "M", "F", "M", "F", "M"],
        "DiabetesLabel": [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 0],
    })
    csv_path = tmp_path / "test_diabetes.csv"
    df.to_csv(csv_path, index=False)
    return str(csv_path)


def test_train_custom_and_overwrite_protection(sample_csv, tmp_path):
    model_path = str(tmp_path / "custom_model.joblib")
    meta = train_and_save(
        data_path=sample_csv,
        target_col="DiabetesLabel",
        output_path=model_path,
    )

    assert os.path.exists(model_path)
    assert os.path.exists(metadata_path_for(model_path))
    assert meta["feature_names"] == ["Age", "Glucose", "Sex"]
    assert meta["target_column"] == "DiabetesLabel"
    assert "accuracy" in meta["evaluation_metrics"]
    assert "confusion_matrix" in meta["evaluation_metrics"]

    # Second call without overwrite=True must fail safely
    with pytest.raises(FileExistsError):
        train_and_save(
            data_path=sample_csv,
            target_col="DiabetesLabel",
            output_path=model_path,
            overwrite=False,
        )

    # With overwrite=True it should succeed
    train_and_save(
        data_path=sample_csv,
        target_col="DiabetesLabel",
        output_path=model_path,
        overwrite=True,
    )


def test_custom_predict_service_validation_and_caching(sample_csv, tmp_path):
    clear_custom_model_cache()
    model_path = str(tmp_path / "custom_model.joblib")
    train_and_save(
        data_path=sample_csv,
        target_col="DiabetesLabel",
        output_path=model_path,
    )

    result = predict_with_custom_model(
        {"Sex": "M", "Glucose": 175, "Age": 50},
        model_path=model_path,
    )
    assert result["prediction"] in (0, 1)
    assert 0 <= result["probability"] <= 100
    assert "educational" in result["disclaimer"].lower()

    # Missing feature error
    with pytest.raises(ValueError, match="Missing required feature"):
        predict_with_custom_model({"Age": 50, "Glucose": 175}, model_path=model_path)

    # Extra/mismatched feature error
    with pytest.raises(ValueError, match="Unexpected feature"):
        predict_with_custom_model(
            {"Age": 50, "Glucose": 175, "Sex": "M", "UnknownCol": 1},
            model_path=model_path,
        )

    # Missing model file error
    with pytest.raises(FileNotFoundError):
        predict_with_custom_model(
            {"Age": 50, "Glucose": 175, "Sex": "M"},
            model_path=str(tmp_path / "nonexistent.joblib"),
        )


def test_custom_flask_endpoints(sample_csv, tmp_path, monkeypatch):
    clear_custom_model_cache()
    model_path = str(tmp_path / "custom_model.joblib")
    train_and_save(
        data_path=sample_csv,
        target_col="DiabetesLabel",
        output_path=model_path,
    )
    monkeypatch.setenv("CUSTOM_MODEL_PATH", model_path)

    app = create_app({
        "TESTING": True,
        "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
    })

    with app.test_client() as client:
        info_resp = client.get("/api/models/custom")
        assert info_resp.status_code == 200
        info_data = info_resp.get_json()
        assert info_data["target_column"] == "DiabetesLabel"

        pred_resp = client.post(
            "/api/predict/custom",
            data=json.dumps({"Age": 52, "Glucose": 180, "Sex": "M"}),
            content_type="application/json",
        )
        assert pred_resp.status_code == 200
        pred_data = pred_resp.get_json()
        assert "prediction" in pred_data
        assert "probability" in pred_data
        assert "disclaimer" in pred_data

        bad_resp = client.post(
            "/api/predict/custom",
            data=json.dumps({"Age": "not-a-number", "Glucose": 180, "Sex": "M"}),
            content_type="application/json",
        )
        assert bad_resp.status_code == 422
