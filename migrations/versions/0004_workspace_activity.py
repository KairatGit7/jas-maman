"""Persist saved resources and specialist request details."""

from alembic import op
from sqlalchemy import inspect

revision = "0004_workspace_activity"
down_revision = "0003_teacher_documents"
branch_labels = None
depends_on = None

COLUMNS = {"section": "VARCHAR(16)", "message": "VARCHAR(2000)"}
SAVED_RESOURCES = """
CREATE TABLE IF NOT EXISTS saved_resources (
    owner_id BIGINT NOT NULL,
    kind VARCHAR(8) NOT NULL,
    resource_id VARCHAR(80) COLLATE utf8mb4_bin NOT NULL,
    is_saved BOOL NOT NULL,
    saved_at DATETIME NOT NULL,
    PRIMARY KEY (owner_id, kind, resource_id),
    CONSTRAINT fk_saved_resources_owner FOREIGN KEY (owner_id) REFERENCES users (id),
    CONSTRAINT ck_saved_resources_kind CHECK (kind IN ('document', 'material')),
    INDEX ix_saved_resources_owner_state_date (owner_id, is_saved, saved_at)
) ENGINE=InnoDB CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
"""


def upgrade():
    existing = set() if op.get_context().as_sql else {
        column["name"] for column in inspect(op.get_bind()).get_columns("service_requests")
    }
    additions = [f"ADD COLUMN {name} {definition}" for name, definition in COLUMNS.items() if name not in existing]
    if additions:
        op.execute("ALTER TABLE service_requests " + ", ".join(additions))
    op.execute(SAVED_RESOURCES)


def downgrade():
    raise RuntimeError("Workspace activity cannot be downgraded without losing data")
