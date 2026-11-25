import os
import socket
import subprocess
import sys
import time
from datetime import timedelta
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.auth import digest, hasher, now
from app.config import Settings
from app.db import make_engine
from app.main import create_app
from app.models import Application, AuditLog, Document, DocumentReview, Notification, PasswordResetToken, User, UserProfile

PASSWORD = "Integration!2026"
HEADERS = {"X-Zhas-Request": "1"}
PDF = b"%PDF-1.7\n% integration fixture\n"


@pytest.fixture(scope="module")
def settings():
    env_file = os.environ.get("ZHAS_TEST_ENV")
    if not env_file:
        pytest.skip("Set ZHAS_TEST_ENV to a disposable MySQL test instance's dotenv file")
    config = Settings(_env_file=env_file)
    if config.db_host not in {"localhost", "127.0.0.1"} or config.db_port == 3306:
        pytest.fail("Use an isolated loopback MySQL instance on a dedicated test port")
    return config


@pytest.fixture(scope="module")
def database(settings):
    engine = make_engine(settings, migration=True)
    yield engine
    engine.dispose()


def create_admin(database, email):
    with Session(database) as db, db.begin():
        db.add(User(email=email, password_hash=hasher.hash(PASSWORD), role="admin",
                    profile=UserProfile(full_name="Сынақ әкімшісі")))


def test_mysql_schema_and_permissions(settings):
    engine = make_engine(settings)
    with engine.connect() as db:
        version = db.scalar(text("SELECT VERSION()"))
        assert version.startswith("8.")
        tables = dict(db.execute(text(
            "SELECT TABLE_NAME, ENGINE FROM information_schema.TABLES "
            "WHERE TABLE_SCHEMA = DATABASE()"
        )).all())
        required = {
            "users", "user_profiles", "documents", "applications", "document_reviews",
            "notifications", "audit_logs", "password_reset_tokens", "login_sessions",
        }
        assert required <= tables.keys()
        assert all(tables[name] == "InnoDB" for name in required)
        charset = db.scalar(text(
            "SELECT DEFAULT_CHARACTER_SET_NAME FROM information_schema.SCHEMATA "
            "WHERE SCHEMA_NAME = DATABASE()"
        ))
        assert charset == "utf8mb4"
        grants = [row[0] for row in db.execute(text("SHOW GRANTS"))]
        assert any("SELECT" in grant and "zhas_maman_app" in grant for grant in grants)
        assert not any("CREATE" in grant or "ALL PRIVILEGES" in grant or "DROP" in grant for grant in grants)
    engine.dispose()


def test_permissions_and_password_recovery(settings, database, monkeypatch, tmp_path):
    config = settings.model_copy(update={
        "upload_dir": tmp_path / "uploads", "app_origin": "http://testserver",
        "smtp_host": "smtp.example.com", "smtp_user": "test",
        "smtp_password": type(settings.db_password)("test"), "smtp_from": "reset@example.com",
    })
    sent = []
    monkeypatch.setattr("app.main.send_reset_email", lambda _settings, email, token: sent.append((email, token)))
    email = f"owner-{uuid4().hex}@example.com"
    outsider = f"other-{uuid4().hex}@example.com"
    with TestClient(create_app(config), headers=HEADERS) as owner, TestClient(
        create_app(config), headers=HEADERS
    ) as other:
        identity = {"email": email, "password": PASSWORD, "full_name": "Әлия Төлеген"}
        user = owner.post("/api/register", json=identity)
        assert user.status_code == 201, user.text
        assert other.post("/api/register", json=identity).status_code == 409
        assert other.post("/api/register", json={**identity, "email": outsider}).status_code == 201
        assert owner.put("/api/me", json={"full_name": "Rejected"}, headers={
            "Origin": "https://untrusted.example.com"
        }).status_code == 403
        assert owner.get("/api/admin/applications").status_code == 403
        response = owner.post("/api/applications", json={"title": "Өтінім", "statement": "Деректер"})
        assert response.status_code == 201, response.text
        application = response.json()["id"]
        endpoint = f"/api/applications/{application}/documents"
        assert other.get(endpoint).status_code == 404
        assert other.post(endpoint, files={"file": ("file.pdf", PDF)}).status_code == 404
        assert owner.post(endpoint, files={"file": ("file.pdf", b"<html>")}).status_code == 415
        response = owner.post(endpoint, files={"file": ("Құжат.pdf", PDF)})
        assert response.status_code == 201, response.text
        identifier = response.json()["id"]
        assert other.get(f"/api/documents/{identifier}/download").status_code == 404
        assert owner.get(f"/api/documents/{identifier}/download").content == PDF
        with Session(database) as db:
            key = db.get(Document, identifier).storage_key
        assert owner.get(f"/assets/{key}").status_code == 404

        assert other.post("/api/password/recover", json={"email": email}).status_code == 202
        assert other.post("/api/password/recover", json={"email": email}).status_code == 202
        assert len(sent) == 1 and sent[0][0] == email
        token = sent[0][1]
        with Session(database) as db, db.begin():
            stored = db.get(PasswordResetToken, digest(token))
            assert stored and stored.user_id == user.json()["id"]
            stored.expires_at = now() - timedelta(seconds=1)
        assert other.post("/api/password/reset", json={"token": token, "password": PASSWORD}).status_code == 400
        with Session(database) as db, db.begin():
            db.get(PasswordResetToken, digest(token)).expires_at = now() + timedelta(minutes=15)
        credentials = {"token": token, "password": "NewIntegration!2026"}
        assert other.post("/api/password/reset", json=credentials).status_code == 204
        assert other.post("/api/password/reset", json=credentials).status_code == 400
        assert owner.get("/api/me").status_code == 401
        assert owner.post("/api/login", json={"email": email, "password": PASSWORD}).status_code == 401
        assert owner.post("/api/login", json={"email": email, "password": credentials["password"]}).status_code == 200


