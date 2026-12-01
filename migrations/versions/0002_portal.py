"""Add the portable site's account and request fields without replacing existing records."""

from alembic import op
from sqlalchemy import inspect

revision = "0002_portal"
down_revision = "0001_initial"
branch_labels = None
depends_on = None

COLUMNS = {
    "public_id": "VARCHAR(36) NULL",
    "username": "VARCHAR(32) NULL",
    "status": "VARCHAR(16) NOT NULL DEFAULT 'active'",
    "last_active_at": "DATETIME NULL",
}
CONSTRAINTS = {
    "uq_users_public_id": "UNIQUE (public_id)",
    "uq_users_username": "UNIQUE (username)",
    "ck_users_status": "CHECK (status IN ('active', 'blocked'))",
}
REQUESTS = """
CREATE TABLE IF NOT EXISTS service_requests (
    id BIGINT NOT NULL AUTO_INCREMENT,
    public_id VARCHAR(36) NOT NULL UNIQUE,
    user_id BIGINT NOT NULL,
    kind VARCHAR(16) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'open',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_service_requests_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT ck_service_requests_kind CHECK (kind IN ('consultation', 'materials', 'planning')),
    CONSTRAINT ck_service_requests_status CHECK (status IN ('open', 'closed')),
    INDEX ix_service_requests_user_created_id (user_id, created_at, id),
    INDEX ix_service_requests_created_id (created_at, id)
) ENGINE=InnoDB CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
"""


def upgrade():
    # MySQL DDL commits separately. A retry can continue after a partial migration.
    inspector = None if op.get_context().as_sql else inspect(op.get_bind())
    existing = set() if inspector is None else {col["name"] for col in inspector.get_columns("users")}
    for name, definition in COLUMNS.items():
        if name not in existing:
            op.execute(f"ALTER TABLE users ADD COLUMN {name} {definition}")
    op.execute("UPDATE users SET public_id = UUID() WHERE public_id IS NULL")
    op.execute("UPDATE users SET username = CONCAT('legacy-', id) WHERE username IS NULL")
    op.execute("ALTER TABLE users MODIFY public_id VARCHAR(36) NOT NULL, MODIFY username VARCHAR(32) NOT NULL")
    installed = set()
    if inspector is not None:
        installed.update(row["name"] for row in inspector.get_unique_constraints("users"))
        installed.update(row["name"] for row in inspector.get_check_constraints("users"))
    for name, definition in CONSTRAINTS.items():
        if name not in installed:
            op.execute(f"ALTER TABLE users ADD CONSTRAINT {name} {definition}")
    op.execute(REQUESTS)


def downgrade():
    raise RuntimeError("The portal migration cannot be reversed without losing data")
