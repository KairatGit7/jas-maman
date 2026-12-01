from datetime import date, datetime
from uuid import uuid4

from sqlalchemy import BigInteger, Boolean, CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, JSON, String, Text, UniqueConstraint, text
from sqlalchemy.dialects.mysql import MEDIUMBLOB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


MYSQL = {"mysql_engine": "InnoDB", "mysql_charset": "utf8mb4", "mysql_collate": "utf8mb4_0900_ai_ci"}


class Timestamped:
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=text("CURRENT_TIMESTAMP"))


class User(Timestamped, Base):
    __tablename__ = "users"
    __table_args__ = (
        UniqueConstraint("email", name="uq_users_email"),
        UniqueConstraint("username", name="uq_users_username"),
        UniqueConstraint("public_id", name="uq_users_public_id"),
        CheckConstraint("role IN ('applicant', 'admin')", name="ck_users_role"),
        CheckConstraint("status IN ('active', 'blocked')", name="ck_users_status"),
        MYSQL,
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    public_id: Mapped[str] = mapped_column(String(36), default=lambda: str(uuid4()))
    email: Mapped[str] = mapped_column(String(254, collation="utf8mb4_0900_as_ci"))
    username: Mapped[str] = mapped_column(String(32), default=lambda: "legacy-" + uuid4().hex[:25])
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(16), server_default="applicant")
    status: Mapped[str] = mapped_column(String(16), server_default="active")
    last_active_at: Mapped[datetime | None] = mapped_column(DateTime)
    session_version: Mapped[int] = mapped_column(Integer, server_default="0")
    profile: Mapped["UserProfile"] = relationship(back_populates="user")


class UserActivity(Base):
    __tablename__ = "user_activity"
    __table_args__ = (MYSQL,)

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    activity_date: Mapped[date] = mapped_column(Date, primary_key=True)
    activity_type: Mapped[str] = mapped_column(String(24), primary_key=True)
    subject: Mapped[str] = mapped_column(String(80), primary_key=True)
    points: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime)


class UserProfile(Base):
    __tablename__ = "user_profiles"
    __table_args__ = (
        CheckConstraint("language IN ('kk', 'ru', 'en')", name="ck_profiles_language"),
        MYSQL,
    )

    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", name="fk_profiles_user"), primary_key=True, autoincrement=False
    )
    full_name: Mapped[str] = mapped_column(String(160))
    phone: Mapped[str | None] = mapped_column(String(32))
    city: Mapped[str | None] = mapped_column(String(100))
    language: Mapped[str] = mapped_column(String(2), server_default="kk")
    user: Mapped[User] = relationship(back_populates="profile")


class Application(Timestamped, Base):
    __tablename__ = "applications"
    __table_args__ = (
        Index("ix_applications_user_id", "user_id", "id"),
        Index("ix_applications_status_id", "status", "id"),
        CheckConstraint("status IN ('submitted', 'approved', 'rejected')", name="ck_applications_status"),
        MYSQL,
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", name="fk_applications_user"))
    title: Mapped[str] = mapped_column(String(180))
    statement: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), server_default="submitted")
    decided_at: Mapped[datetime | None] = mapped_column(DateTime)
    decided_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", name="fk_applications_decider"), index=True)
    decision_note: Mapped[str | None] = mapped_column(String(500))
    owner: Mapped[User] = relationship(foreign_keys=[user_id])


