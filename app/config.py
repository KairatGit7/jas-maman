from pathlib import Path
from typing import Literal

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    db_host: str = "localhost"
    db_port: int = 3306
    db_name: str = "zhas_maman"
    db_user: str = "zhas_maman_app"
    db_password: SecretStr
    db_migration_user: str = "zhas_maman_migrate"
    db_migration_password: SecretStr | None = None
    db_ssl_ca: str | None = None
    db_ssl_ca_pem: str | None = None
    db_ssl_system_ca: bool = False
    app_origin: str = "http://127.0.0.1:8000"
    cookie_secure: bool = False
    upload_dir: Path = Path("private_uploads")
    upload_storage: Literal["filesystem", "database"] = "filesystem"
    local_mysql_home: Path | None = None
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: SecretStr = SecretStr("")
    smtp_from: str = ""
    gemini_api_key: SecretStr = SecretStr("")
    gemini_model: str = "gemini-3.1-flash-lite"

    @field_validator("db_user", "db_migration_user")
    @classmethod
    def reject_root(cls, value: str) -> str:
        if not value or value.strip().lower() == "root":
            raise ValueError("Use a dedicated MySQL user")
        return value

    def database_url(self, migration: bool = False) -> URL:
        user = self.db_migration_user if migration else self.db_user
        password = self.db_migration_password if migration else self.db_password
        if migration and user == self.db_user:
            raise ValueError("Use a separate migration account")
        if not password or password.get_secret_value() in ("", "CHANGE_ME"):
            raise ValueError("Configure a database password")
        return URL.create(
            "mysql+pymysql", username=user, password=password.get_secret_value(),
            host=self.db_host, port=self.db_port, database=self.db_name,
            query={"charset": "utf8mb4"},
        )
