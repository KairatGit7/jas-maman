import os
import re
import socket
import subprocess
import sys
import time
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from playwright.sync_api import expect, sync_playwright
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import hasher
from app.models import AuditLog, ServiceRequest, User, UserProfile
from test_mysql import PASSWORD, database, settings  # Shared isolated MySQL fixtures.


def test_packaged_site_uses_mysql(settings, database, tmp_path):
    suffix = uuid4().hex[:12]
    username = f"specialist-{suffix}"
    email = f"{username}@example.com"
    fullname = "Әсел Нұрланқызы"
    password = "құпиям"
    admin_name = f"portal-admin-{suffix}"
    with Session(database) as db, db.begin():
        db.add(User(email=f"{admin_name}@example.com", username=admin_name, role="admin",
                    password_hash=hasher.hash(PASSWORD), profile=UserProfile(full_name="Сынақ әкімшісі")))

    with socket.socket() as socket_probe:
        socket_probe.bind(("127.0.0.1", 0))
        port = socket_probe.getsockname()[1]
    origin = f"http://127.0.0.1:{port}"
    log_file = tmp_path / "portal.log"
    env = {
        **os.environ, "DB_HOST": settings.db_host, "DB_PORT": str(settings.db_port),
        "DB_NAME": settings.db_name, "DB_USER": settings.db_user, "COOKIE_SECURE": "false",
        "DB_PASSWORD": settings.db_password.get_secret_value(), "APP_ORIGIN": origin,
        "UPLOAD_DIR": str(tmp_path / "private_uploads"),
    }

    def stop(process):
        if process.poll() is None:
            process.terminate()
            process.wait(timeout=15)

    def start():
        with log_file.open("ab") as log:
            process = subprocess.Popen(
                [sys.executable, "-m", "uvicorn", "app.main:create_portal_app", "--factory",
                 "--host", "127.0.0.1", "--port", str(port)],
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
        stop(process)
        pytest.fail(log_file.read_text(encoding="utf-8", errors="replace"))

    def login(page, identifier, secret=PASSWORD):
        page.locator('[name="identifier"]').fill(identifier)
        page.locator('[name="password"]').fill(secret)
        with page.expect_response(lambda response: response.url.endswith("/api/auth/login")) as result:
            page.locator('form button[type="submit"]').click()
        assert result.value.status == 200, result.value.text()
        return result.value.headers["x-csrf-token"]

    process = start()
    try:
        with sync_playwright() as playwright:
            channel = os.environ.get("ZHAS_BROWSER_CHANNEL")
            browser = playwright.chromium.launch(**({"channel": channel} if channel else {}))
            specialist = browser.new_page()
            failures = []
            requests = []
            specialist.on("pageerror", lambda error: failures.append(str(error)))
            specialist.on("request", lambda request: requests.append(request.url))
            specialist.goto(origin + "/register")
            specialist.locator('[name="fullName"]').fill(fullname)
            specialist.locator('[name="email"]').fill(email)
            specialist.locator('[name="username"]').fill(username)
            specialist.locator('[name="password"]').fill(password)
            specialist.locator('input[type="password"]').last.fill(password)
            with specialist.expect_response(lambda response: response.url.endswith("/api/auth/register")) as registered:
                specialist.locator('form button[type="submit"]').click()
            assert registered.value.status == 201, registered.value.text()
            user = registered.value.json()
            assert user["role"] == "specialist"
            specialist.wait_for_url(origin + "/")
            login(specialist, username, password)
            specialist.wait_for_url(origin + "/dashboard")
            expect(specialist.get_by_role("heading", level=1)).to_contain_text(fullname.split()[0])
            assert not any("adapter-" in url for url in requests)
            assert not specialist.evaluate("sessionStorage.length")
            assert specialist.request.get(origin + "/api/admin/users").status == 403

            specialist.locator('a[href="/cabinet"]').click()
            expect(specialist.locator("#identity")).to_contain_text(fullname)
            specialist.locator("#service-tab").click()
            specialist.locator('#service-form [name="kind"]').select_option("planning")
            specialist.locator("#service-form button").click()
            expect(specialist.get_by_role("status")).to_have_text("Қызмет сұрауы жіберілді.")

            admin = browser.new_page(viewport={"width": 1440, "height": 900})
            admin.on("pageerror", lambda error: failures.append(str(error)))
            admin.goto(origin)
            with admin.expect_response(lambda response: "/api/admin/statistics?" in response.url) as stats:
                csrf = login(admin, admin_name)
            admin.wait_for_url(re.compile(re.escape(origin) + r"/admin(?:/.*)?$"))
            assert stats.value.status == 200, stats.value.text()
            values = stats.value.json()
            assert values["totalRequests"] >= 1
            assert len(values["points"]) == 7 and values["points"][-1]["count"] >= 1
            assert admin.request.get(origin + "/api/admin/statistics/top-users").status == 200
            assert admin.request.get(origin + "/api/specialist/lesson-pdfs").status == 403
            listing = admin.request.get(origin + f"/api/admin/users?q={username}&sort=activity").json()
            assert [item["id"] for item in listing["items"]] == [user["id"]]
            assert "email" not in listing["items"][0] and listing["items"][0]["requestCount"] == 1
            detail = origin + f'/api/admin/users/{user["id"]}'
            history = admin.request.get(detail + "/requests").json()
            assert history["total"] == 1 and history["items"][0]["kind"] == "planning"
            assert admin.request.get(origin + "/api/admin/requests").json()["total"] >= 1

            assert admin.request.patch(detail + "/status", data={"status": "blocked"}).status == 403
            headers = {"Origin": origin, "X-CSRF-Token": csrf}
            blocked = admin.request.patch(detail + "/status", data={"status": "blocked"}, headers=headers)
            assert blocked.status == 200 and blocked.json()["status"] == "blocked"
            assert specialist.request.get(origin + "/api/auth/me").status == 401
            stop(process)
            process = start()
            assert admin.request.get(detail).json()["status"] == "blocked"
            assert admin.request.get(detail + "/requests").json()["total"] == 1
            response = admin.request.patch(detail + "/status", data={"status": "active"}, headers=headers)
            assert response.status == 200, response.text()
            specialist.goto(origin)
            login(specialist, email, password)
            specialist.wait_for_url(origin + "/dashboard")
            assert not failures, failures

    finally:
        stop(process)

    with Session(database) as db:
        stored = db.scalar(select(User).where(User.username == username))
        assert stored.public_id == user["id"] and stored.status == "active"
        assert db.scalar(select(ServiceRequest.kind).where(ServiceRequest.user_id == stored.id)) == "planning"
        audit = db.scalars(select(AuditLog.action).where(
            AuditLog.subject_type == "user", AuditLog.subject_id == stored.id
        ).order_by(AuditLog.id)).all()
        assert audit == ["specialist_blocked", "specialist_active"]
