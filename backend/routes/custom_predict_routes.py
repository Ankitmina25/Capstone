"""
routes/custom_predict_routes.py
Endpoints for predicting with the custom-trained diabetes pipeline.
"""

import os
import sys
from flask import Blueprint, current_app, jsonify, request

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from ml.custom_predict_service import (
    DEFAULT_MODEL_PATH,
    get_custom_model_metadata,
    predict_with_custom_model,
)

custom_predict_bp = Blueprint("custom_predict", __name__)


@custom_predict_bp.route("/predict/custom", methods=["POST"])
def predict_custom():
    """Run prediction using the custom-trained pipeline."""
    payload = request.get_json(silent=True)
    if not payload or not isinstance(payload, dict):
        return jsonify({"error": "Request body must be a valid JSON object."}), 400

    features = payload.get("features", payload)
    model_path = os.getenv("CUSTOM_MODEL_PATH", DEFAULT_MODEL_PATH)

    try:
        result = predict_with_custom_model(features, model_path=model_path)
        return jsonify(result), 200
    except FileNotFoundError as exc:
        return jsonify({"error": str(exc)}), 503
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 422
    except Exception as exc:
        current_app.logger.exception("Custom prediction failed: %s", exc)
        return jsonify({"error": "Custom prediction failed due to an internal error."}), 500


@custom_predict_bp.route("/models/custom", methods=["GET"])
def custom_model_info():
    """Return metadata and evaluation metrics for the custom-trained pipeline."""
    model_path = os.getenv("CUSTOM_MODEL_PATH", DEFAULT_MODEL_PATH)
    try:
        metadata = get_custom_model_metadata(model_path=model_path)
        return jsonify(metadata), 200
    except FileNotFoundError as exc:
        return jsonify({"error": str(exc)}), 404
