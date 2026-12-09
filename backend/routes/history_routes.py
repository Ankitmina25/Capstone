"""
routes/history_routes.py
Role-scoped prediction history endpoints:
  - Patients see and manage only their own predictions.
  - Admins see, filter, export, and manage all patient predictions.
"""

import csv
import io
import os
import sys

from flask import Blueprint, Response, g, jsonify, request
from sqlalchemy import func

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from extensions import db
from models.db_models import PredictionHistory
from services.auth_service import role_required, token_required

history_bp = Blueprint("history", __name__)


def _scoped_query():
    """Scope PredictionHistory queries to current user for patients, or all rows for admins."""
    query = PredictionHistory.query
    if g.current_user.role != "admin":
        return query.filter(PredictionHistory.user_id == g.current_user.id)
    user_id = request.args.get("user_id", type=int)
    if user_id:
        return query.filter(PredictionHistory.user_id == user_id)
    return query


@history_bp.route("/history/stats", methods=["GET"])
@token_required
def get_history_stats():
    """Return aggregate statistics across accessible predictions."""
    base_q = _scoped_query()
    total = base_q.count()
    if total == 0:
        return jsonify({
            "total": 0,
            "distribution": {"low": 0, "moderate": 0, "high": 0},
            "avg_probability": 0.0,
            "avg_glucose": 0.0,
            "avg_bmi": 0.0,
            "avg_age": 0.0,
        }), 200

    agg_q = db.session.query(
        func.avg(PredictionHistory.probability),
        func.avg(PredictionHistory.glucose),
        func.avg(PredictionHistory.bmi),
        func.avg(PredictionHistory.age),
    )
    tier_q = db.session.query(PredictionHistory.risk_category, func.count(PredictionHistory.id))

    if g.current_user.role != "admin":
        agg_q = agg_q.filter(PredictionHistory.user_id == g.current_user.id)
        tier_q = tier_q.filter(PredictionHistory.user_id == g.current_user.id)
    else:
        user_id = request.args.get("user_id", type=int)
        if user_id:
            agg_q = agg_q.filter(PredictionHistory.user_id == user_id)
            tier_q = tier_q.filter(PredictionHistory.user_id == user_id)

    agg = agg_q.one()
    tier_rows = tier_q.group_by(PredictionHistory.risk_category).all()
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
@token_required
def export_history_csv():
    """Export accessible prediction history records as a downloadable CSV."""
    records = _scoped_query().order_by(PredictionHistory.timestamp.desc()).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "ID", "Timestamp", "Patient Email", "Pregnancies", "Glucose", "BloodPressure",
        "SkinThickness", "Insulin", "BMI", "DiabetesPedigreeFunction", "Age",
        "Prediction", "Probability (%)", "Risk Label", "Risk Category",
    ])
    for r in records:
        writer.writerow([
            r.id,
            r.timestamp.isoformat(),
            r.user.email if r.user else "",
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
@token_required
def get_history():
    """Return a paginated list of accessible prediction records, newest first."""
    page = request.args.get("page", 1, type=int)
    limit = request.args.get("limit", 10, type=int)
    limit = min(limit, 100)

    pagination = (
        _scoped_query()
        .order_by(PredictionHistory.timestamp.desc())
        .paginate(page=page, per_page=limit, error_out=False)
    )

    return jsonify({
        "predictions": [p.to_dict() for p in pagination.items],
        "total": pagination.total,
        "page": page,
        "pages": pagination.pages,
        "limit": limit,
    }), 200


@history_bp.route("/history/<int:record_id>", methods=["GET"])
@token_required
def get_single(record_id: int):
    """Return a single prediction record by ID (patients restricted to their own)."""
    record = PredictionHistory.query.get_or_404(record_id)
    if g.current_user.role != "admin" and record.user_id != g.current_user.id:
        return jsonify({"error": "You do not have permission to view this record."}), 403
    return jsonify(record.to_dict()), 200


@history_bp.route("/history/<int:record_id>", methods=["DELETE"])
@token_required
def delete_prediction(record_id: int):
    """Delete a single prediction record (patients restricted to their own)."""
    record = PredictionHistory.query.get_or_404(record_id)
    if g.current_user.role != "admin" and record.user_id != g.current_user.id:
        return jsonify({"error": "You do not have permission to delete this record."}), 403
    db.session.delete(record)
    db.session.commit()
    return jsonify({"message": f"Record {record_id} deleted successfully."}), 200


@history_bp.route("/history", methods=["DELETE"])
@token_required
@role_required("admin")
def clear_history():
    """Delete ALL prediction history (Admin only)."""
    count = PredictionHistory.query.delete()
    db.session.commit()
    return jsonify({"message": f"Deleted {count} records."}), 200
