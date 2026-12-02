import csv
import hashlib
import io
import json
import re
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import Request, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import case, func, literal, or_, select, union_all

from app.models import (
    Application, AuditLog, DevelopmentEntry, Document, TeacherPdf, User, UserActivity, UserProfile,
)
from app.portal_api import (
    Limit, Page, PortalError, check_csrf, get_portal_user, now, page_data, period_bounds, timestamp,
)
from app.portal_files import (
    DEVELOPMENT, LESSON, PDF_WORD, PHOTO, PHOTO_FORMATS, ROSTER, ROSTER_FORMATS, download, file_for,
    latest_file_record, open_record, portal_marker, read_file, record_file,
)
from app.teacher_documents import DocumentDate, pdf_content

WORK_KINDS = (LESSON, DEVELOPMENT)
PHOTO_LIMIT = 4 * 1024 * 1024
RatingPeriod = Literal["all", "day", "week", "month"]
# UTC time when mandatory review went live on Render.
REVIEW_ROLLOUT = datetime(2026, 12, 2, 8, 13, 11)


class LessonCover(BaseModel):
    date: DocumentDate
    courseGroup: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=322)]


class LessonUpload(LessonCover):
    topic: Annotated[str, StringConstraints(strip_whitespace=True, max_length=160)] = Field(default="", exclude=True)


class ReviewInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision: Literal["approved", "rejected"]
    comment: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""


def lesson_cover(fields):
    course_group = fields.get("courseGroup") or ", ".join(filter(None, (fields.get("course"), fields.get("group"))))
    try:
        return LessonCover.model_validate({"date": fields.get("date"), "courseGroup": course_group})
    except ValueError as error:
        raise PortalError(422, "VALIDATION_FAILED") from error


def lesson_filename(title):
    return re.sub(r"[\\/\x00-\x1f]", "-", title).strip()[:150] + ".pdf"


def register_lesson_file(db, owner_id, cover, name, mime, content, *, title=None, imported_at=None, action=None,
                         update_pending_title=False):
    statement = cover.model_dump_json()
    if action is None:
        fingerprint = hashlib.sha256(statement.encode() + b"\0" + content).hexdigest()[:40]
        action = f"submitted:{fingerprint}"
    db.scalar(select(User.id).where(User.id == owner_id).with_for_update())
    previous = db.scalar(select(Application).join(AuditLog, portal_marker()).where(
        AuditLog.subject_type == LESSON, AuditLog.action == action, Application.user_id == owner_id,
    ).order_by(Application.id.desc()).limit(1).with_for_update())
    if previous is not None and (imported_at is not None or previous.status != "rejected"):
        if update_pending_title and title and previous.status == "submitted":
            previous.title = title
        return previous.id, False
    item = open_record(db, owner_id, LESSON, title or name, statement, action=action)
    if imported_at is not None:
        item.created_at = imported_at
    record_file(db, item, name, mime, content)
    return item.id, True


def review_payload(item, marker, name, public_id, file_name):
    return {"id": item.id, "kind": "lesson" if marker == LESSON else "development",
            "title": item.title, "detail": json.loads(item.statement), "status": item.status,
            "ownerName": name, "ownerId": public_id, "fileName": file_name,
            "createdAt": timestamp(item.created_at), "comment": item.decision_note}


