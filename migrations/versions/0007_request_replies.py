"""Store replies to service requests."""

from alembic import op

revision = "0007_request_replies"
down_revision = "0006_user_activity"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        ALTER TABLE service_requests
        ADD COLUMN reply_message VARCHAR(2000) NULL,
        ADD COLUMN replied_at DATETIME NULL
    """)


def downgrade():
    raise NotImplementedError("Downgrading would remove replies to service requests.")
