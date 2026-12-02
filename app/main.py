import logging
import secrets
from contextlib import asynccontextmanager
from datetime import timedelta
from pathlib import Path
from typing import Annotated
from urllib.parse import quote

from fastapi import BackgroundTasks, Depends, FastAPI, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app import schemas
from app.auth import (
    cookie_name, current_user, digest, dummy_hash, hasher, now, password_matches,
    send_reset_email, session_digest, set_session,
)
from app.config import Settings
from app.db import make_engine
from app.models import (
    Application, AuditLog, Document, DocumentReview, LoginSession, Notification,
    PasswordResetToken, User, UserProfile,
)
from app.storage import MAX_SIZE, save_upload
from app.portal_files import is_portal_record, portal_marker

STATIC = Path(__file__).with_name("static").resolve()
logger = logging.getLogger(__name__)


def get_db(request: Request):
    with request.app.state.sessions() as db:
        yield db


Db = Annotated[Session, Depends(get_db)]


def signed_in(request: Request, db: Db) -> User:
    return current_user(request, db)


Member = Annotated[User, Depends(signed_in)]


def require_admin(user: Member) -> User:
    if user.role != "admin":
        raise HTTPException(403, "Әкімші рұқсаты қажет")
    return user


Admin = Annotated[User, Depends(require_admin)]


def audit(db: Session, actor: int, action: str, kind: str, identifier: int) -> None:
    db.add(AuditLog(actor_id=actor, action=action, subject_type=kind, subject_id=identifier))


def lock_application(db: Session, identifier: int) -> Application:
    item = db.get(Application, identifier, with_for_update=True)
    if item is None or is_portal_record(db, item):
        raise HTTPException(404, "Өтінім табылмады")
    return item


def check_pending(item: Application) -> None:
    if item.status != "submitted":
        raise HTTPException(409, "Өтінім қаралып қойған")


def fields(item, *names):
    return {name: getattr(item, name) for name in names}


def application_data(item: Application) -> dict:
    return fields(item, "id", "title", "statement", "status", "created_at", "decision_note")


def document_data(doc: Document, review: DocumentReview | None) -> dict:
    return {
        **fields(doc, "id", "application_id", "original_name", "size_bytes"),
        "decision": review.decision if review else None,
        "note": review.note if review else None,
    }


def deliver_recovery(settings: Settings, address: str, token: str) -> None:
    try:
        send_reset_email(settings, address, token)
    except Exception:
        logger.error("Password recovery email delivery failed")


