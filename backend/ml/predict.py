"""
ml/predict.py
Inference engine — loads trained models and runs predictions with SHAP explanations.

This module is the single source of truth for all ML inference.
Flask routes call predict() and get back a fully structured response.
"""

import os
import sys
import json
import math
import joblib
import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from ml.preprocess import FEATURES

# ── Configuration ──────────────────────────────────────────────────────────────
_BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))


def resolve_model_dir() -> str:
    """Resolve MODEL_DIR relative to backend/ when a relative path is configured."""
    raw_dir = os.getenv("MODEL_DIR", os.path.join(_BACKEND_DIR, "saved_models"))
    if os.path.isabs(raw_dir):
        return raw_dir
    return os.path.abspath(os.path.join(_BACKEND_DIR, raw_dir))


MODEL_DIR        = resolve_model_dir()
PRIMARY_MODEL    = "XGBoost"   # Best ROC-AUC — used for the main prediction card
AVAILABLE_MODELS = ["XGBoost", "RandomForest", "LogisticRegression", "SVM", "KNN"]

# Input validation ranges (clinically reasonable bounds)
VALIDATION_RULES = {
    "pregnancies":              {"min": 0,   "max": 20,  "required": True},
    "glucose":                  {"min": 50,  "max": 300, "required": True},
    "bloodPressure":            {"min": 30,  "max": 180, "required": True},
    "skinThickness":            {"min": 0,   "max": 100, "required": False},
    "insulin":                  {"min": 0,   "max": 900, "required": False},
    "bmi":                      {"min": 10,  "max": 80,  "required": True},
    "diabetesPedigreeFunction": {"min": 0.0, "max": 3.0, "required": True},
    "age":                      {"min": 1,   "max": 120, "required": True},
}

# Cached artifacts (loaded once per model/dir, reused after)
_cache: dict = {}


def _cache_key(suffix: str) -> str:
    return f"{os.path.abspath(MODEL_DIR)}::{suffix}"


def _load_preprocessor():
    """Load and cache the fitted preprocessing pipeline."""
    key = _cache_key("preprocessor")
    if key not in _cache:
        try:
            _cache[key] = joblib.load(os.path.join(MODEL_DIR, "preprocessor.pkl"))
        except FileNotFoundError as e:
            raise RuntimeError(
                f"Model files not found. Please run: python ml/train.py\nDetails: {e}"
            )
    return _cache[key]


def _load_model(model_name: str):
    """Load and cache a specific trained classifier."""
    if model_name not in AVAILABLE_MODELS:
        raise ValueError(f"Unsupported model '{model_name}'. Choose from: {', '.join(AVAILABLE_MODELS)}")
    key = _cache_key(f"model::{model_name}")
    if key not in _cache:
        try:
            _cache[key] = joblib.load(os.path.join(MODEL_DIR, f"{model_name}_model.pkl"))
        except FileNotFoundError as e:
            raise RuntimeError(
                f"Model '{model_name}' not found. Please run: python ml/train.py\nDetails: {e}"
            )
    return _cache[key]


def _load_explainer(model_name: str):
    """Load and cache the SHAP explainer for a specific classifier."""
    key = _cache_key(f"explainer::{model_name}")
    if key not in _cache:
        try:
            _cache[key] = joblib.load(os.path.join(MODEL_DIR, f"{model_name}_explainer.pkl"))
        except FileNotFoundError as e:
            raise RuntimeError(
                f"Explainer for '{model_name}' not found. Please run: python ml/train.py\nDetails: {e}"
            )
    return _cache[key]


def _load_artifacts(model_name: str = PRIMARY_MODEL) -> tuple:
    """
    Load and cache model, explainer, and preprocessor from disk.
    Uses a module-level cache so the files are only read once per server start.
    """
    return _load_model(model_name), _load_explainer(model_name), _load_preprocessor()


