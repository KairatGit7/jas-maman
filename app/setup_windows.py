"""Prepare a standalone Windows checkout before launching the portal."""

import hashlib
import os
import secrets
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path

import pymysql
from dotenv import dotenv_values, set_key

from app.config import Settings
from app.run_portal import MYSQL_DISTRIBUTION, main as run_portal, start_managed_mysql

LOCAL_ENV = Path(".env")
RUNTIME = Path(".runtime").resolve()
MYSQL_HOME = RUNTIME / "mysql"
MYSQL_SHA256 = "e9cd98b1d23f122987b1afca26ad942efec5891481103d48ae3cde237fa3ea54"
SHARED_KEY = Path("Jas-Maman-demo-win-x64/scripts/gemini.key")


def available_port(preferred: int) -> int:
    with socket.socket() as listener:
        try:
            listener.bind(("127.0.0.1", preferred))
        except OSError:
            listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


def create_local_settings():
    existing = dotenv_values(LOCAL_ENV) if LOCAL_ENV.is_file() else {}
    password = os.environ.get("DB_PASSWORD", existing.get("DB_PASSWORD", ""))
    if password not in (None, "", "CHANGE_ME"):
        return
    values = {
        "DB_HOST": "127.0.0.1",
        "DB_PORT": str(available_port(33316)),
        "DB_NAME": "zhas_maman",
        "DB_USER": "zhas_maman_app",
        "DB_PASSWORD": secrets.token_hex(24),
        "DB_MIGRATION_USER": "zhas_maman_migrate",
        "DB_MIGRATION_PASSWORD": secrets.token_hex(24),
        "MYSQL_ROOT_PASSWORD": secrets.token_hex(24),
        "APP_ORIGIN": f"http://127.0.0.1:{available_port(4173)}",
        "COOKIE_SECURE": "false",
        "LOCAL_MYSQL_HOME": MYSQL_HOME.as_posix(),
        "UPLOAD_DIR": (RUNTIME / "uploads").as_posix(),
    }
    temporary = Path(".env.setup")
    shutil.copyfile(LOCAL_ENV if LOCAL_ENV.is_file() else ".env.example", temporary)
    for key, value in values.items():
        set_key(temporary, key, value, quote_mode="always")
    temporary.replace(LOCAL_ENV)


def archive_verified(path: Path) -> bool:
    if not path.is_file():
        return False
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest() == MYSQL_SHA256


def prepare_mysql_binary(home: Path) -> Path:
    executable = home / MYSQL_DISTRIBUTION / "bin" / "mysqld.exe"
    if not executable.is_file():
        cache = Path(os.environ["LOCALAPPDATA"]) / "JasMaman" / "downloads"
        cache.mkdir(parents=True, exist_ok=True)
        archive = cache / f"{MYSQL_DISTRIBUTION}.zip"
        if not archive_verified(archive):
            temporary = archive.with_name(f"{archive.name}.{os.getpid()}.download")
            print("Downloading MySQL (about 270 MB)...", flush=True)
            try:
                subprocess.run([
                    "curl.exe", "--fail", "--location", "--silent", "--show-error", "--retry", "2",
                    "--output", str(temporary),
                    f"https://cdn.mysql.com/Downloads/MySQL-8.4/{archive.name}",
                ], check=True)
                if not archive_verified(temporary):
                    raise RuntimeError("MySQL archive checksum mismatch.")
                temporary.replace(archive)
            finally:
                temporary.unlink(missing_ok=True)
        print("Extracting MySQL...", flush=True)
        home.mkdir(parents=True, exist_ok=True)
        subprocess.run(["tar.exe", "-xf", str(archive), "-C", str(home)], check=True)
    if subprocess.run([str(executable), "--version"], capture_output=True).returncode:
        raise RuntimeError("MySQL cannot start. Install the Microsoft Visual C++ v14 x64 Redistributable and retry.")
    return executable


def initialize_mysql(settings: Settings):
    home = settings.local_mysql_home
    if home != MYSQL_HOME or (home / "jas-ready").is_file():
        return

    root_password = dotenv_values(LOCAL_ENV).get("MYSQL_ROOT_PASSWORD")
    migration_secret = settings.db_migration_password
    passwords = (
        root_password, settings.db_password.get_secret_value(),
        migration_secret.get_secret_value() if migration_secret else None,
    )
    if any(not value or len(value) != 48 or any(char not in "0123456789abcdef" for char in value)
           for value in passwords):
        raise RuntimeError("Generated local MySQL credentials are invalid.")
    root_password, app_password, migration_password = passwords

    executable = prepare_mysql_binary(home)
    data = home / "data"
    config = home / "my.ini"
    config.write_text(
        "[mysqld]\n"
        f'basedir="{(home / MYSQL_DISTRIBUTION).as_posix()}"\n'
        f'datadir="{data.as_posix()}"\n'
        f'log-error="{(home / "mysql-error.log").as_posix()}"\n'
        f"port={settings.db_port}\n"
        "bind-address=127.0.0.1\n"
        "mysqlx=OFF\n",
        encoding="utf-8",
    )
    defaults = f"--defaults-file={config}"
    print("Preparing the local MySQL database...", flush=True)
    if not (data / "mysql").is_dir():
        subprocess.run([str(executable), defaults, "--initialize-insecure"], check=True)

    bootstrap = home / "jas-bootstrap.sql"
    bootstrap.write_text(
        f"ALTER USER 'root'@'localhost' IDENTIFIED BY '{root_password}';\n"
        "CREATE DATABASE IF NOT EXISTS zhas_maman CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;\n"
        f"CREATE USER IF NOT EXISTS 'zhas_maman_app'@'127.0.0.1' IDENTIFIED BY '{app_password}';\n"
        "GRANT SELECT, INSERT, UPDATE ON zhas_maman.* TO 'zhas_maman_app'@'127.0.0.1';\n"
        f"CREATE USER IF NOT EXISTS 'zhas_maman_migrate'@'127.0.0.1' IDENTIFIED BY '{migration_password}';\n"
        "GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES "
        "ON zhas_maman.* TO 'zhas_maman_migrate'@'127.0.0.1';\n",
        encoding="ascii",
    )
    process = None
    try:
        process = subprocess.Popen(
            [str(executable), defaults, f"--init-file={bootstrap.as_posix()}"],
            creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP,
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        for _ in range(120):
            if process.poll() is not None:
                break
            try:
                with pymysql.connect(host="127.0.0.1", port=settings.db_port, database="zhas_maman",
                                     user="zhas_maman_migrate", password=migration_password, connect_timeout=1):
                    (home / "jas-ready").touch()
                    return
            except pymysql.MySQLError:
                time.sleep(0.25)
        raise RuntimeError(f"MySQL did not initialize. See {home / 'mysql-error.log'}.")
    finally:
        bootstrap.unlink(missing_ok=True)
        if process is not None and not (home / "jas-ready").exists() and process.poll() is None:
            process.terminate()
            process.wait(timeout=10)


def main():
    create_local_settings()
    settings = Settings()
    initialize_mysql(settings)
    start_managed_mysql(settings)
    print("Checking database migrations...", flush=True)
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)

    if not settings.gemini_api_key.get_secret_value().strip() and SHARED_KEY.is_file():
        os.environ["GEMINI_API_KEY"] = SHARED_KEY.read_text(encoding="ascii").strip()
    if os.environ.get("JAS_NO_BROWSER") == "1":
        sys.argv.append("--no-browser")
    run_portal()


if __name__ == "__main__":
    main()
