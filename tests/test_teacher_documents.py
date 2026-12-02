import os
import socket
import subprocess
import sys
import time
from contextlib import contextmanager
from io import BytesIO
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.import_lesson_reviews import import_lesson_reviews
from app.main import create_app
from app.models import TeacherPdf, User
from test_mysql import PASSWORD, database, settings

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "Jas-Maman-demo-win-x64" / "site"
LESSONS = "/api/specialist/lesson-pdfs"
STARTS = "/api/specialist/lesson-start-pdfs"
DRAFTS = "/api/specialist/plans"
NAME = "Әсел Ғалымқызы Қоңырова"
LETTERS = "Ә Ғ Қ Ң Ө Ұ Ү Һ І"
START_FIELDS = {"topic": LETTERS, "group": "Т-21", "date": "2026-11-25"}


def login(client):
    username = "teacher-" + uuid4().hex[:12]
    origin = str(client.base_url).rstrip("/")
    guest = client.get("/api/auth/me")
    registration = client.post("/api/auth/register", headers={
        "Origin": origin, "X-CSRF-Token": guest.headers["x-csrf-token"],
    }, json={"fullName": NAME, "email": f"{username}@example.com", "username": username, "password": PASSWORD})
    assert registration.status_code == 201, registration.text
    assert registration.json()["role"] == "specialist"
    guest = client.get("/api/auth/me")
    session = client.post("/api/auth/login", headers={
        "Origin": origin, "X-CSRF-Token": guest.headers["x-csrf-token"],
    }, json={"identifier": username, "password": PASSWORD})
    assert session.status_code == 200, session.text
    return username, {"Origin": origin, "X-CSRF-Token": session.headers["x-csrf-token"]}


def read_text(content):
    document = PdfReader(BytesIO(content))
    pages = []
    for page in document.pages:
        assert float(page.mediabox.width) == pytest.approx(595.28, abs=.02)
        assert float(page.mediabox.height) == pytest.approx(841.89, abs=.02)
        pages.append(page.extract_text())
        assert len(pages[-1].strip()) > 10
    fonts = document.pages[0]["/Resources"]["/Font"]
    noto_fonts = [font.get_object() for font in fonts.values() if "NotoSans" in str(font.get_object()["/BaseFont"])]
    assert noto_fonts and all("/FontFile2" in font["/FontDescriptor"] for font in noto_fonts)
    return "\n".join(pages), len(pages)


