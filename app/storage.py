import os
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
