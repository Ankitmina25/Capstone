"""
services/email_service.py
SMTP email delivery for registration OTPs, admin approval OTPs, and password resets.
"""

import logging
import smtplib
from email.message import EmailMessage
from flask import current_app

logger = logging.getLogger(__name__)


def mask_email(email: str) -> str:
    """Mask an email address for UI hints (e.g., an***2@gmail.com)."""
    if not email or "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    if len(local) <= 2:
        masked_local = local[0] + "*"
    else:
        masked_local = local[:2] + "*" * max(3, len(local) - 3) + local[-1]
    return f"{masked_local}@{domain}"


def _build_otp_message(
    to_email: str,
    otp_code: str,
    purpose: str,
    role: str,
    applicant_name: str = "",
    applicant_email: str = "",
    expiry_minutes: int = 10,
) -> EmailMessage:
    """Construct a clean plain-text + HTML OTP email."""
    from_email = current_app.config.get("SMTP_FROM_EMAIL") or current_app.config.get("SMTP_USER")
    msg = EmailMessage()
    msg["From"] = f"GlucoSense XAI <{from_email}>"
    msg["To"] = to_email

    if purpose == "register" and role == "admin":
        msg["Subject"] = "GlucoSense XAI — Admin Registration Approval OTP"
        title = "Admin Account Registration Request"
        intro = (
            f"A new Admin account registration was requested for <strong>{applicant_name}</strong> "
            f"({applicant_email}). Share this approval OTP only if you authorize this Admin account:"
        )
        plain_intro = (
            f"A new Admin registration was requested for {applicant_name} ({applicant_email}).\n"
            f"Share this approval OTP only if you authorize this Admin account:"
        )
    elif purpose == "register":
        msg["Subject"] = "GlucoSense XAI — Verify Your Patient Account (OTP)"
        title = "Verify Your Patient Account"
        intro = (
            f"Hi <strong>{applicant_name or 'there'}</strong>, use the verification code below to "
            "complete your GlucoSense XAI Patient registration:"
        )
        plain_intro = (
            f"Hi {applicant_name or 'there'}, use this verification code to complete your "
            "GlucoSense XAI Patient registration:"
        )
    elif purpose == "delete_account":
        msg["Subject"] = "GlucoSense XAI — Account Deletion Verification OTP"
        title = "Confirm Account Deletion"
        intro = (
            f"Hi <strong>{applicant_name or 'there'}</strong>, we received a request to permanently delete "
            "your GlucoSense XAI Patient account and all saved screening records. Enter the code below only if you want to proceed:"
        )
        plain_intro = (
            f"Hi {applicant_name or 'there'}, we received a request to permanently delete your GlucoSense XAI "
            "Patient account and all saved screening records. Enter this OTP only if you want to proceed:"
        )
    else:
        role_label = "Admin" if role == "admin" else "Patient"
        msg["Subject"] = f"GlucoSense XAI — {role_label} Password Reset OTP"
        title = f"{role_label} Password Reset Request"
        intro = (
            "We received a request to reset your GlucoSense XAI password. "
            "Enter the one-time code below to set a new password:"
        )
        plain_intro = (
            "We received a request to reset your GlucoSense XAI password. "
            "Enter the one-time code below to set a new password:"
        )

    msg.set_content(
        f"{plain_intro}\n\n"
        f"OTP Code: {otp_code}\n"
        f"Expires in: {expiry_minutes} minutes\n\n"
        "If you did not request this, you can safely ignore this email.\n"
        "— GlucoSense XAI"
    )

    msg.add_alternative(
        f"""
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #f8fafc; border-radius: 16px; border: 1px solid #e2e8f0;">
          <div style="margin-bottom: 16px;">
            <span style="display: inline-block; background: #0f766e; color: #ffffff; font-weight: 700; font-size: 12px; padding: 4px 10px; border-radius: 6px; letter-spacing: 0.04em;">GLUCOSENSE XAI</span>
          </div>
          <h2 style="margin: 0 0 12px; color: #0f172a; font-size: 20px;">{title}</h2>
          <p style="margin: 0 0 20px; color: #475569; font-size: 14px; line-height: 1.6;">{intro}</p>
          <div style="background: #ffffff; border: 1px dashed #0d9488; border-radius: 12px; padding: 18px; text-align: center; margin-bottom: 20px;">
            <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: #64748b; margin-bottom: 6px;">One-Time Verification Code</div>
            <div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 32px; font-weight: 800; letter-spacing: 0.25em; color: #0f172a;">{otp_code}</div>
          </div>
          <p style="margin: 0; color: #64748b; font-size: 12px;">
            This code expires in <strong>{expiry_minutes} minutes</strong>. Never share it with anyone you do not trust.
          </p>
        </div>
        """,
        subtype="html",
    )
    return msg


def send_otp_email(
    to_email: str,
    otp_code: str,
    purpose: str,
    role: str,
    applicant_name: str = "",
    applicant_email: str = "",
) -> dict:
    """
    Attempt to send the OTP email via SMTP.
    Respects OTP_DEV_FALLBACK when SMTP is unavailable or in TESTING mode.
    """
    expiry_minutes = int(current_app.config.get("OTP_EXPIRY_MINUTES", 10))
    dev_fallback = bool(current_app.config.get("OTP_DEV_FALLBACK", True))

    if current_app.config.get("TESTING") and not current_app.config.get("SMTP_SEND_IN_TESTS"):
        logger.info("[TEST OTP] %s (%s/%s) -> %s", to_email, role, purpose, otp_code)
        return {"sent": False, "delivery_mode": "dev_fallback"}

    smtp_host = current_app.config.get("SMTP_HOST", "")
    smtp_port = int(current_app.config.get("SMTP_PORT", 587))
    smtp_user = current_app.config.get("SMTP_USER", "")
    smtp_password = current_app.config.get("SMTP_PASSWORD", "")

    if "gmail" in smtp_host.lower() and smtp_password:
        smtp_password = smtp_password.replace(" ", "")

    if not (smtp_host and smtp_user and smtp_password):
        if dev_fallback:
            logger.warning("[DEV FALLBACK OTP] SMTP not configured. OTP for %s (%s/%s): %s", to_email, role, purpose, otp_code)
            return {"sent": False, "delivery_mode": "dev_fallback", "error": "SMTP credentials not configured."}
        raise RuntimeError("Email service is not configured. Contact administrator.")

    msg = _build_otp_message(
        to_email=to_email,
        otp_code=otp_code,
        purpose=purpose,
        role=role,
        applicant_name=applicant_name,
        applicant_email=applicant_email,
        expiry_minutes=expiry_minutes,
    )

    try:
        with smtplib.SMTP(smtp_host, smtp_port, timeout=12) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(smtp_user, smtp_password)
            server.send_message(msg)
        return {"sent": True, "delivery_mode": "smtp"}
    except Exception as exc:
        logger.warning("SMTP delivery failed for %s: %s", to_email, exc)
        if dev_fallback:
            logger.warning("[DEV FALLBACK OTP] OTP for %s (%s/%s): %s", to_email, role, purpose, otp_code)
            return {"sent": False, "delivery_mode": "dev_fallback", "error": str(exc)}
        raise RuntimeError("Failed to deliver verification email. Please try again later.")
