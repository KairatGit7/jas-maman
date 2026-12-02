import csv
import hashlib
import io
import json
from typing import Annotated, Literal
from uuid import UUID

from fastapi import Request, Response
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import case, func, select

from app.models import Application, AuditLog, DevelopmentEntry, Document, User, UserProfile
from app.portal_api import (
    Limit, Page, Period, PortalError, check_csrf, display_name, now, page_data, period_bounds, timestamp,
)
from app.portal_files import (
    DEVELOPMENT, LESSON, PDF_WORD, PHOTO, PHOTO_FORMATS, ROSTER, ROSTER_FORMATS, download, file_for,
    latest_file_record, open_record, portal_marker, read_file, record_file,
)
from app.teacher_documents import DocumentDate

WORK_KINDS = (LESSON, DEVELOPMENT)
PHOTO_LIMIT = 4 * 1024 * 1024


class LessonCover(BaseModel):
    date: DocumentDate
    courseGroup: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=322)]


class ReviewInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision: Literal["approved", "rejected"]
    comment: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""


def review_payload(item, marker, name, public_id, file_name):
    return {"id": item.id, "kind": "lesson" if marker == LESSON else "development",
            "title": item.title, "detail": json.loads(item.statement), "status": item.status,
            "ownerName": name, "ownerId": public_id, "fileName": file_name,
            "createdAt": timestamp(item.created_at), "comment": item.decision_note}


def rating_rows(period):
    _, _, start, _, end = period_bounds(period)
    lesson = func.sum(case((AuditLog.subject_type == LESSON, 1), else_=0))
    development = func.sum(case((AuditLog.subject_type == DEVELOPMENT, 1), else_=0))
    return select(Application.user_id.label("owner"), lesson.label("lesson"), development.label("development"),
                  func.count().label("total")).select_from(Application).join(AuditLog, portal_marker()).join(
        User, Application.user_id == User.id
    ).where(AuditLog.subject_type.in_(WORK_KINDS), Application.status == "approved",
            Application.decided_at >= start, Application.decided_at < end,
            User.role == "applicant", User.status == "active").group_by(Application.user_id).subquery()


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
        rows = db.execute(rows.where(*filters).order_by(Application.id.desc()).offset((page - 1) * limit).limit(limit))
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
            async with request.form(max_files=1, max_fields=2) as form:
                cover = LessonCover.model_validate({"date": form.get("date"), "courseGroup": form.get("courseGroup")})
                name, mime, content = await read_file(form.get("file"), PDF_WORD)
        except ValueError as error:
            raise PortalError(422, "VALIDATION_FAILED") from error
        statement = cover.model_dump_json()
        fingerprint = hashlib.sha256(statement.encode() + b"\0" + content).hexdigest()[:40]
        action = f"submitted:{fingerprint}"
        db.scalar(select(User.id).where(User.id == owner.id).with_for_update())
        previous = db.scalar(select(Application).join(AuditLog, portal_marker()).where(
            AuditLog.subject_type == LESSON, AuditLog.action == action, Application.user_id == owner.id,
        ).order_by(Application.id.desc()).limit(1).with_for_update())
        if previous is not None and previous.status != "rejected":
            return {"id": previous.id}
        item = open_record(db, owner.id, LESSON, name, statement, action=action)
        record_file(db, item, name, mime, content)
        db.commit()
        return {"id": item.id}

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
                    page: Page = 1, limit: Limit = 10):
        return list_work(db, page, limit, str(owner) if owner else None, status)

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
    def admin_rating(db: Db, _admin: Admin, period: Period = "week"):
        scores = rating_rows(period)
        rows = db.execute(select(User.public_id, UserProfile.full_name, scores.c.lesson, scores.c.development).join(
            scores, scores.c.owner == User.id
        ).join(UserProfile, UserProfile.user_id == User.id).order_by(scores.c.total.desc(), User.id).limit(5))
        return [{"id": uid, "name": display_name(name), "lesson": int(lesson), "development": int(development)}
                for uid, name, lesson, development in rows]

    @router.get("/specialist/work-rating")
    def my_rating(db: Db, owner: Specialist, period: Period = "week"):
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

    @router.get("/specialist/profile/photo")
    def photo(db: Db, owner: Specialist):
        item = latest_file_record(db, PHOTO, owner.id)
        return download(file_for(db, item.id) if item else None, inline=True)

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
