"""Store private portal files using the application's existing document storage."""

import csv
import io
from pathlib import PurePath
from urllib.parse import quote
from uuid import uuid4
from zipfile import BadZipFile, ZipFile

from fastapi import Response
from sqlalchemy import and_, select
from starlette.datastructures import UploadFile

from app.auth import now
from app.models import Application, AuditLog, Document
from app.portal_api import PortalError
from app.storage import FORMATS, MAX_SIZE

LESSON = "portal_lesson"
DEVELOPMENT = "portal_development"
ROSTER = "portal_roster"
PHOTO = "portal_photo"
PORTAL_KINDS = (LESSON, DEVELOPMENT, ROSTER, PHOTO)
PDF_WORD = {".pdf": FORMATS[".pdf"],
            ".docx": (b"PK\x03\x04", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")}
ROSTER_FORMATS = {".csv": (b"", "text/csv"),
                  ".xlsx": (b"PK\x03\x04", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}
PHOTO_FORMATS = {key: value for key, value in FORMATS.items() if key != ".pdf"}
PHOTO_FORMATS[".webp"] = (b"RIFF", "image/webp")


def portal_marker():
    return and_(AuditLog.subject_id == Application.id, AuditLog.subject_type.in_(PORTAL_KINDS),
                AuditLog.action.startswith("submitted"))


def has_profile_photo(owner_id):
    return select(AuditLog.id).where(
        AuditLog.actor_id == owner_id, AuditLog.subject_type == PHOTO, AuditLog.action == "submitted",
    ).exists()


def is_portal_record(db, item):
    return db.scalar(select(AuditLog.id).where(
        AuditLog.subject_id == item.id, AuditLog.subject_type.in_(PORTAL_KINDS),
        AuditLog.action.startswith("submitted"),
    ).limit(1)) is not None


def open_record(db, owner_id, kind, title, statement="", *, action="submitted"):
    item = Application(user_id=owner_id, title=title[:180], statement=statement)
    db.add(item)
    db.flush()
    db.add(AuditLog(actor_id=owner_id, action=action, subject_type=kind, subject_id=item.id))
    return item


async def read_file(file, formats, limit=MAX_SIZE):
    if not isinstance(file, UploadFile) or not file.filename:
        raise PortalError(422, "VALIDATION_FAILED")
    name = PurePath(file.filename.replace(chr(92), "/")).name.strip()
    extension = PurePath(name).suffix.lower()
    if not name or len(name) > 255 or any(ord(char) < 32 for char in name) or extension not in formats:
        raise PortalError(422, "VALIDATION_FAILED")
    content = await file.read(limit + 1)
    if len(content) > limit:
        raise PortalError(413, "PAYLOAD_TOO_LARGE")
    signature, mime = formats[extension]
    if not content or not content.startswith(signature):
        raise PortalError(422, "VALIDATION_FAILED")
    if extension == ".webp" and content[8:12] != b"WEBP":
        raise PortalError(422, "VALIDATION_FAILED")
    if extension in {".docx", ".xlsx"}:
        member = "word/document.xml" if extension == ".docx" else "xl/workbook.xml"
        try:
            with ZipFile(io.BytesIO(content)) as package:
                package.getinfo("[Content_Types].xml")
                package.getinfo(member)
        except (BadZipFile, KeyError, ValueError) as error:
            raise PortalError(422, "VALIDATION_FAILED") from error
    if extension == ".csv":
        try:
            data = content.decode("utf-8-sig")
            if "\x00" in data or not any(csv.reader(io.StringIO(data), strict=True)):
                raise ValueError("Invalid CSV")
        except (UnicodeError, csv.Error, ValueError) as error:
            raise PortalError(422, "VALIDATION_FAILED") from error
    return name, mime, content


def record_file(db, item, name, mime, content, *, replace=False):
    doc = None
    if replace:
        doc = db.scalar(select(Document).where(Document.application_id == item.id).with_for_update())
    if doc is None:
        doc = Document(application_id=item.id, user_id=item.user_id, storage_key=uuid4().hex)
        db.add(doc)
    doc.original_name, doc.content_type, doc.size_bytes, doc.content = name, mime, len(content), content
    return doc


def download(doc, *, inline=False):
    if doc is None or doc.content is None:
        raise PortalError(404, "NOT_FOUND")
    disposition = "inline" if inline else "attachment"
    return Response(doc.content, media_type=doc.content_type, headers={
        "Content-Disposition": f"{disposition}; filename*=UTF-8''{quote(doc.original_name, safe='')}",
        "X-Content-Type-Options": "nosniff",
    })


def latest_file_record(db, kind, owner_id=None, *, lock=False):
    query = select(Application).join(AuditLog, portal_marker()).where(AuditLog.subject_type == kind)
    if owner_id is not None:
        query = query.where(Application.user_id == owner_id)
    query = query.order_by(Application.id.desc()).limit(1)
    return db.scalar(query.with_for_update() if lock else query)


def file_for(db, item_id):
    return db.scalar(select(Document).where(Document.application_id == item_id))
