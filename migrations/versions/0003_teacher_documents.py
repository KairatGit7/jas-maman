"""Store teacher PDFs and private lesson drafts independently of applications."""

from alembic import op

revision = "0003_teacher_documents"
down_revision = "0002_portal"
branch_labels = None
depends_on = None

DDL = """
CREATE TABLE IF NOT EXISTS teacher_pdfs (
    id VARCHAR(36) NOT NULL PRIMARY KEY,
    owner_id BIGINT NOT NULL,
    kind VARCHAR(12) NOT NULL,
    title VARCHAR(160) NOT NULL,
    storage_key VARCHAR(44) NOT NULL,
    size_bytes INT NOT NULL,
    language VARCHAR(2) NOT NULL,
    snapshot JSON NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME NULL,
    CONSTRAINT fk_teacher_pdfs_owner FOREIGN KEY (owner_id) REFERENCES users (id),
    CONSTRAINT uq_teacher_pdf_storage UNIQUE (storage_key),
    CONSTRAINT ck_teacher_pdf_kind CHECK (kind IN ('lesson', 'start')),
    CONSTRAINT ck_teacher_pdf_language CHECK (language IN ('kk', 'ru')),
    CONSTRAINT ck_teacher_pdf_size CHECK (size_bytes > 0 AND size_bytes <= 8388608),
    INDEX ix_teacher_pdfs_owner_kind_date (owner_id, kind, deleted_at, created_at, id)
) ENGINE=InnoDB CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS teacher_lesson_drafts (
    id VARCHAR(36) NOT NULL PRIMARY KEY,
    owner_id BIGINT NOT NULL,
    snapshot JSON NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_teacher_drafts_owner FOREIGN KEY (owner_id) REFERENCES users (id),
    INDEX ix_teacher_lesson_drafts_owner_updated (owner_id, updated_at, id)
) ENGINE=InnoDB CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
"""


def upgrade():
    for statement in DDL.strip().split(";"):
        if statement.strip():
            op.execute(statement.strip())


def downgrade():
    raise RuntimeError("Teacher documents cannot be downgraded without losing data")
