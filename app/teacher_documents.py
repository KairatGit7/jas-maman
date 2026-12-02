"""Private teacher documents and lesson drafts for the portal."""

import logging
from datetime import date as CalendarDate
from pathlib import Path
from threading import Lock
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.activity import record_activity
from app.auth import now
from app.models import TeacherLessonDraft, TeacherPdf, User
from app.portal_api import PortalError, check_csrf, timestamp
from app.storage import allocate_teacher_pdf_key, read_teacher_pdf, remove_teacher_pdf, write_teacher_pdf
from app.teacher_pdf import render_teacher_pdf

logger = logging.getLogger(__name__)
MAX_DOCUMENT_BODY = 512 * 1024
MAX_PDF_BYTES = 8 * 1024 * 1024
RENDER_LOCK = Lock()
LESSON_TEMPLATE_DIR = Path(__file__).with_name("lesson_templates")
LESSON_TEMPLATES = {
    "technology-card": "10-11 тех карта.docx",
    "open-lesson-ret-61b": "Ашық сабақ RET-61b .docx",
    "lesson-10-11": "10, 11.docx",
    "methodological-guide": "2026-2027_ОӘҰ_қазақша++ (1).docx",
    "lesson-plan": "САБАҚ жоспар дұрыс.docx",
}
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
DocumentKind = Literal["lesson", "start"]
Language = Literal["kk", "ru"]
Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=160)]
Long = Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)]
StageText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]


def parse_date(value: str) -> CalendarDate:
    if not isinstance(value, str):
        raise ValueError("Expected an ISO calendar date")
    result = CalendarDate.fromisoformat(value)
    if result.isoformat() != value:
        raise ValueError("Expected YYYY-MM-DD")
    return result


DocumentDate = Annotated[CalendarDate, BeforeValidator(parse_date, json_schema_input_type=str)]
DraftDate = DocumentDate | Literal[""]


