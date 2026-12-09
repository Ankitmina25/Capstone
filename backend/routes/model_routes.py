"""
routes/model_routes.py
GET /api/models                    — return evaluation metrics for all trained models.
GET /api/models/feature-importance — return global feature importances from tree models.
"""

import json
import os
import sys

from flask import Blueprint, current_app, jsonify

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from ml.predict import get_global_feature_importance, resolve_model_dir

model_bp = Blueprint("models", __name__)

MODEL_DIR = resolve_model_dir()


@model_bp.route("/models", methods=["GET"])
def get_model_metrics():
    """
    Endpoint: GET /api/models

    Returns the evaluation metrics for all 5 trained ML models.
    Data comes from metrics_report.json generated during training.
    """
    metrics_path = os.path.join(MODEL_DIR, "metrics_report.json")

    if not os.path.exists(metrics_path):
        return jsonify({
            "error": "No model metrics found. Please run: python ml/train.py"
        }), 404

    with open(metrics_path) as f:
        metrics = json.load(f)

    return jsonify(metrics), 200


@model_bp.route("/models/feature-importance", methods=["GET"])
def feature_importance():
    """Return normalized global feature importances (%) for XGBoost and RandomForest."""
    try:
        data = get_global_feature_importance()
        return jsonify(data), 200
    except RuntimeError as e:
        return jsonify({"error": str(e)}), 404
    except Exception as e:
        current_app.logger.exception("Failed to compute feature importance: %s", e)
        return jsonify({"error": "Failed to compute feature importance."}), 500

