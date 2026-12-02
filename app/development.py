from datetime import date as calendar_date
from pathlib import PurePath
from typing import Annotated, Literal
from urllib.parse import quote
from uuid import UUID

from fastapi import Depends, Request, Response
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import select
from starlette.datastructures import UploadFile

from app.activity import record_activity
from app.models import DevelopmentEntry
from app.portal_api import PortalError, check_csrf, now, timestamp
from app.storage import FORMATS, MAX_SIZE


class DevelopmentInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["courses", "certificates", "studentAchievements", "publications", "achievements"]
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=160)]
    description: Annotated[str, StringConstraints(max_length=4000)] = ""
    date: calendar_date | Literal[""] = ""


ATTACHMENT_FORMATS = {
    **FORMATS,
    ".docx": (b"PK\\x03\\x04", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    ".webp": (b"RIFF", "image/webp"),
}


def metadata(row):
    return {**row.record, "id": row.id, "updatedAt": timestamp(row.updated_at), "attachment": row.attachment}


def attachment_download(row: DevelopmentEntry) -> Response:
    if not row.attachment or row.content is None:
        raise PortalError(404, "NOT_FOUND")
    name = quote(row.attachment["name"], safe="")
    return Response(row.content, media_type=row.attachment["mime"], headers={
        "Content-Disposition": f"attachment; filename*=UTF-8''{name}",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
    })


def mount_development(router, Db, Specialist):
    path = "/specialist/development"

    def find(db, owner, identifier, *, lock=False):
        query = select(DevelopmentEntry).where(
            DevelopmentEntry.owner_id == owner.id, DevelopmentEntry.id == str(identifier),
            DevelopmentEntry.deleted.is_(False),
        )
        row = db.scalar(query.with_for_update() if lock else query)
        if row is None:
            raise PortalError(404, "NOT_FOUND")
        return row

    async def read_record(request: Request, _owner: Specialist):
        check_csrf(request, session_only=True)
        try:
            if not request.headers.get("content-type", "").startswith("multipart/form-data"):
                return DevelopmentInput.model_validate(await request.json()), None, None
            async with request.form(max_files=1, max_fields=1) as form:
                record = DevelopmentInput.model_validate_json(form.get("record", ""))
                file = form.get("file")
                if not isinstance(file, UploadFile) or not file.filename:
                    raise PortalError(422, "VALIDATION_FAILED")
                content = await file.read(MAX_SIZE + 1)
                if len(content) > MAX_SIZE:
                    raise PortalError(413, "PAYLOAD_TOO_LARGE")
                name = PurePath(file.filename.replace(chr(92), "/")).name
                format_info = ATTACHMENT_FORMATS.get(PurePath(name).suffix.lower())
                if not name or len(name) > 255 or not format_info or not content.startswith(format_info[0]):
                    raise PortalError(422, "VALIDATION_FAILED")
                if format_info[1] == "image/webp" and content[8:12] != b"WEBP":
                    raise PortalError(422, "VALIDATION_FAILED")
                return record, {"name": name, "mime": format_info[1], "size": len(content)}, content
        except ValueError as error:
            raise PortalError(422, "VALIDATION_FAILED") from error

    Input = Annotated[tuple, Depends(read_record)]

    def save(db, row, data):
        record, attachment, content = data
        row.record = record.model_dump(mode="json")
        row.updated_at = now()
        if attachment is not None:
            row.attachment, row.content = attachment, content
        db.add(row)
        db.flush()
        record_activity(db, row.owner_id, "work", f"development:{row.id}")
        db.commit()
        return metadata(row)

    @router.get(path)
    def list_records(db: Db, owner: Specialist):
        query = select(DevelopmentEntry).where(
            DevelopmentEntry.owner_id == owner.id, DevelopmentEntry.deleted.is_(False),
        ).order_by(DevelopmentEntry.updated_at.desc(), DevelopmentEntry.id)
        return [metadata(row) for row in db.scalars(query)]

    @router.post(path, status_code=201)
    def add_record(db: Db, owner: Specialist, data: Input):
        return save(db, DevelopmentEntry(owner_id=owner.id), data)

    @router.patch(path + "/{identifier}")
    def edit_record(identifier: UUID, db: Db, owner: Specialist, data: Input):
        return save(db, find(db, owner, identifier, lock=True), data)

    @router.delete(path + "/{identifier}", status_code=204)
    def remove_record(identifier: UUID, request: Request, db: Db, owner: Specialist):
        check_csrf(request, session_only=True)
        row = find(db, owner, identifier, lock=True)
        row.deleted, row.content, row.attachment = True, None, None
        db.commit()

    @router.get(path + "/{identifier}/file")
    def download_attachment(identifier: UUID, db: Db, owner: Specialist):
        return attachment_download(find(db, owner, identifier))
