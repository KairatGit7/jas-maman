import argparse
import getpass
import re

from email_validator import validate_email
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import hasher
from app.config import Settings
from app.db import make_engine
from app.models import User, UserProfile
from app.portal_api import USERNAME
from app.schemas import Register


def main() -> None:
    parser = argparse.ArgumentParser(description="Create a new administrator using the migration account")
    parser.add_argument("email")
    parser.add_argument("full_name")
    parser.add_argument("--username", help="Login name used by the portable site")
    args = parser.parse_args()
    username = args.username.strip().lower() if args.username else None
    if username and not re.fullmatch(USERNAME, username):
        parser.error("Invalid username")
    password = getpass.getpass("Password: ")
    if password != getpass.getpass("Repeat password: "):
        parser.exit(2, "Passwords do not match.\n")
    email = validate_email(args.email, check_deliverability=False).normalized
    data = Register(email=email, full_name=args.full_name, password=password)
    engine = make_engine(Settings(), migration=True)
    try:
        with Session(engine) as db, db.begin():
            db.add(User(email=data.email.lower(), username=username, password_hash=hasher.hash(data.password),
                        role="admin", profile=UserProfile(full_name=data.full_name)))
    except IntegrityError:
        parser.exit(2, "The administrator could not be created. Check for an existing account.\n")
    finally:
        engine.dispose()
    print("Administrator created.")


if __name__ == "__main__":
    main()
