"""
ml/train_custom.py
Beginner-friendly, dataset-agnostic ML training CLI for diabetes prediction.

Usage:
    python ml/train_custom.py --data data/your_dataset.csv --target Outcome
    python ml/train_custom.py --data data/your_dataset.csv --target Outcome --overwrite
"""

import argparse
from datetime import datetime, timezone
import json
import os
import sys

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

DEFAULT_OUTPUT_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "saved_models",
    "custom_diabetes_pipeline.joblib",
)
DISCLAIMER = (
    "Educational project only. Not a medical diagnosis or substitute for "
    "professional medical advice."
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Train a Logistic Regression pipeline on a diabetes CSV dataset."
    )
    parser.add_argument(
        "--data",
        required=True,
        help="Path to the CSV dataset file.",
    )
    parser.add_argument(
        "--target",
        required=True,
        help="Exact name of the target column in the CSV.",
    )
    parser.add_argument(
        "--output",
        default=DEFAULT_OUTPUT_PATH,
        help=f"Output path for the saved pipeline (default: {DEFAULT_OUTPUT_PATH}).",
    )
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Overwrite the output model file if it already exists.",
    )
    parser.add_argument(
        "--test-size",
        type=float,
        default=0.2,
        help="Fraction of data to use for testing (default: 0.2).",
    )
    parser.add_argument(
        "--random-state",
        type=int,
        default=42,
        help="Random seed for reproducibility (default: 42).",
    )
    return parser.parse_args()


def metadata_path_for(model_path: str) -> str:
    stem, _ = os.path.splitext(model_path)
    return f"{stem}_metadata.json"


def inspect_dataset(df: pd.DataFrame, target_col: str) -> pd.DataFrame:
    """Print dataset diagnostics and clean duplicate/empty-target rows."""
    print("\n=== Dataset Inspection ===")
    print(f"Shape: {df.shape[0]} rows x {df.shape[1]} columns")
    print(f"Columns: {list(df.columns)}")

    if target_col not in df.columns:
        raise ValueError(
            f"Target column '{target_col}' not found in CSV. "
            f"Available columns: {list(df.columns)}"
        )

    missing = df.isnull().sum()
    missing_nonzero = missing[missing > 0]
    if len(missing_nonzero) > 0:
        print("Missing values per column:")
        print(missing_nonzero.to_string())
    else:
        print("Missing values: None")

    dup_count = int(df.duplicated().sum())
    print(f"Duplicate rows: {dup_count}")
    if dup_count > 0:
        df = df.drop_duplicates().reset_index(drop=True)
        print(f"Removed {dup_count} duplicate rows. Remaining rows: {len(df)}")

    target_missing = int(df[target_col].isnull().sum())
    if target_missing > 0:
        print(f"Dropping {target_missing} rows with missing target '{target_col}'.")
        df = df.dropna(subset=[target_col]).reset_index(drop=True)

    print(f"\nTarget '{target_col}' distribution:")
    print(df[target_col].value_counts(dropna=False).to_string())
    return df


