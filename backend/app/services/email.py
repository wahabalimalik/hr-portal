"""
Email sending helpers for the HR portal.

Ported from the customer-portal (Brevo HTTPS API + SMTP fallback). When
``EMAIL_ENABLED`` is false the payload is simply logged, which is exactly
what you want during local development.
"""

from __future__ import annotations

import logging
import smtplib
import ssl
from email.message import EmailMessage
from typing import Optional

import httpx

from ..config import settings

logger = logging.getLogger(__name__)


def _send_email_brevo(
    to_email: str,
    subject: str,
    text_body: str,
    html_body: Optional[str] = None,
) -> bool:
    cfg = settings.email
    payload = {
        "sender": {"name": cfg.from_name, "email": cfg.from_email},
        "to": [{"email": to_email}],
        "subject": subject,
        "textContent": text_body,
    }
    if html_body:
        payload["htmlContent"] = html_body

    try:
        response = httpx.post(
            "https://api.brevo.com/v3/smtp/email",
            headers={
                "accept": "application/json",
                "api-key": cfg.api_key,
                "content-type": "application/json",
            },
            json=payload,
            timeout=30,
        )
        if response.status_code in (200, 201):
            logger.info(
                "Email sent to %s via Brevo (subject: %s, messageId: %s)",
                to_email,
                subject,
                response.json().get("messageId", "?"),
            )
            return True
        logger.error(
            "Brevo rejected email to %s (status %s): %s",
            to_email,
            response.status_code,
            response.text,
        )
        return False
    except Exception as exc:
        logger.exception("Failed to send email to %s via Brevo: %s", to_email, exc)
        return False


def send_email(
    to_email: str,
    subject: str,
    text_body: str,
    html_body: Optional[str] = None,
) -> bool:
    """
    Send an email via the configured provider.

    - ``EMAIL_ENABLED=false``: content is only logged (local dev).
    - ``EMAIL_PROVIDER=brevo``: send via Brevo's HTTPS API.
    - otherwise: send via SMTP using ``SMTP_*`` settings.
    """
    cfg = settings.email

    if not cfg.enabled:
        logger.info("=== EMAIL (sending disabled, logged only) ===")
        logger.info("To: %s", to_email)
        logger.info("Subject: %s", subject)
        logger.info("Body:\n%s", text_body)
        logger.info("=============================================")
        return True

    if cfg.provider == "brevo":
        if not cfg.api_key:
            logger.error(
                "EMAIL_PROVIDER=brevo but EMAIL_API_KEY is not set; cannot send email"
            )
            return False
        return _send_email_brevo(to_email, subject, text_body, html_body)

    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = f"{cfg.from_name} <{cfg.from_email}>"
    message["To"] = to_email
    message.set_content(text_body)
    if html_body:
        message.add_alternative(html_body, subtype="html")

    try:
        if cfg.use_ssl:
            context = ssl.create_default_context()
            with smtplib.SMTP_SSL(
                cfg.smtp_host, cfg.smtp_port, context=context, timeout=30
            ) as server:
                if cfg.smtp_user:
                    server.login(cfg.smtp_user, cfg.smtp_password)
                server.send_message(message)
        else:
            with smtplib.SMTP(cfg.smtp_host, cfg.smtp_port, timeout=30) as server:
                if cfg.use_tls:
                    server.starttls(context=ssl.create_default_context())
                if cfg.smtp_user:
                    server.login(cfg.smtp_user, cfg.smtp_password)
                server.send_message(message)
        logger.info("Email sent to %s (subject: %s)", to_email, subject)
        return True
    except Exception as exc:
        logger.exception("Failed to send email to %s: %s", to_email, exc)
        return False


def send_otp_email(email: str, name: str, otp: str, portal_name: str = "HR Portal") -> bool:
    subject = f"Your One-Time Password for {portal_name}"
    text_body = (
        f"Dear {name},\n\n"
        f"Your one-time password (OTP) to access the {portal_name} is: {otp}\n\n"
        "Please use this password to log in. You will be prompted to set a new "
        "password after login.\n\n"
        "This OTP will expire in 24 hours.\n"
    )
    html_body = f"""\
<html>
  <body style="font-family: Arial, sans-serif; color: #1f2937;">
    <p>Dear {name},</p>
    <p>Your one-time password (OTP) to access the {portal_name} is:</p>
    <p style="font-size: 28px; font-weight: bold; letter-spacing: 4px; color: #111827;">{otp}</p>
    <p>Please use this password to log in. You will be prompted to set a new password after login.</p>
    <p style="color: #6b7280;">This OTP will expire in 24 hours.</p>
  </body>
</html>"""
    return send_email(email, subject, text_body, html_body)


def send_password_reset_email(
    email: str,
    name: str,
    reset_token: str,
    portal_name: str = "HR Portal",
) -> bool:
    reset_link = (
        f"{settings.email.frontend_url}/reset-password?token={reset_token}&email={email}"
    )
    subject = f"Reset Your Password - {portal_name}"
    text_body = (
        f"Dear {name},\n\n"
        f"You requested to reset your password for the {portal_name}.\n\n"
        "Open the link below to reset your password:\n"
        f"{reset_link}\n\n"
        "This link will expire in 1 hour.\n"
        "If you did not request this, please ignore this email.\n"
    )
    html_body = f"""\
<html>
  <body style="font-family: Arial, sans-serif; color: #1f2937;">
    <p>Dear {name},</p>
    <p>You requested to reset your password for the {portal_name}.</p>
    <p>
      <a href="{reset_link}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:6px;">
        Reset your password
      </a>
    </p>
    <p style="color: #6b7280;">Or copy this link into your browser:<br/>{reset_link}</p>
    <p style="color: #6b7280;">This link will expire in 1 hour. If you did not request this, please ignore this email.</p>
  </body>
</html>"""
    return send_email(email, subject, text_body, html_body)