class Document(Timestamped, Base):
    __tablename__ = "documents"
    __table_args__ = (
        Index("ix_documents_user_id", "user_id", "id"),
        UniqueConstraint("storage_key", name="uq_documents_storage_key"),
        CheckConstraint("size_bytes > 0 AND size_bytes <= 10485760", name="ck_documents_size"),
        MYSQL,
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", name="fk_documents_user"))
    application_id: Mapped[int] = mapped_column(ForeignKey("applications.id", name="fk_documents_application"), index=True)
    original_name: Mapped[str] = mapped_column(String(255))
    storage_key: Mapped[str] = mapped_column(String(64))
    content_type: Mapped[str] = mapped_column(String(80))
    size_bytes: Mapped[int] = mapped_column(Integer)
    content: Mapped[bytes | None] = mapped_column(MEDIUMBLOB, deferred=True)
    application: Mapped[Application] = relationship()


class DocumentReview(Timestamped, Base):
    __tablename__ = "document_reviews"
    __table_args__ = (
        UniqueConstraint("document_id", name="uq_reviews_document"),
        CheckConstraint("decision IN ('approved', 'rejected')", name="ck_reviews_decision"),
        MYSQL,
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("documents.id", name="fk_reviews_document"))
    reviewer_id: Mapped[int] = mapped_column(ForeignKey("users.id", name="fk_reviews_reviewer"), index=True)
    decision: Mapped[str] = mapped_column(String(16))
    note: Mapped[str] = mapped_column(String(500))
    document: Mapped[Document] = relationship()


class Notification(Timestamped, Base):
    __tablename__ = "notifications"
    __table_args__ = (Index("ix_notifications_user_id", "user_id", "id"), MYSQL)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", name="fk_notifications_user"))
    message: Mapped[str] = mapped_column(String(500))
    read_at: Mapped[datetime | None] = mapped_column(DateTime)


class AuditLog(Timestamped, Base):
    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("ix_audit_actor_id", "actor_id", "id"),
        Index("ix_audit_subject", "subject_type", "subject_id"),
        MYSQL,
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id", name="fk_audit_actor"))
    action: Mapped[str] = mapped_column(String(60))
    subject_type: Mapped[str] = mapped_column(String(32))
    subject_id: Mapped[int] = mapped_column(BigInteger)


class PasswordResetToken(Timestamped, Base):
    __tablename__ = "password_reset_tokens"
    __table_args__ = (Index("ix_reset_user_created", "user_id", "created_at"), MYSQL)

    digest: Mapped[str] = mapped_column(String(64, collation="utf8mb4_bin"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", name="fk_reset_user"))
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    used_at: Mapped[datetime | None] = mapped_column(DateTime)


class LoginSession(Timestamped, Base):
    __tablename__ = "login_sessions"
    __table_args__ = (Index("ix_sessions_user_expiry", "user_id", "expires_at"), MYSQL)

    digest: Mapped[str] = mapped_column(String(64, collation="utf8mb4_bin"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", name="fk_sessions_user"))
    version: Mapped[int] = mapped_column(Integer)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime)


class ServiceRequest(Timestamped, Base):
    __tablename__ = "service_requests"
    __table_args__ = (
        Index("ix_service_requests_user_created_id", "user_id", "created_at", "id"),
        Index("ix_service_requests_created_id", "created_at", "id"),
        CheckConstraint("kind IN ('consultation', 'materials', 'planning')", name="ck_service_requests_kind"),
        CheckConstraint("status IN ('open', 'closed')", name="ck_service_requests_status"),
        MYSQL,
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    public_id: Mapped[str] = mapped_column(String(36), default=lambda: str(uuid4()), unique=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", name="fk_service_requests_user"))
    kind: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16), server_default="open")
    section: Mapped[str | None] = mapped_column(String(16))
    message: Mapped[str | None] = mapped_column(String(2000))
    reply_message: Mapped[str | None] = mapped_column(String(2000))
    replied_at: Mapped[datetime | None] = mapped_column(DateTime)


class SavedResource(Base):
    __tablename__ = "saved_resources"
    __table_args__ = (
        Index("ix_saved_resources_owner_state_date", "owner_id", "is_saved", "saved_at"),
        CheckConstraint("kind IN ('document', 'material')", name="ck_saved_resources_kind"),
        MYSQL,
    )

    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", name="fk_saved_resources_owner"), primary_key=True)
    kind: Mapped[str] = mapped_column(String(8), primary_key=True)
    resource_id: Mapped[str] = mapped_column(String(80, collation="utf8mb4_bin"), primary_key=True)
    is_saved: Mapped[bool] = mapped_column(Boolean)
    saved_at: Mapped[datetime] = mapped_column(DateTime)


class TeacherPdf(Base):
    __tablename__ = "teacher_pdfs"
    __table_args__ = (
        Index("ix_teacher_pdfs_owner_kind_date", "owner_id", "kind", "deleted_at", "created_at", "id"),
        UniqueConstraint("storage_key", name="uq_teacher_pdf_storage"),
        CheckConstraint("kind IN ('lesson', 'start')", name="ck_teacher_pdf_kind"),
        CheckConstraint("language IN ('kk', 'ru')", name="ck_teacher_pdf_language"),
        CheckConstraint("size_bytes > 0 AND size_bytes <= 8388608", name="ck_teacher_pdf_size"),
        MYSQL,
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", name="fk_teacher_pdfs_owner"))
    kind: Mapped[str] = mapped_column(String(12))
    title: Mapped[str] = mapped_column(String(160))
    storage_key: Mapped[str] = mapped_column(String(44))
    size_bytes: Mapped[int] = mapped_column(Integer)
    language: Mapped[str] = mapped_column(String(2))
    snapshot: Mapped[dict] = mapped_column(JSON)
    content: Mapped[bytes | None] = mapped_column(MEDIUMBLOB, deferred=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=text("CURRENT_TIMESTAMP"))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime)


class TeacherLessonDraft(Base):
    __tablename__ = "teacher_lesson_drafts"
    __table_args__ = (
        Index("ix_teacher_lesson_drafts_owner_updated", "owner_id", "updated_at", "id"),
        MYSQL,
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", name="fk_teacher_drafts_owner"))
    snapshot: Mapped[dict] = mapped_column(JSON)
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=text("CURRENT_TIMESTAMP"))


class DevelopmentEntry(Base):
    __tablename__ = "development_entries"
    __table_args__ = (
        Index("ix_development_owner_updated", "owner_id", "deleted", "updated_at"),
        MYSQL,
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", name="fk_development_owner"))
    record: Mapped[dict] = mapped_column(JSON)
    attachment: Mapped[dict | None] = mapped_column(JSON)
    content: Mapped[bytes | None] = mapped_column(MEDIUMBLOB, deferred=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime)
    deleted: Mapped[bool] = mapped_column(Boolean, default=False)