def validate_input(data: dict, allow_blank_optional: bool = False) -> list[str]:
    """
    Validate that input fields are present, finite numeric values, and within clinical bounds.
    Explicitly blocks empty/null values, booleans, non-numbers, NaN, Infinity, and out-of-range inputs.

    Args:
        data: Raw JSON/CSV dict from the API request.
        allow_blank_optional: Allow blank optional fields (SkinThickness/Insulin) in CSV batch rows.

    Returns:
        List of error strings. Empty list = valid input.
    """
    if not isinstance(data, dict) or not data:
        return ["Input payload must be a non-empty JSON object."]

    errors = []
    for field, rules in VALIDATION_RULES.items():
        is_missing = field not in data
        value = data.get(field)
        is_blank = value is None or (isinstance(value, str) and value.strip() == "")

        if rules["required"]:
            if is_missing or is_blank:
                errors.append(f"'{field}' is required and cannot be empty or null.")
                continue
        else:
            if is_missing or (allow_blank_optional and is_blank):
                continue
            if is_blank:
                errors.append(f"'{field}' cannot be empty or null when provided.")
                continue

        if isinstance(value, bool):
            errors.append(f"'{field}' must be a numeric value.")
            continue

        try:
            val = float(value)
        except (TypeError, ValueError):
            errors.append(f"'{field}' must be a numeric value.")
            continue

        if not math.isfinite(val):
            errors.append(f"'{field}' must be a finite number (NaN and Infinity are not allowed).")
            continue

        if val < rules["min"] or val > rules["max"]:
            errors.append(
                f"'{field}' must be between {rules['min']} and {rules['max']}."
            )

    return errors


def _get_risk_info(probability: float) -> dict:
    """
    Map a raw probability (0.0–1.0) to a human-readable risk category.

    Thresholds:
        < 35%  → Low Risk
        35–65% → Moderate Risk
        > 65%  → High Risk
    """
    if probability < 0.35:
        return {"label": "Low Risk",      "category": "low",      "color": "#16a34a"}
    elif probability < 0.65:
        return {"label": "Moderate Risk", "category": "moderate", "color": "#d97706"}
    else:
        return {"label": "High Risk",     "category": "high",     "color": "#dc2626"}


def _generate_recommendation(shap_dict: dict, category: str) -> str:
    """
    Generate a plain-language recommendation based on the top SHAP drivers.

    Args:
        shap_dict: Feature → SHAP value mapping.
        category:  'low', 'moderate', or 'high'.

    Returns:
        Recommendation string for display in the UI.
    """
    top_risk = [k for k, v in sorted(shap_dict.items(), key=lambda x: x[1], reverse=True) if v > 0][:3]
    factors  = ", ".join(top_risk) if top_risk else "your overall health profile"

    messages = {
        "high": (
            f"⚠️ High diabetes risk detected. Key contributing factors: {factors}. "
            "Please consult a healthcare professional as soon as possible for a formal evaluation and HbA1c test."
        ),
        "moderate": (
            f"⚠️ Moderate diabetes risk detected. Main factors: {factors}. "
            "Consider scheduling a check-up with your doctor, reviewing your diet and physical activity levels."
        ),
        "low": (
            "✅ Low diabetes risk. Keep maintaining a healthy lifestyle — balanced diet, "
            "regular exercise, and routine health check-ups are your best prevention strategy."
        ),
    }
    return messages.get(category, "Please consult a healthcare professional.")


def _extract_shap_values(explainer, input_scaled: np.ndarray) -> np.ndarray:
    """
    Extract SHAP values for the positive class (diabetes = 1).
    Handles list output, 2D array output, and 3D array output (n_samples, n_features, n_classes).
    """
    shap_vals = explainer.shap_values(input_scaled)

    if isinstance(shap_vals, list):
        # Binary classification returns [class_0_vals, class_1_vals]
        return shap_vals[1][0]
    arr = np.asarray(shap_vals)
    if arr.ndim == 3:
        return arr[0, :, 1]
    return arr[0]


def _optional_physiological_float(value) -> float:
    """Convert optional physiological input to float, mapping missing/0 to NaN for imputation."""
    if value is None or value == "":
        return np.nan
    num = float(value)
    return np.nan if num == 0 else num


def _build_input_dataframe(raw_input: dict) -> pd.DataFrame:
    """Map camelCase API keys to DataFrame columns in FEATURES order."""
    return pd.DataFrame([{
        "Pregnancies":              float(raw_input.get("pregnancies", 0)),
        "Glucose":                  float(raw_input["glucose"]),
        "BloodPressure":            float(raw_input["bloodPressure"]),
        "SkinThickness":            _optional_physiological_float(raw_input.get("skinThickness")),
        "Insulin":                  _optional_physiological_float(raw_input.get("insulin")),
        "BMI":                      float(raw_input["bmi"]),
        "DiabetesPedigreeFunction": float(raw_input["diabetesPedigreeFunction"]),
        "Age":                      float(raw_input["age"]),
    }], columns=FEATURES)