def test_teacher_pdf_mysql_ownership_validation_and_storage(settings, database, tmp_path, monkeypatch):
    config = settings.model_copy(update={"upload_dir": tmp_path, "app_origin": "http://testserver", "cookie_secure": False})
    app = create_app(config, portal_site=SITE)
    with TestClient(app) as client, TestClient(app) as stranger:
        assert client.get(LESSONS).status_code == 401
        username, headers = login(client)
        _, other_headers = login(stranger)
        payload = {"fields": START_FIELDS, "language": "ru"}
        assert client.post(STARTS, json=payload).status_code == 403
        assert client.post(STARTS, headers=headers, json={**payload, "ownerId": "other"}).status_code == 422
        assert client.post(STARTS, headers=headers, json={
            **payload, "fields": {**START_FIELDS, "teacher": "Чужое имя"},
        }).status_code == 422
        for fields in ({"date": "2026-02-30"}, {"date": 0}, {"date": "20261125"}, {"group": " "}):
            assert client.post(STARTS, headers=headers, json={
                **payload, "fields": {**START_FIELDS, **fields},
            }).status_code == 422
        too_large = b" " * (512 * 1024 + 1)
        response = client.post(STARTS, headers=headers, content=too_large)
        assert response.status_code == 413 and response.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"
        assert client.post(STARTS, headers=headers, content=iter((too_large[:350000], too_large[350000:]))).status_code == 413

        with monkeypatch.context() as failure:
            def disk_error(*args):
                raise OSError("fixture storage failure")

            failure.setattr("app.teacher_documents.write_teacher_pdf", disk_error)
            assert client.post(STARTS, headers=headers, json=payload).status_code == 500
            assert client.get(STARTS).json() == []
            assert not list(tmp_path.glob("teacher-*.pdf"))

        result = client.post(STARTS, headers=headers, json=payload)
        assert result.status_code == 201, result.text
        start = result.json()
        url = f"{STARTS}/{start['id']}"
        assert set(start) == {"id", "kind", "title", "sizeBytes", "createdAt", "language"}
        assert start["kind"] == "start"
        assert stranger.get(STARTS).json() == []
        assert stranger.get(url + "/download").status_code == 404
        assert stranger.delete(url, headers=other_headers).status_code == 404
        assert client.get(f"{LESSONS}/{start['id']}/download").status_code == 404
        assert client.get(STARTS + "/not-a-uuid/download").status_code == 422

        response = client.get(url + "/download")
        assert response.headers["content-type"] == "application/pdf"
        assert response.headers["cache-control"] == "no-store"
        assert len(response.content) == start["sizeBytes"]
        words, count = read_text(response.content)
        assert count == 1 and LETTERS in words and NAME in words and "Лист начала занятия" in words
        assert "25.11.2026" in words

        stage = dict(name="Талдау", minutes=15, teacher=("Әдіс пен тапсырманы түсіндіру. " * 61) + "СОҢҒЫЖОЛ",
                     learner="Есеп шығару", assessment="", resources="")
        lesson = {"language": "kk", "fields": {
            **START_FIELDS, "organization": "Білім беру ұйымы", "discipline": "Физика",
            "course": "2", "lessonType": "Практика", "goals": "Мәтін <b> & белгі",
            "resources": "Оқулық", "outcomes": ("Күтілетін нәтижені қолдану. " * 141) + " ТЕКСЕРУ",
        }, "stages": [stage]}
        assert client.post(LESSONS, headers=headers, json={**lesson, "stages": [{**stage, "name": ""}]}).status_code == 422
        result = client.post(LESSONS, headers=headers, json=lesson)
        assert result.status_code == 201, result.text
        plan = result.json()
        response = client.get(f"{LESSONS}/{plan['id']}/download")
        assert response.status_code == 200, response.text
        words, count = read_text(response.content)
        assert count > 1 and all(value in words for value in (LETTERS, NAME, "СОҢҒЫЖОЛ", "ТЕКСЕРУ", "<b> &"))
        assert [item["id"] for item in client.get(LESSONS).json()] == [plan["id"]]
        assert [item["id"] for item in client.get(STARTS).json()] == [start["id"]]
        submit_path = f"/api/specialist/submissions/lessons/{plan['id']}"
        assert stranger.post(submit_path, headers=other_headers).status_code == 404
        first_submission = client.post(submit_path, headers=headers)
        assert first_submission.status_code == 201, first_submission.text
        assert client.post(submit_path, headers=headers).json() == first_submission.json()
        history = client.get("/api/specialist/submissions?kind=lesson").json()
        assert history["total"] == 1 and history["items"][0]["detail"]["courseGroup"] == "2, Т-21"
        assert client.get(f'/api/specialist/submissions/{first_submission.json()["id"]}/download').content == response.content

        draft_data = {"fields": {"topic": "Черновик"}, "stages": []}
        result = client.post(DRAFTS, headers=headers, json=draft_data)
        assert result.status_code == 201, result.text
        draft_url = f"{DRAFTS}/{result.json()['id']}"
        assert stranger.patch(draft_url, headers=other_headers, json=draft_data).status_code == 404
        updated = client.patch(draft_url, headers=headers, json={**draft_data, "fields": {"topic": "Жаңа тақырып"}})
        assert updated.status_code == 200 and updated.json()["fields"]["topic"] == "Жаңа тақырып"

        with Session(database) as db:
            row = db.get(TeacherPdf, start["id"])
            assert row.snapshot["teacher"] == NAME and row.snapshot["fields"]["topic"] == LETTERS
            key = row.storage_key
        assert (tmp_path / key).is_file()
        assert client.delete(url).status_code == 403
        assert client.delete(url, headers=headers).status_code == 204
        assert not (tmp_path / key).exists() and client.get(url + "/download").status_code == 404
        assert client.post("/api/auth/logout", headers=headers).status_code == 204
        assert client.get(LESSONS).status_code == 401

    with TestClient(create_app(config, portal_site=SITE)) as client:
        guest = client.get("/api/auth/me")
        assert client.post("/api/auth/login", headers={
            "Origin": "http://testserver", "X-CSRF-Token": guest.headers["x-csrf-token"],
        }, json={"identifier": username, "password": PASSWORD}).status_code == 200
        assert client.get(f"{LESSONS}/{plan['id']}/download").status_code == 200
        assert client.get(DRAFTS).json()[0]["fields"]["topic"] == "Жаңа тақырып"
        assert client.get(STARTS).json() == []