def create_app(settings: Settings | None = None, portal_site: Path | None = None) -> FastAPI:
    settings = settings or Settings()
    engine = make_engine(settings)
    storage = settings.upload_dir.resolve()
    public_dirs = [STATIC]
    if portal_site:
        public_dirs.append(portal_site.resolve())
    if any(storage == path or path in storage.parents or storage in path.parents for path in public_dirs):
        raise ValueError("UPLOAD_DIR must be separate from public assets and their parent directories")

    @asynccontextmanager
    async def lifespan(_app):
        storage.mkdir(mode=0o700, parents=True, exist_ok=True)
        try:
            yield
        finally:
            engine.dispose()

    app = FastAPI(title="METHOD SPACE", lifespan=lifespan)
    app.state.settings = settings
    app.state.sessions = sessionmaker(engine, expire_on_commit=False)
    if portal_site:
        from app.portal_site import mount_portal, is_portal_api

        mount_portal(app, portal_site, get_db)
    else:
        app.mount("/cabinet-assets", StaticFiles(directory=STATIC), name="cabinet-assets")

    @app.middleware("http")
    async def protect_requests(request: Request, call_next):
        portal_request = portal_site is not None and is_portal_api(request.url.path)
        if not portal_request and request.url.path.startswith("/api/") and request.method not in {"GET", "HEAD", "OPTIONS"}:
            origin = request.headers.get("origin")
            if request.headers.get("x-zhas-request") != "1" or (
                origin is not None and origin != settings.app_origin
            ):
                return JSONResponse({"detail": "Сұрауға рұқсат жоқ"}, status_code=403)
            if request.headers.get("content-type", "").startswith("multipart/form-data"):
                length = request.headers.get("content-length", "")
                if not length.isascii() or not length.isdecimal() or len(length) > 9:
                    return JSONResponse({"detail": "Сұрау көлемі қажет"}, status_code=411)
                if int(length) > MAX_SIZE + 65536:
                    return JSONResponse({"detail": "Файл тым үлкен"}, status_code=413)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        )
        if portal_site and not request.url.path.startswith("/api/"):
            response.headers["Content-Security-Policy"] += "; style-src-attr 'unsafe-inline'; img-src 'self' blob:"
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/cabinet", include_in_schema=False)
    def home():
        if portal_site:
            return RedirectResponse("/", status_code=302)
        return FileResponse(STATIC / "index.html")

    if not portal_site:
        app.add_api_route("/", home, include_in_schema=False)
        app.add_api_route("/reset-password", home, include_in_schema=False)

    @app.get("/api/health")
    def health(db: Db):
        try:
            db.execute(text("SELECT id FROM users LIMIT 1"))
        except (SQLAlchemyError, RuntimeError):
            raise HTTPException(503, "Дерекқор қолжетімсіз") from None
        return {"status": "ok"}

    @app.post("/api/register", status_code=201)
    def register(data: schemas.Register, response: Response, db: Db):
        user = User(email=data.email.lower(), password_hash=hasher.hash(data.password),
                    profile=UserProfile(full_name=data.full_name))
        db.add(user)
        try:
            db.flush()
        except IntegrityError as error:
            if error.orig.args[0] == 1062:
                raise HTTPException(409, "Бұл email тіркелген") from None
            raise
        set_session(db, response, user, settings)
        return {"id": user.id}

    @app.post("/api/login")
    def login(data: schemas.Login, response: Response, db: Db):
        user = db.scalar(select(User).where(User.email == data.email.lower()))
        if not password_matches(data.password, user.password_hash if user else dummy_hash) or user is None:
            raise HTTPException(401, "Email немесе құпиясөз қате")
        original_hash = user.password_hash
        user = db.get(User, user.id, populate_existing=True, with_for_update=True)
        if user.status != "active" or user.password_hash != original_hash:
            raise HTTPException(401, "Email немесе құпиясөз қате")
        set_session(db, response, user, settings)
        return {"id": user.id}

    @app.post("/api/logout", status_code=204)
    def logout(request: Request, response: Response, db: Db, _user: Member):
        session = db.get(LoginSession, session_digest(request))
        session.revoked_at = now()
        db.commit()
        response.delete_cookie(cookie_name(settings.cookie_secure), httponly=True,
                               secure=settings.cookie_secure, samesite="lax")

    @app.post("/api/password/recover", status_code=202)
    def recover(data: schemas.Recovery, tasks: BackgroundTasks, db: Db):
        if not all((settings.smtp_host, settings.smtp_from, settings.smtp_user,
                    settings.smtp_password.get_secret_value())):
            raise HTTPException(503, "Құпиясөзді қалпына келтіру қызметі бапталмаған")
        user = db.scalar(select(User).where(User.email == data.email.lower()).with_for_update())
        if user:
            timestamp = now()
            recent = db.scalar(select(PasswordResetToken.digest).where(
                PasswordResetToken.user_id == user.id,
                PasswordResetToken.created_at >= timestamp - timedelta(minutes=2),
            ).limit(1))
            if not recent:
                token = secrets.token_urlsafe(32)
                db.add(PasswordResetToken(digest=digest(token), user_id=user.id,
                                          expires_at=timestamp + timedelta(minutes=30)))
                db.commit()
                tasks.add_task(deliver_recovery, settings, user.email, token)
        return {"accepted": True}

    @app.post("/api/password/reset", status_code=204)
    def reset(data: schemas.Reset, db: Db):
        key = digest(data.token)
        owner = db.scalar(select(PasswordResetToken.user_id).where(PasswordResetToken.digest == key))
        if owner is None:
            raise HTTPException(400, "Сілтеме жарамсыз немесе мерзімі өткен")
        user = db.get(User, owner, with_for_update=True)
        token = db.get(PasswordResetToken, key, with_for_update=True)
        timestamp = now()
        if token.used_at is not None or token.expires_at <= timestamp:
            raise HTTPException(400, "Сілтеме жарамсыз немесе мерзімі өткен")
        active = db.scalars(select(PasswordResetToken).where(
            PasswordResetToken.user_id == owner, PasswordResetToken.used_at.is_(None),
            PasswordResetToken.expires_at > timestamp,
        ).with_for_update()).all()
        for item in active:
            item.used_at = timestamp
        user.password_hash = hasher.hash(data.password)
        user.session_version += 1
        audit(db, user.id, "password_reset", "user", user.id)
        db.commit()

    @app.get("/api/me")
    def me(user: Member):
        return {
            **fields(user, "id", "email", "role"),
            **fields(user.profile, "full_name", "phone", "city", "language"),
        }

    @app.put("/api/me")
    def update_profile(data: schemas.Profile, db: Db, user: Member):
        for name, value in data.model_dump().items():
            setattr(user.profile, name, value)
        db.commit()
        return me(user)

    @app.get("/api/applications")
    def applications(db: Db, user: Member, before: int | None = None):
        query = select(Application).where(Application.user_id == user.id,
                                          ~select(AuditLog.id).where(portal_marker()).exists())
        if before is not None:
            query = query.where(Application.id < before)
        return [application_data(item) for item in db.scalars(query.order_by(Application.id.desc()).limit(50))]

    @app.post("/api/applications", status_code=201)
    def submit(data: schemas.Submission, db: Db, user: Member):
        item = Application(user_id=user.id, **data.model_dump())
        db.add(item)
        db.flush()
        audit(db, user.id, "application_submitted", "application", item.id)
        db.commit()
        return application_data(item)

    @app.get("/api/applications/{identifier}/documents")
    def documents(identifier: int, db: Db, user: Member):
        item = db.get(Application, identifier)
        if item is None or (item.user_id != user.id and user.role != "admin") or is_portal_record(db, item):
            raise HTTPException(404, "Өтінім табылмады")
        rows = db.execute(select(Document, DocumentReview).outerjoin(DocumentReview).where(
            Document.application_id == identifier
        ).order_by(Document.id.desc()))
        return [document_data(doc, review) for doc, review in rows]

    @app.post("/api/applications/{identifier}/documents", status_code=201)
    def upload(identifier: int, db: Db, user: Member, file: Annotated[UploadFile, File()]):
        item = lock_application(db, identifier)
        if item.user_id != user.id:
            raise HTTPException(404, "Өтінім табылмады")
        check_pending(item)
        key, name, mime, size = save_upload(storage, file)
        doc = Document(user_id=user.id, application_id=identifier, original_name=name,
                       storage_key=key, content_type=mime, size_bytes=size)
        try:
            if settings.upload_storage == "database":
                doc.content = (storage / key).read_bytes()
                (storage / key).unlink()
            db.add(doc)
            db.flush()
            audit(db, user.id, "document_uploaded", "document", doc.id)
            db.flush()
        except Exception:
            (storage / key).unlink(missing_ok=True)
            raise
        # If COMMIT acknowledgement is lost, retain the file for reconciliation.
        db.commit()
        return document_data(doc, None)

    @app.get("/api/documents/{identifier}/download")
    def download(identifier: int, db: Db, user: Member):
        doc = db.get(Document, identifier)
        if doc is None or (doc.user_id != user.id and user.role != "admin") or is_portal_record(db, doc.application):
            raise HTTPException(404, "Құжат табылмады")
        if doc.content is not None:
            return Response(doc.content, media_type=doc.content_type, headers={
                "Content-Disposition": f"attachment; filename*=UTF-8''{quote(doc.original_name, safe='')}",
            })
        path = storage / doc.storage_key
        if path.is_symlink() or not path.is_file():
            raise HTTPException(404, "Файл табылмады")
        return FileResponse(path, media_type=doc.content_type, filename=doc.original_name)

    @app.get("/api/notifications")
    def notifications(db: Db, user: Member, before: int | None = None):
        query = select(Notification).where(Notification.user_id == user.id)
        if before is not None:
            query = query.where(Notification.id < before)
        return [fields(row, "id", "message", "read_at", "created_at")
                for row in db.scalars(query.order_by(Notification.id.desc()).limit(50))]

    @app.post("/api/notifications/{identifier}/read", status_code=204)
    def mark_read(identifier: int, db: Db, user: Member):
        row = db.get(Notification, identifier, with_for_update=True)
        if row is None or row.user_id != user.id:
            raise HTTPException(404, "Хабарлама табылмады")
        if row.read_at is None:
            row.read_at = now()
            db.commit()

    @app.get("/api/admin/applications")
    def queue(db: Db, _admin: Admin, before: int | None = None, pending: bool = False):
        query = select(Application, UserProfile.full_name).join(
            UserProfile, UserProfile.user_id == Application.user_id
        ).where(~select(AuditLog.id).where(portal_marker()).exists())
        if before is not None:
            query = query.where(Application.id < before)
        if pending:
            query = query.where(Application.status == "submitted")
        return [{**application_data(item), "applicant": name}
                for item, name in db.execute(query.order_by(Application.id.desc()).limit(50))]

    @app.post("/api/admin/documents/{identifier}/review", status_code=201)
    def review(identifier: int, data: schemas.Decision, db: Db, admin: Admin):
        doc = db.get(Document, identifier)
        if doc is None:
            raise HTTPException(404, "Құжат табылмады")
        check_pending(lock_application(db, doc.application_id))
        existing = db.scalar(select(DocumentReview.id).where(
            DocumentReview.document_id == identifier
        ).with_for_update())
        if existing is not None:
            raise HTTPException(409, "Құжат қаралып қойған")
        row = DocumentReview(document_id=identifier, reviewer_id=admin.id, **data.model_dump())
        db.add(row)
        db.add(Notification(user_id=doc.user_id,
                            message=f"«{doc.original_name}» құжаты бойынша шешім шықты."))
        audit(db, admin.id, f"document_{data.decision}", "document", identifier)
        db.commit()
        return document_data(doc, row)

    @app.post("/api/admin/applications/{identifier}/decision")
    def decide(identifier: int, data: schemas.Decision, db: Db, admin: Admin):
        item = lock_application(db, identifier)
        check_pending(item)
        if data.decision == "approved":
            decisions = db.scalars(select(DocumentReview.decision).select_from(Document)
                                   .outerjoin(DocumentReview)
                                   .where(Document.application_id == identifier)).all()
            if not decisions or any(decision != "approved" for decision in decisions):
                raise HTTPException(409, "Алдымен барлық құжатты мақұлдаңыз")
        item.status = data.decision
        item.decided_at = now()
        item.decided_by = admin.id
        item.decision_note = data.note
        db.add(Notification(user_id=item.user_id,
                            message=f"«{item.title}» өтінімі бойынша шешім шықты."))
        audit(db, admin.id, f"application_{data.decision}", "application", identifier)
        db.commit()
        return application_data(item)

    @app.get("/api/admin/audit")
    def audit_log(db: Db, _admin: Admin, before: int | None = None):
        query = select(AuditLog)
        if before is not None:
            query = query.where(AuditLog.id < before)
        return [fields(row, "id", "actor_id", "action", "subject_type", "subject_id", "created_at")
                for row in db.scalars(query.order_by(AuditLog.id.desc()).limit(50))]

    return app


def create_portal_app() -> FastAPI:
    site = Path(__file__).resolve().parents[1] / "Jas-Maman-demo-win-x64" / "site"
    return create_app(portal_site=site)
