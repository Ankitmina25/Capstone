"""
routes/predict_routes.py
POST /api/predict       — accept health parameters, return risk prediction + SHAP + multi-model consensus.
POST /api/predict/batch — batch CSV / JSON screening for multiple patients.
"""

import csv
import io
import json
import sys
import os

from flask import Blueprint, current_app, g, request, jsonify

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from extensions import limiter
from ml.predict import (
    AVAILABLE_MODELS,
    PRIMARY_MODEL,
    predict,
    predict_batch,
    validate_input,
)
from services.auth_service import role_required, token_required

predict_bp = Blueprint("predict", __name__)

MAX_BATCH_ROWS = 500


@predict_bp.route("/predict", methods=["POST"])
@token_required
@limiter.limit("30 per minute")
def make_prediction():
    """
    Endpoint: POST /api/predict

    Accepts JSON body with 8 health parameters, plus optional:
      - "model": classifier name (default "XGBoost")
      - "save":  boolean (default true; set false for What-If simulations)
    """
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Request body must be valid JSON."}), 400

    model_name = data.get("model") or PRIMARY_MODEL
    if model_name not in AVAILABLE_MODELS:
        return jsonify({
            "error": f"Unsupported model '{model_name}'.",
            "available_models": AVAILABLE_MODELS,
        }), 422

    save_record = data.get("save", True)
    if not isinstance(save_record, bool):
        save_record = str(save_record).lower() != "false"

    errors = validate_input(data)
    if errors:
        return jsonify({"error": "Validation failed.", "details": errors}), 422

    try:
        result = predict(data, model_name=model_name, include_consensus=True)

        if save_record:
            from extensions import db
            from models.db_models import PredictionHistory

            skin_val = data.get("skinThickness")
            insulin_val = data.get("insulin")

            record = PredictionHistory(
                user_id            = g.current_user.id,
                pregnancies        = float(data.get("pregnancies", 0)),
                glucose            = float(data["glucose"]),
                blood_pressure     = float(data["bloodPressure"]),
                skin_thickness     = float(skin_val) if skin_val not in (None, "") else None,
                insulin            = float(insulin_val) if insulin_val not in (None, "") else None,
                bmi                = float(data["bmi"]),
                diabetes_pedigree  = float(data["diabetesPedigreeFunction"]),
                age                = float(data["age"]),
                prediction         = result["prediction"],
                probability        = result["probability"],
                risk_label         = result["risk_label"],
                risk_category      = result["risk_category"],
                shap_json          = json.dumps(result["shap_values"]),
            )
            db.session.add(record)
            db.session.commit()
            result["record_id"] = record.id

        result["saved"] = bool(save_record)
        return jsonify(result), 200

    except ValueError as e:
        return jsonify({"error": str(e)}), 422

    except RuntimeError as e:
        return jsonify({"error": str(e)}), 503

    except Exception as e:
        from extensions import db
        db.session.rollback()
        current_app.logger.exception("Prediction failed: %s", e)
        return jsonify({"error": "Prediction failed due to an internal error."}), 500


@predict_bp.route("/predict/batch", methods=["POST"])
@token_required
@role_required("admin")
@limiter.limit("15 per minute")
def batch_prediction():
    """
    Endpoint: POST /api/predict/batch

    Supports either:
      1. multipart/form-data with a CSV file field named 'file' (and optional 'model')
      2. application/json with {"rows": [...], "model": "XGBoost"}
    """
    rows = None
    model_name = PRIMARY_MODEL

    if "file" in request.files:
        uploaded = request.files["file"]
        if not uploaded or not uploaded.filename:
            return jsonify({"error": "No CSV file provided."}), 400
        model_name = request.form.get("model") or PRIMARY_MODEL
        try:
            content = uploaded.read().decode("utf-8-sig")
            reader = csv.DictReader(io.StringIO(content))
            if not reader.fieldnames:
                return jsonify({"error": "Uploaded CSV has no header row."}), 400
            rows = list(reader)
        except UnicodeDecodeError:
            return jsonify({"error": "CSV file must be UTF-8 encoded."}), 400
    else:
        payload = request.get_json(silent=True)
        if not payload or not isinstance(payload, dict) or not isinstance(payload.get("rows"), list):
            return jsonify({
                "error": "Provide a CSV file ('file') or JSON body with a 'rows' list."
            }), 400
        rows = payload["rows"]
        model_name = payload.get("model") or PRIMARY_MODEL

    if model_name not in AVAILABLE_MODELS:
        return jsonify({
            "error": f"Unsupported model '{model_name}'.",
            "available_models": AVAILABLE_MODELS,
        }), 422

    if not rows:
        return jsonify({"error": "No patient rows found to process."}), 400

    if len(rows) > MAX_BATCH_ROWS:
        return jsonify({
            "error": f"Batch limit exceeded: maximum {MAX_BATCH_ROWS} rows per upload."
        }), 422

    try:
        batch_result = predict_batch(rows, model_name=model_name)
        return jsonify(batch_result), 200
    except RuntimeError as e:
        return jsonify({"error": str(e)}), 503
    except Exception as e:
        current_app.logger.exception("Batch prediction failed: %s", e)
        return jsonify({"error": "Batch prediction failed due to an internal error."}), 500