def normalize_input_keys(raw: dict) -> dict:
    """
    Normalize CSV/JSON row keys (e.g. 'Glucose', 'BloodPressure', 'BMI', 'glucose')
    into canonical camelCase API keys expected by validate_input() and predict().
    """
    alias_map = {
        "pregnancies": "pregnancies",
        "glucose": "glucose",
        "bloodpressure": "bloodPressure",
        "blood_pressure": "bloodPressure",
        "skinthickness": "skinThickness",
        "skin_thickness": "skinThickness",
        "insulin": "insulin",
        "bmi": "bmi",
        "diabetespedigreefunction": "diabetesPedigreeFunction",
        "diabetes_pedigree": "diabetesPedigreeFunction",
        "diabetes_pedigree_function": "diabetesPedigreeFunction",
        "age": "age",
    }
    normalized = {}
    for k, v in raw.items():
        if k is None:
            continue
        canonical = alias_map.get(str(k).strip().lower())
        if canonical:
            normalized[canonical] = v
    return normalized


def _compute_consensus(input_scaled: np.ndarray) -> tuple[list[dict], dict]:
    """Run fast probability inference across all trained models for consensus."""
    consensus = []
    for name in AVAILABLE_MODELS:
        try:
            clf = _load_model(name)
            prob_raw = float(clf.predict_proba(input_scaled)[0][1])
            risk_info = _get_risk_info(prob_raw)
            consensus.append({
                "model": name,
                "prediction": int(prob_raw >= 0.5),
                "probability": round(prob_raw * 100, 2),
                "risk_label": risk_info["label"],
                "risk_category": risk_info["category"],
                "risk_color": risk_info["color"],
            })
        except RuntimeError:
            # Skip any model whose .pkl hasn't been trained yet
            continue

    total = len(consensus)
    positive_votes = sum(1 for item in consensus if item["prediction"] == 1)
    avg_prob = round(sum(item["probability"] for item in consensus) / total, 2) if total else 0.0
    summary = {
        "positive_votes": positive_votes,
        "negative_votes": total - positive_votes,
        "total_models": total,
        "average_probability": avg_prob,
        "agreement_label": (
            f"{positive_votes}/{total} models predict elevated risk"
            if positive_votes > total / 2
            else f"{total - positive_votes}/{total} models predict low risk"
        ) if total else "No consensus available",
    }
    return consensus, summary


def predict(raw_input: dict, model_name: str = PRIMARY_MODEL, include_consensus: bool = True) -> dict:
    """
    Full inference pipeline for a single patient.

    Args:
        raw_input: Validated dict from the API (camelCase keys from frontend).
        model_name: Classifier to use for primary score & SHAP explanation.
        include_consensus: Whether to include probability consensus across all 5 models.

    Returns:
        Structured prediction dict ready to be JSON-serialized.
    """
    selected_model = model_name or PRIMARY_MODEL
    model, explainer, preprocessor = _load_artifacts(selected_model)

    input_df = _build_input_dataframe(raw_input)
    input_scaled = preprocessor.transform(input_df)

    # Predict with selected model
    probability_raw = float(model.predict_proba(input_scaled)[0][1])
    prediction      = int(probability_raw >= 0.5)
    risk_info       = _get_risk_info(probability_raw)
    probability_pct = round(probability_raw * 100, 2)

    # SHAP explanation
    shap_array = _extract_shap_values(explainer, input_scaled)
    shap_dict  = {
        feat: round(float(val), 4)
        for feat, val in zip(FEATURES, shap_array)
    }

    # Sort features by absolute SHAP value (most influential first)
    shap_sorted = dict(sorted(shap_dict.items(), key=lambda x: abs(x[1]), reverse=True))
    top_factors = [k for k, v in shap_sorted.items() if v > 0][:3]

    recommendation = _generate_recommendation(shap_sorted, risk_info["category"])

    response = {
        "prediction":     prediction,
        "probability":    probability_pct,
        "risk_label":     risk_info["label"],
        "risk_category":  risk_info["category"],
        "risk_color":     risk_info["color"],
        "shap_values":    shap_sorted,
        "top_factors":    top_factors,
        "recommendation": recommendation,
        "model_used":     selected_model,
    }

    if include_consensus:
        consensus, consensus_summary = _compute_consensus(input_scaled)
        response["model_consensus"] = consensus
        response["consensus_summary"] = consensus_summary

    return response


