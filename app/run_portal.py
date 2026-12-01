"""Local Windows launcher for the packaged frontend and FastAPI."""

import argparse
import os
import socket
import subprocess
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path
from urllib.parse import urlsplit

import uvicorn
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.config import Settings
from app.db import make_engine


MYSQL_DISTRIBUTION = "mysql-8.4.13-winx64"


def port_is_open(host, port):
    try:
        with socket.create_connection((host, port), timeout=.5):
            return True
    except OSError:
        return False


def start_managed_mysql(settings: Settings):
    home = settings.local_mysql_home
    if home is None or port_is_open(settings.db_host, settings.db_port):
        return
    if os.name != "nt" or settings.db_host not in {"127.0.0.1", "localhost"}:
        raise RuntimeError("LOCAL_MYSQL_HOME is only for a managed Windows loopback instance")
    config = home / "my.ini"
    executable = home / MYSQL_DISTRIBUTION / "bin" / "mysqld.exe"
    if not config.is_file() or not executable.is_file() or not (home / "data" / "mysql").is_dir():
        raise RuntimeError("The local MySQL runtime is not initialized. See README.md.")
    process = subprocess.Popen(
        [str(executable), f"--defaults-file={config}"],
        creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP,
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    for _ in range(90):
        if port_is_open(settings.db_host, settings.db_port):
            return
        if process.poll() is not None:
            break
        time.sleep(.25)
    raise RuntimeError(f"Local MySQL did not start. Check {home / 'mysql-error.log'}.")


def check_schema(settings: Settings) -> None:
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    engine = make_engine(settings)
    head = ScriptDirectory.from_config(Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))).get_current_head()
    try:
        with engine.connect() as connection:
            version = connection.scalar(text("SELECT version_num FROM alembic_version"))
            if version != head:
                raise RuntimeError("Run python -m alembic upgrade head before starting the site.")
    except SQLAlchemyError:
        raise RuntimeError("Cannot read the MySQL schema. Check .env and run the migrations.") from None
    finally:
        engine.dispose()


def open_when_ready(origin):
    for _ in range(40):
        try:
            with urllib.request.urlopen(origin + "/api/health", timeout=1) as response:
                if response.status == 200:
                    webbrowser.open(origin)
                    return
        except OSError:
            time.sleep(.25)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    settings = Settings()
    url = urlsplit(settings.app_origin)
    if (url.scheme != "http" or url.hostname not in {"127.0.0.1", "localhost"}
            or not url.port or url.path or url.query or url.fragment or url.username):
        parser.error("For the Windows launcher set APP_ORIGIN to http://127.0.0.1:4173 (or another local port).")
    try:
        start_managed_mysql(settings)
        check_schema(settings)
    except (RuntimeError, ValueError) as error:
        parser.exit(1, str(error) + "\n")
    if not args.no_browser:
        threading.Thread(target=open_when_ready, args=(settings.app_origin,), daemon=True).start()
    uvicorn.run("app.main:create_portal_app", factory=True, host=url.hostname, port=url.port)


if __name__ == "__main__":
    main()
