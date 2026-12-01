"""Allow upload bytes to live in MySQL on hosts with ephemeral disks."""

from alembic import op
from sqlalchemy import inspect

revision = "0008_database_uploads"
down_revision = "0007_request_replies"
branch_labels = None
depends_on = None


def upgrade():
    schema = None if op.get_context().as_sql else inspect(op.get_bind())
    for table in ("documents", "teacher_pdfs"):
        if schema is None or all(column["name"] != "content" for column in schema.get_columns(table)):
            op.execute(f"ALTER TABLE {table} ADD COLUMN content MEDIUMBLOB NULL")


def downgrade():
    raise NotImplementedError("Downgrading would remove stored uploads.")
