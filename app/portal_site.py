import logging
import re
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import SQLAlchemyError

from app.portal_api import PortalError, make_portal_router
from app.teacher_documents import MAX_DOCUMENT_BODY

logger = logging.getLogger(__name__)


def is_portal_api(path: str) -> bool:
    return path.startswith(("/api/auth/", "/api/admin/users/", "/api/admin/statistics/", "/api/admin/requests/",
                            "/api/specialist/", "/api/admin/submissions/", "/api/admin/staff-file/")) or path in {
        "/api/admin/users", "/api/admin/statistics", "/api/admin/requests", "/api/service-requests",
        "/api/admin/submissions", "/api/admin/staff-file", "/api/admin/work-rating",
    }


def error_response(error: PortalError):
    body = {"code": error.code}
    if error.fields:
        body["fields"] = error.fields
    return JSONResponse({"error": body}, status_code=error.status, headers=error.headers)


class PortalBodyLimit:
    """Limit portal JSON bodies before validation, including chunked requests."""

    paths = re.compile(
        r"/api/(?:specialist/(?:assistant/replies|requests|lesson-pdfs|lesson-start-pdfs|plans(?:/[^/]+)?)"
        r"|admin/(?:requests/[^/]+/reply|submissions/[^/]+/decision))/?"
    )

    uploads = re.compile(r"/api/(?:specialist/(?:development(?:/[^/]+)?|submissions/lessons|profile/photo)|admin/staff-file)/?")

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if (scope["type"] != "http" or scope["method"] not in {"POST", "PATCH", "PUT"}
                or not (self.paths.fullmatch(scope["path"]) or self.uploads.fullmatch(scope["path"]))):
            return await self.app(scope, receive, send)

        limit = 11 * 1024 * 1024 if self.uploads.fullmatch(scope["path"]) else MAX_DOCUMENT_BODY

        async def reject():
            response = error_response(PortalError(413, "PAYLOAD_TOO_LARGE"))
            await response(scope, receive, send)

        for name, value in scope["headers"]:
            if name == b"content-length" and value.isdigit():
                if len(value) > 9 or int(value) > limit:
                    return await reject()

        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            if len(body) + len(chunk) > limit:
                return await reject()
            body.extend(chunk)
            if not message.get("more_body", False):
                break

        async def receive_buffered():
            nonlocal body
            if body is None:
                return await receive()
            payload, body = bytes(body), None
            return {"type": "http.request", "body": payload, "more_body": False}

        await self.app(scope, receive_buffered, send)


def mount_portal(app: FastAPI, site: Path, get_db):
    app.add_middleware(PortalBodyLimit)
    app.include_router(make_portal_router(get_db))
    app.mount("/assets", StaticFiles(directory=site / "assets"), name="portal-assets")

    @app.exception_handler(PortalError)
    async def portal_error(_request: Request, error: PortalError):
        return error_response(error)

    @app.exception_handler(SQLAlchemyError)
    async def database_error(request: Request, error: SQLAlchemyError):
        logger.error("Database request failed: %s (%s)", request.url.path, type(error).__name__)
        if is_portal_api(request.url.path):
            return error_response(PortalError(500, "INTERNAL_ERROR"))
        return JSONResponse({"detail": "Дерекқор сұрауы орындалмады"}, status_code=500)

    @app.exception_handler(RequestValidationError)
    async def bad_input(request: Request, error: RequestValidationError):
        if not is_portal_api(request.url.path):
            # Avoid returning raw values such as passwords in validation responses.
            return JSONResponse({"detail": "Енгізілген деректерді тексеріңіз"}, status_code=422)
        formats = {
            "fullName": "nameFormat", "email": "emailFormat", "username": "usernameFormat",
            "password": "passwordFormat",
        }
        fields = {}
        for item in error.errors():
            location = item["loc"]
            if len(location) != 2 or location[0] != "body" or location[1] not in {*formats, "identifier"}:
                continue
            name = location[1]
            if item["type"] == "missing":
                fields[name] = "required"
            elif item["type"] == "string_too_long":
                fields[name] = "tooLong"
            elif name in formats:
                fields[name] = formats[name]
        return error_response(PortalError(422, "VALIDATION_FAILED", fields))

    @app.api_route("/favicon.svg", methods=["GET", "HEAD"], include_in_schema=False)
    def favicon():
        return FileResponse(site / "favicon.svg")

    @app.api_route("/", methods=["GET", "HEAD"], include_in_schema=False)
    @app.get("/register", include_in_schema=False)
    @app.get("/reset-password", include_in_schema=False)
    @app.get("/dashboard", include_in_schema=False)
    @app.get("/admin", include_in_schema=False)
    @app.get("/admin/{page:path}", include_in_schema=False)
    def shell():
        return FileResponse(site / "index.html", headers={"Cache-Control": "no-store"})
