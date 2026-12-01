import ssl

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine

from app.config import Settings


def make_engine(settings: Settings, *, migration: bool = False) -> Engine:
    connect_args = {"connect_timeout": 5}
    if settings.db_ssl_ca:
        connect_args.update(
            ssl_ca=settings.db_ssl_ca, ssl_verify_cert=True, ssl_verify_identity=True
        )
    elif settings.db_ssl_ca_pem:
        connect_args["ssl"] = ssl.create_default_context(cadata=settings.db_ssl_ca_pem)
    elif settings.db_ssl_system_ca:
        connect_args["ssl"] = ssl.create_default_context()
    engine = create_engine(
        settings.database_url(migration), pool_pre_ping=True, pool_recycle=1800,
        connect_args=connect_args, hide_parameters=True, isolation_level="READ COMMITTED",
    )

    @event.listens_for(engine, "connect")
    def validate_connection(connection, _record):
        with connection.cursor() as cursor:
            cursor.execute("SELECT VERSION(), @@version_comment")
            version, comment = cursor.fetchone()
            server = f"{version} {comment}".lower()
            if not version.startswith("8.") or "mariadb" in server:
                raise RuntimeError("MySQL 8.x or TiDB with MySQL 8 compatibility is required")
            if "tidb" in server:
                cursor.execute("SET SESSION tidb_txn_mode = 'pessimistic'")
            cursor.execute("SET time_zone = '+00:00'")

    return engine
