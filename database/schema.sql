-- Import into a new or empty schema. For existing databases use Alembic.
SET NAMES utf8mb4;
CREATE DATABASE IF NOT EXISTS zhas_maman CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE zhas_maman;

CREATE TABLE users (
	id BIGINT NOT NULL AUTO_INCREMENT, 
	public_id VARCHAR(36) NOT NULL, 
	email VARCHAR(254) COLLATE utf8mb4_0900_as_ci NOT NULL, 
	username VARCHAR(32) NOT NULL, 
	password_hash VARCHAR(255) NOT NULL, 
	`role` VARCHAR(16) NOT NULL DEFAULT 'applicant', 
	status VARCHAR(16) NOT NULL DEFAULT 'active', 
	last_active_at DATETIME, 
	session_version INTEGER NOT NULL DEFAULT '0', 
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_users_email UNIQUE (email), 
	CONSTRAINT uq_users_username UNIQUE (username), 
	CONSTRAINT uq_users_public_id UNIQUE (public_id), 
	CONSTRAINT ck_users_role CHECK (role IN ('applicant', 'admin')), 
	CONSTRAINT ck_users_status CHECK (status IN ('active', 'blocked'))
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

CREATE TABLE service_requests (
	id BIGINT NOT NULL AUTO_INCREMENT, 
	public_id VARCHAR(36) NOT NULL, 
	user_id BIGINT NOT NULL, 
	kind VARCHAR(16) NOT NULL, 
	status VARCHAR(16) NOT NULL DEFAULT 'open', 
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, 
	section VARCHAR(16),
	message VARCHAR(2000),
	reply_message VARCHAR(2000),
	replied_at DATETIME,
	PRIMARY KEY (id), 
	CONSTRAINT ck_service_requests_kind CHECK (kind IN ('consultation', 'materials', 'planning')), 
	CONSTRAINT ck_service_requests_status CHECK (status IN ('open', 'closed')), 
	UNIQUE (public_id), 
	CONSTRAINT fk_service_requests_user FOREIGN KEY(user_id) REFERENCES users (id)
)ENGINE=InnoDB CHARSET=utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE INDEX ix_service_requests_created_id ON service_requests (created_at, id);

CREATE INDEX ix_service_requests_user_created_id ON service_requests (user_id, created_at, id);

CREATE TABLE saved_resources (
    owner_id BIGINT NOT NULL,
    kind VARCHAR(8) NOT NULL,
    resource_id VARCHAR(80) COLLATE utf8mb4_bin NOT NULL,
    is_saved BOOL NOT NULL,
    saved_at DATETIME NOT NULL,
    PRIMARY KEY (owner_id, kind, resource_id),
    CONSTRAINT fk_saved_resources_owner FOREIGN KEY (owner_id) REFERENCES users (id),
    CONSTRAINT ck_saved_resources_kind CHECK (kind IN ('document', 'material')),
    INDEX ix_saved_resources_owner_state_date (owner_id, is_saved, saved_at)
) ENGINE=InnoDB CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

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
	content MEDIUMBLOB NULL,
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

CREATE TABLE IF NOT EXISTS teacher_pdfs (
    id VARCHAR(36) NOT NULL PRIMARY KEY,
    owner_id BIGINT NOT NULL,
    kind VARCHAR(12) NOT NULL,
    title VARCHAR(160) NOT NULL,
    storage_key VARCHAR(44) NOT NULL,
    size_bytes INT NOT NULL,
    language VARCHAR(2) NOT NULL,
    snapshot JSON NOT NULL,
    content MEDIUMBLOB NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME NULL,
    CONSTRAINT fk_teacher_pdfs_owner FOREIGN KEY (owner_id) REFERENCES users (id),
    CONSTRAINT uq_teacher_pdf_storage UNIQUE (storage_key),
    CONSTRAINT ck_teacher_pdf_kind CHECK (kind IN ('lesson', 'start')),
    CONSTRAINT ck_teacher_pdf_language CHECK (language IN ('kk', 'ru')),
    CONSTRAINT ck_teacher_pdf_size CHECK (size_bytes > 0 AND size_bytes <= 8388608),
    INDEX ix_teacher_pdfs_owner_kind_date (owner_id, kind, deleted_at, created_at, id)
) ENGINE=InnoDB CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS teacher_lesson_drafts (
    id VARCHAR(36) NOT NULL PRIMARY KEY,
    owner_id BIGINT NOT NULL,
    snapshot JSON NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_teacher_drafts_owner FOREIGN KEY (owner_id) REFERENCES users (id),
    INDEX ix_teacher_lesson_drafts_owner_updated (owner_id, updated_at, id)
) ENGINE=InnoDB CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