def rating_rows(period):
    approved = select(Application.user_id.label("owner"), case((AuditLog.subject_type == LESSON, 1), else_=0).label("lesson"),
                      case((AuditLog.subject_type == DEVELOPMENT, 1), else_=0).label("development")).select_from(Application).join(
        AuditLog, portal_marker()
    ).where(AuditLog.subject_type.in_(WORK_KINDS), Application.status == "approved")
    if period == "all":
        saved_development = select(UserActivity.user_id).where(
            UserActivity.user_id == DevelopmentEntry.owner_id, UserActivity.activity_type == "work",
            UserActivity.subject == func.concat("development:", DevelopmentEntry.id),
            UserActivity.created_at < REVIEW_ROLLOUT,
        ).exists()
        reviewed_development = select(Application.id).join(AuditLog, portal_marker()).where(
            Application.user_id == DevelopmentEntry.owner_id, AuditLog.subject_type == DEVELOPMENT,
            AuditLog.action == func.concat("submitted:", DevelopmentEntry.id),
            Application.status.in_(("approved", "rejected")),
        ).exists()
        development = select(DevelopmentEntry.owner_id, literal(0), literal(1)).where(
            DevelopmentEntry.deleted.is_(False), ~reviewed_development,
            or_(DevelopmentEntry.updated_at < REVIEW_ROLLOUT, saved_development),
        )
        work = union_all(approved, development).subquery()
    else:
        _, _, start, _, end = period_bounds(period)
        work = approved.where(Application.decided_at >= start, Application.decided_at < end).subquery()
    return select(work.c.owner, func.sum(work.c.lesson).label("lesson"),
                  func.sum(work.c.development).label("development"), func.count().label("total")).join(
        User, User.id == work.c.owner
    ).where(User.role == "applicant").group_by(work.c.owner).subquery()


