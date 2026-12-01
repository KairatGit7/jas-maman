"""Store personal activity events."""

from alembic import op

revision = "0006_user_activity"
down_revision = "0005_development"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        CREATE TABLE IF NOT EXISTS user_activity (
            user_id BIGINT NOT NULL,
            activity_date DATE NOT NULL,
            activity_type VARCHAR(24) NOT NULL,
            subject VARCHAR(80) NOT NULL,
            points INT NOT NULL,
            created_at DATETIME NOT NULL,
            PRIMARY KEY (user_id, activity_date, activity_type, subject),
            CONSTRAINT fk_user_activity_user FOREIGN KEY (user_id) REFERENCES users (id)
        ) ENGINE=InnoDB CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    """)


def downgrade():
    raise NotImplementedError("Downgrading would remove personal activity records.")
