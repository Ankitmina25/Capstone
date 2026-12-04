"""
routes/history_routes.py
GET    /api/history        — paginated prediction history
GET    /api/history/stats  — aggregate analytics summary
GET    /api/history/export — CSV download of all prediction records
GET    /api/history/<id>   — single prediction record
DELETE /api/history/<id>   — delete a prediction record
"""

import csv
import io
import os
import sys

from flask import Blueprint, Response, jsonify, request
from sqlalchemy import func

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from models.db_models import PredictionHistory
from app import db

history_bp = Blueprint("history", __name__)


@history_bp.route("/history/stats", methods=["GET"])
def get_history_stats():
    """Return aggregate statistics across all saved predictions."""
    total = PredictionHistory.query.count()
    if total == 0:
        return jsonify({
            "total": 0,
            "distribution": {"low": 0, "moderate": 0, "high": 0},
            "avg_probability": 0.0,
            "avg_glucose": 0.0,
            "avg_bmi": 0.0,
            "avg_age": 0.0,
        }), 200

    agg = db.session.query(
        func.avg(PredictionHistory.probability),
        func.avg(PredictionHistory.glucose),
        func.avg(PredictionHistory.bmi),
        func.avg(PredictionHistory.age),
    ).one()

    tier_rows = (
        db.session.query(PredictionHistory.risk_category, func.count(PredictionHistory.id))
        .group_by(PredictionHistory.risk_category)
        .all()
    )
    distribution = {"low": 0, "moderate": 0, "high": 0}
    for tier, count in tier_rows:
        if tier in distribution:
            distribution[tier] = int(count)

    return jsonify({
        "total": total,
        "distribution": distribution,
        "avg_probability": round(float(agg[0] or 0), 2),
        "avg_glucose": round(float(agg[1] or 0), 1),
        "avg_bmi": round(float(agg[2] or 0), 1),
        "avg_age": round(float(agg[3] or 0), 1),
    }), 200


@history_bp.route("/history/export", methods=["GET"])
def export_history_csv():
    """Export all prediction history records as a downloadable CSV."""
    records = PredictionHistory.query.order_by(PredictionHistory.timestamp.desc()).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "ID", "Timestamp", "Pregnancies", "Glucose", "BloodPressure",
        "SkinThickness", "Insulin", "BMI", "DiabetesPedigreeFunction", "Age",
        "Prediction", "Probability (%)", "Risk Label", "Risk Category",
    ])
    for r in records:
        writer.writerow([
            r.id,
            r.timestamp.isoformat(),
            r.pregnancies,
            r.glucose,
            r.blood_pressure,
            r.skin_thickness if r.skin_thickness is not None else "",
            r.insulin if r.insulin is not None else "",
            r.bmi,
            r.diabetes_pedigree,
            r.age,
            r.prediction,
            r.probability,
            r.risk_label,
            r.risk_category,
        ])

    return Response(
        buf.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=diabetes_prediction_history.csv"},
    )


@history_bp.route("/history", methods=["GET"])
def get_history():
    """
    Endpoint: GET /api/history?page=1&limit=10

    Returns a paginated list of past prediction records, newest first.

    Response (200):
        {
            "predictions": [ { ...record... }, ... ],
            "total": 42,
            "page": 1,
            "pages": 5,
            "limit": 10
        }
    """
    page  = request.args.get("page",  1,  type=int)
    limit = request.args.get("limit", 10, type=int)
    limit = min(limit, 100)   # Hard cap — never return more than 100 at once

    pagination = (
        PredictionHistory.query
        .order_by(PredictionHistory.timestamp.desc())
        .paginate(page=page, per_page=limit, error_out=False)
    )

    return jsonify({
        "predictions": [p.to_dict() for p in pagination.items],
        "total":  pagination.total,
        "page":   page,
        "pages":  pagination.pages,
        "limit":  limit,
    }), 200


@history_bp.route("/history/<int:record_id>", methods=["GET"])
def get_single(record_id: int):
    """
    Endpoint: GET /api/history/<id>

    Returns a single prediction record by ID.
    """
    record = PredictionHistory.query.get_or_404(record_id)
    return jsonify(record.to_dict()), 200


@history_bp.route("/history/<int:record_id>", methods=["DELETE"])
def delete_prediction(record_id: int):
    """
    Endpoint: DELETE /api/history/<id>

    Deletes a prediction record from the database.
    """
    record = PredictionHistory.query.get_or_404(record_id)
    db.session.delete(record)
    db.session.commit()
    return jsonify({"message": f"Record {record_id} deleted successfully."}), 200


@history_bp.route("/history", methods=["DELETE"])
def clear_history():
    """
    Endpoint: DELETE /api/history

    Deletes ALL prediction history. Use with caution.
    """
    count = PredictionHistory.query.delete()
    db.session.commit()
    return jsonify({"message": f"Deleted {count} records."}), 200

