"""Persist specialist development records."""

from alembic import op

revision = "0005_development"
down_revision = "0004_workspace_activity"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        CREATE TABLE IF NOT EXISTS development_entries (
            id VARCHAR(36) PRIMARY KEY,
            owner_id BIGINT NOT NULL,
            record JSON NOT NULL,
            attachment JSON,
            content MEDIUMBLOB,
            updated_at DATETIME NOT NULL,
            deleted BOOL NOT NULL,
            CONSTRAINT fk_development_owner FOREIGN KEY (owner_id) REFERENCES users (id),
            INDEX ix_development_owner_updated (owner_id, deleted, updated_at)
        ) ENGINE=InnoDB CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    """)


def downgrade():
    raise NotImplementedError("Downgrading would remove saved development records.")
