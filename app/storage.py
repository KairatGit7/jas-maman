import os
import re
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, UploadFile

MAX_SIZE = 10 * 1024 * 1024
FORMATS = {
    ".pdf": (b"%PDF-", "application/pdf"),
    ".png": (b"\x89PNG\r\n\x1a\n", "image/png"),
    ".jpg": (b"\xff\xd8\xff", "image/jpeg"),
    ".jpeg": (b"\xff\xd8\xff", "image/jpeg"),
}


def save_upload(root: Path, upload: UploadFile) -> tuple[str, str, str, int]:
    name = (upload.filename or "").replace("\\", "/").rsplit("/", 1)[-1].strip()
    if not name or len(name) > 255 or any(ord(character) < 32 for character in name):
        raise HTTPException(400, "Файл атауы жарамсыз")
    format_info = FORMATS.get(Path(name).suffix.lower())
    if not format_info:
        raise HTTPException(415, "PDF, PNG немесе JPEG файлын таңдаңыз")
    signature, mime = format_info
    first = upload.file.read(65536)
    if not first.startswith(signature):
        raise HTTPException(415, "Файл мазмұны таңдалған пішімге сәйкес келмейді")

    key = uuid4().hex
    target = root / key
    size = 0
    with target.open("xb") as output:
        try:
            chunk = first
            while chunk:
                size += len(chunk)
                if size > MAX_SIZE:
                    raise HTTPException(413, "Файл көлемі 10 МБ-тан аспауы керек")
                output.write(chunk)
                chunk = upload.file.read(65536)
            output.flush()
            os.fsync(output.fileno())
        except BaseException:
            output.close()
            target.unlink(missing_ok=True)
            raise
    return key, name, mime, size


def allocate_teacher_pdf_key() -> str:
    return f"teacher-{uuid4().hex}.pdf"


def teacher_pdf_path(root: Path, key: str) -> Path:
    if re.fullmatch(r"teacher-[0-9a-f]{32}\.pdf", key) is None:
        raise ValueError("Invalid teacher PDF storage key")
    path = root / key
    if path.is_symlink():
        raise ValueError("A teacher PDF cannot be a symbolic link")
    return path


def write_teacher_pdf(root: Path, key: str, content: bytes) -> None:
    path = teacher_pdf_path(root, key)
    with path.open("xb") as output:
        try:
            output.write(content)
            output.flush()
            os.fsync(output.fileno())
        except BaseException:
            output.close()
            path.unlink(missing_ok=True)
            raise


def read_teacher_pdf(root: Path, key: str, size: int) -> bytes:
    if not 0 < size <= 8 * 1024 * 1024:
        raise ValueError("Invalid teacher PDF size")
    path = teacher_pdf_path(root, key)
    if not path.is_file():
        raise FileNotFoundError(path)
    with path.open("rb") as stream:
        content = stream.read(size + 1)
    if len(content) != size or not content.startswith(b"%PDF-"):
        raise ValueError("Invalid teacher PDF file")
    return content


def remove_teacher_pdf(root: Path, key: str) -> None:
    teacher_pdf_path(root, key).unlink(missing_ok=True)
