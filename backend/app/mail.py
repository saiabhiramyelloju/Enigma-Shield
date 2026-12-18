"""Optional generic alerts. No analysis content is passed to this module."""

import logging, os, smtplib, ssl
from email.message import EmailMessage
from .db import Session, User

BODY = "You have a new Enigma Shield notification. Open the app directly and check the notification center. Always verify claims independently."


def deliver(uid):
    if os.getenv("SMTP_ENABLED") != "1":
        return
    with Session() as db:
        u = db.get(User, uid)
        if (
            not u
            or u.demo
            or u.email not in os.getenv("SMTP_ALLOWED_RECIPIENTS", "").split(",")
        ):
            return
        recipient = u.email
    try:
        msg = EmailMessage()
        msg["From"] = os.environ["SMTP_FROM"]
        msg["To"] = recipient
        msg["Subject"] = "Enigma Shield notification"
        msg.set_content(BODY)
        with smtplib.SMTP(
            os.environ["SMTP_HOST"], int(os.getenv("SMTP_PORT", "587")), timeout=8
        ) as mail:
            mail.starttls(context=ssl.create_default_context())
            mail.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
            mail.send_message(msg)
    except Exception:
        logging.warning("Optional email was not delivered")
