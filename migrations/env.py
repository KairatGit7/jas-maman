from alembic import context
from sqlalchemy import text

from app.config import Settings
from app.db import make_engine
from app.models import Base

settings = Settings()
if context.is_offline_mode():
    context.configure(dialect_name="mysql", target_metadata=Base.metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    engine = make_engine(settings, migration=True)
    with engine.connect() as connection:
        context.config.attributes["tidb"] = "tidb" in connection.scalar(text("SELECT VERSION()")).lower()
        connection.commit()
        context.configure(connection=connection, target_metadata=Base.metadata)
        with context.begin_transaction():
            context.run_migrations()
    engine.dispose()