def test_database_pdf_survives_empty_upload_directory(settings, database, tmp_path):
    config = settings.model_copy(update={
        "upload_dir": tmp_path / "first", "upload_storage": "database",
        "app_origin": "http://testserver", "cookie_secure": False,
    })
    with TestClient(create_app(config, portal_site=SITE)) as client:
        _, headers = login(client)
        result = client.post(STARTS, headers=headers, json={"fields": START_FIELDS, "language": "kk"})
        assert result.status_code == 201, result.text
        document_id = result.json()["id"]
        cookies = dict(client.cookies)
    assert not list(config.upload_dir.iterdir())

    fresh = config.model_copy(update={"upload_dir": tmp_path / "second"})
    with TestClient(create_app(fresh, portal_site=SITE), cookies=cookies) as client:
        path = f"{STARTS}/{document_id}"
        result = client.get(path + "/download")
        assert result.status_code == 200 and LETTERS in read_text(result.content)[0]
        assert client.delete(path, headers=headers).status_code == 204
        assert client.get(path + "/download").status_code == 404
    with Session(database) as db:
        assert db.get(TeacherPdf, document_id).content is None


@contextmanager
def running_portal(origin, port, settings, directory):
    log_file = directory / "teacher-portal.log"
    env = {
        **os.environ, "DB_HOST": settings.db_host, "DB_PORT": str(settings.db_port),
        "DB_NAME": settings.db_name, "DB_USER": settings.db_user, "COOKIE_SECURE": "false",
        "DB_PASSWORD": settings.db_password.get_secret_value(), "APP_ORIGIN": origin,
        "UPLOAD_DIR": str(directory / "private_uploads"),
    }
    with log_file.open("ab") as log:
        server = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "app.main:create_portal_app", "--factory",
             "--host", "127.0.0.1", "--port", str(port)], cwd=ROOT, env=env, stdout=log, stderr=log,
        )
    try:
        for _ in range(100):
            if server.poll() is not None:
                break
            try:
                if httpx.get(origin + "/api/health", timeout=1).status_code == 200:
                    break
            except httpx.RequestError:
                pass
            time.sleep(.1)
        else:
            pytest.fail(log_file.read_text(encoding="utf-8", errors="replace"))
        if server.poll() is not None:
            pytest.fail(log_file.read_text(encoding="utf-8", errors="replace"))
        yield
    finally:
        if server.poll() is None:
            server.terminate()
            server.wait(timeout=15)


