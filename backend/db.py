"""SQLite database layer, schema, security helpers, and immutable audit logging."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = Path(os.environ.get("REACH_DB_PATH", str(DATA_DIR / "reach_module3.db")))

_DB_LOCK = threading.RLock()


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def get_connection() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=2**14,
        r=8,
        p=1,
        dklen=32,
    )
    return f"scrypt${salt.hex()}${derived.hex()}"


def verify_password(password: str, stored_hash: str | None) -> bool:
    if not stored_hash or not stored_hash.startswith("scrypt$"):
        return False
    parts = stored_hash.split("$")
    if len(parts) != 3:
        return False
    try:
        salt = bytes.fromhex(parts[1])
        expected = bytes.fromhex(parts[2])
    except ValueError:
        return False
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=2**14,
        r=8,
        p=1,
        dklen=32,
    )
    return hmac.compare_digest(derived, expected)


def compute_signature_hash(payload: dict[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()[:24].upper()


def generate_certificate_no(year: int) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    token = "".join(secrets.choice(alphabet) for _ in range(7))
    return f"ILDM-{year}-{token[:4]}-{token[4:]}"


def init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            pen TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            designation TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('super_admin','executive_director','director_academics','office_head','employee')),
            district TEXT NOT NULL,
            office TEXT NOT NULL,
            service_years REAL NOT NULL DEFAULT 0,
            email TEXT NOT NULL,
            office_head_pen TEXT,
            password_hash TEXT,
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY,
            pen TEXT NOT NULL,
            created_at TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            FOREIGN KEY (pen) REFERENCES users(pen) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS system_config (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            updated_by_pen TEXT
        );

        CREATE TABLE IF NOT EXISTS programmes (
            code TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL CHECK(category IN ('centralised','decentralised')),
            duration_label TEXT NOT NULL,
            description TEXT NOT NULL,
            expertise_tags_json TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS question_bank (
            id TEXT PRIMARY KEY,
            programme_code TEXT NOT NULL,
            prompt TEXT NOT NULL,
            options_json TEXT NOT NULL,
            correct_index INTEGER NOT NULL,
            marks INTEGER NOT NULL DEFAULT 1,
            FOREIGN KEY (programme_code) REFERENCES programmes(code) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS faculty (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            type TEXT NOT NULL CHECK(type IN ('internal','external')),
            institution TEXT NOT NULL,
            designation TEXT NOT NULL,
            email TEXT NOT NULL,
            phone TEXT NOT NULL,
            expertise_tags_json TEXT NOT NULL,
            blocked_dates_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS schedules (
            id TEXT PRIMARY KEY,
            programme_code TEXT NOT NULL,
            title TEXT NOT NULL,
            batch_label TEXT NOT NULL,
            venue TEXT NOT NULL,
            start_date TEXT NOT NULL,
            end_date TEXT NOT NULL,
            application_deadline TEXT NOT NULL,
            seats INTEGER NOT NULL,
            assigned_faculty_ids_json TEXT NOT NULL,
            notes TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL CHECK(status IN (
                'draft',
                'pending_ed_approval',
                'published',
                'selection_generated',
                'pending_final_list_approval',
                'list_approved',
                'ongoing',
                'attendance_pending_ed',
                'attendance_locked',
                'completed'
            )),
            entrance_duration_minutes INTEGER NOT NULL DEFAULT 45,
            entrance_total_marks INTEGER NOT NULL DEFAULT 100,
            entrance_question_count INTEGER NOT NULL DEFAULT 10,
            final_duration_minutes INTEGER NOT NULL DEFAULT 20,
            final_total_marks INTEGER NOT NULL DEFAULT 20,
            final_pass_percent INTEGER NOT NULL DEFAULT 40,
            schedule_signature_json TEXT,
            final_list_signature_json TEXT,
            attendance_signature_json TEXT,
            created_by_pen TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (programme_code) REFERENCES programmes(code)
        );

        CREATE TABLE IF NOT EXISTS applications (
            id TEXT PRIMARY KEY,
            schedule_id TEXT NOT NULL,
            employee_pen TEXT NOT NULL,
            application_type TEXT NOT NULL CHECK(application_type IN ('self','direct_nomination')),
            status TEXT NOT NULL CHECK(status IN ('pending_office_head','approved','rejected','withdrawn')),
            submitted_by_pen TEXT NOT NULL,
            reviewed_by_pen TEXT,
            reviewed_at TEXT,
            rejection_reason TEXT,
            selection_outcome TEXT CHECK(selection_outcome IN (
                'main_selected',
                'backfill_quota',
                'backfill_cooling_off',
                'skipped_quota',
                'cooling_off_waitlist',
                'not_selected',
                'override_added',
                'override_removed'
            )),
            selection_rank INTEGER,
            override_reason TEXT,
            override_by_pen TEXT,
            override_at TEXT,
            attendance_status TEXT NOT NULL DEFAULT 'pending' CHECK(attendance_status IN ('pending','present','absent','substituted')),
            attendance_note TEXT,
            substituted_by_pen TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(schedule_id, employee_pen),
            FOREIGN KEY (schedule_id) REFERENCES schedules(id) ON DELETE CASCADE,
            FOREIGN KEY (employee_pen) REFERENCES users(pen)
        );

        CREATE TABLE IF NOT EXISTS exam_attempts (
            id TEXT PRIMARY KEY,
            schedule_id TEXT NOT NULL,
            employee_pen TEXT NOT NULL,
            exam_type TEXT NOT NULL CHECK(exam_type IN ('entrance','final')),
            answers_json TEXT NOT NULL DEFAULT '{}',
            started_at TEXT NOT NULL,
            last_saved_at TEXT NOT NULL,
            remaining_seconds INTEGER NOT NULL,
            submitted INTEGER NOT NULL DEFAULT 0,
            submitted_at TEXT,
            auto_submitted INTEGER NOT NULL DEFAULT 0,
            simulated INTEGER NOT NULL DEFAULT 0,
            score_percent REAL,
            raw_score REAL,
            total_marks REAL,
            UNIQUE(schedule_id, employee_pen, exam_type),
            FOREIGN KEY (schedule_id) REFERENCES schedules(id) ON DELETE CASCADE,
            FOREIGN KEY (employee_pen) REFERENCES users(pen)
        );

        CREATE TABLE IF NOT EXISTS selection_runs (
            id TEXT PRIMARY KEY,
            schedule_id TEXT NOT NULL,
            executed_by_pen TEXT NOT NULL,
            executed_at TEXT NOT NULL,
            config_snapshot_json TEXT NOT NULL,
            result_json TEXT NOT NULL,
            FOREIGN KEY (schedule_id) REFERENCES schedules(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS certificates (
            cert_number TEXT PRIMARY KEY,
            schedule_id TEXT NOT NULL,
            employee_pen TEXT NOT NULL,
            employee_name TEXT NOT NULL,
            designation TEXT NOT NULL,
            district TEXT NOT NULL,
            programme_code TEXT NOT NULL,
            programme_title TEXT NOT NULL,
            schedule_dates TEXT NOT NULL,
            cert_type TEXT NOT NULL CHECK(cert_type IN ('completion','participation')),
            final_score_percent REAL NOT NULL,
            pass_threshold_percent INTEGER NOT NULL,
            issued_at TEXT NOT NULL,
            issued_by_pen TEXT NOT NULL,
            revoked INTEGER NOT NULL DEFAULT 0,
            revoked_reason TEXT,
            revoked_by_pen TEXT,
            revoked_at TEXT,
            UNIQUE(schedule_id, employee_pen),
            FOREIGN KEY (schedule_id) REFERENCES schedules(id) ON DELETE CASCADE,
            FOREIGN KEY (employee_pen) REFERENCES users(pen)
        );

        -- Strictly anonymized: NO employee_pen stored here
        CREATE TABLE IF NOT EXISTS feedback_responses (
            id TEXT PRIMARY KEY,
            schedule_id TEXT NOT NULL,
            content_rating INTEGER NOT NULL CHECK(content_rating BETWEEN 1 AND 5),
            faculty_rating INTEGER NOT NULL CHECK(faculty_rating BETWEEN 1 AND 5),
            logistics_rating INTEGER NOT NULL CHECK(logistics_rating BETWEEN 1 AND 5),
            overall_rating INTEGER NOT NULL CHECK(overall_rating BETWEEN 1 AND 5),
            comments TEXT NOT NULL DEFAULT '',
            submitted_at TEXT NOT NULL,
            FOREIGN KEY (schedule_id) REFERENCES schedules(id) ON DELETE CASCADE
        );

        -- Separate table prevents duplicate feedback without linking identity to ratings
        CREATE TABLE IF NOT EXISTS feedback_submissions (
            schedule_id TEXT NOT NULL,
            employee_pen TEXT NOT NULL,
            submitted_at TEXT NOT NULL,
            PRIMARY KEY (schedule_id, employee_pen),
            FOREIGN KEY (schedule_id) REFERENCES schedules(id) ON DELETE CASCADE,
            FOREIGN KEY (employee_pen) REFERENCES users(pen)
        );

        CREATE TABLE IF NOT EXISTS notifications (
            id TEXT PRIMARY KEY,
            target_pen TEXT,
            target_role TEXT,
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            category TEXT NOT NULL,
            schedule_id TEXT,
            read_by_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
            id TEXT PRIMARY KEY,
            timestamp TEXT NOT NULL,
            actor_pen TEXT NOT NULL,
            actor_name TEXT NOT NULL,
            actor_role TEXT NOT NULL,
            preview_role TEXT,
            action TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            summary TEXT NOT NULL,
            before_json TEXT,
            after_json TEXT
        );

        CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_logs(timestamp DESC);
        CREATE INDEX IF NOT EXISTS idx_apps_schedule ON applications(schedule_id);
        CREATE INDEX IF NOT EXISTS idx_apps_employee ON applications(employee_pen);
        CREATE INDEX IF NOT EXISTS idx_certs_employee ON certificates(employee_pen);
        CREATE INDEX IF NOT EXISTS idx_exam_sched ON exam_attempts(schedule_id, exam_type);
        """
    )


