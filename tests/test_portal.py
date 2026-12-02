import os
from base64 import b64decode
import re
import secrets
import socket
import subprocess
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from playwright.sync_api import expect, sync_playwright
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import digest, hasher, now
from app.models import AuditLog, DevelopmentEntry, PasswordResetToken, ServiceRequest, TeacherLessonDraft, TeacherPdf, User, UserProfile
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
        "UPLOAD_STORAGE": "database",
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
            expect(specialist.get_by_role("heading", name="Жүйеге кіру")).to_be_visible()
            talap = 'https://talap.edu.kz/reestr-obrazovatelnyh-programm-tehnicheskogo-i-professionalnogo-poslesrednego-obrazovaniya/'
            expect(specialist.locator(f'a[href="{talap}"]')).to_have_count(0)
            specialist_csrf = login(specialist, username, password)
            specialist.wait_for_url(origin + "/dashboard")
            expect(specialist.get_by_role("heading", level=1)).to_contain_text(fullname.split()[0])
            expect(specialist.locator(f'a[href="{talap}"]')).to_be_visible()
            assert not any("adapter-" in url for url in requests)
            assert not specialist.evaluate("sessionStorage.length")
            assert specialist.request.get(origin + "/api/admin/users").status == 403

            expect(specialist.locator('a[href="/cabinet"]')).to_have_count(0)
            specialist.goto(origin + "/cabinet")
            specialist.wait_for_url(origin + "/dashboard")
            assert specialist.request.get(origin + "/cabinet-assets/index.html").status == 404
            legacy_request = specialist.request.post(origin + "/api/service-requests", data={"kind": "planning"},
                                                      headers={"Origin": origin, "X-CSRF-Token": specialist_csrf})
            assert legacy_request.status == 201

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
            shortcuts = admin.locator(".admin-shortcuts .quick-links")
            assert shortcuts.get_by_role("link").count() == 5
            assert len(set(shortcuts.get_by_role("link").evaluate_all("(links) => links.map(link => link.offsetTop)"))) == 1
            rating_url = origin + "/api/admin/work-rating"
            table = admin.get_by_role("table", name="Жас мамандар рейтингі")
            expect(table).to_be_visible()
            rating = admin.request.get(rating_url).json()
            with Session(database) as db:
                expected_ids = set(db.scalars(select(User.public_id).where(User.role == "applicant")))
            assert {row["id"] for row in rating} == expected_ids
            assert next(row for row in rating if row["id"] == user["id"]) == {
                "id": user["id"], "name": fullname, "lesson": 0, "development": 0,
            }
            assert admin.request.get(origin + "/api/admin/statistics/top-users").status == 200
            assert admin.request.get(origin + "/api/specialist/lesson-pdfs").status == 403
            listing = admin.request.get(origin + f"/api/admin/users?q={username}&sort=activity").json()
            assert [item["id"] for item in listing["items"]] == [user["id"]]
            assert "email" not in listing["items"][0] and listing["items"][0]["requestCount"] == 1
            assert listing["items"][0]["hasPhoto"] is False
            detail = origin + f'/api/admin/users/{user["id"]}'
            assert admin.request.get(detail).json()["hasPhoto"] is False
            assert admin.request.get(detail + "/photo").status == 404
            assert admin.request.get(origin + f"/api/admin/users?q={admin_name}").json()["total"] == 1
            work_url = detail + "/work"
            specialist_headers = {"Origin": origin, "X-CSRF-Token": specialist_csrf}
            topic = "Патч-панель сынағы"
            draft = specialist.request.post(origin + "/api/specialist/plans", headers=specialist_headers,
                                            data={"fields": {"topic": topic, "goals": "Монтажды орындау"}, "stages": []})
            assert draft.status == 201
            uploaded = b"%PDF-1.7\n% portal fixture"
            development = specialist.request.post(origin + "/api/specialist/development", headers=specialist_headers,
                                                  multipart={
                                                      "record": '{"kind":"publications","title":"Портфолио сынағы"}',
                                                      "file": {"name": "portfolio.pdf", "mimeType": "application/pdf", "buffer": uploaded},
                                                  })
            assert development.status == 201, development.text()
            download_url = work_url + f'/development/{development.json()["id"]}/download'
            assert specialist.request.get(work_url).status == 403
            assert specialist.request.get(download_url).status == 403
            assert admin.request.get(work_url + "?kind=development").json()["total"] == 1
            assert admin.request.get(download_url).body() == uploaded
            reviews_url = origin + "/api/admin/submissions"
            headers = {"Origin": origin, "X-CSRF-Token": csrf}
            lesson_file = {
                "date": "2026-12-02", "courseGroup": "1-курс, RET-61b",
                "file": {"name": "lesson.pdf", "mimeType": "application/pdf", "buffer": uploaded},
            }
            lesson = specialist.request.post(origin + "/api/specialist/submissions/lessons", headers=specialist_headers,
                                             multipart=lesson_file)
            assert lesson.status == 201, lesson.text()
            lesson_path = f'{reviews_url}/{lesson.json()["id"]}'
            lesson_topic = "Патч-панельді жалғау"
            renamed = specialist.request.post(origin + "/api/specialist/submissions/lessons", headers=specialist_headers,
                                              multipart={**lesson_file, "topic": lesson_topic})
            assert renamed.status == 201 and renamed.json() == lesson.json()
            queue = admin.request.get(reviews_url, params={"owner": user["id"], "kind": "lesson"}).json()
            assert queue["total"] == 1 and queue["items"][0]["title"] == lesson_topic
            assert queue["items"][0]["fileName"] == "lesson.pdf"
            development_review = specialist.request.post(
                origin + f'/api/specialist/development/{development.json()["id"]}/submit', headers=specialist_headers)
            assert development_review.status == 201, development_review.text()
            dev_path = f'{reviews_url}/{development_review.json()["id"]}'
            assert specialist.request.get(reviews_url).status == 403
            assert admin.request.get(lesson_path + "/download").body() == uploaded
            assert admin.request.get(dev_path + "/download").body() == uploaded
            assert admin.request.post(lesson_path + "/decision", headers=headers,
                                      data={"decision": "rejected"}).status == 422
            rejection = {"decision": "rejected", "comment": "Тапсырмаға бағалау өлшемін қосыңыз."}
            assert admin.request.post(lesson_path + "/decision", headers=headers, data=rejection).status == 204
            approval = {"decision": "approved", "comment": "Қабылданды."}
            assert admin.request.post(dev_path + "/decision", headers=headers, data=approval).status == 204
            assert admin.request.post(dev_path + "/decision", headers=headers, data=approval).status == 204
            work = specialist.request.get(origin + "/api/specialist/submissions?kind=lesson").json()["items"][0]
            assert work["status"] == "rejected" and work["comment"] == rejection["comment"]
            score = specialist.request.get(origin + "/api/specialist/work-rating").json()
            assert score["lesson"] == 0 and score["development"] == 1
            with Session(database) as db, db.begin():
                old_date = datetime(2026, 1, 1)
                db.get(TeacherLessonDraft, draft.json()["id"]).updated_at = old_date
                reviewed = db.get(DevelopmentEntry, development.json()["id"])
                reviewed.updated_at = old_date
                db.add(DevelopmentEntry(owner_id=reviewed.owner_id, updated_at=old_date,
                                         record={"kind": "courses", "title": "Сақталған курс"}))
            score = specialist.request.get(origin + "/api/specialist/work-rating").json()
            assert score["lesson"] == 0 and score["development"] == 2
            resent = specialist.request.post(origin + "/api/specialist/submissions/lessons", headers=specialist_headers,
                                             multipart=lesson_file)
            assert resent.status == 201
            resent_path = f'{reviews_url}/{resent.json()["id"]}/decision'
            assert specialist.request.get(origin + "/api/specialist/work-rating").json()["lesson"] == 0
            assert admin.request.post(resent_path, headers=headers, data=approval).status == 204
            assert admin.request.post(resent_path, headers=headers, data=approval).status == 204
            chart = admin.request.get(rating_url).json()
            assert next(row for row in chart if row["id"] == user["id"])["lesson"] == 1
            assert specialist.request.get(origin + f'/api/applications/{lesson.json()["id"]}/documents').status == 404
            roster = origin + "/api/admin/staff-file"
            csv_file = b"name,group\r\nTeacher,1\r\n"
            result = admin.request.put(roster, headers=headers,
                                       multipart={"file": {"name": "staff.csv", "mimeType": "text/csv", "buffer": csv_file}})
            assert result.status == 200 and admin.request.get(roster + "/download").body() == csv_file
            assert email in admin.request.get(roster + "/export").body().decode("utf-8-sig")
            assert specialist.request.get(roster + "/download").status == 403
            photo = b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aGQ0AAAAASUVORK5CYII=")
            photo_url = origin + "/api/specialist/profile/photo"
            response = specialist.request.put(photo_url, headers=specialist_headers, multipart={
                "file": {"name": "portrait.png", "mimeType": "image/png", "buffer": photo},
            })
            assert response.status == 200 and response.json()["hasPhoto"]
            assert specialist.request.get(detail + "/photo").status == 403
            assert admin.request.get(detail).json()["hasPhoto"] is True
            admin_photo = admin.request.get(detail + "/photo")
            assert admin_photo.body() == photo and admin_photo.headers["cache-control"] == "no-store"
            specialist.reload()
            expect(specialist.locator(".welcome-photo img")).to_be_visible()
            assert specialist.locator(".welcome-photo img").evaluate("(image) => image.naturalWidth") == 1
            pdf = specialist.request.post(origin + "/api/specialist/lesson-start-pdfs", headers=specialist_headers,
                                          data={"fields": {"topic": topic, "date": "2026-12-02", "group": "Т-1"}, "language": "kk"})
            assert pdf.status == 201, pdf.text()
            pdf_id = pdf.json()["id"]
            with Session(database) as db, db.begin():
                db.get(TeacherPdf, pdf_id).created_at = datetime(2026, 1, 1)
            score = specialist.request.get(origin + "/api/specialist/work-rating").json()
            assert score["lesson"] == 1 and score["development"] == 2
            assert admin.request.get(work_url + "?kind=pdfs").json()["items"][0]["id"] == pdf_id
            assert admin.request.get(work_url + f"/pdfs/{pdf_id}/download").body().startswith(b"%PDF-")
            pending_title = "Әдістемелік семинар сынағы"
            pending = specialist.request.post(origin + "/api/specialist/development", headers=specialist_headers,
                                               data={"kind": "courses", "title": pending_title})
            assert pending.status == 201
            sent = specialist.request.post(origin + f'/api/specialist/development/{pending.json()["id"]}/submit',
                                            headers=specialist_headers)
            assert sent.status == 201
            admin.goto(origin + f'/admin/reviews?owner={user["id"]}')
            expect(admin.get_by_role("heading", name="Сабақ жоспарларын қарау")).to_be_visible()
            expect(admin.locator("main .admin-work-list li")).to_have_count(2)
            expect(admin.locator(".submission-status[data-status=approved]")).to_have_text("Қабылданды")
            expect(admin.locator(".submission-status[data-status=approved]")).to_have_css("color", "rgb(34, 104, 77)")
            expect(admin.locator(".submission-status[data-status=rejected]")).to_have_text("Қабылданбады")
            expect(admin.locator(".submission-status[data-status=rejected]")).to_have_css("color", "rgb(161, 45, 55)")
            expect(admin.get_by_text(pending_title, exact=True)).to_have_count(0)
            submitted = admin.request.get(reviews_url, params={"owner": user["id"], "kind": "lesson"}).json()
            assert submitted["total"] == 2 and all(row["kind"] == "lesson" for row in submitted["items"])
            admin.goto(origin + "/admin/users")
            admin.get_by_role("searchbox").fill(email)
            user_row = admin.get_by_role("button", name=re.compile(username))
            expect(user_row.locator("img")).to_have_js_property("naturalWidth", 1)
            user_row.click()
            profile = admin.get_by_role("dialog")
            expect(profile.get_by_text(email, exact=True)).to_be_visible()
            portrait = profile.locator(".specialist-profile img")
            expect(portrait).to_be_visible()
            expect(portrait).to_have_js_property("naturalWidth", 1)
            achievements = profile.get_by_role("region", name="Кәсіби жетістіктер")
            expect(profile.get_by_role("heading", name="Сабақ жоспары", exact=True)).to_be_visible()
            expect(profile.get_by_role("heading", name="Қарауға жіберілген жұмыстар")).to_be_visible()
            profile.locator("summary").filter(has_text=topic).click()
            expect(profile.get_by_text("Монтажды орындау", exact=True)).to_be_visible()
            achievements.get_by_text("Портфолио сынағы", exact=False).click()
            with admin.expect_download() as file:
                achievements.get_by_role("button", name="portfolio.pdf файлын жүктеп алу").click()
            assert Path(file.value.path()).read_bytes() == uploaded
            pending_row = profile.get_by_role("listitem").filter(has=admin.get_by_text(pending_title, exact=True)).filter(
                has=admin.get_by_role("button", name="Шешім беру"))
            pending_row.get_by_role("button", name="Шешім беру").click()
            decision_dialog = admin.get_by_role("dialog", name="Шешім беру")
            with admin.expect_response(lambda response: response.url.endswith(f'/submissions/{sent.json()["id"]}/decision')) as result:
                decision_dialog.get_by_role("button", name="Қол қою").click()
            assert result.value.status == 204
            history = admin.request.get(detail + "/requests").json()
            assert history["total"] == 1 and history["items"][0]["kind"] == "planning"
            assert admin.request.get(origin + "/api/admin/requests").json()["total"] >= 1
            headers = {"Origin": origin, "X-CSRF-Token": csrf}
            question = f"Сабақ жоспарына бағалау өлшемін қалай қосамын? {suffix}"
            specialist.goto(origin + "/dashboard?section=support")
            request_form = specialist.locator("#support-request")
            request_form.locator('[name="message"]').fill(question)
            with specialist.expect_response(lambda response: response.url.endswith("/api/specialist/requests")) as submitted:
                request_form.get_by_role("button", name="Сұрау жіберу").click()
            assert submitted.value.status == 201
            request_id = submitted.value.json()["id"]
            reply_url = origin + f"/api/admin/requests/{request_id}/reply"
            reply_text = f"Сабақ жоспарына бағалау өлшемдерін қосыңыз. {suffix}"
            assert specialist.request.put(reply_url, data={"message": reply_text},
                                          headers={"Origin": origin, "X-CSRF-Token": specialist_csrf}).status == 403
            assert admin.request.put(reply_url, data={"message": reply_text}).status == 403
            assert admin.request.put(reply_url, data={"message": "  "}, headers=headers).status == 422
            admin.goto(origin + "/admin/requests")
            admin.get_by_role("listitem").filter(has_text=question).get_by_role("button", name="Жауап беру").click()
            dialog = admin.get_by_role("dialog")
            dialog.get_by_label("Әдіскердің жауабы").fill(reply_text)
            dialog.get_by_role("button", name="Жауапты жіберу").click()
            expect(admin.get_by_text(reply_text, exact=True)).to_be_visible()
            reply = admin.request.put(reply_url, data={"message": reply_text}, headers=headers)
            assert reply.status == 200 and reply.json()["status"] == "closed"
            assert reply.json()["reply"]["message"] == reply_text
            assert admin.request.put(reply_url, data={"message": "Басқа жауап"}, headers=headers).status == 409

            specialist.goto(origin + "/dashboard?section=personal")
            expect(specialist.get_by_text(reply_text, exact=True)).to_be_visible()

            assert admin.request.patch(detail + "/status", data={"status": "blocked"}).status == 403
            blocked = admin.request.patch(detail + "/status", data={"status": "blocked"}, headers=headers)
            assert blocked.status == 200 and blocked.json()["status"] == "blocked"
            assert specialist.request.get(origin + "/api/auth/me").status == 401
            stop(process)
            process = start()
            assert admin.request.get(detail).json()["status"] == "blocked"
            assert admin.request.get(detail + "/requests").json()["items"][0]["reply"]["message"] == reply_text
            response = admin.request.patch(detail + "/status", data={"status": "active"}, headers=headers)
            assert response.status == 200, response.text()
            specialist.goto(origin)
            login(specialist, email, password)
            specialist.wait_for_url(origin + "/dashboard")
            admin.goto(origin + "/admin/settings")
            expect(admin.locator('a[href="/cabinet"]')).to_have_count(0)

            token = secrets.token_urlsafe(32)
            with Session(database) as db, db.begin():
                owner_id = db.scalar(select(User.id).where(User.username == username))
                db.add(PasswordResetToken(digest=digest(token), user_id=owner_id, expires_at=now() + timedelta(minutes=30)))
            recovery = browser.new_page()
            recovery.goto(origin)
            recovery.get_by_role("link", name="Құпиясөзді ұмыттыңыз ба?").click()
            expect(recovery.get_by_role("heading", name="Құпиясөзді қалпына келтіру")).to_be_visible()
            recovery.goto(origin + f"/cabinet#reset={token}")
            expect(recovery.get_by_role("heading", name="Жаңа құпиясөз")).to_be_visible()
            expect(recovery).to_have_url(origin + "/reset-password")
            new_password = "New lesson password"
            recovery.locator('[name="password"]').fill(new_password)
            recovery.get_by_role("button", name="Құпиясөзді өзгерту").click()
            expect(recovery.get_by_text("Құпиясөз өзгертілді. Жаңа құпиясөзбен кіріңіз.")).to_be_visible()
            recovery.get_by_role("link", name="Кіру бетіне оралу").click()
            login(recovery, username, new_password)
            recovery.wait_for_url(origin + "/dashboard")
            assert not failures, failures

    finally:
        stop(process)

    with Session(database) as db:
        stored = db.scalar(select(User).where(User.username == username))
        assert stored.public_id == user["id"] and stored.status == "active"
        service_request = db.scalar(select(ServiceRequest).where(ServiceRequest.public_id == request_id))
        assert service_request.user_id == stored.id and service_request.reply_message == reply_text
        reply_audit = db.scalars(select(AuditLog.action).where(
            AuditLog.subject_type == "service_request", AuditLog.subject_id == service_request.id
        )).all()
        assert reply_audit == ["request_replied"]
        audit = db.scalars(select(AuditLog.action).where(
            AuditLog.subject_type == "user", AuditLog.subject_id == stored.id
        ).order_by(AuditLog.id)).all()
        assert audit == ["specialist_blocked", "specialist_active", "password_reset"]
