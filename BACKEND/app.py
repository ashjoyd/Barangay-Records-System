"""Local development server for the Barangay Resident Record System."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import smtplib
import ssl
import threading
from datetime import date, datetime, timedelta, timezone
from http.client import HTTPException
from http import HTTPStatus
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import URLError
from urllib.parse import unquote, urlencode, urlsplit
from urllib.request import Request, urlopen
from email.message import EmailMessage
from email.utils import formataddr

import mysql.connector
from dotenv import load_dotenv
from mysql.connector import Error as MySQLError
from mysql.connector import IntegrityError as MySQLIntegrityError


load_dotenv(Path(__file__).resolve().parent / ".env")

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "FRONTEND"     #Settings
SESSION_COOKIE = "barangay_session"
IDLE_SESSION_SECONDS = 10
MAX_REQUEST_SIZE = 64 * 1024
RECAPTCHA_VERIFY_URL = "https://www.google.com/recaptcha/api/siteverify"
PASSWORD_ITERATIONS = 310_000
PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 128
USERNAME_MIN_LENGTH = 6
USERNAME_MAX_LENGTH = 20
NAME_MAX_LENGTH = 50
OTP_MINUTES = 5
FORGOT_FAILURE_THRESHOLD = 2
RESET_QUESTION_ATTEMPT_LIMIT = 3
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
DB_LOCK = threading.Lock()
CONTENT_SECURITY_POLICY = (
    "default-src 'self'; "
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/; "
    "font-src 'self' https://fonts.gstatic.com; "
    "script-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/; "
    "img-src 'self' data: https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/; "
    "connect-src 'self' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/; "
    "frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/; "
    "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
)

MYSQL_CONFIG = {
    # Keep database credentials configurable instead of embedding them in source.
    "host": os.environ.get("MYSQL_HOST", "127.0.0.1"),
    "port": int(os.environ.get("MYSQL_PORT", "3306")),
    "user": os.environ.get("MYSQL_USER", "root"),
    "password": os.environ.get("MYSQL_PASSWORD", ""),
    "database": os.environ.get("MYSQL_DATABASE", "barangay_records"),
    "connection_timeout": 5,
    "charset": "utf8mb4",
    "collation": "utf8mb4_unicode_ci",
}

RESIDENT_FIELDS = {
    "full_name": (120, True),
    "birth_date": (10, False),
    "gender": (30, False),
    "civil_status": (30, False),
    "occupation": (100, False),
    "resident_email": (254, False),
    "phone": (40, False),
    "address": (240, True),
    "emergency_name": (120, False),
    "emergency_relationship": (60, False),
    "emergency_phone": (40, False),
    "emergency_email": (254, False),
    "emergency_address": (240, False),
    "notes": (1000, False),
}


class DatabaseConnection:
    def __init__(self) -> None:
        self.connection = mysql.connector.connect(**MYSQL_CONFIG, autocommit=False)

    def __enter__(self) -> DatabaseConnection:
        return self

    def __exit__(self, exception_type: object, exception: object, traceback: object) -> None:
        try:
            if exception_type is None:
                self.connection.commit()
            else:
                self.connection.rollback()
        finally:
            self.connection.close()

    def execute(self, query: str, parameters: tuple = ()):
        cursor = self.connection.cursor(dictionary=True)
        cursor.execute(query.replace("?", "%s"), parameters)
        return cursor

    def executemany(self, query: str, parameters: list[tuple]):
        cursor = self.connection.cursor(dictionary=True)
        cursor.executemany(query.replace("?", "%s"), parameters)
        return cursor


def connect_db() -> DatabaseConnection:
    return DatabaseConnection()


def initialize_db() -> None:
    statements = (
        """
            CREATE TABLE IF NOT EXISTS users (
                id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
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
                UNIQUE KEY uq_users_email (email),
                UNIQUE KEY uq_users_username (username)
            ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        """,
        """
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash CHAR(64) NOT NULL PRIMARY KEY,
                user_id BIGINT UNSIGNED NOT NULL,
                expires_at VARCHAR(40) NOT NULL,
                KEY ix_sessions_user_id (user_id),
                CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        """,
        """
            CREATE TABLE IF NOT EXISTS residents (
                id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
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
                KEY ix_residents_full_name (full_name)
            ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        """,
        """
            CREATE TABLE IF NOT EXISTS auth_questions (
                user_id BIGINT UNSIGNED NOT NULL,
                question_key VARCHAR(64) NOT NULL,
                answer_hash CHAR(64) NOT NULL,
                PRIMARY KEY (user_id, question_key),
                CONSTRAINT fk_auth_questions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        """,
        """
            CREATE TABLE IF NOT EXISTS login_attempts (
                id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
                email VARCHAR(254) NOT NULL,
                ip_address VARCHAR(45) NOT NULL,
                succeeded TINYINT(1) NOT NULL DEFAULT 0,
                attempted_at VARCHAR(40) NOT NULL,
                KEY ix_login_attempts_email_succeeded (email, succeeded),
                KEY ix_login_attempts_ip_succeeded (ip_address, succeeded)
            ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        """,
        """
            CREATE TABLE IF NOT EXISTS pending_otps (
                email VARCHAR(254) NOT NULL PRIMARY KEY,
                purpose VARCHAR(16) NOT NULL,
                code_hash CHAR(64) NOT NULL,
                expires_at VARCHAR(40) NOT NULL,
                payload TEXT NOT NULL
            ) ENGINE=InnoDB DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
        """,
    )
    with DB_LOCK, connect_db() as connection:
        for statement in statements:
            connection.execute(statement)
        user_columns = {
            row["Field"]
            for row in connection.execute("SHOW COLUMNS FROM users").fetchall()
        }
        registration_columns = {
            "middle_name": "VARCHAR(50) NOT NULL DEFAULT ''",
            "name_extension": "VARCHAR(20) NOT NULL DEFAULT ''",
            "birth_date": "VARCHAR(10) NOT NULL DEFAULT ''",
            "purok_street": "VARCHAR(50) NOT NULL DEFAULT ''",
            "barangay": "VARCHAR(120) NOT NULL DEFAULT ''",
            "city_municipality": "VARCHAR(120) NOT NULL DEFAULT ''",
            "province": "VARCHAR(120) NOT NULL DEFAULT ''",
            "country": "VARCHAR(50) NOT NULL DEFAULT ''",
            "zip_code": "VARCHAR(4) NOT NULL DEFAULT ''",
            "privacy_consent_at": "VARCHAR(40) NOT NULL DEFAULT ''",
        }
        for column, definition in registration_columns.items():
            if column not in user_columns:
                connection.execute(f"ALTER TABLE users ADD COLUMN {column} {definition}")
        for column in ("house_block_lot", "street", "purok_sitio_subdivision"):
            if column in user_columns:
                connection.execute(f"ALTER TABLE users DROP COLUMN `{column}`")
        resident_columns = {
            row["Field"]
            for row in connection.execute("SHOW COLUMNS FROM residents").fetchall()
        }
        resident_profile_columns = {
            "gender": "VARCHAR(30) NOT NULL DEFAULT ''",
            "civil_status": "VARCHAR(30) NOT NULL DEFAULT ''",
            "occupation": "VARCHAR(100) NOT NULL DEFAULT ''",
            "resident_email": "VARCHAR(254) NOT NULL DEFAULT ''",
            "emergency_email": "VARCHAR(254) NOT NULL DEFAULT ''",
            "emergency_address": "VARCHAR(240) NOT NULL DEFAULT ''",
        }
        for column, definition in resident_profile_columns.items():
            if column not in resident_columns:
                connection.execute(f"ALTER TABLE residents ADD COLUMN {column} {definition}")
        password_hash_column = connection.execute(
            "SHOW COLUMNS FROM users LIKE 'password_hash'"
        ).fetchone()
        if password_hash_column is None:
            raise RuntimeError("The users table is missing its password_hash column.")
        password_hash_type = password_hash_column["Type"].lower().split("(", 1)[0]
        if password_hash_type in {"tinyblob", "blob", "mediumblob", "longblob", "binary", "varbinary"}:
            # Convert legacy 32-byte PBKDF2 digests to lowercase hex before changing the column type.
            connection.execute(
                """
                UPDATE users
                SET password_hash = LOWER(HEX(password_hash))
                WHERE OCTET_LENGTH(password_hash) = 32
                """
            )
            invalid_hash = connection.execute(
                "SELECT id FROM users WHERE OCTET_LENGTH(password_hash) <> 64 LIMIT 1"
            ).fetchone()
            if invalid_hash is not None:
                raise RuntimeError("A stored password hash could not be migrated safely.")
            connection.execute(
                """
                ALTER TABLE users
                MODIFY password_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL
                """
            )
        elif password_hash_type not in {"char", "varchar", "tinytext", "text", "mediumtext", "longtext"}:
            raise RuntimeError("The users table has an unsupported password_hash column type.")


class RequestError(Exception):
    def __init__(self, status: HTTPStatus, message: str) -> None:
        super().__init__(message)
        self.status = status


def verify_recaptcha(token: object, remote_ip: str | None = None) -> None:
    secret = os.environ.get("RECAPTCHA_SECRET_KEY", "").strip()
    if not secret:
        raise RequestError(
            HTTPStatus.SERVICE_UNAVAILABLE,
            "Google reCAPTCHA is not configured. Set RECAPTCHA_SECRET_KEY on the server.",
        )
    if not isinstance(token, str) or not token.strip() or len(token) > 8192:
        raise RequestError(HTTPStatus.BAD_REQUEST, "Please verify that you're human before continuing.")

    verification_data = {"secret": secret, "response": token.strip()}
    if remote_ip:
        verification_data["remoteip"] = remote_ip
    request = Request(
        RECAPTCHA_VERIFY_URL,
        data=urlencode(verification_data).encode("ascii"),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with urlopen(request, timeout=5) as response:
            result = json.loads(response.read(16_384))
    except (URLError, TimeoutError, OSError, HTTPException) as exc:
        raise RequestError(
            HTTPStatus.BAD_GATEWAY,
            "Google reCAPTCHA could not be reached. Please try again.",
        ) from exc
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise RequestError(
            HTTPStatus.BAD_GATEWAY,
            "Google reCAPTCHA returned an invalid response.",
        ) from exc

    if not isinstance(result, dict):
        raise RequestError(HTTPStatus.BAD_GATEWAY, "Google reCAPTCHA returned an invalid response.")
    if result.get("success") is not True:
        error_codes = result.get("error-codes", [])
        if isinstance(error_codes, list) and any(
            error_code in {"missing-input-secret", "invalid-input-secret"}
            for error_code in error_codes
        ):
            raise RequestError(
                HTTPStatus.SERVICE_UNAVAILABLE,
                "The Google reCAPTCHA secret is missing or invalid. Configure RECAPTCHA_SECRET_KEY.",
            )
        raise RequestError(HTTPStatus.BAD_REQUEST, "Please verify that you're human before continuing.")
    if result.get("hostname") not in {"localhost", "127.0.0.1"}:
        raise RequestError(HTTPStatus.BAD_REQUEST, "Google reCAPTCHA validation failed for this host.")


class BarangayHandler(BaseHTTPRequestHandler):
    server_version = "BarangayRecords/1.0"
    sys_version = ""

    def log_message(self, format_string: str, *args: object) -> None:
        print(f"{self.address_string()} - {format_string % args}")

    def send_json(
        self,
        status: HTTPStatus,
        payload: dict | list,
        session_token: str | None = None,
    ) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if session_token:
            self.set_session_cookie(session_token, IDLE_SESSION_SECONDS)
        # Restrict browser capabilities and reduce MIME-sniffing and referrer risks.
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        # Limit allowed resource origins and prevent this app from being framed.
        self.send_header("Content-Security-Policy", CONTENT_SECURITY_POLICY)
        self.end_headers()
        self.wfile.write(body)

    def send_error_json(self, status: HTTPStatus, message: str) -> None:
        self.send_json(status, {"error": message})

    def read_json(self) -> dict:
        # Bound and type-check untrusted request bodies before parsing them.
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError as exc:
            raise RequestError(HTTPStatus.BAD_REQUEST, "Invalid request length.") from exc
        if length <= 0 or length > MAX_REQUEST_SIZE:
            raise RequestError(HTTPStatus.BAD_REQUEST, "Request body is missing or too large.")
        if self.headers.get_content_type() != "application/json":
            raise RequestError(HTTPStatus.UNSUPPORTED_MEDIA_TYPE, "Send data as JSON.")
        try:
            payload = json.loads(self.rfile.read(length))
        except (json.JSONDecodeError, UnicodeDecodeError) as exc:
            raise RequestError(HTTPStatus.BAD_REQUEST, "Invalid JSON.") from exc
        if not isinstance(payload, dict):
            raise RequestError(HTTPStatus.BAD_REQUEST, "Expected a JSON object.")
        return payload

    def get_session_token(self) -> str | None:
        # Malformed or missing cookies are treated as unauthenticated requests.
        cookie = SimpleCookie()
        try:
            cookie.load(self.headers.get("Cookie", ""))
        except CookieError:
            return None
        morsel = cookie.get(SESSION_COOKIE)
        return morsel.value if morsel else None

    def current_user(self) -> dict | None:
        token = self.get_session_token()
        if not token:
            return None
        # The database stores only a digest of the random token; expiry is checked on every use.
        token_hash = hashlib.sha256(token.encode("ascii", errors="ignore")).hexdigest()
        now = datetime.now(timezone.utc).isoformat()
        with connect_db() as connection:
            user = connection.execute(
                """
                SELECT users.id, users.email, users.username, users.first_name,
                    users.middle_name, users.last_name, users.name_extension,
                    users.birth_date, users.purok_street, users.barangay,
                    users.city_municipality, users.province, users.country,
                    users.zip_code
                FROM sessions JOIN users ON users.id = sessions.user_id
                WHERE sessions.token_hash = ? AND sessions.expires_at > ?
                """,
                (token_hash, now),
            ).fetchone()
            if user is not None:
                expires_at = (datetime.now(timezone.utc) + timedelta(seconds=IDLE_SESSION_SECONDS)).isoformat()
                connection.execute(
                    "UPDATE sessions SET expires_at = ? WHERE token_hash = ?",
                    (expires_at, token_hash),
                )
            return user

    def require_user(self) -> dict:
        # Use this guard before serving any account- or resident-specific operation.
        user = self.current_user()
        if user is None:
            raise RequestError(HTTPStatus.UNAUTHORIZED, "Please sign in to continue.")
        return user

    def set_session_cookie(self, token: str, max_age: int) -> None:
        # HttpOnly prevents script access; SameSite=Strict limits cross-site cookie sends.
        self.send_header(
            "Set-Cookie",
            f"{SESSION_COOKIE}={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={max_age}",
        )

    def do_GET(self) -> None:
        path = urlsplit(self.path).path
        try:
            if path == "/api/me":
                user = self.current_user()
                if user is None:
                    self.send_error_json(HTTPStatus.UNAUTHORIZED, "Please sign in.")
                else:
                    self.send_json(HTTPStatus.OK, {
                        "email": user["email"],
                        "username": user["username"],
                        "first_name": user["first_name"],
                        "last_name": user["last_name"],
                        "middle_name": user["middle_name"],
                        "name_extension": user["name_extension"],
                        "birth_date": user["birth_date"],
                        "age": calculate_age(user["birth_date"]),
                        "purok_street": user["purok_street"],
                        "barangay": user["barangay"],
                        "city_municipality": user["city_municipality"],
                        "province": user["province"],
                        "country": user["country"],
                        "zip_code": user["zip_code"],
                        "idle_timeout_seconds": IDLE_SESSION_SECONDS,
                    }, session_token=self.get_session_token())
                return
            if path == "/api/residents":
                self.require_user()
                with connect_db() as connection:
                    rows = connection.execute(
                        "SELECT * FROM residents ORDER BY full_name, id"
                    ).fetchall()
                self.send_json(
                    HTTPStatus.OK,
                    [{**dict(row), "age": calculate_age(row["birth_date"])} for row in rows],
                )
                return
            if path == "/":
                self.serve_frontend("index.html")
                return
            if path in ("/styles.css", "/script.js", "/assets/barangay-hall-background.png"):
                self.serve_frontend(path.lstrip("/"))
                return
            self.send_error_json(HTTPStatus.NOT_FOUND, "Page not found.")
        except RequestError as error:
            self.send_error_json(error.status, str(error))
        except MySQLError:
            self.send_error_json(HTTPStatus.INTERNAL_SERVER_ERROR, "The database request failed.")

    def serve_frontend(self, filename: str) -> None:
        file_path = FRONTEND / filename
        try:
            body = file_path.read_bytes()
        except OSError:
            self.send_error_json(HTTPStatus.NOT_FOUND, "Frontend file not found.")
            return
        content_types = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "text/javascript; charset=utf-8",
            ".png": "image/png",
        }
        content_type = content_types.get(Path(filename).suffix)
        if content_type is None:
            self.send_error_json(HTTPStatus.NOT_FOUND, "Frontend file not found.")
            return
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", CONTENT_SECURITY_POLICY)
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self) -> None:
        path = urlsplit(self.path).path
        try:
            if path == "/api/register":
                self.register()
            elif path == "/api/register/verify":
                self.verify_registration()
            elif path == "/api/login":
                self.login()
            elif path == "/api/login/verify":
                self.verify_login()
            elif path == "/api/forgot/start":
                self.forgot_start()
            elif path == "/api/forgot/verify":
                self.forgot_verify()
            elif path == "/api/forgot/questions":
                self.forgot_questions()
            elif path == "/api/forgot/complete":
                self.forgot_complete()
            elif path == "/api/logout":
                self.logout()
            elif path == "/api/session/refresh":
                self.refresh_session()
            elif path == "/api/residents":
                self.create_resident()
            else:
                self.send_error_json(HTTPStatus.NOT_FOUND, "Page not found.")
        except RequestError as error:
            self.send_error_json(error.status, str(error))
        except MySQLIntegrityError:
            self.send_error_json(HTTPStatus.CONFLICT, "That account or record already exists.")
        except MySQLError:
            self.send_error_json(HTTPStatus.INTERNAL_SERVER_ERROR, "The database request failed.")

    def do_PUT(self) -> None:
        try:
            resident_id = self.resident_id_from_path()
            payload = self.read_json()
            values = validate_resident(payload)
            self.require_user()
            with connect_db() as connection:
                cursor = connection.execute(
                    """
                    UPDATE residents SET
                        full_name = ?, birth_date = ?, gender = ?, civil_status = ?,
                        occupation = ?, resident_email = ?, phone = ?, address = ?,
                        emergency_name = ?, emergency_relationship = ?, emergency_phone = ?,
                        emergency_email = ?, emergency_address = ?, notes = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (*values, datetime.now(timezone.utc).isoformat(), resident_id),
                )
            if cursor.rowcount == 0:
                raise RequestError(HTTPStatus.NOT_FOUND, "Resident record not found.")
            self.send_json(HTTPStatus.OK, {"ok": True})
        except RequestError as error:
            self.send_error_json(error.status, str(error))
        except MySQLError:
            self.send_error_json(HTTPStatus.INTERNAL_SERVER_ERROR, "The database request failed.")

    def do_DELETE(self) -> None:
        try:
            resident_id = self.resident_id_from_path()
            self.require_user()
            with connect_db() as connection:
                cursor = connection.execute("DELETE FROM residents WHERE id = ?", (resident_id,))
            if cursor.rowcount == 0:
                raise RequestError(HTTPStatus.NOT_FOUND, "Resident record not found.")
            self.send_json(HTTPStatus.OK, {"ok": True})
        except RequestError as error:
            self.send_error_json(error.status, str(error))
        except MySQLError:
            self.send_error_json(HTTPStatus.INTERNAL_SERVER_ERROR, "The database request failed.")

    def register(self) -> None:
        payload = self.read_json()
        verify_recaptcha(payload.get("recaptcha_token"), self.client_address[0])
        account = validate_registration(payload)
        email = account["email"]
        send_otp(
            self,
            email,
            "register",
            json.dumps(account, ensure_ascii=False),
        )
        self.send_json(HTTPStatus.OK, {"otp_required": True, "expires_minutes": OTP_MINUTES})

    def verify_registration(self) -> None:
        payload = self.read_json()
        email = validate_email(payload.get("email"))
        account = verify_otp(email, "register", payload.get("otp"))
        if not isinstance(account, dict):
            raise RequestError(HTTPStatus.BAD_REQUEST, "The OTP is invalid or expired.")
        # Salt each password hash and use PBKDF2 to make offline guessing more expensive.
        salt = secrets.token_bytes(16)
        password_hash = hashlib.pbkdf2_hmac(
            "sha256", account["password"].encode("utf-8"), salt, PASSWORD_ITERATIONS
        ).hex()
        with connect_db() as connection:
            connection.execute(
                """
                INSERT INTO users (
                    email, username, first_name, middle_name, last_name, name_extension,
                    birth_date, purok_street, barangay, city_municipality, province,
                    country, zip_code, privacy_consent_at,
                    password_hash, password_salt, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    email,
                    account["username"],
                    account["first_name"],
                    account["middle_name"],
                    account["last_name"],
                    account["name_extension"],
                    account["birth_date"],
                    account["purok_street"],
                    account["barangay"],
                    account["city_municipality"],
                    account["province"],
                    account["country"],
                    account["zip_code"],
                    account["privacy_consent_at"],
                    password_hash,
                    salt,
                    datetime.now(timezone.utc).isoformat(),
                ),
            )
            user_id = connection.execute(
                "SELECT id FROM users WHERE email = ?", (email,)
            ).fetchone()["id"]
            connection.executemany(
                "INSERT INTO auth_questions (user_id, question_key, answer_hash) VALUES (?, ?, ?)",
                [
                    (
                        user_id,
                        item["key"],
                        hashlib.sha256(item["answer"].strip().lower().encode("utf-8")).hexdigest(),
                    )
                    for item in account["questions"]
                ],
            )
        self.send_json(HTTPStatus.CREATED, {"ok": True})

    def login(self) -> None:
        payload = self.read_json()
        ip_address = self.client_address[0]
        verify_recaptcha(payload.get("recaptcha_token"), ip_address)
        identifier, password = validate_login_credentials(payload)
        with connect_db() as connection:
            user = connection.execute(
                """
                SELECT id, email, username, first_name, last_name, password_hash, password_salt
                FROM users WHERE email = ? OR username = ?
                """,
                (identifier, identifier),
            ).fetchone()
        # Use the account email as its stable lockout key for both email and username sign-ins.
        lockout_identifier = user["email"] if user is not None else identifier
        lockout = check_login_lockout(lockout_identifier, ip_address)
        if lockout:
            raise RequestError(HTTPStatus.TOO_MANY_REQUESTS, lockout)
        if user is None:
            record_failed_login_attempt(identifier, ip_address)
            raise RequestError(HTTPStatus.UNAUTHORIZED, "Username/email or password is incorrect.")
        candidate = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), user["password_salt"], PASSWORD_ITERATIONS
        ).hex()
        # Constant-time comparison avoids revealing how much of a hash matched.
        if not hmac.compare_digest(candidate, user["password_hash"]):
            record_failed_login_attempt(user["email"], ip_address, user["email"])
            raise RequestError(HTTPStatus.UNAUTHORIZED, "Username/email or password is incorrect.")
        send_otp(
            self,
            user["email"],
            "login",
            json.dumps({"user_id": user["id"], "identifier": identifier}),
        )
        self.send_json(HTTPStatus.OK, {
            "otp_required": True,
            "email": user["email"],
            "expires_minutes": OTP_MINUTES,
        })

    def verify_login(self) -> None:
        payload = self.read_json()
        email = validate_email(payload.get("email"))
        ip_address = self.client_address[0]
        lockout = check_login_lockout(email, ip_address)
        if lockout:
            raise RequestError(HTTPStatus.TOO_MANY_REQUESTS, lockout)
        try:
            challenge = verify_otp(email, "login", payload.get("otp"))
        except RequestError as error:
            try:
                record_failed_login_attempt(email, ip_address, email)
            except RequestError as lockout_error:
                raise lockout_error from error
            raise
        if (
            not isinstance(challenge, dict)
            or not isinstance(challenge.get("user_id"), int)
            or not isinstance(challenge.get("identifier"), str)
        ):
            raise RequestError(HTTPStatus.BAD_REQUEST, "The OTP is invalid or expired.")

        with connect_db() as connection:
            user = connection.execute(
                """
                SELECT id, email, username, first_name, middle_name, last_name,
                    name_extension, birth_date, purok_street, barangay,
                    city_municipality, province, country, zip_code
                FROM users WHERE id = ?
                """,
                (challenge["user_id"],),
            ).fetchone()
        if user is None:
            raise RequestError(HTTPStatus.UNAUTHORIZED, "The account details are incorrect.")

        record_login_attempt(email, ip_address, True)
        if challenge["identifier"] != email:
            record_login_attempt(challenge["identifier"], ip_address, True)
        self.create_session(user)
        self.send_user_response(user)

    def forgot_start(self) -> None:
        payload = self.read_json()
        email = validate_email(payload.get("email"))
        with connect_db() as connection:
            user = connection.execute(
                "SELECT id FROM users WHERE email = ?",
                (email,),
            ).fetchone()
            if user is None:
                raise RequestError(HTTPStatus.UNAUTHORIZED, "The account details are incorrect.")
        send_otp(self, email, "reset")
        self.send_json(HTTPStatus.OK, {
            "otp_required": True,
            "email": email,
            "expires_minutes": OTP_MINUTES,
        })

    def forgot_verify(self) -> None:
        payload = self.read_json()
        email = validate_email(payload.get("email"))
        verify_otp(email, "reset", payload.get("otp"))
        with connect_db() as connection:
            user = connection.execute(
                "SELECT id FROM users WHERE email = ?",
                (email,),
            ).fetchone()
            if user is None:
                raise RequestError(HTTPStatus.UNAUTHORIZED, "The account details are incorrect.")
            rows = connection.execute(
                "SELECT question_key FROM auth_questions WHERE user_id = ? ORDER BY question_key",
                (user["id"],),
            ).fetchall()
        if len(rows) != 3:
            raise RequestError(HTTPStatus.UNAUTHORIZED, "The account details are incorrect.")
        reset_token = secrets.token_urlsafe(32)
        expires_at = (datetime.now(timezone.utc) + timedelta(minutes=OTP_MINUTES)).isoformat()
        with DB_LOCK, connect_db() as connection:
            connection.execute(
                """
                INSERT INTO pending_otps (email, purpose, code_hash, expires_at, payload)
                VALUES (?, 'reset_questions', ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                    purpose = VALUES(purpose),
                    code_hash = VALUES(code_hash),
                    expires_at = VALUES(expires_at),
                    payload = VALUES(payload)
                """,
                (
                    email,
                    hashlib.sha256(reset_token.encode("ascii")).hexdigest(),
                    expires_at,
                    json.dumps({"user_id": user["id"], "attempts": 0}),
                ),
            )
        self.send_json(HTTPStatus.OK, {
            "reset_token": reset_token,
            "questions": [row["question_key"] for row in rows],
        })

    def forgot_questions(self) -> None:
        payload = self.read_json()
        email = validate_email(payload.get("email"))
        answers = payload.get("answers")
        if not isinstance(answers, dict):
            raise RequestError(HTTPStatus.BAD_REQUEST, "Answer all three authentication questions.")
        token_hash = password_reset_token_hash(payload.get("reset_token"))
        now = datetime.now(timezone.utc).isoformat()
        next_reset_token = secrets.token_urlsafe(32)
        next_expires_at = (datetime.now(timezone.utc) + timedelta(minutes=OTP_MINUTES)).isoformat()
        error_message = None

        with DB_LOCK, connect_db() as connection:
            reset = load_password_reset_challenge(
                connection, email, "reset_questions", token_hash
            )
            questions = connection.execute(
                "SELECT question_key, answer_hash FROM auth_questions WHERE user_id = ?",
                (reset["user_id"],),
            ).fetchall()
            answers_match = len(questions) == 3
            for question in questions:
                supplied = answers.get(question["question_key"])
                # Normalize recovery answers the same way as at registration before comparing digests.
                digest = hashlib.sha256(str(supplied or "").strip().lower().encode("utf-8")).hexdigest()
                answers_match = hmac.compare_digest(digest, question["answer_hash"]) and answers_match

            if not answers_match:
                attempts = reset.get("attempts", 0) + 1
                if attempts >= RESET_QUESTION_ATTEMPT_LIMIT:
                    connection.execute(
                        "DELETE FROM pending_otps WHERE email = ? AND purpose = 'reset_questions'",
                        (email,),
                    )
                    error_message = "Too many incorrect answers. Start password recovery again."
                else:
                    connection.execute(
                        "UPDATE pending_otps SET payload = ? WHERE email = ? AND purpose = 'reset_questions'",
                        (json.dumps({"user_id": reset["user_id"], "attempts": attempts}), email),
                    )
                    error_message = "The account details are incorrect."
            else:
                connection.execute(
                    """
                    UPDATE pending_otps
                    SET purpose = 'reset_password', code_hash = ?, expires_at = ?, payload = ?
                    WHERE email = ? AND purpose = 'reset_questions'
                    """,
                    (
                        hashlib.sha256(next_reset_token.encode("ascii")).hexdigest(),
                        next_expires_at,
                        json.dumps({"user_id": reset["user_id"]}),
                        email,
                    ),
                )

        if error_message:
            raise RequestError(HTTPStatus.UNAUTHORIZED, error_message)
        self.send_json(HTTPStatus.OK, {"reset_token": next_reset_token})

    def forgot_complete(self) -> None:
        payload = self.read_json()
        email = validate_email(payload.get("email"))
        password = validate_new_password(payload.get("password"))
        confirm_password = payload.get("confirm_password")
        if password != confirm_password:
            raise RequestError(HTTPStatus.BAD_REQUEST, "The passwords do not match.")
        token_hash = password_reset_token_hash(payload.get("reset_token"))

        with DB_LOCK, connect_db() as connection:
            reset = load_password_reset_challenge(
                connection, email, "reset_password", token_hash
            )
            user = connection.execute(
                "SELECT id FROM users WHERE id = ? AND email = ?",
                (reset["user_id"], email),
            ).fetchone()
            if user is None:
                raise RequestError(HTTPStatus.UNAUTHORIZED, "The password reset session is invalid or expired.")

        # A password can be changed only after both earlier recovery steps succeeded.
        salt = secrets.token_bytes(16)
        password_hash = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt, PASSWORD_ITERATIONS
        ).hex()
        with DB_LOCK, connect_db() as connection:
            reset = load_password_reset_challenge(
                connection, email, "reset_password", token_hash
            )
            connection.execute(
                "UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ? AND email = ?",
                (password_hash, salt, reset["user_id"], email),
            )
            connection.execute(
                "DELETE FROM pending_otps WHERE email = ? AND purpose = 'reset_password'",
                (email,),
            )
        send_password_changed_email(email)
        self.send_json(HTTPStatus.OK, {"ok": True})

    def create_session(self, user: dict) -> None:
        # Give the browser a random bearer token, but persist only its digest.
        token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
        expires_at = datetime.now(timezone.utc) + timedelta(seconds=IDLE_SESSION_SECONDS)
        with connect_db() as connection:
            connection.execute(
                "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                (token_hash, user["id"], expires_at.isoformat()),
            )
        self.session_to_set = token

    def send_user_response(self, user: dict) -> None:
        body = json.dumps({
            "email": user["email"],
            "username": user["username"],
            "first_name": user["first_name"],
            "middle_name": user["middle_name"],
            "last_name": user["last_name"],
            "name_extension": user["name_extension"],
            "birth_date": user["birth_date"],
            "age": calculate_age(user["birth_date"]),
            "purok_street": user["purok_street"],
            "barangay": user["barangay"],
            "city_municipality": user["city_municipality"],
            "province": user["province"],
            "country": user["country"],
            "zip_code": user["zip_code"],
            "idle_timeout_seconds": IDLE_SESSION_SECONDS,
        }).encode("utf-8")
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        # Keep login responses under the same browser resource and framing restrictions.
        self.send_header("Content-Security-Policy", CONTENT_SECURITY_POLICY)
        self.set_session_cookie(self.session_to_set, IDLE_SESSION_SECONDS)
        self.end_headers()
        self.wfile.write(body)

    def logout(self) -> None:
        token = self.get_session_token()
        if token:
            # Revoking the server-side token invalidates it even if a copy remains in a browser.
            token_hash = hashlib.sha256(token.encode("ascii", errors="ignore")).hexdigest()
            with connect_db() as connection:
                connection.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", "11")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Set-Cookie", f"{SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0")
        self.end_headers()
        self.wfile.write(b'{"ok":true}')

    def refresh_session(self) -> None:
        self.read_json()
        # Refresh only a currently valid session; the renewed cookie matches its server expiry.
        self.require_user()
        token = self.get_session_token()
        if not token:
            raise RequestError(HTTPStatus.UNAUTHORIZED, "Please sign in to continue.")
        self.send_json(HTTPStatus.OK, {"ok": True}, session_token=token)

    def create_resident(self) -> None:
        payload = self.read_json()
        values = validate_resident(payload)
        self.require_user()
        now = datetime.now(timezone.utc).isoformat()
        with connect_db() as connection:
            cursor = connection.execute(
                """
                INSERT INTO residents (
                    full_name, birth_date, gender, civil_status, occupation, resident_email,
                    phone, address, emergency_name, emergency_relationship, emergency_phone,
                    emergency_email, emergency_address, notes, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (*values, now, now),
            )
            resident_id = cursor.lastrowid
        self.send_json(HTTPStatus.CREATED, {"id": resident_id})

    def resident_id_from_path(self) -> int:
        match = re.fullmatch(r"/api/residents/(\d+)", unquote(urlsplit(self.path).path))
        if not match:
            raise RequestError(HTTPStatus.NOT_FOUND, "Resident record not found.")
        return int(match.group(1))


def validate_email(value: object) -> str:
    if not isinstance(value, str):
        raise RequestError(HTTPStatus.BAD_REQUEST, "Enter a valid email address.")
    email = value.strip().lower()
    if len(email) > 254 or not EMAIL_PATTERN.fullmatch(email):
        raise RequestError(HTTPStatus.BAD_REQUEST, "Enter a valid email address.")
    return email


def calculate_age(birth_date: str) -> int | None:
    if not birth_date:
        return None
    try:
        born = date.fromisoformat(birth_date)
    except ValueError:
        return None
    today = date.today()
    return today.year - born.year - ((today.month, today.day) < (born.month, born.day))


def validate_new_password(value: object) -> str:
    if not isinstance(value, str) or len(value) < PASSWORD_MIN_LENGTH or len(value) > PASSWORD_MAX_LENGTH:
        raise RequestError(HTTPStatus.BAD_REQUEST, "Password must be 8 to 128 characters.")
    if not value[0].isalpha() or not value[0].isupper():
        raise RequestError(HTTPStatus.BAD_REQUEST, "Password must start with a capital letter.")
    if not any(character.isnumeric() for character in value):
        raise RequestError(HTTPStatus.BAD_REQUEST, "Password must include at least one number.")
    if not any(not character.isalnum() and not character.isspace() for character in value):
        raise RequestError(HTTPStatus.BAD_REQUEST, "Password must include at least one special character.")
    return value


def validate_registration(payload: dict) -> dict:
    # Repeat account validation on the server; browser-side checks are not a security boundary.
    email = validate_email(payload.get("email"))
    username = payload.get("username")
    first_name = payload.get("first_name")
    middle_name = payload.get("middle_name", "")
    last_name = payload.get("last_name")
    name_extension = payload.get("name_extension", "")
    birth_date = payload.get("birth_date")
    password = validate_new_password(payload.get("password"))
    confirm_password = payload.get("confirm_password")
    questions = payload.get("questions")
    privacy_consent = payload.get("privacy_consent")

    if not isinstance(username, str):
        raise RequestError(HTTPStatus.BAD_REQUEST, "Enter a username.")
    username = username.strip()
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", username):
        raise RequestError(HTTPStatus.BAD_REQUEST, "Username may contain letters, numbers, dots, underscores, and hyphens.")
    if len(username) < USERNAME_MIN_LENGTH or len(username) > USERNAME_MAX_LENGTH:
        raise RequestError(HTTPStatus.BAD_REQUEST, "Username must be 6 to 20 characters.")
    normalized_names = {}
    for label, field_name, value, required in (
        ("First name", "first_name", first_name, True),
        ("Middle name", "middle_name", middle_name, False),
        ("Family name", "last_name", last_name, True),
    ):
        if not isinstance(value, str):
            if not required and value is None:
                value = ""
            else:
                raise RequestError(HTTPStatus.BAD_REQUEST, f"Enter a valid {label.lower()}.")
        if required and not value.strip():
            raise RequestError(HTTPStatus.BAD_REQUEST, f"{label} is required.")
        normalized_name = value.strip()
        if not normalized_name and not required:
            normalized_names[field_name] = ""
            continue
        if any(character.isnumeric() for character in normalized_name):
            raise RequestError(HTTPStatus.BAD_REQUEST, f"{label} cannot contain numbers.")
        if not any(character.isalpha() for character in normalized_name):
            raise RequestError(HTTPStatus.BAD_REQUEST, f"{label} must include at least one letter.")
        name_characters = list(normalized_name)
        for index, character in enumerate(name_characters):
            if character.isalpha():
                name_characters[index] = character.upper()
                break
        normalized_name = "".join(name_characters)
        if len(normalized_name) > NAME_MAX_LENGTH:
            raise RequestError(HTTPStatus.BAD_REQUEST, f"{label} must be 50 characters or fewer.")
        normalized_names[field_name] = normalized_name
    if not isinstance(name_extension, str):
        raise RequestError(HTTPStatus.BAD_REQUEST, "Enter a valid name extension.")
    name_extension = name_extension.strip()
    if len(name_extension) > 20:
        raise RequestError(HTTPStatus.BAD_REQUEST, "Name extension must be 20 characters or fewer.")
    if not isinstance(birth_date, str) or not birth_date.strip():
        raise RequestError(HTTPStatus.BAD_REQUEST, "Birthdate is required.")
    birth_date = birth_date.strip()
    try:
        parsed_birth_date = date.fromisoformat(birth_date)
    except ValueError as exc:
        raise RequestError(HTTPStatus.BAD_REQUEST, "Enter a valid birthdate.") from exc
    if parsed_birth_date.isoformat() != birth_date or parsed_birth_date > date.today():
        raise RequestError(HTTPStatus.BAD_REQUEST, "Enter a valid birthdate that is not in the future.")

    address_fields = {
        "purok_street": "Purok / Street",
        "barangay": "Barangay",
        "city_municipality": "Municipality / City",
        "province": "Province",
        "country": "Country",
        "zip_code": "ZIP Code",
    }
    normalized_address = {}
    for field_name, label in address_fields.items():
        value = payload.get(field_name)
        if not isinstance(value, str) or not value.strip():
            raise RequestError(HTTPStatus.BAD_REQUEST, f"{label} is required.")
        value = value.strip()
        if field_name == "purok_street":
            if not 3 <= len(value) <= 50:
                raise RequestError(HTTPStatus.BAD_REQUEST, "Purok / Street must be 3 to 50 characters.")
            if any(character not in "0123456789 " and not character.isalpha() for character in value) or "  " in value:
                raise RequestError(
                    HTTPStatus.BAD_REQUEST,
                    "Purok / Street may contain letters, digits, and single spaces only.",
                )
            normalized_address[field_name] = value
        elif field_name == "zip_code":
            if not re.fullmatch(r"[0-9]{4}", value):
                raise RequestError(HTTPStatus.BAD_REQUEST, "ZIP Code must be exactly 4 digits.")
            normalized_address[field_name] = value
        else:
            if not 2 <= len(value) <= 50:
                raise RequestError(HTTPStatus.BAD_REQUEST, f"{label} must be 2 to 50 characters.")
            if any(not character.isalpha() and character != " " for character in value):
                raise RequestError(HTTPStatus.BAD_REQUEST, f"{label} may contain letters and spaces only.")
            normalized_address[field_name] = " ".join(value.split()).title()
    if privacy_consent is not True:
        raise RequestError(HTTPStatus.BAD_REQUEST, "Consent to the privacy notice is required to register.")
    if password != confirm_password:
        raise RequestError(HTTPStatus.BAD_REQUEST, "The passwords do not match.")
    if not isinstance(questions, list) or len(questions) != 3:
        raise RequestError(HTTPStatus.BAD_REQUEST, "Choose exactly three different authentication questions.")

    normalized_questions = []
    keys = set()
    for item in questions:
        if not isinstance(item, dict):
            raise RequestError(HTTPStatus.BAD_REQUEST, "Choose exactly three different authentication questions.")
        key = item.get("key")
        answer = item.get("answer")
        if not isinstance(key, str) or not isinstance(answer, str) or not answer.strip():
            raise RequestError(HTTPStatus.BAD_REQUEST, "Answer all three authentication questions.")
        if key in keys:
            raise RequestError(HTTPStatus.BAD_REQUEST, "Choose three different authentication questions.")
        keys.add(key)
        normalized_questions.append({"key": key, "answer": answer.strip()})

    with connect_db() as connection:
        if connection.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
            raise RequestError(HTTPStatus.CONFLICT, "An account already exists for this email.")
        if connection.execute("SELECT 1 FROM users WHERE username = ?", (username,)).fetchone():
            raise RequestError(HTTPStatus.CONFLICT, "That username is already taken.")

    return {
        "email": email,
        "username": username,
        "first_name": normalized_names["first_name"],
        "middle_name": normalized_names["middle_name"],
        "last_name": normalized_names["last_name"],
        "name_extension": name_extension,
        "birth_date": birth_date,
        "privacy_consent_at": datetime.now(timezone.utc).isoformat(),
        **normalized_address,
        "privacy_consent": True,
        "password": password,
        "questions": normalized_questions,
    }


def password_reset_token_hash(value: object) -> str:
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", value):
        raise RequestError(HTTPStatus.BAD_REQUEST, "The password reset session is invalid or expired.")
    return hashlib.sha256(value.encode("ascii")).hexdigest()


def load_password_reset_challenge(
    connection: DatabaseConnection,
    email: str,
    purpose: str,
    token_hash: str,
) -> dict:
    row = connection.execute(
        "SELECT code_hash, expires_at, payload FROM pending_otps WHERE email = ? AND purpose = ?",
        (email, purpose),
    ).fetchone()
    now = datetime.now(timezone.utc).isoformat()
    if (
        row is None
        or row["expires_at"] <= now
        or not hmac.compare_digest(token_hash, row["code_hash"])
    ):
        raise RequestError(HTTPStatus.BAD_REQUEST, "The password reset session is invalid or expired.")
    try:
        challenge = json.loads(row["payload"])
    except json.JSONDecodeError as exc:
        raise RequestError(HTTPStatus.BAD_REQUEST, "The password reset session is invalid or expired.") from exc
    if (
        not isinstance(challenge, dict)
        or not isinstance(challenge.get("user_id"), int)
        or (
            purpose == "reset_questions"
            and (
                not isinstance(challenge.get("attempts"), int)
                or challenge["attempts"] < 0
            )
        )
    ):
        raise RequestError(HTTPStatus.BAD_REQUEST, "The password reset session is invalid or expired.")
    return challenge


def deliver_email_message(message: EmailMessage, email_type: str) -> None:
    smtp_host = os.environ.get("SMTP_HOST", "smtp.gmail.com")
    smtp_port = int(os.environ.get("SMTP_PORT", "465"))
    smtp_user = os.environ.get("SMTP_USER")
    smtp_password = os.environ.get("SMTP_APP_PASSWORD")
    if smtp_password:
        smtp_password = "".join(smtp_password.split())
    if not smtp_user or not smtp_password:
        raise RequestError(
            HTTPStatus.SERVICE_UNAVAILABLE,
            f"{email_type} email is not configured. Set SMTP_USER and SMTP_APP_PASSWORD on the server.",
        )
    message["From"] = formataddr(("Barangay Records", smtp_user))
    try:
        context = ssl.create_default_context()
        with smtplib.SMTP_SSL(smtp_host, smtp_port, context=context, timeout=10) as server:
            server.login(smtp_user, smtp_password)
            server.send_message(message)
    except (smtplib.SMTPException, TimeoutError, OSError) as exc:
        description = "OTP" if email_type == "OTP" else email_type.lower()
        raise RequestError(
            HTTPStatus.BAD_GATEWAY,
            f"Could not send the {description} email. Please try again.",
        ) from exc


def send_lockout_alert_email(email: str, lockout_seconds: int) -> None:
    alert_copy = {
        15: (
            3,
            "We placed a 15-second sign-in pause after three unsuccessful attempts.",
            "If you did not make these attempts, reset your password using Forgot Password.",
        ),
        30: (
            6,
            "We placed a 30-second sign-in pause after six unsuccessful attempts.",
            "If you did not make these attempts, reset your password using Forgot Password.",
        ),
        60: (
            9,
            "We placed a 60-second sign-in pause after repeated unsuccessful attempts.",
            "Please change your password as soon as possible. If these attempts were not yours, reset it using Forgot Password.",
        ),
    }
    attempt_count, explanation, recommendation = alert_copy[lockout_seconds]
    message = EmailMessage()
    message["To"] = email
    message["Subject"] = f"Account protection: {lockout_seconds}-second sign-in pause"
    message.set_content(
        "We protect your account.\n\n"
        f"We recorded {attempt_count} unsuccessful sign-in attempts. {explanation}\n\n"
        f"{recommendation}\n\n"
        "If you recognize these attempts, wait for the pause to end before trying again."
    )
    message.add_alternative(
        f"""\
<!doctype html>
<html lang="en">
  <body style="margin:0;padding:28px 12px;background:#f2f6fb;color:#1c2630;font-family:Arial,sans-serif;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2eaf3;border-radius:14px;overflow:hidden;">
      <tr>
        <td style="padding:24px 30px;background:#20405f;">
          <table role="presentation" cellpadding="0" cellspacing="0">
            <tr>
              <td width="42" height="42" align="center" valign="middle" style="border-radius:12px;background:#365f88;color:#ffffff;font-size:22px;font-weight:bold;">🏛</td>
              <td style="padding-left:12px;color:#ffffff;font-size:16px;font-weight:bold;">Barangay Records</td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:32px 30px;">
          <p style="margin:0 0 8px;color:#284e74;font-size:11px;font-weight:bold;letter-spacing:1.5px;">ACCOUNT PROTECTION</p>
          <h1 style="margin:0 0 14px;color:#1c2630;font-size:24px;line-height:1.3;">We protect your account</h1>
          <p style="margin:0 0 20px;color:#525a62;font-size:15px;line-height:1.6;">{explanation}</p>
          <div style="padding:16px;border:1px solid #f0d2cf;border-radius:10px;background:#fff7f6;color:#a63e3e;font-size:14px;font-weight:bold;text-align:center;">
            {attempt_count} unsuccessful sign-in attempts · {lockout_seconds}-second pause
          </div>
          <p style="margin:20px 0 0;color:#525a62;font-size:13px;line-height:1.6;">{recommendation}</p>
          <p style="margin:12px 0 0;color:#747c84;font-size:12px;line-height:1.6;">If you recognize these attempts, wait for the pause to end before trying again.</p>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 30px;border-top:1px solid #e2eaf3;color:#747c84;font-size:11px;">Barangay Records · Resident Registry</td>
      </tr>
    </table>
  </body>
</html>
""",
        subtype="html",
    )
    deliver_email_message(message, "Security notification")


def send_lockout_alert(email: str, lockout_seconds: int) -> None:
    try:
        send_lockout_alert_email(email, lockout_seconds)
    except (RequestError, ValueError) as error:
        print(f"Account security notification email failed: {error}")


def send_password_changed_email(email: str) -> None:
    message = EmailMessage()
    message["To"] = email
    message["Subject"] = "Your password was changed - Barangay Records"
    message.set_content(
        "Your Barangay Records password was changed successfully.\n\n"
        "If you did not make this change, contact your barangay records administrator as soon as possible."
    )
    message.add_alternative(
        """\
<!doctype html>
<html lang="en">
  <body style="margin:0;padding:28px 12px;background:#f2f6fb;color:#1c2630;font-family:Arial,sans-serif;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2eaf3;border-radius:14px;overflow:hidden;">
      <tr>
        <td style="padding:24px 30px;background:#20405f;">
          <table role="presentation" cellpadding="0" cellspacing="0">
            <tr>
              <td width="42" height="42" align="center" valign="middle" style="border-radius:12px;background:#365f88;color:#ffffff;font-size:22px;font-weight:bold;">🏛</td>
              <td style="padding-left:12px;color:#ffffff;font-size:16px;font-weight:bold;">Barangay Records</td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:32px 30px;">
          <p style="margin:0 0 8px;color:#284e74;font-size:11px;font-weight:bold;letter-spacing:1.5px;">ACCOUNT SECURITY</p>
          <h1 style="margin:0 0 14px;color:#1c2630;font-size:24px;line-height:1.3;">Your password was changed</h1>
          <p style="margin:0 0 22px;color:#525a62;font-size:15px;line-height:1.6;">Your Barangay Records password was changed successfully.</p>
          <div style="padding:16px;border:1px solid #f0d2cf;border-radius:10px;background:#fff7f6;color:#a63e3e;font-size:13px;line-height:1.6;">
            <strong>Wasn't you?</strong> Contact your barangay records administrator as soon as possible to help secure your account.
          </div>
          <p style="margin:20px 0 0;color:#747c84;font-size:12px;line-height:1.6;">For your security, this email does not contain your password.</p>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 30px;border-top:1px solid #e2eaf3;color:#747c84;font-size:11px;">Barangay Records · Resident Registry</td>
      </tr>
    </table>
  </body>
</html>
""",
        subtype="html",
    )
    try:
        deliver_email_message(message, "Security notification")
    except (RequestError, ValueError) as error:
        print(f"Password change notification email failed: {error}")


def send_otp(handler: BarangayHandler, email: str, purpose: str, payload: str = "{}") -> None:
    # Persist a digest rather than the OTP itself; send the raw code only through email.
    code = f"{secrets.randbelow(1_000_000):06d}"
    code_hash = hashlib.sha256(code.encode("ascii")).hexdigest()
    expires_at = (datetime.now(timezone.utc) + timedelta(minutes=OTP_MINUTES)).isoformat()
    with DB_LOCK, connect_db() as connection:
        connection.execute(
            """
            INSERT INTO pending_otps (email, purpose, code_hash, expires_at, payload)
            VALUES (?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                purpose = VALUES(purpose),
                code_hash = VALUES(code_hash),
                expires_at = VALUES(expires_at),
                payload = VALUES(payload)
            """,
            (email, purpose, code_hash, expires_at, payload),
        )

    email_copy = {
        "register": (
            "Verify your email - Barangay Records",
            "Welcome to Barangay Records",
            "Use this code to verify your email and complete account registration.",
        ),
        "login": (
            "Your login OTP - Barangay Records",
            "Complete your sign-in",
            "Here's your login OTP. Enter it to finish signing in to Barangay Records.",
        ),
        "reset": (
            "Password reset code - Barangay Records",
            "Reset your password",
            "Use this code to continue resetting your Barangay Records password.",
        ),
    }
    subject, heading, instructions = email_copy[purpose]
    message = EmailMessage()
    message["To"] = email
    message["Subject"] = subject
    message.set_content(
        f"{instructions}\n\n"
        f"Your one-time code is {code}. It expires in {OTP_MINUTES} minutes.\n\n"
        "Never share this code. If you did not request it, you can ignore this email."
    )
    message.add_alternative(
        f"""\
<!doctype html>
<html lang="en">
  <body style="margin:0;padding:28px 12px;background:#f2f6fb;color:#1c2630;font-family:Arial,sans-serif;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2eaf3;border-radius:14px;overflow:hidden;">
      <tr>
        <td style="padding:24px 30px;background:#20405f;">
          <table role="presentation" cellpadding="0" cellspacing="0">
            <tr>
              <td width="42" height="42" align="center" valign="middle" style="border-radius:12px;background:#365f88;color:#ffffff;font-size:22px;font-weight:bold;">🏛</td>
              <td style="padding-left:12px;color:#ffffff;font-size:16px;font-weight:bold;">Barangay Records</td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:32px 30px;">
          <p style="margin:0 0 8px;color:#284e74;font-size:11px;font-weight:bold;letter-spacing:1.5px;">ACCOUNT SECURITY</p>
          <h1 style="margin:0 0 14px;color:#1c2630;font-size:24px;line-height:1.3;">{heading}</h1>
          <p style="margin:0 0 24px;color:#525a62;font-size:15px;line-height:1.6;">{instructions}</p>
          <div style="padding:20px 12px;border:1px solid #e2eaf3;border-radius:10px;background:#f2f6fb;text-align:center;">
            <p style="margin:0 0 8px;color:#747c84;font-size:11px;font-weight:bold;letter-spacing:1.2px;">YOUR ONE-TIME CODE</p>
            <p style="margin:0;color:#20405f;font-size:32px;font-weight:bold;letter-spacing:8px;">{code}</p>
          </div>
          <p style="margin:20px 0 0;color:#525a62;font-size:13px;line-height:1.6;">This code expires in <strong>{OTP_MINUTES} minutes</strong>. Never share it with anyone.</p>
          <p style="margin:12px 0 0;color:#747c84;font-size:12px;line-height:1.6;">If you did not request this code, you can safely ignore this email.</p>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 30px;border-top:1px solid #e2eaf3;color:#747c84;font-size:11px;">Barangay Records · Resident Registry</td>
      </tr>
    </table>
  </body>
</html>
""",
        subtype="html",
    )
    deliver_email_message(message, "OTP")


def verify_otp(email: str, purpose: str, code: object) -> dict | None:
    # Check format, purpose, expiry, and digest; a successful verification consumes the OTP.
    if not isinstance(code, str) or not re.fullmatch(r"\d{6}", code):
        raise RequestError(HTTPStatus.BAD_REQUEST, "Enter the 6-digit OTP.")
    code_hash = hashlib.sha256(code.encode("ascii")).hexdigest()
    now = datetime.now(timezone.utc).isoformat()
    with DB_LOCK, connect_db() as connection:
        row = connection.execute(
            "SELECT code_hash, expires_at, payload FROM pending_otps WHERE email = ? AND purpose = ?",
            (email, purpose),
        ).fetchone()
        # Compare digests in constant time and remove the code after successful use.
        if row is None or row["expires_at"] <= now or not hmac.compare_digest(code_hash, row["code_hash"]):
            raise RequestError(HTTPStatus.BAD_REQUEST, "The OTP is invalid or expired.")
        connection.execute("DELETE FROM pending_otps WHERE email = ?", (email,))
    try:
        return json.loads(row["payload"])
    except json.JSONDecodeError:
        return None


def lockout_duration_for_failures(failure_count: int) -> int:
    if failure_count < 3 or failure_count % 3 != 0:
        return 0
    if failure_count >= 9:
        return 60
    if failure_count >= 6:
        return 30
    return 15


def lockout_message(seconds: int) -> str:
    return f"Too many attempts. Try again in {seconds} seconds."


def record_login_attempt(email: str, ip_address: str, succeeded: bool) -> tuple[int, bool]:
    # Preserve failures for cooldown checks, but clear them after a successful login.
    with DB_LOCK, connect_db() as connection:
        connection.execute(
            "INSERT INTO login_attempts (email, ip_address, succeeded, attempted_at) VALUES (?, ?, ?, ?)",
            (email, ip_address, 1 if succeeded else 0, datetime.now(timezone.utc).isoformat()),
        )
        if succeeded:
            connection.execute(
                "DELETE FROM login_attempts WHERE email = ? AND succeeded = 0",
                (email,),
            )
            return 0, False

        recent = connection.execute(
            """
            SELECT attempted_at FROM login_attempts
            WHERE email = ? AND succeeded = 0
            ORDER BY attempted_at DESC
            """,
            (email,),
        ).fetchall()
        now = datetime.now(timezone.utc)
        failure_count = sum(
            datetime.fromisoformat(row["attempted_at"]) > now - timedelta(minutes=30)
            for row in recent
        )
        return (
            lockout_duration_for_failures(failure_count),
            failure_count in {3, 6, 9},
        )


def record_failed_login_attempt(
    email: str,
    ip_address: str,
    notification_email: str | None = None,
) -> None:
    lockout_seconds, send_notification = record_login_attempt(email, ip_address, False)
    if send_notification and notification_email:
        thread = threading.Thread(
            target=send_lockout_alert,
            args=(notification_email, lockout_seconds),
            name="account-lockout-email",
            daemon=True,
        )
        thread.start()
    if lockout_seconds:
        raise RequestError(HTTPStatus.TOO_MANY_REQUESTS, lockout_message(lockout_seconds))


def check_login_lockout(email: str, ip_address: str) -> str | None:
    # Apply escalating per-identifier cooldowns and a separate per-IP failure cap.
    now = datetime.now(timezone.utc)
    with DB_LOCK, connect_db() as connection:
        recent = connection.execute(
            """
            SELECT email, succeeded, attempted_at FROM login_attempts
            WHERE email = ? AND succeeded = 0
            ORDER BY attempted_at DESC
            """,
            (email,),
        ).fetchall()
        failures = [row for row in recent if datetime.fromisoformat(row["attempted_at"]) > now - timedelta(minutes=30)]
        # Trigger at each three-failure threshold; blocked requests do not count as failures.
        failure_count = len(failures)
        tier_seconds = lockout_duration_for_failures(failure_count)
        if tier_seconds:
            latest = datetime.fromisoformat(failures[0]["attempted_at"])
            remaining = (latest + timedelta(seconds=tier_seconds) - now).total_seconds()
            if remaining > 0:
                return lockout_message(int(remaining) + 1)

        ip_failures = connection.execute(
            "SELECT attempted_at FROM login_attempts WHERE ip_address = ? AND succeeded = 0",
            (ip_address,),
        ).fetchall()
        recent_ip = [
            row for row in ip_failures
            if datetime.fromisoformat(row["attempted_at"]) > now - timedelta(minutes=10)
        ]
        if len(recent_ip) >= 10:
            return "Too many sign-in failures from this network. Try again later."
    return None


def validate_credentials(payload: dict, registration: bool = True) -> tuple[str, str]:
    email = payload.get("email")
    password = payload.get("password")
    if not isinstance(email, str) or not isinstance(password, str):
        raise RequestError(HTTPStatus.BAD_REQUEST, "Enter your email and password.")
    email = email.strip().lower()
    if len(email) > 254 or not EMAIL_PATTERN.fullmatch(email):
        raise RequestError(HTTPStatus.BAD_REQUEST, "Enter a valid email address.")
    if registration and len(password) < PASSWORD_MIN_LENGTH:
        raise RequestError(HTTPStatus.BAD_REQUEST, "Password must be at least 8 characters.")
    if len(password) < PASSWORD_MIN_LENGTH or len(password) > PASSWORD_MAX_LENGTH:
        raise RequestError(HTTPStatus.BAD_REQUEST, "Email or password is incorrect.")
    return email, password


def validate_login_credentials(payload: dict) -> tuple[str, str]:
    identifier = payload.get("identifier", payload.get("email"))
    password = payload.get("password")
    if not isinstance(identifier, str) or not isinstance(password, str):
        raise RequestError(HTTPStatus.BAD_REQUEST, "Enter your username/email and password.")
    # Normalize only the identifier; passwords must be checked exactly as entered.
    identifier = identifier.strip().lower()
    is_email = len(identifier) <= 254 and EMAIL_PATTERN.fullmatch(identifier)
    is_username = USERNAME_MIN_LENGTH <= len(identifier) <= USERNAME_MAX_LENGTH and re.fullmatch(
        r"[a-z0-9_.-]+", identifier
    )
    if not is_email and not is_username:
        raise RequestError(HTTPStatus.BAD_REQUEST, "Enter a valid username or email address.")
    if len(password) < PASSWORD_MIN_LENGTH or len(password) > PASSWORD_MAX_LENGTH:
        raise RequestError(HTTPStatus.UNAUTHORIZED, "Username/email or password is incorrect.")
    return identifier, password


def validate_resident(payload: dict) -> tuple[str, ...]:
    # Enforce field types, lengths, and cross-field rules before any registry write.
    values = []
    emergency_contact_values = []
    emergency_contact_required_values = []
    for field, (max_length, required) in RESIDENT_FIELDS.items():
        value = payload.get(field, "")
        if not isinstance(value, str):
            raise RequestError(HTTPStatus.BAD_REQUEST, f"Invalid {field.replace('_', ' ')}.")
        value = value.strip()
        if required and not value:
            raise RequestError(HTTPStatus.BAD_REQUEST, f"{field.replace('_', ' ').capitalize()} is required.")
        if len(value) > max_length:
            raise RequestError(HTTPStatus.BAD_REQUEST, f"{field.replace('_', ' ').capitalize()} is too long.")
        if field == "birth_date" and value:
            try:
                parsed_date = date.fromisoformat(value)
            except ValueError as exc:
                raise RequestError(HTTPStatus.BAD_REQUEST, "Enter a valid date of birth.") from exc
            if parsed_date.isoformat() != value or parsed_date > date.today():
                raise RequestError(HTTPStatus.BAD_REQUEST, "Enter a valid date of birth.")
        if field in ("full_name", "emergency_name") and value:
            if any(character.isnumeric() for character in value) or not any(character.isalpha() for character in value):
                raise RequestError(HTTPStatus.BAD_REQUEST, "Names must contain letters and cannot include numbers.")
            characters = list(value)
            for index, character in enumerate(characters):
                if character.isalpha():
                    characters[index] = character.upper()
                    break
            value = "".join(characters)
        if field in ("phone", "emergency_phone") and value:
            if not re.fullmatch(r"[0-9]{7,15}", value):
                raise RequestError(HTTPStatus.BAD_REQUEST, "Phone numbers must contain 7 to 15 digits only.")
        if field in ("resident_email", "emergency_email") and value:
            if not EMAIL_PATTERN.fullmatch(value):
                label = "Resident email" if field == "resident_email" else "Emergency contact email"
                raise RequestError(HTTPStatus.BAD_REQUEST, f"Enter a valid {label.lower()}.")
        if field == "gender" and value and value not in {"Female", "Male", "Prefer not to say", "Other"}:
            raise RequestError(HTTPStatus.BAD_REQUEST, "Choose a valid gender option.")
        if field == "civil_status" and value and value not in {
            "Single", "Married", "Widowed", "Separated", "Divorced",
        }:
            raise RequestError(HTTPStatus.BAD_REQUEST, "Choose a valid civil status.")
        values.append(value)
        if field in (
            "emergency_name", "emergency_relationship", "emergency_phone",
            "emergency_email", "emergency_address",
        ):
            emergency_contact_values.append(value)
        if field in ("emergency_name", "emergency_relationship", "emergency_phone"):
            emergency_contact_required_values.append(value)
    if any(emergency_contact_values) and not all(emergency_contact_required_values):
        raise RequestError(
            HTTPStatus.BAD_REQUEST,
            "Add the emergency contact's name, relationship, and phone number.",
        )
    return tuple(values)


def main() -> None:
    initialize_db()
    server = ThreadingHTTPServer(("127.0.0.1", 8000), BarangayHandler)
    print("Barangay Resident Record System running at http://127.0.0.1:8000")
    print("Press Ctrl+C to stop the server.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping server.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()