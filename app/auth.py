import hashlib
import re
import secrets
import smtplib
import ssl
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.activity import record_activity
from app.config import Settings
from app.models import LoginSession, User

COOKIE = "zhas_session"
SESSION_SECONDS = 12 * 60 * 60
hasher = PasswordHasher()
dummy_hash = hasher.hash(secrets.token_urlsafe(32))


def now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def password_matches(password: str, password_hash: str) -> bool:
    try:
        return hasher.verify(password_hash, password)
    except VerificationError:
        return False


def cookie_name(secure: bool) -> str:
    return "__Host-jas_session" if secure else COOKIE


def set_session(db: Session, response: Response, user: User, settings: Settings) -> str:
    token = secrets.token_urlsafe(32)
    user.last_active_at = now()
    db.add(LoginSession(
        digest=digest(token), user_id=user.id, version=user.session_version,
        expires_at=now() + timedelta(seconds=SESSION_SECONDS),
    ))
    record_activity(db, user.id, "login", "")
    db.commit()
    response.set_cookie(
        cookie_name(settings.cookie_secure), token, max_age=SESSION_SECONDS, httponly=True,
        secure=settings.cookie_secure, samesite="lax",
    )
    return token


def session_token(request: Request) -> str:
    token = request.cookies.get(cookie_name(request.app.state.settings.cookie_secure), "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        return ""
    return token


def session_digest(request: Request) -> str:
    token = session_token(request)
    if not token:
        raise HTTPException(401, "Жүйеге кіріңіз")
    return digest(token)


def current_user(request: Request, db: Session) -> User:
    user = db.scalar(
        select(User).join(LoginSession, LoginSession.user_id == User.id).where(
            LoginSession.digest == session_digest(request), LoginSession.revoked_at.is_(None),
            LoginSession.expires_at > now(), LoginSession.version == User.session_version,
            User.status == "active",
        )
    )
    if user is None:
        raise HTTPException(401, "Жүйеге кіріңіз")
    return user


def send_reset_email(settings: Settings, recipient: str, token: str) -> None:
    message = EmailMessage()
    message["From"] = settings.smtp_from
    message["To"] = recipient
    message["Subject"] = "METHOD SPACE · Құпиясөзді қалпына келтіру"
    message.set_content(
        f"Сілтеме 30 минут жарамды.\n\n{settings.app_origin}/reset-password#reset={token}\n"
        "Сұрауды өзіңіз жібермесеңіз, осы хабарды елемеңіз."
    )
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=8) as client:
        client.starttls(context=ssl.create_default_context())
        client.login(settings.smtp_user, settings.smtp_password.get_secret_value())
        client.send_message(message)
