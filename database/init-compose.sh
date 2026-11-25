#!/usr/bin/env bash
# Sourced by the MySQL image entrypoint on first initialization.
zhas_create_users() {
    local password
    for password in "$APP_DB_PASSWORD" "$MIGRATION_DB_PASSWORD" "$MYSQL_ROOT_PASSWORD"; do
        if [[ ! "$password" =~ ^[a-zA-Z0-9_.~@%+=-]{16,}$ ]]; then
            mysql_error 'Use distinct passwords of at least 16 characters from A-Z a-z 0-9 _ . ~ @ % + = -'
        fi
    done
    if [[ "$APP_DB_PASSWORD" == "$MIGRATION_DB_PASSWORD" || "$APP_DB_PASSWORD" == "$MYSQL_ROOT_PASSWORD" || "$MIGRATION_DB_PASSWORD" == "$MYSQL_ROOT_PASSWORD" ]]; then
        mysql_error 'Use distinct application, migration and root passwords'
    fi
    docker_process_sql <<-SQL
		CREATE DATABASE zhas_maman CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
		CREATE USER 'zhas_maman_app'@'%' IDENTIFIED BY '$APP_DB_PASSWORD';
		GRANT SELECT, INSERT, UPDATE ON zhas_maman.* TO 'zhas_maman_app'@'%';
		CREATE USER 'zhas_maman_migrate'@'%' IDENTIFIED BY '$MIGRATION_DB_PASSWORD';
		GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES
			ON zhas_maman.* TO 'zhas_maman_migrate'@'%';
	SQL
}
zhas_create_users
unset -f zhas_create_users
