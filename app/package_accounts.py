"""Create starter logins for a fresh database in the Windows package."""

import secrets
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import hasher
from app.config import Settings
from app.db import make_engine
from app.models import User, UserProfile


ACCOUNTS = (
    ("admin", "admin", "Локальный администратор"),
    ("teacher", "applicant", "Тестовый преподаватель"),
)


def prepare_accounts(settings: Settings, credentials: Path):
    engine = make_engine(settings)
    try:
        with Session(engine) as db, db.begin():
            if db.scalar(select(User.id).limit(1)) is not None:
                return
            if credentials.exists():
                passwords = dict(line.split("=", 1) for line in credentials.read_text(encoding="ascii").splitlines())
            else:
                passwords = {username: secrets.token_urlsafe(12) + "7!" for username, _, _ in ACCOUNTS}
                pending = credentials.with_suffix(".tmp")
                pending.write_text("".join(f"{username}={value}\n" for username, value in passwords.items()), encoding="ascii")
                pending.replace(credentials)
            db.add_all(
                User(username=username, role=role, email=f"{username}@method-space.example.org",
                     password_hash=hasher.hash(passwords[username]), profile=UserProfile(full_name=name))
                for username, role, name in ACCOUNTS
            )
    finally:
        engine.dispose()
    print(f"Starter logins saved to {credentials}", flush=True)
