"""
ml/custom_predict_service.py
Service layer for loading and running predictions with the custom trained pipeline.
Caches the loaded pipeline and metadata in memory so they are not reloaded per request.
"""

import json
import math
import os
import joblib
import pandas as pd

DEFAULT_MODEL_PATH = os.getenv(
    "CUSTOM_MODEL_PATH",
    os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "saved_models",
        "custom_diabetes_pipeline.joblib",
    ),
)

DISCLAIMER = (
    "Educational project only. This prediction is not a medical diagnosis or a "
    "substitute for professional medical advice."
)

_model_cache: dict[str, tuple] = {}


def _metadata_path(model_path: str) -> str:
    stem, _ = os.path.splitext(model_path)
    return f"{stem}_metadata.json"


def clear_custom_model_cache() -> None:
    """Clear the in-memory model cache (useful for testing)."""
    _model_cache.clear()


def load_custom_model(model_path: str = DEFAULT_MODEL_PATH) -> tuple:
    """Load and cache the trained scikit-learn pipeline and its metadata."""
    resolved = os.path.abspath(model_path)
    if resolved in _model_cache:
        return _model_cache[resolved]

    meta_path = _metadata_path(resolved)
    if not os.path.exists(resolved) or not os.path.exists(meta_path):
        raise FileNotFoundError(
            f"Custom trained model not found at '{resolved}'. "
            "Please train the model first using: "
            "python ml/train_custom.py --data <csv_path> --target <target_col>"
        )

    pipeline = joblib.load(resolved)
    with open(meta_path, encoding="utf-8") as f:
        metadata = json.load(f)

    _model_cache[resolved] = (pipeline, metadata)
    return pipeline, metadata


def get_custom_model_metadata(model_path: str = DEFAULT_MODEL_PATH) -> dict:
    """Return metadata for the custom trained model."""
    _, metadata = load_custom_model(model_path)
    return metadata


def validate_and_order_features(input_data: dict, metadata: dict) -> pd.DataFrame:
    """Validate input values and arrange them in the exact trained feature order."""
    if not isinstance(input_data, dict):
        raise ValueError("Input payload must be a JSON object mapping feature names to values.")

    feature_names = metadata["feature_names"]
    numeric_features = set(metadata.get("numeric_features", []))

    missing = [feat for feat in feature_names if feat not in input_data or input_data[feat] in (None, "")]
    if missing:
        raise ValueError(f"Missing required feature(s): {missing}")

    extra = [key for key in input_data if key not in feature_names]
    if extra:
        raise ValueError(
            f"Unexpected feature(s): {extra}. Expected features: {feature_names}"
        )

    ordered_row = {}
    for feat in feature_names:
        val = input_data[feat]
        if feat in numeric_features:
            if isinstance(val, bool):
                raise ValueError(f"Feature '{feat}' must be a valid number.")
            try:
                num = float(val)
            except (TypeError, ValueError) as exc:
                raise ValueError(f"Feature '{feat}' must be a valid number.") from exc
            if not math.isfinite(num):
                raise ValueError(f"Feature '{feat}' must be a finite number.")
            ordered_row[feat] = num
        else:
            ordered_row[feat] = str(val)

    return pd.DataFrame([ordered_row], columns=feature_names)


def predict_with_custom_model(
    input_data: dict,
    model_path: str = DEFAULT_MODEL_PATH,
) -> dict:
    """Run inference using the cached custom pipeline and return prediction + probabilities."""
    pipeline, metadata = load_custom_model(model_path)
    df = validate_and_order_features(input_data, metadata)

    raw_pred = pipeline.predict(df)[0]
    prediction = raw_pred.item() if hasattr(raw_pred, "item") else raw_pred

    class_labels = metadata.get("class_labels", [])
    probabilities = {}
    positive_probability = None

    if hasattr(pipeline, "predict_proba"):
        probs = pipeline.predict_proba(df)[0]
        probabilities = {
            str(label): round(float(prob) * 100, 2)
            for label, prob in zip(class_labels, probs)
        }
        if len(probs) == 2:
            positive_probability = round(float(probs[1]) * 100, 2)
        else:
            positive_probability = round(float(max(probs)) * 100, 2)

    return {
        "prediction": prediction,
        "probability": positive_probability,
        "probabilities": probabilities,
        "target_column": metadata.get("target_column"),
        "feature_names": metadata.get("feature_names"),
        "disclaimer": DISCLAIMER,
    }