def build_training_pipeline(
    numeric_features: list[str],
    categorical_features: list[str],
    random_state: int,
) -> Pipeline:
    """Create a scikit-learn Pipeline with ColumnTransformer + LogisticRegression."""
    transformers = []

    if numeric_features:
        numeric_pipe = Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ])
        transformers.append(("num", numeric_pipe, numeric_features))

    if categorical_features:
        categorical_pipe = Pipeline([
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("encoder", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
        ])
        transformers.append(("cat", categorical_pipe, categorical_features))

    preprocessor = ColumnTransformer(transformers=transformers)
    classifier = LogisticRegression(max_iter=1000, random_state=random_state)

    return Pipeline([
        ("preprocessor", preprocessor),
        ("classifier", classifier),
    ])


def compute_metrics(pipeline: Pipeline, X_test: pd.DataFrame, y_test: pd.Series) -> dict:
    """Compute classification metrics including confusion matrix and ROC-AUC."""
    y_pred = pipeline.predict(X_test)
    unique_classes = np.unique(y_test)
    average_mode = "binary" if len(unique_classes) == 2 else "weighted"

    metrics = {
        "accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
        "precision": round(
            float(precision_score(y_test, y_pred, average=average_mode, zero_division=0)),
            4,
        ),
        "recall": round(
            float(recall_score(y_test, y_pred, average=average_mode, zero_division=0)),
            4,
        ),
        "f1_score": round(
            float(f1_score(y_test, y_pred, average=average_mode, zero_division=0)),
            4,
        ),
        "confusion_matrix": confusion_matrix(y_test, y_pred).tolist(),
        "roc_auc": None,
    }

    if hasattr(pipeline, "predict_proba"):
        try:
            y_prob = pipeline.predict_proba(X_test)
            if len(unique_classes) == 2:
                metrics["roc_auc"] = round(float(roc_auc_score(y_test, y_prob[:, 1])), 4)
            else:
                metrics["roc_auc"] = round(
                    float(roc_auc_score(y_test, y_prob, multi_class="ovr")), 4
                )
        except ValueError:
            metrics["roc_auc"] = None

    return metrics


def train_and_save(
    data_path: str,
    target_col: str,
    output_path: str,
    overwrite: bool = False,
    test_size: float = 0.2,
    random_state: int = 42,
) -> dict:
    """Run full inspection, preprocessing, training, evaluation, and artifact saving."""
    if not os.path.exists(data_path):
        raise FileNotFoundError(f"Dataset file not found: '{data_path}'")

    meta_path = metadata_path_for(output_path)
    if (os.path.exists(output_path) or os.path.exists(meta_path)) and not overwrite:
        raise FileExistsError(
            f"Artifact already exists at '{output_path}'. "
            "Pass --overwrite to replace it or --output <new_path> to save elsewhere."
        )

    df = pd.read_csv(data_path)
    df = inspect_dataset(df, target_col)

    feature_cols = [col for col in df.columns if col != target_col]
    all_null_cols = [col for col in feature_cols if df[col].isnull().all()]
    if all_null_cols:
        print(f"Dropping completely empty feature columns: {all_null_cols}")
        feature_cols = [col for col in feature_cols if col not in all_null_cols]

    if not feature_cols:
        raise ValueError("No usable feature columns remain after inspection.")

    X = df[feature_cols]
    y = df[target_col]

    numeric_features = X.select_dtypes(include=[np.number]).columns.tolist()
    categorical_features = [c for c in feature_cols if c not in numeric_features]

    print(f"\nFeatures ({len(feature_cols)}): {feature_cols}")
    print(f"  Numeric features    : {numeric_features}")
    print(f"  Categorical features: {categorical_features}")

    class_counts = y.value_counts()
    can_stratify = len(class_counts) >= 2 and int(class_counts.min()) >= 2
    stratify_arg = y if can_stratify else None
    if not can_stratify:
        print("Warning: Skipping stratification because a class has fewer than 2 samples.")

    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=test_size,
        random_state=random_state,
        stratify=stratify_arg,
    )
    print(f"Train samples: {len(X_train)} | Test samples: {len(X_test)}")

    pipeline = build_training_pipeline(numeric_features, categorical_features, random_state)
    pipeline.fit(X_train, y_train)

    metrics = compute_metrics(pipeline, X_test, y_test)
    print("\n=== Evaluation Metrics ===")
    print(f"Accuracy         : {metrics['accuracy']}")
    print(f"Precision        : {metrics['precision']}")
    print(f"Recall           : {metrics['recall']}")
    print(f"F1-Score         : {metrics['f1_score']}")
    print(f"ROC-AUC          : {metrics['roc_auc']}")
    print(f"Confusion Matrix : {metrics['confusion_matrix']}")

    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    joblib.dump(pipeline, output_path)

    class_labels = [
        label.item() if hasattr(label, "item") else label
        for label in pipeline.named_steps["classifier"].classes_
    ]
    metadata = {
        "feature_names": feature_cols,
        "numeric_features": numeric_features,
        "categorical_features": categorical_features,
        "target_column": target_col,
        "class_labels": class_labels,
        "training_date": datetime.now(timezone.utc).isoformat(),
        "dataset_filename": os.path.basename(data_path),
        "evaluation_metrics": metrics,
        "model_path": os.path.abspath(output_path),
        "disclaimer": DISCLAIMER,
    }
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    print(f"\nSaved pipeline : {output_path}")
    print(f"Saved metadata : {meta_path}")
    print(f"Note: {DISCLAIMER}")
    return metadata


def main() -> int:
    args = parse_args()
    try:
        train_and_save(
            data_path=args.data,
            target_col=args.target,
            output_path=args.output,
            overwrite=args.overwrite,
            test_size=args.test_size,
            random_state=args.random_state,
        )
        return 0
    except (FileNotFoundError, FileExistsError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