def test_browser_end_to_end_after_restart(settings, database, tmp_path):
    from playwright.sync_api import expect, sync_playwright

    reference = uuid4().hex[:12]
    email = f"browser-{reference}@example.com"
    admin_email = f"admin-{reference}@example.com"
    title = f"Өтінім №{reference} · Заявка · Application 🌱"
    filename = "Құжат — Справка — Certificate.pdf"
    create_admin(database, admin_email)
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    origin = f"http://127.0.0.1:{port}"
    env = {
        **os.environ, "DB_HOST": settings.db_host, "DB_PORT": str(settings.db_port),
        "DB_NAME": settings.db_name, "DB_USER": settings.db_user, "COOKIE_SECURE": "false",
        "DB_PASSWORD": settings.db_password.get_secret_value(), "APP_ORIGIN": origin,
        "UPLOAD_DIR": str(tmp_path / "uploads"),
    }

    def start_server():
        log = (tmp_path / "uvicorn.log").open("ab")
        with log:
            process = subprocess.Popen(
                [sys.executable, "-m", "uvicorn", "app.main:create_app", "--factory", "--host",
                 "127.0.0.1", "--port", str(port)],
                cwd=Path(__file__).resolve().parents[1], env=env, stdout=log, stderr=log,
            )
        for _ in range(100):
            if process.poll() is not None:
                break
            try:
                if httpx.get(origin + "/api/health", timeout=1).status_code == 200:
                    return process
            except httpx.RequestError:
                pass
            time.sleep(.1)
        stop_server(process)
        pytest.fail((tmp_path / "uvicorn.log").read_text(encoding="utf-8", errors="replace"))

    def stop_server(process):
        if process.poll() is None:
            process.terminate()
            process.wait(timeout=15)

    def login(page, address):
        page.locator("#login-form [name=email]").fill(address)
        page.locator("#login-form [name=password]").fill(PASSWORD)
        page.locator("#login-form button[type=submit]").click()
        expect(page.locator("#identity")).to_contain_text(address)

    server = start_server()
    try:
        with sync_playwright() as browser_driver:
            launch = {"channel": os.environ["ZHAS_BROWSER_CHANNEL"]} if os.environ.get("ZHAS_BROWSER_CHANNEL") else {}
            browser = browser_driver.chromium.launch(**launch)
            member = browser.new_page(viewport={"width": 390, "height": 844}, accept_downloads=True)
            errors = []
            member.on("pageerror", lambda error: errors.append(str(error)))
            member.goto(origin)
            member.locator('[data-view="register"]').click()
            register = member.locator("#register-form")
            register.locator("[name=full_name]").fill("Әлия Төлеген")
            register.locator("[name=email]").fill(email)
            register.locator("[name=password]").fill(PASSWORD)
            register.locator("button[type=submit]").click()
            expect(member.locator("#identity")).to_contain_text(email)
            assert member.evaluate("document.documentElement.scrollWidth === window.innerWidth")
            expect(member.locator('[data-section="admin"]')).to_be_hidden()
            member.locator('[data-section="profile"]').click()
            member.locator("[name=city]").fill("Өскемен · Омск · London")
            member.locator("[name=language]").select_option("en")
            member.locator("#profile-form button").click()
            expect(member.get_by_role("status")).to_have_text("Профиль сақталды.")
            member.locator('[data-section="applications"]').click()
            member.locator("[name=title]").fill(title)
            member.locator("[name=statement]").fill("Қазақша, русский, English")
            member.locator("#submit-form button").click()
            card = member.locator(".card").filter(has_text=title)
            card.locator("summary").click()
            card.locator("input[type=file]").set_input_files({"name": filename, "mimeType": "application/pdf", "buffer": PDF})
            card.get_by_role("button", name="Жүктеу").click()
            expect(card.get_by_role("link", name=filename)).to_be_visible()

            admin = browser.new_page(viewport={"width": 1440, "height": 900})
            admin.on("pageerror", lambda error: errors.append(str(error)))
            admin.goto(origin)
            login(admin, admin_email)
            admin.locator('[data-section="admin"]').click()
            review = admin.locator(".card").filter(has_text=title)
            review.get_by_text("Өтінім бойынша шешім", exact=True).click()
            application_form = review.locator("details").nth(1)
            application_form.locator("textarea").fill("Approved · Мақұлданды")
            application_form.get_by_role("button").click()
            expect(admin.get_by_role("status")).to_have_text("Алдымен барлық құжатты мақұлдаңыз")
            review.get_by_text("Құжаттар", exact=True).click()
            document_form = review.locator(".document form")
            document_form.locator("textarea").fill("Құжат дұрыс · Document valid")
            document_form.get_by_role("button").click()
            expect(admin.get_by_role("status")).to_have_text("Құжат бойынша шешім сақталды.")
            application_form.get_by_role("button").click()
            expect(review.locator(".status")).to_have_text("Мақұлданды")
            admin.locator('[data-section="audit"]').click()
            expect(admin.get_by_text("application_approved", exact=False).first).to_be_visible()

            member.locator('[data-section="notifications"]').click()
            expect(member.locator("#notifications").get_by_text(title, exact=False)).to_be_visible()
            member.locator("#notifications article").filter(has_text=title).get_by_role("button").click()
            expect(member.locator("#notifications article").filter(has_text=title).get_by_text("Оқылды")).to_be_visible()
            stop_server(server)
            server = start_server()
            member.reload()
            expect(member.locator("#identity")).to_contain_text(email)
            expect(card.locator(".status")).to_have_text("Мақұлданды")
            card.locator("summary").click()
            with member.expect_download() as downloaded:
                card.get_by_role("link", name=filename).click()
            assert downloaded.value.suggested_filename == filename
            assert downloaded.value.path().read_bytes() == PDF
            member.locator('[data-section="profile"]').click()
            expect(member.locator("[name=city]")).to_have_value("Өскемен · Омск · London")
            expect(member.locator("[name=language]")).to_have_value("en")
            member.locator('[data-section="notifications"]').click()
            expect(member.locator("#notifications article").filter(has_text=title).get_by_text("Оқылды")).to_be_visible()

            with Session(database) as db:
                item = db.scalar(select(Application).where(Application.title == title))
                doc = db.scalar(select(Document).where(Document.application_id == item.id))
                assert db.scalar(select(DocumentReview.decision).where(DocumentReview.document_id == doc.id)) == "approved"
                assert db.scalar(select(AuditLog.action).where(
                    AuditLog.subject_type == "application", AuditLog.subject_id == item.id,
                    AuditLog.action == "application_approved"
                ))
                assert db.scalars(select(Notification).where(Notification.user_id == item.user_id)).all()
            member.locator("#logout").click()
            expect(member.locator("#login-form")).to_be_visible()
            login(member, email)
            assert not errors, errors
    finally:
        stop_server(server)
