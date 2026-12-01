"""Initial MySQL schema."""

from alembic import op

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None

DDL = """
CREATE TABLE users (
	id BIGINT NOT NULL AUTO_INCREMENT, 
	email VARCHAR(254) COLLATE utf8mb4_0900_as_ci NOT NULL, 
	password_hash VARCHAR(255) NOT NULL, 
	`role` VARCHAR(16) NOT NULL DEFAULT 'applicant', 
	session_version INTEGER NOT NULL DEFAULT '0', 
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_users_email UNIQUE (email), 
	CONSTRAINT ck_users_role CHECK (role IN ('applicant', 'admin'))
)ENGINE=InnoDB CHARSET=utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE applications (
	id BIGINT NOT NULL AUTO_INCREMENT, 
	user_id BIGINT NOT NULL, 
	title VARCHAR(180) NOT NULL, 
	statement TEXT NOT NULL, 
	status VARCHAR(16) NOT NULL DEFAULT 'submitted', 
	decided_at DATETIME, 
	decided_by BIGINT, 
	decision_note VARCHAR(500), 
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_applications_status CHECK (status IN ('submitted', 'approved', 'rejected')), 
	CONSTRAINT fk_applications_user FOREIGN KEY(user_id) REFERENCES users (id), 
	CONSTRAINT fk_applications_decider FOREIGN KEY(decided_by) REFERENCES users (id)
)ENGINE=InnoDB CHARSET=utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE INDEX ix_applications_decided_by ON applications (decided_by);

CREATE INDEX ix_applications_status_id ON applications (status, id);

CREATE INDEX ix_applications_user_id ON applications (user_id, id);

CREATE TABLE audit_logs (
	id BIGINT NOT NULL AUTO_INCREMENT, 
	actor_id BIGINT NOT NULL, 
	action VARCHAR(60) NOT NULL, 
	subject_type VARCHAR(32) NOT NULL, 
	subject_id BIGINT NOT NULL, 
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, 
	PRIMARY KEY (id), 
	CONSTRAINT fk_audit_actor FOREIGN KEY(actor_id) REFERENCES users (id)
)ENGINE=InnoDB CHARSET=utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE INDEX ix_audit_actor_id ON audit_logs (actor_id, id);

CREATE INDEX ix_audit_subject ON audit_logs (subject_type, subject_id);

CREATE TABLE login_sessions (
	digest VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, 
	user_id BIGINT NOT NULL, 
	version INTEGER NOT NULL, 
	expires_at DATETIME NOT NULL, 
	revoked_at DATETIME, 
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, 
	PRIMARY KEY (digest), 
	CONSTRAINT fk_sessions_user FOREIGN KEY(user_id) REFERENCES users (id)
)ENGINE=InnoDB CHARSET=utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE INDEX ix_sessions_user_expiry ON login_sessions (user_id, expires_at);

CREATE TABLE notifications (
	id BIGINT NOT NULL AUTO_INCREMENT, 
	user_id BIGINT NOT NULL, 
	message VARCHAR(500) NOT NULL, 
	read_at DATETIME, 
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, 
	PRIMARY KEY (id), 
	CONSTRAINT fk_notifications_user FOREIGN KEY(user_id) REFERENCES users (id)
)ENGINE=InnoDB CHARSET=utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE INDEX ix_notifications_user_id ON notifications (user_id, id);

CREATE TABLE password_reset_tokens (
	digest VARCHAR(64) COLLATE utf8mb4_bin NOT NULL, 
	user_id BIGINT NOT NULL, 
	expires_at DATETIME NOT NULL, 
	used_at DATETIME, 
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, 
	PRIMARY KEY (digest), 
	CONSTRAINT fk_reset_user FOREIGN KEY(user_id) REFERENCES users (id)
)ENGINE=InnoDB CHARSET=utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE INDEX ix_reset_user_created ON password_reset_tokens (user_id, created_at);

CREATE TABLE user_profiles (
	user_id BIGINT NOT NULL, 
	full_name VARCHAR(160) NOT NULL, 
	phone VARCHAR(32), 
	city VARCHAR(100), 
	language VARCHAR(2) NOT NULL DEFAULT 'kk', 
	PRIMARY KEY (user_id), 
	CONSTRAINT ck_profiles_language CHECK (language IN ('kk', 'ru', 'en')), 
	CONSTRAINT fk_profiles_user FOREIGN KEY(user_id) REFERENCES users (id)
)ENGINE=InnoDB CHARSET=utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE documents (
	id BIGINT NOT NULL AUTO_INCREMENT, 
	user_id BIGINT NOT NULL, 
	application_id BIGINT NOT NULL, 
	original_name VARCHAR(255) NOT NULL, 
	storage_key VARCHAR(64) NOT NULL, 
	content_type VARCHAR(80) NOT NULL, 
	size_bytes INTEGER NOT NULL, 
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_documents_storage_key UNIQUE (storage_key), 
	CONSTRAINT ck_documents_size CHECK (size_bytes > 0 AND size_bytes <= 10485760), 
	CONSTRAINT fk_documents_user FOREIGN KEY(user_id) REFERENCES users (id), 
	CONSTRAINT fk_documents_application FOREIGN KEY(application_id) REFERENCES applications (id)
)ENGINE=InnoDB CHARSET=utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE INDEX ix_documents_application_id ON documents (application_id);

CREATE INDEX ix_documents_user_id ON documents (user_id, id);

CREATE TABLE document_reviews (
	id BIGINT NOT NULL AUTO_INCREMENT, 
	document_id BIGINT NOT NULL, 
	reviewer_id BIGINT NOT NULL, 
	decision VARCHAR(16) NOT NULL, 
	note VARCHAR(500) NOT NULL, 
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_reviews_document UNIQUE (document_id), 
	CONSTRAINT ck_reviews_decision CHECK (decision IN ('approved', 'rejected')), 
	CONSTRAINT fk_reviews_document FOREIGN KEY(document_id) REFERENCES documents (id), 
	CONSTRAINT fk_reviews_reviewer FOREIGN KEY(reviewer_id) REFERENCES users (id)
)ENGINE=InnoDB CHARSET=utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE INDEX ix_document_reviews_reviewer_id ON document_reviews (reviewer_id);
"""


def upgrade():
    ddl = DDL
    if op.get_context().config.attributes.get("tidb"):
        # TiDB lacks the accent-sensitive, case-insensitive MySQL collation.
        # The application normalizes email case before storing or looking it up.
        ddl = ddl.replace("utf8mb4_0900_as_ci", "utf8mb4_bin")
    for statement in ddl.split(";"):
        if statement.strip():
            op.execute(statement.strip())


def downgrade():
    raise RuntimeError("Initial schema downgrade is disabled to protect existing data")