def log_audit(
    conn: sqlite3.Connection,
    actor_pen: str,
    actor_name: str,
    actor_role: str,
    action: str,
    entity_type: str,
    entity_id: str,
    summary: str,
    before: Any = None,
    after: Any = None,
    preview_role: str | None = None,
) -> None:
    audit_id = f"AUD-{secrets.token_hex(6).upper()}"
    conn.execute(
        """
        INSERT INTO audit_logs (
            id, timestamp, actor_pen, actor_name, actor_role, preview_role,
            action, entity_type, entity_id, summary, before_json, after_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            audit_id,
            utc_now_iso(),
            actor_pen,
            actor_name,
            actor_role,
            preview_role,
            action,
            entity_type,
            entity_id,
            summary,
            json.dumps(before) if before is not None else None,
            json.dumps(after) if after is not None else None,
        ),
    )


def create_notification(
    conn: sqlite3.Connection,
    title: str,
    message: str,
    category: str,
    schedule_id: str | None = None,
    target_pen: str | None = None,
    target_role: str | None = None,
) -> None:
    conn.execute(
        """
        INSERT INTO notifications (
            id, target_pen, target_role, title, message, category, schedule_id, read_by_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, '[]', ?)
        """,
        (
            f"NTF-{secrets.token_hex(5).upper()}",
            target_pen,
            target_role,
            title,
            message,
            category,
            schedule_id,
            utc_now_iso(),
        ),
    )


def get_config(conn: sqlite3.Connection) -> dict[str, int]:
    defaults = {
        "cooling_off_months": 3,
        "district_quota": 3,
        "entrance_duration_minutes": 45,
        "final_pass_percent": 40,
    }
    rows = conn.execute("SELECT key, value FROM system_config").fetchall()
    for row in rows:
        try:
            defaults[row["key"]] = int(row["value"])
        except (TypeError, ValueError):
            pass
    return defaults