class Form(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Stage(Form):
    name: Short
    planned: StageText = ""
    minutes: Annotated[int, Field(strict=True, ge=1, le=480)] | None = None
    teacher: StageText
    learner: StageText
    assessment: StageText
    resources: StageText


class LessonFields(Form):
    organization: Short = ""
    teacherName: Short = ""
    attendance: Short = ""
    discipline: Short = ""
    topic: Short
    course: Short = ""
    group: Short = ""
    courseGroup: Annotated[str, StringConstraints(strip_whitespace=True, max_length=322)] = ""
    date: DraftDate = ""
    lessonType: Short = ""
    goals: Long = ""
    outcomes: Long = ""
    skills: Long = ""
    resources: Long = ""
    assessment: Long = ""
    values: Long = ""
    reflection: Long = ""
    homework: Long = ""


class DraftInput(Form):
    fields: LessonFields
    stages: Annotated[list[Stage], Field(max_length=30)]
    template: Literal["tvet", "extended"] = "tvet"


class LessonPdfInput(DraftInput):
    language: Language


class StartFields(Form):
    group: Short
    date: DocumentDate
    topic: Short
    organization: Short = ""
    discipline: Short = ""
    opening: Long = ""
    resources: Long = ""
    notes: Long = ""


class StartPdfInput(Form):
    fields: StartFields
    language: Language


def pdf_metadata(row: TeacherPdf) -> dict:
    return {"id": row.id, "kind": row.kind, "title": row.title, "sizeBytes": row.size_bytes,
            "createdAt": timestamp(row.created_at), "language": row.language}


def draft_metadata(row: TeacherLessonDraft) -> dict:
    return {**row.snapshot, "id": row.id, "updatedAt": timestamp(row.updated_at)}


def pdf_content(row: TeacherPdf, request: Request) -> bytes:
    try:
        content = row.content
        if content is None:
            storage = request.app.state.settings.upload_dir.resolve()
            content = read_teacher_pdf(storage, row.storage_key, row.size_bytes)
        elif len(content) != row.size_bytes or not content.startswith(b"%PDF-"):
            raise ValueError("Invalid stored PDF")
    except (FileNotFoundError, ValueError):
        raise PortalError(404, "NOT_FOUND") from None
    except OSError:
        logger.exception("Teacher PDF read failed")
        raise PortalError(500, "INTERNAL_ERROR") from None
    return content


def pdf_download(row: TeacherPdf, request: Request) -> Response:
    return Response(pdf_content(row, request), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{row.id}.pdf"'})


def register_teacher_documents(router: APIRouter, get_db, signed_in) -> None:
    Db = Annotated[Session, Depends(get_db)]

    def teacher_only(user: Annotated[User, Depends(signed_in)]) -> User:
        if user.role != "applicant":
            raise PortalError(403, "FORBIDDEN")
        return user

    Teacher = Annotated[User, Depends(teacher_only)]

    @router.get("/specialist/lesson-templates")
    def lesson_templates(_teacher: Teacher):
        return [{"id": identifier, "name": name} for identifier, name in LESSON_TEMPLATES.items()]

    @router.get("/specialist/lesson-templates/{identifier}/download")
    def download_lesson_template(identifier: str, _teacher: Teacher):
        name = LESSON_TEMPLATES.get(identifier)
        if not name or not (file := LESSON_TEMPLATE_DIR / name).is_file():
            raise PortalError(404, "NOT_FOUND")
        return FileResponse(file, media_type=DOCX, filename=name)

    def storage(request: Request) -> Path:
        return request.app.state.settings.upload_dir.resolve()

    def find_pdf(db: Session, owner: User, identifier: UUID, kind: str, *, lock=False) -> TeacherPdf:
        query = select(TeacherPdf).where(
            TeacherPdf.id == str(identifier), TeacherPdf.owner_id == owner.id,
            TeacherPdf.kind == kind, TeacherPdf.deleted_at.is_(None),
        )
        row = db.scalar(query.with_for_update() if lock else query)
        if row is None:
            raise PortalError(404, "NOT_FOUND")
        return row

    def list_owned(db: Session, owner: User, kind: str) -> list[dict]:
        query = select(TeacherPdf).where(
            TeacherPdf.owner_id == owner.id, TeacherPdf.kind == kind, TeacherPdf.deleted_at.is_(None),
        ).order_by(TeacherPdf.created_at.desc(), TeacherPdf.id)
        return [pdf_metadata(row) for row in db.scalars(query)]

    def create_pdf(data: LessonPdfInput | StartPdfInput, request: Request, db: Session, owner: User,
                   kind: DocumentKind) -> dict:
        check_csrf(request, session_only=True)
        snapshot = data.model_dump(mode="json", exclude={"language"})
        fields = snapshot["fields"]
        required = ["date", "topic"]
        if kind == "lesson":
            required += ["discipline", "lessonType", "goals", "outcomes", "resources"]
            if not fields["courseGroup"]:
                required += ["course", "group"]
        else:
            required.append("group")
        missing = {key: "required" for key in required if not fields[key]}
        if kind == "lesson" and any(not stage["name"] for stage in snapshot["stages"]):
            missing["stages"] = "required"
        if missing:
            raise PortalError(422, "VALIDATION_FAILED", missing)
        teacher_name = owner.profile.full_name
        snapshot["teacher"] = teacher_name
        try:
            with RENDER_LOCK:
                content = render_teacher_pdf(kind, data.language, teacher_name, snapshot)
        except Exception:
            logger.exception("Teacher PDF rendering failed")
            raise PortalError(500, "INTERNAL_ERROR") from None
        if len(content) > MAX_PDF_BYTES:
            raise PortalError(413, "PAYLOAD_TOO_LARGE")
        key = allocate_teacher_pdf_key()
        use_database = request.app.state.settings.upload_storage == "database"
        row = TeacherPdf(owner_id=owner.id, kind=kind, title=fields["topic"], storage_key=key,
                         size_bytes=len(content), language=data.language, snapshot=snapshot, created_at=now(),
                         content=content if use_database else None)
        db.add(row)
        # Flush first so a rejected insert cannot leave a file behind.
        db.flush()
        record_activity(db, owner.id, "work", f"pdf:{row.id}")
        if not use_database:
            try:
                write_teacher_pdf(storage(request), key, content)
            except OSError:
                db.rollback()
                logger.exception("Teacher PDF storage failed")
                raise PortalError(500, "INTERNAL_ERROR") from None
        # On ambiguous commit failure the file remains recoverable, including when MySQL did commit.
        db.commit()
        return pdf_metadata(row)

    def delete_pdf(identifier: UUID, request: Request, db: Session, owner: User, kind: str) -> None:
        check_csrf(request, session_only=True)
        row = find_pdf(db, owner, identifier, kind, lock=True)
        key = row.storage_key
        row.deleted_at = now()
        row.content = None
        db.commit()
        # A committed tombstone immediately closes access even if disk cleanup must be retried.
        try:
            remove_teacher_pdf(storage(request), key)
        except (OSError, ValueError):
            logger.exception("Teacher PDF requires deferred storage cleanup: %s", row.id)

    @router.get("/specialist/lesson-pdfs")
    def lesson_pdfs(db: Db, owner: Teacher):
        return list_owned(db, owner, "lesson")

    @router.post("/specialist/lesson-pdfs", status_code=201)
    def make_lesson(data: LessonPdfInput, request: Request, db: Db, owner: Teacher):
        return create_pdf(data, request, db, owner, "lesson")

    @router.get("/specialist/lesson-pdfs/{identifier}/download")
    def get_lesson(identifier: UUID, request: Request, db: Db, owner: Teacher):
        return pdf_download(find_pdf(db, owner, identifier, "lesson"), request)

    @router.delete("/specialist/lesson-pdfs/{identifier}", status_code=204)
    def remove_lesson(identifier: UUID, request: Request, db: Db, owner: Teacher):
        delete_pdf(identifier, request, db, owner, "lesson")

    @router.get("/specialist/lesson-start-pdfs")
    def start_pdfs(db: Db, owner: Teacher):
        return list_owned(db, owner, "start")

    @router.post("/specialist/lesson-start-pdfs", status_code=201)
    def make_start(data: StartPdfInput, request: Request, db: Db, owner: Teacher):
        return create_pdf(data, request, db, owner, "start")

    @router.get("/specialist/lesson-start-pdfs/{identifier}/download")
    def get_start(identifier: UUID, request: Request, db: Db, owner: Teacher):
        return pdf_download(find_pdf(db, owner, identifier, "start"), request)

    @router.delete("/specialist/lesson-start-pdfs/{identifier}", status_code=204)
    def remove_start(identifier: UUID, request: Request, db: Db, owner: Teacher):
        delete_pdf(identifier, request, db, owner, "start")

    @router.get("/specialist/plans")
    def drafts(db: Db, owner: Teacher):
        query = select(TeacherLessonDraft).where(TeacherLessonDraft.owner_id == owner.id).order_by(
            TeacherLessonDraft.updated_at.desc(), TeacherLessonDraft.id,
        )
        return [draft_metadata(row) for row in db.scalars(query)]

    def draft_snapshot(data: DraftInput, request: Request) -> dict:
        check_csrf(request, session_only=True)
        if not data.fields.topic:
            raise PortalError(422, "VALIDATION_FAILED", {"topic": "required"})
        return data.model_dump(mode="json")

    @router.post("/specialist/plans", status_code=201)
    def create_draft(data: DraftInput, request: Request, db: Db, owner: Teacher):
        row = TeacherLessonDraft(owner_id=owner.id, snapshot=draft_snapshot(data, request), updated_at=now())
        db.add(row)
        db.flush()
        record_activity(db, owner.id, "work", f"plan:{row.id}")
        db.commit()
        return draft_metadata(row)

    @router.patch("/specialist/plans/{identifier}")
    def edit_draft(identifier: UUID, data: DraftInput, request: Request, db: Db, owner: Teacher):
        snapshot = draft_snapshot(data, request)
        row = db.scalar(select(TeacherLessonDraft).where(
            TeacherLessonDraft.id == str(identifier), TeacherLessonDraft.owner_id == owner.id,
        ).with_for_update())
        if row is None:
            raise PortalError(404, "NOT_FOUND")
        row.snapshot, row.updated_at = snapshot, now()
        record_activity(db, owner.id, "work", f"plan:{row.id}")
        db.commit()
        return draft_metadata(row)