def mount_work_review(router, Db, Specialist, Admin):
    def list_work(db, page, limit, owner_id=None, status=None, kind=None):
        join = portal_marker()
        rows = select(Application, AuditLog.subject_type, UserProfile.full_name, User.public_id,
                      Document.original_name).select_from(Application).join(AuditLog, join).join(
            User, User.id == Application.user_id
        ).join(UserProfile, UserProfile.user_id == User.id).outerjoin(
            Document, Document.application_id == Application.id
        )
        count = select(func.count()).select_from(Application).join(AuditLog, join).join(
            User, User.id == Application.user_id
        )
        filters = [AuditLog.subject_type.in_(WORK_KINDS)]
        if owner_id:
            filters.append(User.public_id == owner_id)
        if status:
            filters.append(Application.status == status)
        if kind:
            filters.append(AuditLog.subject_type == (LESSON if kind == "lesson" else DEVELOPMENT))
        rows = db.execute(rows.where(*filters).order_by(Application.created_at.desc(), Application.id.desc())
                          .offset((page - 1) * limit).limit(limit))
        return page_data([review_payload(*row) for row in rows], db.scalar(count.where(*filters)), page, limit)

    def find_work(db, identifier, owner_id=None, *, lock=False):
        query = select(Application, AuditLog.subject_type).join(AuditLog, portal_marker()).where(
            Application.id == identifier, AuditLog.subject_type.in_(WORK_KINDS),
        )
        if owner_id is not None:
            query = query.where(Application.user_id == owner_id)
        result = db.execute(query.with_for_update() if lock else query).one_or_none()
        if result is None:
            raise PortalError(404, "NOT_FOUND")
        return result

    @router.get("/specialist/submissions")
    def my_work(db: Db, owner: Specialist, kind: Literal["lesson", "development"] | None = None,
                page: Page = 1, limit: Limit = 10):
        return list_work(db, page, limit, owner.public_id, kind=kind)

    @router.post("/specialist/submissions/lessons", status_code=201)
    async def submit_lesson(request: Request, db: Db, owner: Specialist):
        check_csrf(request, session_only=True)
        try:
            async with request.form(max_files=1, max_fields=3) as form:
                cover = LessonUpload.model_validate({
                    "date": form.get("date"), "courseGroup": form.get("courseGroup"), "topic": form.get("topic", ""),
                })
                name, mime, content = await read_file(form.get("file"), PDF_WORD)
        except ValueError as error:
            raise PortalError(422, "VALIDATION_FAILED") from error
        identifier, _ = register_lesson_file(db, owner.id, cover, name, mime, content,
                                             title=cover.topic, update_pending_title=True)
        db.commit()
        return {"id": identifier}

    @router.post("/specialist/submissions/lessons/{identifier}", status_code=201)
    def submit_saved_lesson(identifier: UUID, request: Request, db: Db, owner: Specialist):
        check_csrf(request, session_only=True)
        row = db.scalar(select(TeacherPdf).where(
            TeacherPdf.id == str(identifier), TeacherPdf.owner_id == owner.id,
            TeacherPdf.kind == "lesson", TeacherPdf.deleted_at.is_(None),
        ))
        if row is None:
            raise PortalError(404, "NOT_FOUND")
        content = pdf_content(row, request.app.state.settings.upload_dir.resolve())
        submission_id, _ = register_lesson_file(db, owner.id, lesson_cover(row.snapshot["fields"]),
                                               lesson_filename(row.title), "application/pdf", content, title=row.title)
        db.commit()
        return {"id": submission_id}

    @router.post("/specialist/development/{identifier}/submit", status_code=201)
    def submit_development(identifier: UUID, request: Request, db: Db, owner: Specialist):
        check_csrf(request, session_only=True)
        entry = db.scalar(select(DevelopmentEntry).where(DevelopmentEntry.id == str(identifier),
                                                        DevelopmentEntry.owner_id == owner.id,
                                                        DevelopmentEntry.deleted.is_(False)).with_for_update())
        if entry is None:
            raise PortalError(404, "NOT_FOUND")
        action = f"submitted:{identifier}"
        previous = db.scalar(select(Application).join(AuditLog, portal_marker()).where(
            AuditLog.subject_type == DEVELOPMENT, AuditLog.action == action, Application.user_id == owner.id,
        ).order_by(Application.id.desc()).limit(1).with_for_update())
        if previous is not None and previous.status != "rejected":
            return {"id": previous.id}
        item = open_record(db, owner.id, DEVELOPMENT, entry.record["title"],
                           json.dumps({**entry.record, "recordId": entry.id}, ensure_ascii=False), action=action)
        if entry.attachment and entry.content is not None:
            record_file(db, item, entry.attachment["name"], entry.attachment["mime"], entry.content)
        db.commit()
        return {"id": item.id}

    @router.get("/admin/submissions")
    def submissions(db: Db, _admin: Admin, owner: UUID | None = None,
                    status: Literal["submitted", "approved", "rejected"] | None = None,
                    kind: Literal["lesson", "development"] | None = None,
                    page: Page = 1, limit: Limit = 10):
        return list_work(db, page, limit, str(owner) if owner else None, status, kind)

    @router.post("/admin/submissions/{identifier}/decision", status_code=204)
    def decide_work(identifier: int, data: ReviewInput, request: Request, db: Db, admin: Admin):
        check_csrf(request, session_only=True)
        if data.decision == "rejected" and not data.comment:
            raise PortalError(422, "VALIDATION_FAILED")
        item, kind = find_work(db, identifier, lock=True)
        if item.status != "submitted":
            if item.status == data.decision and item.decision_note == data.comment:
                return
            raise PortalError(409, "WORK_ALREADY_REVIEWED")
        item.status, item.decided_by, item.decided_at = data.decision, admin.id, now()
        item.decision_note = data.comment
        db.add(AuditLog(actor_id=admin.id, action=data.decision, subject_type=kind, subject_id=item.id))
        db.commit()

    @router.get("/admin/submissions/{identifier}/download")
    def admin_file(identifier: int, db: Db, _admin: Admin):
        item, _ = find_work(db, identifier)
        return download(file_for(db, item.id))

    @router.get("/specialist/submissions/{identifier}/download")
    def my_file(identifier: int, db: Db, owner: Specialist):
        item, _ = find_work(db, identifier, owner.id)
        return download(file_for(db, item.id))

    @router.get("/admin/work-rating")
    def admin_rating(db: Db, _admin: Admin, period: RatingPeriod = "all"):
        scores = rating_rows(period)
        rows = db.execute(select(
            User.public_id, UserProfile.full_name, func.coalesce(scores.c.lesson, 0), func.coalesce(scores.c.development, 0),
        ).select_from(User).join(UserProfile, UserProfile.user_id == User.id).outerjoin(
            scores, scores.c.owner == User.id,
        ).where(User.role == "applicant").order_by(
            func.coalesce(scores.c.total, 0).desc(), UserProfile.full_name, User.id,
        ))
        return [{"id": uid, "name": name, "lesson": int(lesson), "development": int(development)}
                for uid, name, lesson, development in rows]

    @router.get("/specialist/work-rating")
    def my_rating(db: Db, owner: Specialist, period: RatingPeriod = "all"):
        scores = rating_rows(period)
        row = db.execute(select(scores.c.lesson, scores.c.development, scores.c.total)
                         .where(scores.c.owner == owner.id)).one_or_none()
        if row is None:
            return {"lesson": 0, "development": 0, "rank": None}
        rank = db.scalar(select(func.count(func.distinct(scores.c.total))).where(scores.c.total > row.total)) + 1
        return {"lesson": int(row.lesson), "development": int(row.development), "rank": rank}

    @router.get("/admin/staff-file")
    def staff_file_meta(db: Db, _admin: Admin):
        item = latest_file_record(db, ROSTER)
        doc = file_for(db, item.id) if item else None
        return {"name": doc.original_name if doc else None}

    @router.put("/admin/staff-file")
    async def upload_staff_file(request: Request, db: Db, owner: Admin):
        check_csrf(request, session_only=True)
        async with request.form(max_files=1, max_fields=0) as form:
            name, mime, content = await read_file(form.get("file"), ROSTER_FORMATS)
        item = latest_file_record(db, ROSTER, lock=True)
        if item is None:
            item = open_record(db, owner.id, ROSTER, name)
        item.title = name[:180]
        record_file(db, item, name, mime, content, replace=True)
        db.commit()
        return {"name": name}

    @router.get("/admin/staff-file/download")
    def download_staff_file(db: Db, _admin: Admin):
        item = latest_file_record(db, ROSTER)
        return download(file_for(db, item.id) if item else None)

    @router.get("/admin/staff-file/export")
    def export_staff(db: Db, _admin: Admin):
        def safe_cell(value):
            if value and value.lstrip().startswith(("=", "+", "-", "@")):
                return "'" + value
            return value

        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(("Аты-жөні", "Логин", "Электрондық пошта", "Тіркелгі күйі"))
        rows = db.execute(select(UserProfile.full_name, User.username, User.email, User.status).join(
            User, UserProfile.user_id == User.id
        ).where(User.role == "applicant").order_by(UserProfile.full_name, User.id))
        writer.writerows(tuple(safe_cell(value) for value in row) for row in rows)
        return Response(output.getvalue().encode("utf-8-sig"), media_type="text/csv",
                        headers={"Content-Disposition": 'attachment; filename="young-specialists.csv"'})

    def profile_payload(db, owner):
        return {"fullName": owner.profile.full_name, "email": owner.email, "username": owner.username,
                "city": owner.profile.city or "", "phone": owner.profile.phone or "",
                "hasPhoto": latest_file_record(db, PHOTO, owner.id) is not None}

    @router.get("/specialist/profile")
    def profile(db: Db, owner: Specialist):
        return profile_payload(db, owner)

    def read_profile_photo(db, user_id):
        item = latest_file_record(db, PHOTO, user_id)
        return download(file_for(db, item.id) if item else None, inline=True)

    @router.get("/specialist/profile/photo")
    def photo(db: Db, owner: Specialist):
        return read_profile_photo(db, owner.id)

    @router.get("/admin/users/{identifier}/photo")
    def admin_photo(identifier: UUID, db: Db, _admin: Admin):
        return read_profile_photo(db, get_portal_user(db, identifier).id)

    @router.put("/specialist/profile/photo")
    async def upload_photo(request: Request, db: Db, owner: Specialist):
        check_csrf(request, session_only=True)
        async with request.form(max_files=1, max_fields=0) as form:
            name, mime, content = await read_file(form.get("file"), PHOTO_FORMATS, PHOTO_LIMIT)
        db.scalar(select(User.id).where(User.id == owner.id).with_for_update())
        item = latest_file_record(db, PHOTO, owner.id, lock=True)
        if item is None:
            item = open_record(db, owner.id, PHOTO, "Profile photo")
        record_file(db, item, name, mime, content, replace=True)
        db.commit()
        return profile_payload(db, owner)