def predict_batch(rows: list[dict], model_name: str = PRIMARY_MODEL) -> dict:
    """
    Run validated batch predictions for multiple patient records (e.g. from CSV upload).
    Computes probability, risk tier, and top SHAP driver without saving to DB.
    """
    selected_model = model_name or PRIMARY_MODEL
    model, explainer, preprocessor = _load_artifacts(selected_model)

    results = []
    errors = []
    for idx, raw_row in enumerate(rows, start=1):
        normalized = normalize_input_keys(raw_row)
        row_errors = validate_input(normalized, allow_blank_optional=True)
        if row_errors:
            errors.append({"row": idx, "errors": row_errors})
            continue

        input_df = _build_input_dataframe(normalized)
        input_scaled = preprocessor.transform(input_df)
        prob_raw = float(model.predict_proba(input_scaled)[0][1])
        risk_info = _get_risk_info(prob_raw)

        shap_array = _extract_shap_values(explainer, input_scaled)
        shap_dict = {feat: round(float(val), 4) for feat, val in zip(FEATURES, shap_array)}
        shap_sorted = dict(sorted(shap_dict.items(), key=lambda x: abs(x[1]), reverse=True))
        top_drivers = [k for k, v in shap_sorted.items() if v > 0][:2]

        results.append({
            "row": idx,
            "inputs": {k: float(normalized[k]) for k in VALIDATION_RULES if k in normalized},
            "prediction": int(prob_raw >= 0.5),
            "probability": round(prob_raw * 100, 2),
            "risk_label": risk_info["label"],
            "risk_category": risk_info["category"],
            "top_drivers": top_drivers,
        })

    total_valid = len(results)
    distribution = {
        "low": sum(1 for r in results if r["risk_category"] == "low"),
        "moderate": sum(1 for r in results if r["risk_category"] == "moderate"),
        "high": sum(1 for r in results if r["risk_category"] == "high"),
    }
    avg_prob = round(sum(r["probability"] for r in results) / total_valid, 2) if total_valid else 0.0

    return {
        "model_used": selected_model,
        "total_rows": len(rows),
        "processed_count": total_valid,
        "error_count": len(errors),
        "errors": errors[:20],
        "summary": {
            "average_probability": avg_prob,
            "distribution": distribution,
        },
        "results": results,
    }


def get_global_feature_importance() -> dict:
    """
    Extract normalized global feature importances (%) from tree-based models
    (XGBoost and RandomForest) for the Model Benchmarks dashboard.
    """
    importance_rows = []
    xgb_imp = None
    rf_imp = None

    try:
        xgb = _load_model("XGBoost")
        raw = np.asarray(xgb.feature_importances_, dtype=float)
        xgb_imp = (raw / raw.sum() * 100) if raw.sum() > 0 else raw
    except RuntimeError:
        pass

    try:
        rf = _load_model("RandomForest")
        raw = np.asarray(rf.feature_importances_, dtype=float)
        rf_imp = (raw / raw.sum() * 100) if raw.sum() > 0 else raw
    except RuntimeError:
        pass

    if xgb_imp is None and rf_imp is None:
        raise RuntimeError("Tree model files not found. Please run: python ml/train.py")

    for i, feat in enumerate(FEATURES):
        xgb_val = round(float(xgb_imp[i]), 2) if xgb_imp is not None else 0.0
        rf_val = round(float(rf_imp[i]), 2) if rf_imp is not None else 0.0
        importance_rows.append({
            "feature": feat,
            "XGBoost": xgb_val,
            "RandomForest": rf_val,
            "mean": round((xgb_val + rf_val) / (2 if xgb_imp is not None and rf_imp is not None else 1), 2),
        })

    importance_rows.sort(key=lambda r: r["mean"], reverse=True)
    return {"features": importance_rows}

