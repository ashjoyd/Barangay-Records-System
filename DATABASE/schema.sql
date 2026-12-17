CREATE DATABASE IF NOT EXISTS barangay_records
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE barangay_records;

CREATE TABLE IF NOT EXISTS users (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    email VARCHAR(254) NOT NULL,
    username VARCHAR(20) NOT NULL,
    first_name VARCHAR(50) NOT NULL DEFAULT '',
    middle_name VARCHAR(50) NOT NULL DEFAULT '',
    last_name VARCHAR(50) NOT NULL DEFAULT '',
    name_extension VARCHAR(20) NOT NULL DEFAULT '',
    birth_date VARCHAR(10) NOT NULL DEFAULT '',
    purok_street VARCHAR(50) NOT NULL DEFAULT '',
    barangay VARCHAR(120) NOT NULL DEFAULT '',
    city_municipality VARCHAR(120) NOT NULL DEFAULT '',
    province VARCHAR(120) NOT NULL DEFAULT '',
    country VARCHAR(50) NOT NULL DEFAULT '',
    zip_code VARCHAR(4) NOT NULL DEFAULT '',
    privacy_consent_at VARCHAR(40) NOT NULL DEFAULT '',
    password_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    password_salt BLOB NOT NULL,
    created_at VARCHAR(40) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_email (email),
    UNIQUE KEY uq_users_username (username)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
    token_hash CHAR(64) NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    expires_at VARCHAR(40) NOT NULL,
    PRIMARY KEY (token_hash),
    KEY ix_sessions_user_id (user_id),
    CONSTRAINT fk_sessions_user
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS residents (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    full_name VARCHAR(120) NOT NULL,
    birth_date VARCHAR(10) NOT NULL DEFAULT '',
    gender VARCHAR(30) NOT NULL DEFAULT '',
    civil_status VARCHAR(30) NOT NULL DEFAULT '',
    occupation VARCHAR(100) NOT NULL DEFAULT '',
    resident_email VARCHAR(254) NOT NULL DEFAULT '',
    phone VARCHAR(40) NOT NULL DEFAULT '',
    address VARCHAR(240) NOT NULL,
    emergency_name VARCHAR(120) NOT NULL DEFAULT '',
    emergency_relationship VARCHAR(60) NOT NULL DEFAULT '',
    emergency_phone VARCHAR(40) NOT NULL DEFAULT '',
    emergency_email VARCHAR(254) NOT NULL DEFAULT '',
    emergency_address VARCHAR(240) NOT NULL DEFAULT '',
    notes TEXT NOT NULL,
    created_at VARCHAR(40) NOT NULL,
    updated_at VARCHAR(40) NOT NULL,
    PRIMARY KEY (id),
    KEY ix_residents_full_name (full_name)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS auth_questions (
    user_id BIGINT UNSIGNED NOT NULL,
    question_key VARCHAR(64) NOT NULL,
    answer_hash CHAR(64) NOT NULL,
    PRIMARY KEY (user_id, question_key),
    CONSTRAINT fk_auth_questions_user
        FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS login_attempts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    email VARCHAR(254) NOT NULL,
    ip_address VARCHAR(45) NOT NULL,
    succeeded TINYINT(1) NOT NULL DEFAULT 0,
    attempted_at VARCHAR(40) NOT NULL,
    PRIMARY KEY (id),
    KEY ix_login_attempts_email_succeeded (email, succeeded),
    KEY ix_login_attempts_ip_succeeded (ip_address, succeeded)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pending_otps (
    email VARCHAR(254) NOT NULL,
    purpose VARCHAR(16) NOT NULL,
    code_hash CHAR(64) NOT NULL,
    expires_at VARCHAR(40) NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY (email)
) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;