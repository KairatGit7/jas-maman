"""Read-only access to users' saved work from the admin directory."""

from typing import Annotated, Literal
from uuid import UUID

from fastapi import Depends, Request
from sqlalchemy import func, select

from app.development import attachment_download, metadata as development_metadata
from app.models import Application, AuditLog, DevelopmentEntry, TeacherLessonDraft, TeacherPdf, User
from app.portal_api import Limit, Page, PortalError, get_portal_user, page_data, timestamp
from app.portal_files import portal_marker
from app.teacher_documents import draft_metadata, pdf_download, pdf_metadata

WorkKind = Literal["plans", "pdfs", "development", "applications"]


def application_metadata(row: Application) -> dict:
    return {"id": row.id, "title": row.title, "statement": row.statement, "status": row.status,
            "createdAt": timestamp(row.created_at), "decisionNote": row.decision_note}


def mount_admin_work(router, Db, Admin):
    path = "/admin/users/{identifier}/work"

    def work_owner(identifier: UUID, db: Db, _admin: Admin):
        return get_portal_user(db, identifier)

    Owner = Annotated[User, Depends(work_owner)]

    @router.get(path)
    def user_work(db: Db, owner: Owner, kind: WorkKind = "plans", page: Page = 1, limit: Limit = 10):
        if kind == "plans":
            model, order, payload = TeacherLessonDraft, TeacherLessonDraft.updated_at, draft_metadata
            filters = [TeacherLessonDraft.owner_id == owner.id]
        elif kind == "pdfs":
            model, order, payload = TeacherPdf, TeacherPdf.created_at, pdf_metadata
            filters = [TeacherPdf.owner_id == owner.id, TeacherPdf.deleted_at.is_(None)]
        elif kind == "development":
            model, order, payload = DevelopmentEntry, DevelopmentEntry.updated_at, development_metadata
            filters = [DevelopmentEntry.owner_id == owner.id, DevelopmentEntry.deleted.is_(False)]
        else:
            model, order, payload = Application, Application.created_at, application_metadata
            filters = [Application.user_id == owner.id, ~select(AuditLog.id).where(portal_marker()).exists()]
        total = db.scalar(select(func.count()).select_from(model).where(*filters))
        query = select(model).where(*filters).order_by(order.desc(), model.id.desc())
        rows = db.scalars(query.offset((page - 1) * limit).limit(limit))
        return page_data([payload(row) for row in rows], total, page, limit)

    @router.get(path + "/pdfs/{item_id}/download")
    def work_pdf(item_id: UUID, request: Request, db: Db, owner: Owner):
        row = db.scalar(select(TeacherPdf).where(
            TeacherPdf.id == str(item_id), TeacherPdf.owner_id == owner.id, TeacherPdf.deleted_at.is_(None),
        ))
        if row is None:
            raise PortalError(404, "NOT_FOUND")
        return pdf_download(row, request)

    @router.get(path + "/development/{item_id}/download")
    def work_attachment(item_id: UUID, db: Db, owner: Owner):
        row = db.scalar(select(DevelopmentEntry).where(
            DevelopmentEntry.id == str(item_id), DevelopmentEntry.owner_id == owner.id,
            DevelopmentEntry.deleted.is_(False),
        ))
        if row is None:
            raise PortalError(404, "NOT_FOUND")
        return attachment_download(row)