def test_lesson_upload_and_existing_pdf_browser_after_restart(settings, database, tmp_path):
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    origin = f"http://127.0.0.1:{port}"
    lesson_title = "Қазақша сабақ жоспары"
    errors = []

    def browser_login(page, username):
        page.goto(origin)
        page.locator('[name="identifier"]').fill(username)
        page.locator('[name="password"]').fill(PASSWORD)
        page.locator('form button[type="submit"]').click()
        page.wait_for_url(origin + "/dashboard")

    with sync_playwright() as playwright:
        channel = os.environ.get("ZHAS_BROWSER_CHANNEL")
        browser = playwright.chromium.launch(**({"channel": channel} if channel else {}))
        first = browser.new_page(viewport={"width": 1440, "height": 900})
        first.on("pageerror", lambda error: errors.append(str(error)))
        with running_portal(origin, port, settings, tmp_path):
            with httpx.Client(base_url=origin) as client:
                username, headers = login(client)
                saved = {"fields": {
                    **START_FIELDS, "topic": lesson_title, "courseGroup": "2-курс, Т-21", "discipline": "Технология",
                    "lessonType": "Практика", "goals": "Мәтінді оқу", "outcomes": "Білімді қолдану", "resources": "Оқу құралы",
                }, "stages": [{"name": "Кіріспе", "planned": "Құралдарды дайындау",
                               "teacher": "Жалғауды көрсету", "learner": "Кабельді жалғау", "assessment": "", "resources": ""}]}
                legacy_draft = client.post(DRAFTS, headers=headers, json=saved)
                assert legacy_draft.status_code == 201
                existing_pdf = client.post(LESSONS, headers=headers, json={**saved, "language": "kk"})
                assert existing_pdf.status_code == 201
                no_pdf = client.post(DRAFTS, headers=headers, json={
                    **saved, "fields": {**saved["fields"], "topic": "Бұрын сақталған жоспар"},
                })
                assert no_pdf.status_code == 201
                metadata_only = client.post(DRAFTS, headers=headers, json={
                    "fields": {"topic": "Толтырылмаған жоба", "date": "2026-11-25", "courseGroup": "Т-21"}, "stages": [],
                })
                assert metadata_only.status_code == 201
                with Session(database) as db, db.begin():
                    owner_id = db.scalar(select(User.id).where(User.username == username))
                    assert import_lesson_reviews(db, tmp_path / "private_uploads", owner_id=owner_id) == (1, 1)
                with Session(database) as db, db.begin():
                    assert import_lesson_reviews(db, tmp_path / "private_uploads", owner_id=owner_id) == (0, 0)
                history = client.get("/api/specialist/submissions?kind=lesson").json()
                assert {row["title"] for row in history["items"]} == {lesson_title, "Бұрын сақталған жоспар"}
                assert all(row["status"] == "submitted" for row in history["items"])
                assert client.get("/api/specialist/work-rating").json()["lesson"] == 0
            browser_login(first, username)
            first.get_by_role("link", name="Жаңа жоспар", exact=True).click()
            date_field = first.get_by_label("Күні", exact=True)
            course_group = first.get_by_label("Курс, топ", exact=True)
            topic = first.get_by_label("Сабақтың тақырыбы", exact=True)
            expect(first.locator(".teacher-document-form").get_by_role("textbox")).to_have_count(3)
            expect(first.get_by_role("heading", name="Сабақ мазмұны")).to_have_count(0)
            expect(first.get_by_role("table")).to_have_count(0)
            expect(first.get_by_role("button", name="PDF жасау")).to_have_count(0)
            expect(first.get_by_role("button", name="Қарауға жіберу")).to_have_count(0)
            expect(first.locator(".teacher-document-form button[type=submit]")).to_have_count(1)
            expect(first.get_by_label("Сабақ жоспарының файлы", exact=False)).to_have_count(1)
            upload = first.get_by_role("region", name="Сабақ жоспарын жүктеу")
            assert upload.bounding_box()["y"] > course_group.bounding_box()["y"]
            assert upload.bounding_box()["x"] == date_field.bounding_box()["x"]
            first.get_by_role("button", name="Патч-панель сабағының үлгісі").click()
            expect(course_group).to_have_value("1-курс, RET-61b")
            expect(date_field).to_have_value("17.11.2026")
            first.get_by_role("button", name="Жаңа жоспар", exact=True).click()
            expect(course_group).to_have_value("")
            expect(date_field).to_have_value("")
            expect(topic).to_have_value("")
            templates = first.get_by_role("complementary", name="Сабақ жоспарының үлгілері")
            expect(templates.get_by_role("listitem")).to_have_count(5)
            expect(first.get_by_text("Жоспар жобасын ашу", exact=True)).to_have_count(0)
            first.goto(origin + "/dashboard?section=personal")
            first.get_by_role("link", name=lesson_title, exact=True).click()
            expect(course_group).to_have_value("2-курс, Т-21")
            expect(date_field).to_have_attribute("placeholder", "КК.АА.ЖЖЖЖ")
            date_field.fill("30.02.2026")
            first.get_by_role("button", name="Сақтау", exact=True).click()
            expect(first.get_by_text("Дұрыс күнді КК.АА.ЖЖЖЖ пішімінде енгізіңіз.")).to_be_visible()
            date_field.fill("26.11.2026")
            topic.fill("Жаңартылған сабақ тақырыбы")
            first.get_by_role("button", name="Сақтау", exact=True).click()
            expect(first.get_by_text("Сабақ жоспары сақталды.")).to_be_visible()
            snapshot = next(row for row in first.request.get(origin + DRAFTS).json() if row["id"] == legacy_draft.json()["id"])
            assert snapshot["fields"]["date"] == "2026-11-26" and snapshot["stages"][0]["planned"] == "Құралдарды дайындау"
            assert snapshot["fields"]["topic"] == "Жаңартылған сабақ тақырыбы"
            first.reload()
            expect(date_field).to_have_value("26.11.2026")
            expect(course_group).to_have_value("2-курс, Т-21")
            expect(topic).to_have_value("Жаңартылған сабақ тақырыбы")
            listing = first.locator(".teacher-pdf-list")
            expect(listing.get_by_text(lesson_title, exact=True)).to_be_visible()
            assert listing.bounding_box()["x"] > first.locator(".teacher-document-form").bounding_box()["x"]
            with first.expect_download() as download:
                listing.get_by_role("button", name="PDF жүктеп алу").click()
            words = read_text(Path(download.value.path()).read_bytes())[0]
            assert NAME in words and "25.11.2026" in words and "2-курс, Т-21" in words
            first.get_by_label("Сабақ жоспарының файлы", exact=False).set_input_files({
                "name": "uploaded-lesson.pdf", "mimeType": "application/pdf", "buffer": Path(download.value.path()).read_bytes(),
            })
            upload_form = first.locator("form").filter(has=first.get_by_role("heading", name="Сабақ жоспарын жүктеу"))
            draft_count = len(first.request.get(origin + DRAFTS).json())
            with first.expect_response(lambda response: response.url.endswith("/api/specialist/submissions/lessons")
                                       and response.request.method == "POST") as submission:
                upload_form.get_by_role("button", name="Сақтау", exact=True).click()
            assert submission.value.status == 201
            expect(first.get_by_text("Сабақ жоспары сақталды және әкімшіге көрінеді.")).to_be_visible()
            history_panel = first.locator("section").filter(
                has=first.get_by_role("heading", name="Қарауға жіберілген жұмыстар"))
            expect(history_panel.get_by_text("Жаңартылған сабақ тақырыбы", exact=True)).to_be_visible()
            expect(history_panel.get_by_role("button", name="uploaded-lesson.pdf файлын жүктеп алу")).to_be_visible()
            assert len(first.request.get(origin + DRAFTS).json()) == draft_count
            expect(first.get_by_label("Сабақ жоспарының файлы", exact=False)).to_have_value("")
            expect(date_field).to_have_value("26.11.2026")
            expect(course_group).to_have_value("2-курс, Т-21")

            expect(first.locator('nav a[href*="lesson-start"]')).to_have_count(0)
            first.goto(origin + "/dashboard?section=lesson-start")
            expect(first.locator(".teacher-document-form")).to_have_count(0)
            first.close()

        with running_portal(origin, port, settings, tmp_path):
            mobile = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
                                      color_scheme="dark")
            mobile.add_init_script("localStorage.setItem('jas-maman:theme', 'dark')")
            mobile.on("pageerror", lambda error: errors.append(str(error)))
            browser_login(mobile, username)
            mobile.goto(origin + "/dashboard?section=lesson")
            listing = mobile.locator(".teacher-pdf-list")
            expect(listing.get_by_text(lesson_title)).to_be_visible()
            expect(mobile.locator(".teacher-document-form").get_by_role("textbox")).to_have_count(3)
            assert listing.bounding_box()["y"] > mobile.locator(".teacher-document-form").bounding_box()["y"]
            assert mobile.evaluate("document.documentElement.scrollWidth === window.innerWidth")
            expect(mobile.locator("html")).to_have_css("color-scheme", "light")
            with mobile.expect_download() as download:
                listing.get_by_role("button", name="PDF жүктеп алу").click()
            assert NAME in read_text(Path(download.value.path()).read_bytes())[0]
            listing.get_by_role("button", name="PDF құжатын жою").click()
            mobile.get_by_role("dialog").get_by_role("button", name="Жою", exact=True).click()
            expect(listing.get_by_text(lesson_title)).to_have_count(0)
            assert mobile.request.get(origin + LESSONS).json() == []
        browser.close()
    assert not errors, errors
