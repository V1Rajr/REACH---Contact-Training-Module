"""Zero-dependency Python 3.11 HTTP REST API backend for REACH Module 3.

Runs strictly on loopback (default 127.0.0.1:8000) behind the port-3000 gateway.
Uses Python standard library only (http.server, sqlite3, hashlib, hmac, secrets).
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import random
import re
import secrets
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

# Allow running both as `python3 backend/app.py` and `python3 -m backend.app`
CURRENT_DIR = Path(__file__).resolve().parent
if str(CURRENT_DIR) not in sys.path:
    sys.path.insert(0, str(CURRENT_DIR))

from db import (
    _DB_LOCK,
    compute_signature_hash,
    create_notification,
    generate_certificate_no,
    get_config,
    get_connection,
    hash_password,
    init_schema,
    log_audit,
    utc_now_iso,
    verify_password,
)
from seed import DISTRICTS, seed_database
from selection import parse_iso_date, run_four_stage_selection

VALID_ROLES = {"super_admin", "executive_director", "director_academics", "office_head", "employee"}
SUPER_ADMIN_PEN = "943837"
SESSION_TTL_HOURS = 12

# Server-only secret from environment with in-memory fallback (never hardcoded)
SESSION_SECRET = os.environ.get("REACH_SESSION_SECRET", "").encode("utf-8") or secrets.token_bytes(32)
ENV_ADMIN_PASSCODE = os.environ.get("REACH_ADMIN_PASSCODE", "")


def _hash_token(raw_token: str) -> str:
    return hmac.new(SESSION_SECRET, raw_token.encode("utf-8"), hashlib.sha256).hexdigest()


def _dates_overlap(start_a: str, end_a: str, start_b: str, end_b: str) -> bool:
    da1, da2 = start_a[:10], end_a[:10]
    db1, db2 = start_b[:10], end_b[:10]
    return not (da2 < db1 or db2 < da1)


def _row_to_user(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "pen": row["pen"],
        "name": row["name"],
        "designation": row["designation"],
        "role": row["role"],
        "district": row["district"],
        "office": row["office"],
        "service_years": row["service_years"],
        "email": row["email"],
        "office_head_pen": row["office_head_pen"],
        "active": bool(row["active"]),
        "has_password": bool(row["password_hash"]),
        "created_at": row["created_at"],
    }


def _row_to_faculty(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "type": row["type"],
        "institution": row["institution"],
        "designation": row["designation"],
        "email": row["email"],
        "phone": row["phone"],
        "expertise_tags": json.loads(row["expertise_tags_json"]),
        "blocked_dates": json.loads(row["blocked_dates_json"]),
        "created_at": row["created_at"],
    }


def _row_to_schedule(conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
    prog = conn.execute(
        "SELECT code, name, category, duration_label, description, expertise_tags_json FROM programmes WHERE code = ?",
        (row["programme_code"],),
    ).fetchone()
    fac_ids = json.loads(row["assigned_faculty_ids_json"])
    faculty_list = []
    if fac_ids:
        placeholders = ",".join("?" for _ in fac_ids)
        frows = conn.execute(f"SELECT * FROM faculty WHERE id IN ({placeholders})", fac_ids).fetchall()
        faculty_list = [_row_to_faculty(fr) for fr in frows]

    counts = conn.execute(
        """
        SELECT
            COUNT(*) AS total_apps,
            SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved_apps,
            SUM(CASE WHEN status = 'pending_office_head' THEN 1 ELSE 0 END) AS pending_apps,
            SUM(CASE WHEN selection_outcome IN ('main_selected','backfill_quota','backfill_cooling_off','override_added') THEN 1 ELSE 0 END) AS selected_count
        FROM applications WHERE schedule_id = ?
        """,
        (row["id"],),
    ).fetchone()

    return {
        "id": row["id"],
        "programme_code": row["programme_code"],
        "programme_category": prog["category"] if prog else "centralised",
        "duration_label": prog["duration_label"] if prog else "",
        "programme_description": prog["description"] if prog else "",
        "programme_tags": json.loads(prog["expertise_tags_json"]) if prog else [],
        "title": row["title"],
        "batch_label": row["batch_label"],
        "venue": row["venue"],
        "start_date": row["start_date"],
        "end_date": row["end_date"],
        "application_deadline": row["application_deadline"],
        "seats": row["seats"],
        "assigned_faculty_ids": fac_ids,
        "assigned_faculty": faculty_list,
        "notes": row["notes"],
        "status": row["status"],
        "entrance_duration_minutes": row["entrance_duration_minutes"],
        "entrance_total_marks": row["entrance_total_marks"],
        "entrance_question_count": row["entrance_question_count"],
        "final_duration_minutes": row["final_duration_minutes"],
        "final_total_marks": row["final_total_marks"],
        "final_pass_percent": row["final_pass_percent"],
        "schedule_signature": json.loads(row["schedule_signature_json"]) if row["schedule_signature_json"] else None,
        "final_list_signature": json.loads(row["final_list_signature_json"]) if row["final_list_signature_json"] else None,
        "attendance_signature": json.loads(row["attendance_signature_json"]) if row["attendance_signature_json"] else None,
        "created_by_pen": row["created_by_pen"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "metrics": {
            "total_applications": counts["total_apps"] or 0,
            "approved_applications": counts["approved_apps"] or 0,
            "pending_applications": counts["pending_apps"] or 0,
            "selected_count": counts["selected_count"] or 0,
        },
    }


def _bootstrap_db() -> None:
    with _DB_LOCK:
        conn = get_connection()
        try:
            init_schema(conn)
            user_count = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()["cnt"]
            if user_count == 0:
                seed_database(conn)
                conn.commit()
        finally:
            conn.close()


def _check_faculty_conflicts(
    conn: sqlite3.Connection,
    faculty_ids: list[str],
    start_date: str,
    end_date: str,
    exclude_schedule_id: str | None = None,
) -> list[dict[str, str]]:
    conflicts: list[dict[str, str]] = []
    if not faculty_ids:
        return conflicts
    for fid in faculty_ids:
        frow = conn.execute("SELECT id, name, blocked_dates_json FROM faculty WHERE id = ?", (fid,)).fetchone()
        if not frow:
            continue
        for block in json.loads(frow["blocked_dates_json"]):
            if _dates_overlap(start_date, end_date, block["start"], block["end"]):
                conflicts.append(
                    {
                        "faculty_id": fid,
                        "faculty_name": frow["name"],
                        "reason": f"Calendar blocked ({block['start']} to {block['end']}): {block.get('reason', 'Unavailable')}",
                    }
                )
        other_rows = conn.execute(
            "SELECT id, title, start_date, end_date, assigned_faculty_ids_json FROM schedules WHERE status != 'completed'"
        ).fetchall()
        for sch in other_rows:
            if exclude_schedule_id and sch["id"] == exclude_schedule_id:
                continue
            assigned = json.loads(sch["assigned_faculty_ids_json"])
            if fid in assigned and _dates_overlap(start_date, end_date, sch["start_date"], sch["end_date"]):
                conflicts.append(
                    {
                        "faculty_id": fid,
                        "faculty_name": frow["name"],
                        "reason": f"Already assigned to {sch['title']} ({sch['start_date']} to {sch['end_date']})",
                    }
                )
    return conflicts


class APIError(Exception):
    def __init__(self, status: int, message: str, details: Any = None):
        super().__init__(message)
        self.status = status
        self.message = message
        self.details = details


class ReachHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        # Keep stdout quiet except errors
        return

    def _send_json(self, status: int, payload: Any) -> None:
        body = json.dumps(payload, default=str).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict[str, Any]:
        length_raw = self.headers.get("Content-Length", "0")
        try:
            length = int(length_raw)
        except ValueError:
            raise APIError(400, "Invalid Content-Length header")
        if length > 2_000_000:
            raise APIError(413, "Request payload too large")
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except Exception:
            raise APIError(400, "Invalid JSON request body")
        if not isinstance(data, dict):
            raise APIError(400, "JSON body must be an object")
        return data

    def _extract_token(self) -> str | None:
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            return auth[7:].strip()
        return None

    def _require_auth(self, conn: sqlite3.Connection) -> dict[str, Any]:
        token = self._extract_token()
        if not token:
            raise APIError(401, "Authentication required")
        token_hash = _hash_token(token)
        row = conn.execute(
            """
            SELECT s.pen, s.expires_at, u.*
            FROM sessions s
            JOIN users u ON u.pen = s.pen
            WHERE s.token_hash = ? AND u.active = 1
            """,
            (token_hash,),
        ).fetchone()
        if not row:
            raise APIError(401, "Invalid or expired session")
        exp = parse_iso_date(row["expires_at"])
        if exp is None or exp < datetime.utcnow():
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
            conn.commit()
            raise APIError(401, "Session expired. Please sign in again.")

        real_role = row["role"]
        preview_hdr = (self.headers.get("X-Preview-Role") or "").strip()
        preview_role = None
        effective_role = real_role
        if real_role == "super_admin" and preview_hdr in VALID_ROLES and preview_hdr != "super_admin":
            preview_role = preview_hdr
            effective_role = preview_hdr

        return {
            "pen": row["pen"],
            "name": row["name"],
            "designation": row["designation"],
            "district": row["district"],
            "office": row["office"],
            "service_years": row["service_years"],
            "email": row["email"],
            "real_role": real_role,
            "effective_role": effective_role,
            "preview_role": preview_role,
            "token_hash": token_hash,
        }

    def _require_roles(self, actor: dict[str, Any], allowed: set[str], allow_super_admin: bool = True) -> None:
        eff = actor["effective_role"]
        if eff in allowed:
            return
        if allow_super_admin and eff == "super_admin":
            return
        raise APIError(403, "You do not have permission for this action.")

    def _create_session(self, conn: sqlite3.Connection, pen: str) -> str:
        raw_token = secrets.token_urlsafe(32)
        token_hash = _hash_token(raw_token)
        now = datetime.now(timezone.utc)
        expires = (now + timedelta(hours=SESSION_TTL_HOURS)).replace(microsecond=0).isoformat()
        conn.execute(
            "INSERT INTO sessions (token_hash, pen, created_at, expires_at) VALUES (?, ?, ?, ?)",
            (token_hash, pen, now.replace(microsecond=0).isoformat(), expires),
        )
        return raw_token

    def _dispatch(self, method: str) -> None:
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        qs = parse_qs(parsed.query)

        try:
            with _DB_LOCK:
                conn = get_connection()
                try:
                    result = self._route(conn, method, path, qs)
                    conn.commit()
                    self._send_json(200, result)
                except APIError as err:
                    conn.rollback()
                    payload: dict[str, Any] = {"error": err.message}
                    if err.details is not None:
                        payload["details"] = err.details
                    self._send_json(err.status, payload)
                except sqlite3.IntegrityError as err:
                    conn.rollback()
                    self._send_json(409, {"error": f"Data constraint conflict: {err}"})
                except Exception as exc:
                    conn.rollback()
                    print(f"[REACH API ERROR] {method} {path}: {exc}", file=sys.stderr, flush=True)
                    self._send_json(500, {"error": "Internal server error"})
                finally:
                    conn.close()
        except APIError as err:
            self._send_json(err.status, {"error": err.message})

    def do_GET(self) -> None:
        self._dispatch("GET")

    def do_POST(self) -> None:
        self._dispatch("POST")

    def do_PUT(self) -> None:
        self._dispatch("PUT")

    def do_PATCH(self) -> None:
        self._dispatch("PATCH")

    def do_DELETE(self) -> None:
        self._dispatch("DELETE")

    def _route(self, conn: sqlite3.Connection, method: str, path: str, qs: dict[str, list[str]]) -> Any:
        # ── Public endpoints ─────────────────────────────────────────────
        if method == "GET" and path in ("/health", "/api/health"):
            return {"status": "ok", "engine": "python-3.11-stdlib", "database": "sqlite3"}

        if method == "GET" and path == "/api/auth/status":
            admin = conn.execute("SELECT pen, name, password_hash FROM users WHERE pen = ?", (SUPER_ADMIN_PEN,)).fetchone()
            setup_required = bool(admin and not admin["password_hash"] and not ENV_ADMIN_PASSCODE)
            demo_users = conn.execute(
                "SELECT pen, name, designation, role, district FROM users WHERE active = 1 ORDER BY CASE role WHEN 'super_admin' THEN 1 WHEN 'executive_director' THEN 2 WHEN 'director_academics' THEN 3 WHEN 'office_head' THEN 4 ELSE 5 END, pen LIMIT 10"
            ).fetchall()
            return {
                "setup_required": setup_required,
                "env_passcode_active": bool(ENV_ADMIN_PASSCODE),
                "super_admin_pen": SUPER_ADMIN_PEN,
                "super_admin_name": admin["name"] if admin else "Vishnu Raj R",
                "sample_accounts": [dict(r) for r in demo_users],
            }

        if method == "POST" and path == "/api/auth/setup-admin":
            if ENV_ADMIN_PASSCODE:
                raise APIError(400, "Admin passcode is managed via server environment.")
            body = self._read_json()
            password = str(body.get("password") or "")
            if len(password) < 6:
                raise APIError(400, "Please choose a password of at least 6 characters.")
            admin = conn.execute("SELECT * FROM users WHERE pen = ?", (SUPER_ADMIN_PEN,)).fetchone()
            if not admin:
                raise APIError(404, "Super Admin record not found.")
            if admin["password_hash"]:
                raise APIError(409, "Super Admin password is already configured. Please sign in.")
            pw_hash = hash_password(password)
            conn.execute("UPDATE users SET password_hash = ? WHERE pen = ?", (pw_hash, SUPER_ADMIN_PEN))
            token = self._create_session(conn, SUPER_ADMIN_PEN)
            log_audit(
                conn,
                SUPER_ADMIN_PEN,
                admin["name"],
                "super_admin",
                "ADMIN_PASSWORD_CLAIMED",
                "user",
                SUPER_ADMIN_PEN,
                "Super Admin claimed initial platform credentials.",
            )
            updated = conn.execute("SELECT * FROM users WHERE pen = ?", (SUPER_ADMIN_PEN,)).fetchone()
            return {"token": token, "user": _row_to_user(updated)}

        if method == "POST" and path == "/api/auth/login":
            body = self._read_json()
            pen = str(body.get("pen") or "").strip()
            password = str(body.get("password") or "")
            if not pen:
                raise APIError(400, "Login ID (PEN) is required.")
            user = conn.execute("SELECT * FROM users WHERE pen = ? AND active = 1", (pen,)).fetchone()
            if not user:
                raise APIError(401, "Invalid Login ID (PEN) or inactive account.")

            if pen == SUPER_ADMIN_PEN:
                if ENV_ADMIN_PASSCODE:
                    if not hmac.compare_digest(password, ENV_ADMIN_PASSCODE):
                        raise APIError(401, "Invalid Super Admin password.")
                elif user["password_hash"]:
                    if not verify_password(password, user["password_hash"]):
                        raise APIError(401, "Invalid Super Admin password.")
                else:
                    raise APIError(409, "First-run setup required for Super Admin 943837.")
            else:
                if not user["password_hash"]:
                    raise APIError(
                        401,
                        "Password not set for this PEN yet. Sign in as Super Admin (943837) to assign one or use Persona Preview.",
                    )
                if not verify_password(password, user["password_hash"]):
                    raise APIError(401, "Invalid password.")

            token = self._create_session(conn, pen)
            log_audit(
                conn,
                user["pen"],
                user["name"],
                user["role"],
                "USER_LOGIN",
                "session",
                user["pen"],
                f"Signed in with PEN {user['pen']}.",
            )
            return {"token": token, "user": _row_to_user(user)}

        # Public QR Certificate Verification
        m_verify = re.fullmatch(r"/api/certificates/verify/([A-Za-z0-9\-]+)", path)
        if method == "GET" and m_verify:
            cert_no = m_verify.group(1).upper()
            row = conn.execute("SELECT * FROM certificates WHERE cert_number = ?", (cert_no,)).fetchone()
            if not row:
                return {"valid": False, "status": "not_found", "cert_number": cert_no}
            return {
                "valid": not bool(row["revoked"]),
                "status": "revoked" if row["revoked"] else "valid",
                "certificate": {
                    "cert_number": row["cert_number"],
                    "employee_name": row["employee_name"],
                    "employee_pen": row["employee_pen"],
                    "designation": row["designation"],
                    "district": row["district"],
                    "programme_code": row["programme_code"],
                    "programme_title": row["programme_title"],
                    "schedule_dates": row["schedule_dates"],
                    "cert_type": row["cert_type"],
                    "final_score_percent": row["final_score_percent"],
                    "issued_at": row["issued_at"],
                    "revoked": bool(row["revoked"]),
                    "revoked_reason": row["revoked_reason"],
                    "revoked_at": row["revoked_at"],
                },
            }

        # ── Authenticated endpoints ──────────────────────────────────────
        actor = self._require_auth(conn)
        eff_role = actor["effective_role"]

        if method == "POST" and path == "/api/auth/logout":
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (actor["token_hash"],))
            return {"ok": True}

        if method == "GET" and path == "/api/auth/me":
            user = conn.execute("SELECT * FROM users WHERE pen = ?", (actor["pen"],)).fetchone()
            return {
                "user": _row_to_user(user),
                "effective_role": eff_role,
                "preview_role": actor["preview_role"],
                "districts": DISTRICTS,
            }

        if method == "GET" and path == "/api/dashboard":
            return self._get_dashboard(conn, actor)

        # Config (Table 5.3)
        if method == "GET" and path == "/api/config":
            return {"config": get_config(conn)}

        if method == "PUT" and path == "/api/config":
            self._require_roles(actor, {"director_academics", "super_admin"})
            body = self._read_json()
            before = get_config(conn)
            allowed_bounds = {
                "cooling_off_months": (0, 24),
                "district_quota": (1, 50),
                "entrance_duration_minutes": (5, 180),
                "final_pass_percent": (1, 100),
            }
            now = utc_now_iso()
            for key, (lo, hi) in allowed_bounds.items():
                if key in body:
                    try:
                        val = int(body[key])
                    except (TypeError, ValueError):
                        raise APIError(400, f"Invalid integer value for {key}")
                    if val < lo or val > hi:
                        raise APIError(400, f"{key} must be between {lo} and {hi}")
                    conn.execute(
                        "INSERT INTO system_config (key, value, updated_at, updated_by_pen) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at, updated_by_pen=excluded.updated_by_pen",
                        (key, str(val), now, actor["pen"]),
                    )
            after = get_config(conn)
            log_audit(
                conn,
                actor["pen"],
                actor["name"],
                actor["real_role"],
                "CONFIG_UPDATED",
                "system_config",
                "TABLE_5_3",
                "Updated Table 5.3 selection & assessment parameters.",
                before,
                after,
                preview_role=actor["preview_role"],
            )
            return {"config": after}

        # Users & HRMS Lookup
        if method == "GET" and path == "/api/users/lookup":
            pen = (qs.get("pen") or [""])[0].strip()
            if not pen:
                raise APIError(400, "PEN query parameter required")
            row = conn.execute("SELECT * FROM users WHERE pen = ? AND active = 1", (pen,)).fetchone()
            if not row:
                raise APIError(404, f"No active HRMS record found for PEN {pen}")
            return {"user": _row_to_user(row)}

        if method == "GET" and path == "/api/users":
            # Director/ED/Office Head/Super Admin can list users
            self._require_roles(actor, {"super_admin", "executive_director", "director_academics", "office_head"})
            if eff_role == "office_head":
                rows = conn.execute(
                    "SELECT * FROM users WHERE (office_head_pen = ? OR district = ?) AND active = 1 ORDER BY name",
                    (actor["pen"], actor["district"]),
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM users ORDER BY CASE role WHEN 'super_admin' THEN 1 WHEN 'executive_director' THEN 2 WHEN 'director_academics' THEN 3 WHEN 'office_head' THEN 4 ELSE 5 END, name").fetchall()
            return {"users": [_row_to_user(r) for r in rows]}

        if method == "POST" and path == "/api/users":
            self._require_roles(actor, {"super_admin"})
            body = self._read_json()
            pen = str(body.get("pen") or "").strip()
            name = str(body.get("name") or "").strip()
            designation = str(body.get("designation") or "").strip()
            role = str(body.get("role") or "employee").strip()
            district = str(body.get("district") or "").strip()
            office = str(body.get("office") or "").strip()
            email = str(body.get("email") or "").strip() or f"{pen}@kerala.gov.in"
            office_head_pen = str(body.get("office_head_pen") or "").strip() or None
            password = str(body.get("password") or "").strip()
            try:
                service_years = max(0.0, min(45.0, float(body.get("service_years", 1))))
            except (TypeError, ValueError):
                raise APIError(400, "Invalid service_years value")
            if not (pen and name and designation and district and office):
                raise APIError(400, "PEN, name, designation, district, and office are required.")
            if role not in VALID_ROLES:
                raise APIError(400, "Invalid role.")
            if password and len(password) < 6:
                raise APIError(400, "Password must be at least 6 characters.")
            pw_hash = hash_password(password) if password else None
            conn.execute(
                """
                INSERT INTO users (pen, name, designation, role, district, office, service_years, email, office_head_pen, password_hash, active, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (pen, name, designation, role, district, office, service_years, email, office_head_pen, pw_hash, utc_now_iso()),
            )
            log_audit(
                conn,
                actor["pen"],
                actor["name"],
                actor["real_role"],
                "USER_CREATED",
                "user",
                pen,
                f"Added HRMS user {name} ({pen}) with role {role}.",
                None,
                {"pen": pen, "role": role, "district": district},
                preview_role=actor["preview_role"],
            )
            row = conn.execute("SELECT * FROM users WHERE pen = ?", (pen,)).fetchone()
            return {"user": _row_to_user(row)}

        m_user = re.fullmatch(r"/api/users/([A-Za-z0-9]+)", path)
        if method == "PATCH" and m_user:
            self._require_roles(actor, {"super_admin"})
            target_pen = m_user.group(1)
            existing = conn.execute("SELECT * FROM users WHERE pen = ?", (target_pen,)).fetchone()
            if not existing:
                raise APIError(404, "User not found")
            body = self._read_json()
            new_role = str(body.get("role", existing["role"]))
            if new_role not in VALID_ROLES:
                raise APIError(400, "Invalid role")
            if target_pen == SUPER_ADMIN_PEN and new_role != "super_admin":
                raise APIError(400, "Super Admin 943837 cannot be demoted.")
            new_active = 1 if body.get("active", bool(existing["active"])) else 0
            if target_pen == SUPER_ADMIN_PEN and not new_active:
                raise APIError(400, "Super Admin 943837 cannot be deactivated.")
            new_district = str(body.get("district", existing["district"]))
            new_desig = str(body.get("designation", existing["designation"]))
            new_password = str(body.get("password") or "").strip()
            if new_password:
                if len(new_password) < 6:
                    raise APIError(400, "Password must be at least 6 characters.")
                conn.execute("UPDATE users SET password_hash = ? WHERE pen = ?", (hash_password(new_password), target_pen))
            conn.execute(
                "UPDATE users SET role = ?, active = ?, district = ?, designation = ? WHERE pen = ?",
                (new_role, new_active, new_district, new_desig, target_pen),
            )
            updated = conn.execute("SELECT * FROM users WHERE pen = ?", (target_pen,)).fetchone()
            log_audit(
                conn,
                actor["pen"],
                actor["name"],
                actor["real_role"],
                "USER_UPDATED",
                "user",
                target_pen,
                f"Updated user {target_pen} (role={new_role}, active={bool(new_active)}).",
                {"role": existing["role"], "active": bool(existing["active"])},
                {"role": new_role, "active": bool(new_active)},
                preview_role=actor["preview_role"],
            )
            return {"user": _row_to_user(updated)}

        # Programmes
        if method == "GET" and path == "/api/programmes":
            rows = conn.execute("SELECT * FROM programmes ORDER BY category, code").fetchall()
            return {
                "programmes": [
                    {
                        "code": r["code"],
                        "name": r["name"],
                        "category": r["category"],
                        "duration_label": r["duration_label"],
                        "description": r["description"],
                        "expertise_tags": json.loads(r["expertise_tags_json"]),
                    }
                    for r in rows
                ]
            }

        # Faculty
        if method == "GET" and path == "/api/faculty":
            self._require_roles(actor, {"super_admin", "executive_director", "director_academics"})
            rows = conn.execute("SELECT * FROM faculty ORDER BY name").fetchall()
            return {"faculty": [_row_to_faculty(r) for r in rows]}

        if method == "POST" and path == "/api/faculty":
            self._require_roles(actor, {"director_academics", "super_admin"})
            body = self._read_json()
            name = str(body.get("name") or "").strip()
            ftype = str(body.get("type") or "internal").strip()
            inst = str(body.get("institution") or "").strip()
            desig = str(body.get("designation") or "").strip()
            email = str(body.get("email") or "").strip()
            phone = str(body.get("phone") or "").strip()
            tags = [str(t).strip() for t in (body.get("expertise_tags") or []) if str(t).strip()]
            blocked = body.get("blocked_dates") or []
            if not (name and inst and desig) or ftype not in ("internal", "external"):
                raise APIError(400, "Name, type (internal/external), institution, and designation are required.")
            fid = f"FAC-{secrets.token_hex(3).upper()}"
            conn.execute(
                "INSERT INTO faculty (id, name, type, institution, designation, email, phone, expertise_tags_json, blocked_dates_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (fid, name, ftype, inst, desig, email, phone, json.dumps(tags), json.dumps(blocked), utc_now_iso()),
            )
            log_audit(
                conn, actor["pen"], actor["name"], actor["real_role"],
                "FACULTY_CREATED", "faculty", fid, f"Added faculty member {name}.",
                None, {"id": fid, "tags": tags}, preview_role=actor["preview_role"],
            )
            row = conn.execute("SELECT * FROM faculty WHERE id = ?", (fid,)).fetchone()
            return {"faculty": _row_to_faculty(row)}

        m_fac = re.fullmatch(r"/api/faculty/([A-Za-z0-9\-]+)", path)
        if method == "PATCH" and m_fac:
            self._require_roles(actor, {"director_academics", "super_admin"})
            fid = m_fac.group(1)
            row = conn.execute("SELECT * FROM faculty WHERE id = ?", (fid,)).fetchone()
            if not row:
                raise APIError(404, "Faculty member not found")
            body = self._read_json()
            tags = body.get("expertise_tags", json.loads(row["expertise_tags_json"]))
            blocked = body.get("blocked_dates", json.loads(row["blocked_dates_json"]))
            conn.execute(
                "UPDATE faculty SET name=?, type=?, institution=?, designation=?, email=?, phone=?, expertise_tags_json=?, blocked_dates_json=? WHERE id=?",
                (
                    str(body.get("name", row["name"])),
                    str(body.get("type", row["type"])),
                    str(body.get("institution", row["institution"])),
                    str(body.get("designation", row["designation"])),
                    str(body.get("email", row["email"])),
                    str(body.get("phone", row["phone"])),
                    json.dumps(tags),
                    json.dumps(blocked),
                    fid,
                ),
            )
            updated = conn.execute("SELECT * FROM faculty WHERE id = ?", (fid,)).fetchone()
            log_audit(
                conn, actor["pen"], actor["name"], actor["real_role"],
                "FACULTY_UPDATED", "faculty", fid, f"Updated faculty profile for {updated['name']}.",
                {"blocked_count": len(json.loads(row["blocked_dates_json"]))},
                {"blocked_count": len(blocked)}, preview_role=actor["preview_role"],
            )
            return {"faculty": _row_to_faculty(updated)}

        if method == "DELETE" and m_fac:
            self._require_roles(actor, {"director_academics", "super_admin"})
            fid = m_fac.group(1)
            row = conn.execute("SELECT * FROM faculty WHERE id = ?", (fid,)).fetchone()
            if not row:
                raise APIError(404, "Faculty member not found")
            conn.execute("DELETE FROM faculty WHERE id = ?", (fid,))
            log_audit(
                conn, actor["pen"], actor["name"], actor["real_role"],
                "FACULTY_DELETED", "faculty", fid, f"Removed faculty member {row['name']}.",
                {"name": row["name"]}, None, preview_role=actor["preview_role"],
            )
            return {"ok": True}

        if method == "POST" and path == "/api/faculty/check-conflicts":
            self._require_roles(actor, {"director_academics", "super_admin", "executive_director"})
            body = self._read_json()
            conflicts = _check_faculty_conflicts(
                conn,
                list(body.get("faculty_ids") or []),
                str(body.get("start_date") or ""),
                str(body.get("end_date") or ""),
                body.get("exclude_schedule_id"),
            )
            return {"conflicts": conflicts}

        # Schedules
        if method == "GET" and path == "/api/schedules":
            if eff_role in ("employee", "office_head"):
                rows = conn.execute(
                    "SELECT * FROM schedules WHERE status NOT IN ('draft','pending_ed_approval') ORDER BY start_date DESC"
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM schedules ORDER BY start_date DESC").fetchall()
            return {"schedules": [_row_to_schedule(conn, r) for r in rows]}

        if method == "POST" and path == "/api/schedules":
            self._require_roles(actor, {"director_academics", "super_admin"})
            body = self._read_json()
            prog_code = str(body.get("programme_code") or "").strip()
            prog = conn.execute("SELECT * FROM programmes WHERE code = ?", (prog_code,)).fetchone()
            if not prog:
                raise APIError(400, "Valid programme_code is required.")
            start_date = str(body.get("start_date") or "").strip()[:10]
            end_date = str(body.get("end_date") or "").strip()[:10]
            deadline = str(body.get("application_deadline") or "").strip()[:10]
            if not (start_date and end_date and deadline) or end_date < start_date:
                raise APIError(400, "Valid start_date, end_date, and application_deadline are required.")
            seats = max(1, min(200, int(body.get("seats", 45))))
            fac_ids = [str(f) for f in (body.get("assigned_faculty_ids") or [])]
            cfg = get_config(conn)
            sid = f"SCH-{secrets.token_hex(3).upper()}"
            status = "pending_ed_approval" if body.get("submit_for_approval") else "draft"
            conflicts = _check_faculty_conflicts(conn, fac_ids, start_date, end_date)
            if conflicts and not body.get("allow_conflict_override"):
                raise APIError(409, "Faculty scheduling conflict detected.", {"conflicts": conflicts})
            now = utc_now_iso()
            conn.execute(
                """
                INSERT INTO schedules (
                    id, programme_code, title, batch_label, venue, start_date, end_date,
                    application_deadline, seats, assigned_faculty_ids_json, notes, status,
                    entrance_duration_minutes, entrance_total_marks, entrance_question_count,
                    final_duration_minutes, final_total_marks, final_pass_percent,
                    created_by_pen, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    sid, prog_code, prog["name"],
                    str(body.get("batch_label") or f"Batch {start_date[:7]}"),
                    str(body.get("venue") or "ILDM Campus, PTP Nagar"),
                    start_date, end_date, deadline, seats, json.dumps(fac_ids),
                    str(body.get("notes") or ""), status,
                    int(body.get("entrance_duration_minutes", cfg["entrance_duration_minutes"])),
                    int(body.get("entrance_total_marks", 100)),
                    10,
                    int(body.get("final_duration_minutes", 20)),
                    int(body.get("final_total_marks", 20)),
                    int(body.get("final_pass_percent", cfg["final_pass_percent"])),
                    actor["pen"], now, now,
                ),
            )
            log_audit(
                conn, actor["pen"], actor["name"], actor["real_role"],
                "SCHEDULE_CREATED", "schedule", sid,
                f"Created training schedule {prog['name']} ({start_date} to {end_date}, {seats} seats).",
                None, {"status": status, "faculty": fac_ids, "conflicts_overridden": len(conflicts)},
                preview_role=actor["preview_role"],
            )
            if status == "pending_ed_approval":
                create_notification(
                    conn,
                    "Schedule Awaiting Digital Signature",
                    f"{prog['name']} ({start_date} to {end_date}) submitted for Executive Director approval.",
                    "approval",
                    schedule_id=sid,
                    target_role="executive_director",
                )
            row = conn.execute("SELECT * FROM schedules WHERE id = ?", (sid,)).fetchone()
            return {"schedule": _row_to_schedule(conn, row)}

        m_sch = re.fullmatch(r"/api/schedules/([A-Za-z0-9\-]+)", path)
        if method == "GET" and m_sch:
            sid = m_sch.group(1)
            row = conn.execute("SELECT * FROM schedules WHERE id = ?", (sid,)).fetchone()
            if not row:
                raise APIError(404, "Schedule not found")
            return self._get_schedule_detail(conn, row, actor)

        m_sch_action = re.fullmatch(r"/api/schedules/([A-Za-z0-9\-]+)/([a-z\-]+)", path)
        if m_sch_action:
            sid, action = m_sch_action.group(1), m_sch_action.group(2)
            return self._handle_schedule_action(conn, actor, method, sid, action)

        # Applications & Nominations
        if method == "GET" and path == "/api/applications":
            return self._list_applications(conn, actor, qs)

        if method == "POST" and path == "/api/applications":
            return self._create_application(conn, actor, self._read_json())

        m_app = re.fullmatch(r"/api/applications/([A-Za-z0-9\-]+)/decision", path)
        if method == "POST" and m_app:
            return self._decide_application(conn, actor, m_app.group(1), self._read_json())

        # Exams
        m_exam = re.fullmatch(r"/api/exams/([A-Za-z0-9\-]+)/(entrance|final)", path)
        if method == "GET" and m_exam:
            return self._get_exam(conn, actor, m_exam.group(1), m_exam.group(2))

        m_exam_draft = re.fullmatch(r"/api/exams/([A-Za-z0-9\-]+)/(entrance|final)/draft", path)
        if method == "PUT" and m_exam_draft:
            return self._save_exam_draft(conn, actor, m_exam_draft.group(1), m_exam_draft.group(2), self._read_json())

        m_exam_submit = re.fullmatch(r"/api/exams/([A-Za-z0-9\-]+)/(entrance|final)/submit", path)
        if method == "POST" and m_exam_submit:
            return self._submit_exam(conn, actor, m_exam_submit.group(1), m_exam_submit.group(2), self._read_json())

        # Certificates
        if method == "GET" and path == "/api/certificates":
            if eff_role == "employee":
                rows = conn.execute("SELECT * FROM certificates WHERE employee_pen = ? ORDER BY issued_at DESC", (actor["pen"],)).fetchall()
            elif eff_role == "office_head":
                rows = conn.execute(
                    """
                    SELECT c.* FROM certificates c
                    JOIN users u ON u.pen = c.employee_pen
                    WHERE c.employee_pen = ? OR u.office_head_pen = ? OR u.district = ?
                    ORDER BY c.issued_at DESC
                    """,
                    (actor["pen"], actor["pen"], actor["district"]),
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM certificates ORDER BY issued_at DESC").fetchall()
            return {"certificates": [dict(r) for r in rows]}

        m_cert_revoke = re.fullmatch(r"/api/certificates/([A-Za-z0-9\-]+)/revoke", path)
        if method == "POST" and m_cert_revoke:
            self._require_roles(actor, {"super_admin", "executive_director"})
            cert_no = m_cert_revoke.group(1)
            body = self._read_json()
            reason = str(body.get("reason") or "").strip()
            if not reason:
                raise APIError(400, "A justification reason is mandatory to revoke a certificate.")
            row = conn.execute("SELECT * FROM certificates WHERE cert_number = ?", (cert_no,)).fetchone()
            if not row:
                raise APIError(404, "Certificate not found.")
            conn.execute(
                "UPDATE certificates SET revoked = 1, revoked_reason = ?, revoked_by_pen = ?, revoked_at = ? WHERE cert_number = ?",
                (reason, actor["pen"], utc_now_iso(), cert_no),
            )
            log_audit(
                conn, actor["pen"], actor["name"], actor["real_role"],
                "CERTIFICATE_REVOKED", "certificate", cert_no,
                f"Revoked certificate {cert_no} for {row['employee_name']}. Reason: {reason}",
                {"revoked": False}, {"revoked": True, "reason": reason},
                preview_role=actor["preview_role"],
            )
            updated = conn.execute("SELECT * FROM certificates WHERE cert_number = ?", (cert_no,)).fetchone()
            return {"certificate": dict(updated)}

        # Feedback (Anonymized)
        if method == "GET" and path == "/api/feedback":
            return self._get_feedback_summary(conn, actor)

        if method == "POST" and path == "/api/feedback":
            return self._submit_feedback(conn, actor, self._read_json())

        # HR Intelligence Analytics
        if method == "GET" and path == "/api/analytics":
            self._require_roles(actor, {"super_admin", "executive_director", "director_academics", "office_head"})
            return self._get_hr_analytics(conn)

        # Immutable Audit Logs
        if method == "GET" and path == "/api/audit-logs":
            self._require_roles(actor, {"super_admin", "executive_director", "director_academics"})
            action_filter = (qs.get("action") or [""])[0].strip()
            search = (qs.get("search") or [""])[0].strip().lower()
            query = "SELECT * FROM audit_logs WHERE 1=1"
            params: list[Any] = []
            if action_filter:
                query += " AND action = ?"
                params.append(action_filter)
            if search:
                query += " AND (LOWER(summary) LIKE ? OR LOWER(actor_name) LIKE ? OR LOWER(actor_pen) LIKE ? OR LOWER(entity_id) LIKE ?)"
                like = f"%{search}%"
                params.extend([like, like, like, like])
            query += " ORDER BY timestamp DESC LIMIT 250"
            rows = conn.execute(query, params).fetchall()
            actions = [r["action"] for r in conn.execute("SELECT DISTINCT action FROM audit_logs ORDER BY action").fetchall()]
            return {
                "logs": [
                    {
                        **dict(r),
                        "before": json.loads(r["before_json"]) if r["before_json"] else None,
                        "after": json.loads(r["after_json"]) if r["after_json"] else None,
                    }
                    for r in rows
                ],
                "available_actions": actions,
            }

        # Notifications
        if method == "GET" and path == "/api/notifications":
            rows = conn.execute("SELECT * FROM notifications ORDER BY created_at DESC LIMIT 40").fetchall()
            out = []
            for r in rows:
                t_pen = r["target_pen"]
                t_role = r["target_role"]
                if t_pen and t_pen != actor["pen"] and actor["effective_role"] != "super_admin":
                    continue
                if t_role and t_role != eff_role and actor["effective_role"] != "super_admin":
                    continue
                read_by = json.loads(r["read_by_json"])
                out.append(
                    {
                        "id": r["id"],
                        "title": r["title"],
                        "message": r["message"],
                        "category": r["category"],
                        "schedule_id": r["schedule_id"],
                        "read": actor["pen"] in read_by,
                        "created_at": r["created_at"],
                    }
                )
            return {"notifications": out}

        m_ntf = re.fullmatch(r"/api/notifications/([A-Za-z0-9\-]+)/read", path)
        if method == "POST" and m_ntf:
            nid = m_ntf.group(1)
            row = conn.execute("SELECT read_by_json FROM notifications WHERE id = ?", (nid,)).fetchone()
            if row:
                read_by = json.loads(row["read_by_json"])
                if actor["pen"] not in read_by:
                    read_by.append(actor["pen"])
                    conn.execute("UPDATE notifications SET read_by_json = ? WHERE id = ?", (json.dumps(read_by), nid))
            return {"ok": True}

        # Super Admin Demo Data Reset (preserves Super Admin password hash & active session)
        if method == "POST" and path == "/api/admin/reset-demo":
            self._require_roles(actor, {"super_admin"})
            admin_row = conn.execute("SELECT password_hash FROM users WHERE pen = ?", (SUPER_ADMIN_PEN,)).fetchone()
            preserved_hash = admin_row["password_hash"] if admin_row else None
            active_token_hash = actor["token_hash"]
            tables = [
                "notifications", "audit_logs", "feedback_submissions", "feedback_responses",
                "certificates", "selection_runs", "exam_attempts", "applications",
                "schedules", "faculty", "question_bank", "programmes", "system_config",
            ]
            for tbl in tables:
                conn.execute(f"DELETE FROM {tbl}")
            conn.execute("DELETE FROM sessions WHERE token_hash != ?", (active_token_hash,))
            conn.execute("DELETE FROM users")
            seed_database(conn, preserve_super_admin_hash=preserved_hash)
            # Re-bind active session to recreated Super Admin row
            conn.execute("UPDATE sessions SET pen = ? WHERE token_hash = ?", (SUPER_ADMIN_PEN, active_token_hash))
            log_audit(
                conn, actor["pen"], actor["name"], actor["real_role"],
                "DEMO_DATA_RESET", "system", "REACH-M3",
                "Super Admin reset demo database to clean DPR baseline.",
            )
            return {"ok": True}

        raise APIError(404, f"Route not found: {method} {path}")

    def _get_dashboard(self, conn: sqlite3.Connection, actor: dict[str, Any]) -> dict[str, Any]:
        eff = actor["effective_role"]
        pen = actor["pen"]
        stats = {
            "total_programmes": conn.execute("SELECT COUNT(*) c FROM programmes").fetchone()["c"],
            "published_schedules": conn.execute("SELECT COUNT(*) c FROM schedules WHERE status IN ('published','selection_generated','pending_final_list_approval','list_approved','ongoing')").fetchone()["c"],
            "pending_ed_approvals": conn.execute("SELECT COUNT(*) c FROM schedules WHERE status IN ('pending_ed_approval','pending_final_list_approval','attendance_pending_ed')").fetchone()["c"],
            "pending_oh_approvals": conn.execute(
                "SELECT COUNT(*) c FROM applications a JOIN users u ON u.pen = a.employee_pen WHERE a.status = 'pending_office_head' AND (? IN ('super_admin','director_academics','executive_director') OR u.office_head_pen = ? OR u.district = ?)",
                (eff, pen, actor["district"]),
            ).fetchone()["c"],
            "total_certificates": conn.execute(
                "SELECT COUNT(*) c FROM certificates WHERE revoked = 0" + (" AND employee_pen = ?" if eff == "employee" else ""),
                (pen,) if eff == "employee" else (),
            ).fetchone()["c"],
            "ongoing_batches": conn.execute("SELECT COUNT(*) c FROM schedules WHERE status = 'ongoing'").fetchone()["c"],
            "total_employees": conn.execute("SELECT COUNT(*) c FROM users WHERE active = 1").fetchone()["c"],
            "total_faculty": conn.execute("SELECT COUNT(*) c FROM faculty").fetchone()["c"],
            "my_applications": conn.execute("SELECT COUNT(*) c FROM applications WHERE employee_pen = ?", (pen,)).fetchone()["c"],
            "my_exams_pending": conn.execute(
                """
                SELECT COUNT(*) c FROM applications a
                JOIN schedules s ON s.id = a.schedule_id
                LEFT JOIN exam_attempts e ON e.schedule_id = a.schedule_id AND e.employee_pen = a.employee_pen AND e.exam_type = 'entrance' AND e.submitted = 1
                WHERE a.employee_pen = ? AND a.status = 'approved' AND s.status = 'published' AND e.id IS NULL
                """,
                (pen,),
            ).fetchone()["c"],
        }
        upcoming_rows = conn.execute(
            "SELECT * FROM schedules WHERE status IN ('published','selection_generated','pending_final_list_approval','list_approved','ongoing','pending_ed_approval') ORDER BY start_date ASC LIMIT 6"
        ).fetchall()
        audit_rows = conn.execute("SELECT id, timestamp, actor_name, action, summary FROM audit_logs ORDER BY timestamp DESC LIMIT 6").fetchall()
        return {
            "stats": stats,
            "upcoming_schedules": [_row_to_schedule(conn, r) for r in upcoming_rows],
            "recent_activity": [dict(r) for r in audit_rows],
        }

    def _get_schedule_detail(self, conn: sqlite3.Connection, sch_row: sqlite3.Row, actor: dict[str, Any]) -> dict[str, Any]:
        sid = sch_row["id"]
        eff = actor["effective_role"]
        schedule = _row_to_schedule(conn, sch_row)

        app_rows = conn.execute(
            """
            SELECT a.*, u.name, u.designation, u.district, u.office, u.service_years,
                   sub.name AS substitute_name, sub.designation AS substitute_designation, sub.district AS substitute_district,
                   ee.score_percent AS entrance_score, ee.submitted AS entrance_submitted, ee.auto_submitted AS entrance_auto, ee.simulated AS entrance_simulated,
                   fe.score_percent AS final_score, fe.submitted AS final_submitted,
                   c.cert_number, c.cert_type, c.revoked AS cert_revoked
            FROM applications a
            JOIN users u ON u.pen = a.employee_pen
            LEFT JOIN users sub ON sub.pen = a.substituted_by_pen
            LEFT JOIN exam_attempts ee ON ee.schedule_id = a.schedule_id AND ee.employee_pen = a.employee_pen AND ee.exam_type = 'entrance'
            LEFT JOIN exam_attempts fe ON fe.schedule_id = a.schedule_id AND fe.employee_pen = a.employee_pen AND fe.exam_type = 'final'
            LEFT JOIN certificates c ON c.schedule_id = a.schedule_id AND c.employee_pen = a.employee_pen
            WHERE a.schedule_id = ?
            ORDER BY COALESCE(a.selection_rank, 9999), COALESCE(ee.score_percent, -1) DESC, u.service_years DESC
            """,
            (sid,),
        ).fetchall()

        applications = []
        for r in app_rows:
            if eff == "employee" and r["employee_pen"] != actor["pen"]:
                continue
            applications.append(
                {
                    "id": r["id"],
                    "schedule_id": r["schedule_id"],
                    "employee_pen": r["employee_pen"],
                    "name": r["name"],
                    "designation": r["designation"],
                    "district": r["district"],
                    "office": r["office"],
                    "service_years": r["service_years"],
                    "application_type": r["application_type"],
                    "status": r["status"],
                    "selection_outcome": r["selection_outcome"],
                    "selection_rank": r["selection_rank"],
                    "override_reason": r["override_reason"],
                    "override_by_pen": r["override_by_pen"],
                    "attendance_status": r["attendance_status"],
                    "attendance_note": r["attendance_note"],
                    "substituted_by_pen": r["substituted_by_pen"],
                    "substitute_name": r["substitute_name"],
                    "substitute_designation": r["substitute_designation"],
                    "entrance_score": r["entrance_score"],
                    "entrance_submitted": bool(r["entrance_submitted"]),
                    "entrance_auto": bool(r["entrance_auto"]),
                    "final_score": r["final_score"],
                    "final_submitted": bool(r["final_submitted"]),
                    "cert_number": r["cert_number"],
                    "cert_type": r["cert_type"],
                    "cert_revoked": bool(r["cert_revoked"]) if r["cert_revoked"] is not None else False,
                }
            )

        sel_row = conn.execute(
            "SELECT * FROM selection_runs WHERE schedule_id = ? ORDER BY executed_at DESC LIMIT 1",
            (sid,),
        ).fetchone()
        latest_selection = None
        if sel_row and eff in ("super_admin", "executive_director", "director_academics"):
            latest_selection = {
                "id": sel_row["id"],
                "executed_at": sel_row["executed_at"],
                "executed_by_pen": sel_row["executed_by_pen"],
                "config_snapshot": json.loads(sel_row["config_snapshot_json"]),
                "result": json.loads(sel_row["result_json"]),
            }

        fb_submitted = conn.execute(
            "SELECT 1 FROM feedback_submissions WHERE schedule_id = ? AND employee_pen = ?",
            (sid, actor["pen"]),
        ).fetchone() is not None

        return {
            "schedule": schedule,
            "applications": applications,
            "latest_selection": latest_selection,
            "my_feedback_submitted": fb_submitted,
        }

    def _handle_schedule_action(
        self,
        conn: sqlite3.Connection,
        actor: dict[str, Any],
        method: str,
        sid: str,
        action: str,
    ) -> Any:
        row = conn.execute("SELECT * FROM schedules WHERE id = ?", (sid,)).fetchone()
        if not row:
            raise APIError(404, "Schedule not found")
        body = self._read_json() if method in ("POST", "PUT", "PATCH") else {}
        now = utc_now_iso()

        if action == "forward-schedule" and method == "POST":
            self._require_roles(actor, {"director_academics", "super_admin"})
            if row["status"] != "draft":
                raise APIError(400, "Only draft schedules can be forwarded for approval.")
            conn.execute("UPDATE schedules SET status='pending_ed_approval', updated_at=? WHERE id=?", (now, sid))
            log_audit(conn, actor["pen"], actor["name"], actor["real_role"], "SCHEDULE_FORWARDED", "schedule", sid, f"Forwarded schedule {row['title']} to Executive Director.", {"status": row["status"]}, {"status": "pending_ed_approval"}, preview_role=actor["preview_role"])
            create_notification(conn, "Schedule Awaiting Signature", f"{row['title']} is ready for Executive Director digital signature.", "approval", schedule_id=sid, target_role="executive_director")
            return {"schedule": _row_to_schedule(conn, conn.execute("SELECT * FROM schedules WHERE id=?", (sid,)).fetchone())}

        if action == "approve-schedule" and method == "POST":
            self._require_roles(actor, {"executive_director", "super_admin"})
            if row["status"] != "pending_ed_approval":
                raise APIError(400, "Schedule is not awaiting Executive Director approval.")
            decision = str(body.get("decision") or "approve")
            if decision == "reject":
                reason = str(body.get("reason") or "Returned for revision").strip()
                conn.execute("UPDATE schedules SET status='draft', updated_at=? WHERE id=?", (now, sid))
                log_audit(conn, actor["pen"], actor["name"], actor["real_role"], "SCHEDULE_REJECTED", "schedule", sid, f"Returned {row['title']} to draft. Reason: {reason}", {"status": "pending_ed_approval"}, {"status": "draft", "reason": reason}, preview_role=actor["preview_role"])
                return {"schedule": _row_to_schedule(conn, conn.execute("SELECT * FROM schedules WHERE id=?", (sid,)).fetchone())}
            sig = {
                "signed_by_pen": actor["pen"],
                "signed_by_name": actor["name"],
                "signed_by_role": actor["real_role"],
                "signed_at": now,
                "hash": compute_signature_hash({"schedule": sid, "stage": "schedule", "by": actor["pen"], "at": now}),
            }
            conn.execute("UPDATE schedules SET status='published', schedule_signature_json=?, updated_at=? WHERE id=?", (json.dumps(sig), now, sid))
            log_audit(conn, actor["pen"], actor["name"], actor["real_role"], "SCHEDULE_APPROVED", "schedule", sid, f"Digitally signed & published {row['title']} ({sig['hash']}).", {"status": "pending_ed_approval"}, {"status": "published", "signature_hash": sig["hash"]}, preview_role=actor["preview_role"])
            create_notification(conn, "New Training Published", f"{row['title']} ({row['start_date']} to {row['end_date']}) is now open for applications.", "schedule", schedule_id=sid, target_role="employee")
            return {"schedule": _row_to_schedule(conn, conn.execute("SELECT * FROM schedules WHERE id=?", (sid,)).fetchone())}

        if action == "simulate-scores" and method == "POST":
            self._require_roles(actor, {"director_academics", "super_admin"})
            exam_type = str(body.get("exam_type") or "entrance")
            if exam_type not in ("entrance", "final"):
                raise APIError(400, "Invalid exam_type")
            if exam_type == "entrance":
                apps = conn.execute("SELECT * FROM applications WHERE schedule_id = ? AND status = 'approved'", (sid,)).fetchall()
            else:
                apps = conn.execute("SELECT * FROM applications WHERE schedule_id = ? AND attendance_status IN ('present','substituted')", (sid,)).fetchall()
            updated_count = 0
            for app in apps:
                target_pen = app["substituted_by_pen"] if (exam_type == "final" and app["attendance_status"] == "substituted" and app["substituted_by_pen"]) else app["employee_pen"]
                existing = conn.execute("SELECT id, submitted FROM exam_attempts WHERE schedule_id=? AND employee_pen=? AND exam_type=?", (sid, target_pen, exam_type)).fetchone()
                if existing and existing["submitted"]:
                    continue
                score = random.choice([35, 48, 56, 64, 70, 74, 78, 82, 85, 88, 92]) if exam_type == "final" else random.randint(45, 94)
                total = row["entrance_total_marks"] if exam_type == "entrance" else row["final_total_marks"]
                raw = round(score * total / 100.0, 1)
                if existing:
                    conn.execute("UPDATE exam_attempts SET submitted=1, submitted_at=?, simulated=1, auto_submitted=0, score_percent=?, raw_score=?, total_marks=?, remaining_seconds=0 WHERE id=?", (now, score, raw, total, existing["id"]))
                else:
                    conn.execute("INSERT INTO exam_attempts (id, schedule_id, employee_pen, exam_type, answers_json, started_at, last_saved_at, remaining_seconds, submitted, submitted_at, auto_submitted, simulated, score_percent, raw_score, total_marks) VALUES (?, ?, ?, ?, '{}', ?, ?, 0, 1, ?, 0, 1, ?, ?, ?)", (f"EX-{secrets.token_hex(4).upper()}", target_pen, now, now, now, score, raw, total))
                updated_count += 1
            log_audit(conn, actor["pen"], actor["name"], actor["real_role"], "SCORES_SIMULATED", "schedule", sid, f"Simulated {exam_type} exam scores for {updated_count} candidates (demo test mode).", None, {"exam_type": exam_type, "count": updated_count}, preview_role=actor["preview_role"])
            return {"simulated_count": updated_count}

        if action == "auto-submit-missed" and method == "POST":
            self._require_roles(actor, {"director_academics", "super_admin"})
            apps = conn.execute("SELECT employee_pen FROM applications WHERE schedule_id = ? AND status = 'approved'", (sid,)).fetchall()
            auto_count = 0
            for app in apps:
                existing = conn.execute("SELECT id, submitted FROM exam_attempts WHERE schedule_id=? AND employee_pen=? AND exam_type='entrance'", (sid, app["employee_pen"])).fetchone()
                if existing and existing["submitted"]:
                    continue
                if existing:
                    conn.execute("UPDATE exam_attempts SET submitted=1, submitted_at=?, auto_submitted=1, score_percent=0, raw_score=0, total_marks=?, remaining_seconds=0 WHERE id=?", (now, row["entrance_total_marks"], existing["id"]))
                else:
                    conn.execute("INSERT INTO exam_attempts (id, schedule_id, employee_pen, exam_type, answers_json, started_at, last_saved_at, remaining_seconds, submitted, submitted_at, auto_submitted, simulated, score_percent, raw_score, total_marks) VALUES (?, ?, ?, 'entrance', '{}', ?, ?, 0, 1, ?, 1, 0, 0, 0, ?)", (f"EX-{secrets.token_hex(4).upper()}", app["employee_pen"], now, now, now, row["entrance_total_marks"]))
                auto_count += 1
            log_audit(conn, actor["pen"], actor["name"], actor["real_role"], "AUTO_SUBMIT_MISSED", "schedule", sid, f"Auto-submitted {auto_count} missed entrance tests with score 0.", None, {"count": auto_count}, preview_role=actor["preview_role"])
            return {"auto_submitted_count": auto_count}

        if action == "run-selection" and method == "POST":
            self._require_roles(actor, {"director_academics", "super_admin"})
            if row["status"] not in ("published", "selection_generated"):
                raise APIError(400, "Selection engine can only run on published or unfinalized selection schedules.")
            cfg = get_config(conn)
            cooling_months = int(body.get("cooling_off_months", cfg["cooling_off_months"]))
            quota = int(body.get("district_quota", cfg["district_quota"]))

            app_rows = conn.execute(
                """
                SELECT a.id AS app_id, a.employee_pen, u.name, u.designation, u.district, u.office, u.service_years,
                       ee.score_percent AS entrance_score, ee.auto_submitted
                FROM applications a
                JOIN users u ON u.pen = a.employee_pen
                LEFT JOIN exam_attempts ee ON ee.schedule_id = a.schedule_id AND ee.employee_pen = a.employee_pen AND ee.exam_type = 'entrance' AND ee.submitted = 1
                WHERE a.schedule_id = ? AND a.status = 'approved'
                """,
                (sid,),
            ).fetchall()
            if not app_rows:
                raise APIError(400, "No approved candidates available for selection.")

            # Find each candidate's most recent completed contact training date prior to this schedule
            recent_rows = conn.execute(
                """
                SELECT c.employee_pen, MAX(s.end_date) AS last_end
                FROM certificates c
                JOIN schedules s ON s.id = c.schedule_id
                WHERE c.schedule_id != ? AND c.revoked = 0
                GROUP BY c.employee_pen
                """,
                (sid,),
            ).fetchall()
            recent_map = {r["employee_pen"]: r["last_end"] for r in recent_rows}

            candidates = [dict(r) for r in app_rows]
            result = run_four_stage_selection(
                candidates=candidates,
                recent_training_by_pen=recent_map,
                schedule_start_date=row["start_date"],
                seats=row["seats"],
                cooling_off_months=cooling_months,
                district_quota=quota,
            )

            # Persist run snapshot and update application outcomes
            run_id = f"SEL-{secrets.token_hex(4).upper()}"
            conn.execute(
                "INSERT INTO selection_runs (id, schedule_id, executed_by_pen, executed_at, config_snapshot_json, result_json) VALUES (?, ?, ?, ?, ?, ?)",
                (run_id, sid, actor["pen"], now, json.dumps(result["parameters"]), json.dumps(result)),
            )
            for pen, meta in result["outcome_map"].items():
                conn.execute(
                    "UPDATE applications SET selection_outcome=?, selection_rank=?, override_reason=NULL, override_by_pen=NULL, override_at=NULL, updated_at=? WHERE schedule_id=? AND employee_pen=?",
                    (meta["outcome"], meta["rank"], now, sid, pen),
                )
            conn.execute("UPDATE schedules SET status='selection_generated', updated_at=? WHERE id=?", (now, sid))
            log_audit(
                conn, actor["pen"], actor["name"], actor["real_role"],
                "SELECTION_EXECUTED", "schedule", sid,
                f"Executed 4-stage selection on {row['title']}: {result['counts']['final_selected']}/{row['seats']} selected (quota={quota}, cooling-off={cooling_months}m).",
                None, result["counts"], preview_role=actor["preview_role"],
            )
            return {"run_id": run_id, "selection": result}

        if action == "override-candidate" and method == "POST":
            self._require_roles(actor, {"director_academics", "super_admin"})
            if row["status"] != "selection_generated":
                raise APIError(400, "Manual overrides are allowed during Director scrutiny before final approval.")
            target_pen = str(body.get("employee_pen") or "").strip()
            override_type = str(body.get("override_type") or "").strip()
            reason = str(body.get("reason") or "").strip()
            if override_type not in ("add", "remove"):
                raise APIError(400, "override_type must be 'add' or 'remove'.")
            if len(reason) < 8:
                raise APIError(400, "A detailed justification (at least 8 characters) is mandatory for every manual override.")
            app = conn.execute("SELECT * FROM applications WHERE schedule_id=? AND employee_pen=?", (sid, target_pen)).fetchone()
            if not app:
                raise APIError(404, "Candidate application not found.")
            new_outcome = "override_added" if override_type == "add" else "override_removed"
            conn.execute(
                "UPDATE applications SET selection_outcome=?, override_reason=?, override_by_pen=?, override_at=?, updated_at=? WHERE id=?",
                (new_outcome, reason, actor["pen"], now, now, app["id"]),
            )
            log_audit(
                conn, actor["pen"], actor["name"], actor["real_role"],
                "SELECTION_OVERRIDE", "application", app["id"],
                f"Manual override ({override_type}) for PEN {target_pen} on {row['title']}. Reason: {reason}",
                {"selection_outcome": app["selection_outcome"]},
                {"selection_outcome": new_outcome, "reason": reason},
                preview_role=actor["preview_role"],
            )
            return {"ok": True, "selection_outcome": new_outcome}

        if action == "forward-final-list" and method == "POST":
            self._require_roles(actor, {"director_academics", "super_admin"})
            if row["status"] != "selection_generated":
                raise APIError(400, "Run selection first before forwarding the final list.")
            conn.execute("UPDATE schedules SET status='pending_final_list_approval', updated_at=? WHERE id=?", (now, sid))
            log_audit(conn, actor["pen"], actor["name"], actor["real_role"], "FINAL_LIST_FORWARDED", "schedule", sid, f"Forwarded scrutinized participant list for {row['title']} to Executive Director.", {"status": "selection_generated"}, {"status": "pending_final_list_approval"}, preview_role=actor["preview_role"])
            create_notification(conn, "Final Participant List Ready", f"Participant list for {row['title']} awaits Executive Director digital signature.", "approval", schedule_id=sid, target_role="executive_director")
            return {"schedule": _row_to_schedule(conn, conn.execute("SELECT * FROM schedules WHERE id=?", (sid,)).fetchone())}

        if action == "approve-final-list" and method == "POST":
            self._require_roles(actor, {"executive_director", "super_admin"})
            if row["status"] != "pending_final_list_approval":
                raise APIError(400, "Final participant list is not awaiting approval.")
            sig = {
                "signed_by_pen": actor["pen"],
                "signed_by_name": actor["name"],
                "signed_by_role": actor["real_role"],
                "signed_at": now,
                "hash": compute_signature_hash({"schedule": sid, "stage": "final_list", "by": actor["pen"], "at": now}),
            }
            conn.execute("UPDATE schedules SET status='list_approved', final_list_signature_json=?, updated_at=? WHERE id=?", (json.dumps(sig), now, sid))
            selected = conn.execute(
                "SELECT employee_pen FROM applications WHERE schedule_id=? AND selection_outcome IN ('main_selected','backfill_quota','backfill_cooling_off','override_added')",
                (sid,),
            ).fetchall()
            for s in selected:
                create_notification(conn, "Selected for Contact Training", f"You have been selected for {row['title']} ({row['start_date']} to {row['end_date']}).", "selection", schedule_id=sid, target_pen=s["employee_pen"])
            log_audit(conn, actor["pen"], actor["name"], actor["real_role"], "FINAL_LIST_APPROVED", "schedule", sid, f"Digitally signed final selection list for {row['title']} ({len(selected)} trainees, {sig['hash']}).", {"status": "pending_final_list_approval"}, {"status": "list_approved", "selected": len(selected), "hash": sig["hash"]}, preview_role=actor["preview_role"])
            return {"schedule": _row_to_schedule(conn, conn.execute("SELECT * FROM schedules WHERE id=?", (sid,)).fetchone())}

        if action == "start-ongoing" and method == "POST":
            self._require_roles(actor, {"director_academics", "super_admin"})
            if row["status"] != "list_approved":
                raise APIError(400, "Only approved participant lists can start live training administration.")
            conn.execute("UPDATE schedules SET status='ongoing', updated_at=? WHERE id=?", (now, sid))
            log_audit(conn, actor["pen"], actor["name"], actor["real_role"], "TRAINING_STARTED", "schedule", sid, f"Moved {row['title']} into live Ongoing attendance mode.", {"status": "list_approved"}, {"status": "ongoing"}, preview_role=actor["preview_role"])
            return {"schedule": _row_to_schedule(conn, conn.execute("SELECT * FROM schedules WHERE id=?", (sid,)).fetchone())}

        if action == "attendance" and method == "POST":
            self._require_roles(actor, {"director_academics", "super_admin"})
            if row["status"] != "ongoing":
                raise APIError(400, "Attendance can only be updated while training is Ongoing.")
            target_pen = str(body.get("employee_pen") or "").strip()
            att_status = str(body.get("attendance_status") or "").strip()
            note = str(body.get("note") or "").strip()
            sub_pen = str(body.get("substituted_by_pen") or "").strip() or None
            if att_status not in ("present", "absent", "substituted"):
                raise APIError(400, "attendance_status must be present, absent, or substituted.")
            app = conn.execute("SELECT * FROM applications WHERE schedule_id=? AND employee_pen=?", (sid, target_pen)).fetchone()
            if not app:
                raise APIError(404, "Trainee record not found.")
            if att_status == "substituted":
                if not sub_pen:
                    raise APIError(400, "Substitute PEN is required.")
                sub_user = conn.execute("SELECT * FROM users WHERE pen=? AND active=1", (sub_pen,)).fetchone()
                if not sub_user:
                    raise APIError(404, f"Substitute PEN {sub_pen} not found in HRMS directory.")
                if sub_pen == target_pen:
                    raise APIError(400, "Substitute PEN must be different from original trainee.")
            conn.execute(
                "UPDATE applications SET attendance_status=?, attendance_note=?, substituted_by_pen=?, updated_at=? WHERE id=?",
                (att_status, note or None, sub_pen if att_status == "substituted" else None, now, app["id"]),
            )
            log_audit(conn, actor["pen"], actor["name"], actor["real_role"], "ATTENDANCE_UPDATED", "application", app["id"], f"Marked PEN {target_pen} as {att_status}" + (f" (substitute: {sub_pen})" if sub_pen else "") + (f". {note}" if note else "."), {"attendance_status": app["attendance_status"]}, {"attendance_status": att_status, "substituted_by_pen": sub_pen}, preview_role=actor["preview_role"])
            return {"ok": True}

        if action == "forward-attendance" and method == "POST":
            self._require_roles(actor, {"director_academics", "super_admin"})
            if row["status"] != "ongoing":
                raise APIError(400, "Training must be Ongoing to forward attendance.")
            conn.execute("UPDATE schedules SET status='attendance_pending_ed', updated_at=? WHERE id=?", (now, sid))
            log_audit(conn, actor["pen"], actor["name"], actor["real_role"], "ATTENDANCE_FORWARDED", "schedule", sid, f"Forwarded vetted attendance list for {row['title']} to Executive Director.", {"status": "ongoing"}, {"status": "attendance_pending_ed"}, preview_role=actor["preview_role"])
            create_notification(conn, "Attendance List Ready for Lock", f"Attendance list for {row['title']} awaits Executive Director digital signature.", "approval", schedule_id=sid, target_role="executive_director")
            return {"schedule": _row_to_schedule(conn, conn.execute("SELECT * FROM schedules WHERE id=?", (sid,)).fetchone())}

        if action == "approve-attendance" and method == "POST":
            self._require_roles(actor, {"executive_director", "super_admin"})
            if row["status"] != "attendance_pending_ed":
                raise APIError(400, "Attendance list is not awaiting Executive Director signature.")
            sig = {
                "signed_by_pen": actor["pen"],
                "signed_by_name": actor["name"],
                "signed_by_role": actor["real_role"],
                "signed_at": now,
                "hash": compute_signature_hash({"schedule": sid, "stage": "attendance", "by": actor["pen"], "at": now}),
            }
            conn.execute("UPDATE schedules SET status='attendance_locked', attendance_signature_json=?, updated_at=? WHERE id=?", (json.dumps(sig), now, sid))
            log_audit(conn, actor["pen"], actor["name"], actor["real_role"], "ATTENDANCE_APPROVED", "schedule", sid, f"Digitally signed & locked attendance for {row['title']} ({sig['hash']}). Final assessment unlocked.", {"status": "attendance_pending_ed"}, {"status": "attendance_locked", "hash": sig["hash"]}, preview_role=actor["preview_role"])
            return {"schedule": _row_to_schedule(conn, conn.execute("SELECT * FROM schedules WHERE id=?", (sid,)).fetchone())}

        if action == "issue-certificates" and method == "POST":
            self._require_roles(actor, {"director_academics", "executive_director", "super_admin"})
            if row["status"] not in ("attendance_locked", "completed"):
                raise APIError(400, "Attendance must be digitally signed & locked before issuing certificates.")
            attendees = conn.execute(
                "SELECT * FROM applications WHERE schedule_id=? AND attendance_status IN ('present','substituted')",
                (sid,),
            ).fetchall()
            issued = 0
            year = int(row["end_date"][:4]) if row["end_date"] else datetime.utcnow().year
            pass_pct = int(row["final_pass_percent"])
            for att in attendees:
                target_pen = att["substituted_by_pen"] if (att["attendance_status"] == "substituted" and att["substituted_by_pen"]) else att["employee_pen"]
                already = conn.execute("SELECT cert_number FROM certificates WHERE schedule_id=? AND employee_pen=?", (sid, target_pen)).fetchone()
                if already:
                    continue
                user = conn.execute("SELECT * FROM users WHERE pen=?", (target_pen,)).fetchone()
                if not user:
                    continue
                fe = conn.execute("SELECT score_percent FROM exam_attempts WHERE schedule_id=? AND employee_pen=? AND exam_type='final' AND submitted=1", (sid, target_pen)).fetchone()
                final_score = float(fe["score_percent"]) if fe and fe["score_percent"] is not None else 0.0
                cert_type = "completion" if final_score >= pass_pct else "participation"
                cert_no = generate_certificate_no(year)
                while conn.execute("SELECT 1 FROM certificates WHERE cert_number=?", (cert_no,)).fetchone():
                    cert_no = generate_certificate_no(year)
                conn.execute(
                    """
                    INSERT INTO certificates (
                        cert_number, schedule_id, employee_pen, employee_name, designation, district,
                        programme_code, programme_title, schedule_dates, cert_type,
                        final_score_percent, pass_threshold_percent, issued_at, issued_by_pen, revoked
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
                    """,
                    (
                        cert_no, sid, target_pen, user["name"], user["designation"], user["district"],
                        row["programme_code"], row["title"], f"{row['start_date']} to {row['end_date']}",
                        cert_type, final_score, pass_pct, now, actor["pen"],
                    ),
                )
                create_notification(
                    conn,
                    f"Certificate of {'Completion' if cert_type == 'completion' else 'Participation'} Issued",
                    f"Your QR-verifiable certificate ({cert_no}) for {row['title']} is ready in your vault.",
                    "certificate",
                    schedule_id=sid,
                    target_pen=target_pen,
                )
                issued += 1
            conn.execute("UPDATE schedules SET status='completed', updated_at=? WHERE id=?", (now, sid))
            log_audit(conn, actor["pen"], actor["name"], actor["real_role"], "CERTIFICATES_ISSUED", "schedule", sid, f"Issued {issued} QR-verifiable digital certificates for {row['title']}.", {"status": row["status"]}, {"status": "completed", "issued": issued}, preview_role=actor["preview_role"])
            return {"issued_count": issued}

        raise APIError(404, f"Unknown schedule action: {action}")

    def _list_applications(self, conn: sqlite3.Connection, actor: dict[str, Any], qs: dict[str, list[str]]) -> dict[str, Any]:
        eff = actor["effective_role"]
        pen = actor["pen"]
        query = """
            SELECT a.*, u.name, u.designation, u.district, u.office, u.service_years,
                   s.title AS schedule_title, s.programme_code, s.start_date, s.end_date, s.status AS schedule_status,
                   ee.score_percent AS entrance_score, ee.submitted AS entrance_submitted,
                   fe.score_percent AS final_score, fe.submitted AS final_submitted
            FROM applications a
            JOIN users u ON u.pen = a.employee_pen
            JOIN schedules s ON s.id = a.schedule_id
            LEFT JOIN exam_attempts ee ON ee.schedule_id = a.schedule_id AND ee.employee_pen = a.employee_pen AND ee.exam_type = 'entrance'
            LEFT JOIN exam_attempts fe ON fe.schedule_id = a.schedule_id AND fe.employee_pen = a.employee_pen AND fe.exam_type = 'final'
            WHERE 1=1
        """
        params: list[Any] = []
        if eff == "employee":
            query += " AND a.employee_pen = ?"
            params.append(pen)
        elif eff == "office_head":
            query += " AND (a.employee_pen = ? OR u.office_head_pen = ? OR u.district = ?)"
            params.extend([pen, pen, actor["district"]])
        status_filter = (qs.get("status") or [""])[0].strip()
        if status_filter:
            query += " AND a.status = ?"
            params.append(status_filter)
        query += " ORDER BY a.created_at DESC"
        rows = conn.execute(query, params).fetchall()
        return {"applications": [dict(r) for r in rows]}

    def _create_application(self, conn: sqlite3.Connection, actor: dict[str, Any], body: dict[str, Any]) -> dict[str, Any]:
        sid = str(body.get("schedule_id") or "").strip()
        sch = conn.execute("SELECT * FROM schedules WHERE id = ?", (sid,)).fetchone()
        if not sch:
            raise APIError(404, "Training schedule not found.")
        if sch["status"] != "published":
            raise APIError(400, "Applications are only accepted for published upcoming schedules.")

        app_type = str(body.get("application_type") or "self")
        target_pen = actor["pen"]
        status = "pending_office_head"

        if app_type == "direct_nomination":
            self._require_roles(actor, {"office_head", "super_admin"})
            target_pen = str(body.get("employee_pen") or "").strip()
            if not target_pen:
                raise APIError(400, "employee_pen is required for direct nomination.")
            status = "approved"
        else:
            app_type = "self"
            # Allow Office Head & others to apply for themselves as employees
            if body.get("employee_pen") and body.get("employee_pen") != actor["pen"]:
                raise APIError(403, "Self-application can only be submitted for your own PEN.")

        emp = conn.execute("SELECT * FROM users WHERE pen = ? AND active = 1", (target_pen,)).fetchone()
        if not emp:
            raise APIError(404, "Employee HRMS record not found.")

        # Duplicate check for same schedule
        dup = conn.execute("SELECT id FROM applications WHERE schedule_id = ? AND employee_pen = ?", (sid, target_pen)).fetchone()
        if dup:
            raise APIError(409, f"{emp['name']} ({target_pen}) has already applied for this batch.")

        # Real-time Validation Guard 1: Prior Attendance Check (DPR Section 5.4.3.2.2)
        prior = conn.execute(
            "SELECT cert_number, programme_title, schedule_dates FROM certificates WHERE employee_pen = ? AND programme_code = ? AND revoked = 0",
            (target_pen, sch["programme_code"]),
        ).fetchone()
        if prior:
            raise APIError(
                409,
                f"Prior Attendance Check failed: {emp['name']} already completed {prior['programme_title']} ({prior['schedule_dates']}, Cert {prior['cert_number']}).",
                {"guard": "prior_attendance"},
            )

        # Real-time Validation Guard 2: Active Overlapping Application Check (DPR Section 5.4.3.2.2)
        active_apps = conn.execute(
            """
            SELECT s.id, s.title, s.start_date, s.end_date
            FROM applications a
            JOIN schedules s ON s.id = a.schedule_id
            WHERE a.employee_pen = ? AND a.status IN ('pending_office_head','approved') AND s.status NOT IN ('completed','draft')
            """,
            (target_pen,),
        ).fetchall()
        for other in active_apps:
            if _dates_overlap(sch["start_date"], sch["end_date"], other["start_date"], other["end_date"]):
                raise APIError(
                    409,
                    f"Overlapping Application Check failed: Active application exists for {other['title']} ({other['start_date']} to {other['end_date']}).",
                    {"guard": "date_overlap"},
                )

        now = utc_now_iso()
        app_id = f"APP-{secrets.token_hex(4).upper()}"
        conn.execute(
            """
            INSERT INTO applications (
                id, schedule_id, employee_pen, application_type, status, submitted_by_pen,
                reviewed_by_pen, reviewed_at, attendance_status, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
            """,
            (
                app_id, sid, target_pen, app_type, status, actor["pen"],
                actor["pen"] if app_type == "direct_nomination" else None,
                now if app_type == "direct_nomination" else None,
                now, now,
            ),
        )
        log_audit(
            conn, actor["pen"], actor["name"], actor["real_role"],
            "DIRECT_NOMINATION" if app_type == "direct_nomination" else "APPLICATION_SUBMITTED",
            "application", app_id,
            f"{'Directly nominated' if app_type == 'direct_nomination' else 'Submitted self-application for'} {emp['name']} ({target_pen}) to {sch['title']}.",
            None, {"status": status, "schedule_id": sid}, preview_role=actor["preview_role"],
        )
        if app_type == "self" and emp["office_head_pen"]:
            create_notification(
                conn, "New Application Pending Review",
                f"{emp['name']} ({target_pen}) applied for {sch['title']}.",
                "application", schedule_id=sid, target_pen=emp["office_head_pen"],
            )
        if app_type == "direct_nomination":
            create_notification(
                conn, "Directly Nominated for Training",
                f"You were nominated by {actor['name']} for {sch['title']}. Please attempt the mandatory entrance test.",
                "nomination", schedule_id=sid, target_pen=target_pen,
            )
        return {"application_id": app_id, "status": status}

    def _decide_application(self, conn: sqlite3.Connection, actor: dict[str, Any], app_id: str, body: dict[str, Any]) -> dict[str, Any]:
        self._require_roles(actor, {"office_head", "super_admin"})
        app = conn.execute("SELECT a.*, u.name, u.office_head_pen, u.district, s.title FROM applications a JOIN users u ON u.pen=a.employee_pen JOIN schedules s ON s.id=a.schedule_id WHERE a.id=?", (app_id,)).fetchone()
        if not app:
            raise APIError(404, "Application not found.")
        if actor["effective_role"] == "office_head" and app["office_head_pen"] != actor["pen"] and app["district"] != actor["district"]:
            raise APIError(403, "You can only review applications from your own office or district.")
        decision = str(body.get("decision") or "").strip()
        if decision not in ("approve", "reject"):
            raise APIError(400, "decision must be 'approve' or 'reject'.")
        new_status = "approved" if decision == "approve" else "rejected"
        reason = str(body.get("reason") or "").strip() or None
        now = utc_now_iso()
        conn.execute(
            "UPDATE applications SET status=?, reviewed_by_pen=?, reviewed_at=?, rejection_reason=?, updated_at=? WHERE id=?",
            (new_status, actor["pen"], now, reason, now, app_id),
        )
        log_audit(
            conn, actor["pen"], actor["name"], actor["real_role"],
            "APPLICATION_APPROVED" if decision == "approve" else "APPLICATION_REJECTED",
            "application", app_id,
            f"{'Approved' if decision == 'approve' else 'Rejected'} {app['name']} ({app['employee_pen']}) for {app['title']}." + (f" Reason: {reason}" if reason else ""),
            {"status": app["status"]}, {"status": new_status, "reason": reason}, preview_role=actor["preview_role"],
        )
        create_notification(
            conn,
            f"Application {'Approved' if decision == 'approve' else 'Rejected'}",
            f"Your application for {app['title']} was {new_status} by {actor['name']}.",
            "application", schedule_id=app["schedule_id"], target_pen=app["employee_pen"],
        )
        return {"ok": True, "status": new_status}

    def _get_exam(self, conn: sqlite3.Connection, actor: dict[str, Any], sid: str, exam_type: str) -> dict[str, Any]:
        sch = conn.execute("SELECT * FROM schedules WHERE id=?", (sid,)).fetchone()
        if not sch:
            raise APIError(404, "Schedule not found.")
        pen = actor["pen"]

        # Verify eligibility (Super Admin previewing may inspect freely)
        app = conn.execute(
            "SELECT * FROM applications WHERE schedule_id=? AND (employee_pen=? OR substituted_by_pen=?)",
            (sid, pen, pen),
        ).fetchone()
        is_preview_privileged = actor["real_role"] == "super_admin" and not app
        if exam_type == "entrance":
            if not app and not is_preview_privileged:
                raise APIError(403, "You must have an approved application to take the entrance exam.")
            if app and app["status"] != "approved" and not is_preview_privileged:
                raise APIError(403, "Your application is awaiting Office Head approval.")
        else:
            if not is_preview_privileged:
                if not app or app["attendance_status"] not in ("present", "substituted"):
                    raise APIError(403, "Only confirmed attendees are eligible for the final assessment.")
                if sch["status"] not in ("attendance_locked", "completed"):
                    raise APIError(403, "Final assessment unlocks after Executive Director locks attendance.")

        attempt = conn.execute(
            "SELECT * FROM exam_attempts WHERE schedule_id=? AND employee_pen=? AND exam_type=?",
            (sid, pen, exam_type),
        ).fetchone()
        duration_min = sch["entrance_duration_minutes"] if exam_type == "entrance" else sch["final_duration_minutes"]
        total_marks = sch["entrance_total_marks"] if exam_type == "entrance" else sch["final_total_marks"]

        if not attempt:
            now = utc_now_iso()
            aid = f"EX-{secrets.token_hex(4).upper()}"
            conn.execute(
                "INSERT INTO exam_attempts (id, schedule_id, employee_pen, exam_type, answers_json, started_at, last_saved_at, remaining_seconds, submitted, auto_submitted, simulated) VALUES (?, ?, ?, ?, '{}', ?, ?, ?, 0, 0, 0)",
                (aid, sid, pen, exam_type, now, now, duration_min * 60),
            )
            log_audit(conn, pen, actor["name"], actor["real_role"], "EXAM_STARTED", "exam_attempt", aid, f"Started {exam_type} test for {sch['title']} (single-attempt lock active).", None, {"duration_minutes": duration_min}, preview_role=actor["preview_role"])
            attempt = conn.execute("SELECT * FROM exam_attempts WHERE id=?", (aid,)).fetchone()

        q_rows = conn.execute(
            "SELECT id, prompt, options_json, marks FROM question_bank WHERE programme_code=? ORDER BY id LIMIT 10",
            (sch["programme_code"],),
        ).fetchall()
        questions = [
            {"id": q["id"], "prompt": q["prompt"], "options": json.loads(q["options_json"]), "marks": q["marks"]}
            for q in q_rows
        ]
        return {
            "schedule": {
                "id": sch["id"],
                "title": sch["title"],
                "programme_code": sch["programme_code"],
                "duration_minutes": duration_min,
                "total_marks": total_marks,
                "pass_percent": sch["final_pass_percent"],
            },
            "exam_type": exam_type,
            "questions": questions,
            "attempt": {
                "id": attempt["id"],
                "answers": json.loads(attempt["answers_json"]),
                "started_at": attempt["started_at"],
                "last_saved_at": attempt["last_saved_at"],
                "remaining_seconds": attempt["remaining_seconds"],
                "submitted": bool(attempt["submitted"]),
                "submitted_at": attempt["submitted_at"],
                "auto_submitted": bool(attempt["auto_submitted"]),
                "simulated": bool(attempt["simulated"]),
                "score_percent": attempt["score_percent"],
                "raw_score": attempt["raw_score"],
                "total_marks": attempt["total_marks"],
            },
        }

    def _save_exam_draft(self, conn: sqlite3.Connection, actor: dict[str, Any], sid: str, exam_type: str, body: dict[str, Any]) -> dict[str, Any]:
        attempt = conn.execute(
            "SELECT * FROM exam_attempts WHERE schedule_id=? AND employee_pen=? AND exam_type=?",
            (sid, actor["pen"], exam_type),
        ).fetchone()
        if not attempt:
            raise APIError(404, "No active exam session found.")
        if attempt["submitted"]:
            raise APIError(409, "Exam already submitted and locked.")
        answers = body.get("answers") or {}
        if not isinstance(answers, dict):
            raise APIError(400, "answers must be an object mapping question id to option index.")
        rem = max(0, int(body.get("remaining_seconds", attempt["remaining_seconds"])))
        now = utc_now_iso()
        conn.execute(
            "UPDATE exam_attempts SET answers_json=?, remaining_seconds=?, last_saved_at=? WHERE id=?",
            (json.dumps(answers), rem, now, attempt["id"]),
        )
        return {"ok": True, "last_saved_at": now, "remaining_seconds": rem}

    def _submit_exam(self, conn: sqlite3.Connection, actor: dict[str, Any], sid: str, exam_type: str, body: dict[str, Any]) -> dict[str, Any]:
        sch = conn.execute("SELECT * FROM schedules WHERE id=?", (sid,)).fetchone()
        if not sch:
            raise APIError(404, "Schedule not found.")
        attempt = conn.execute(
            "SELECT * FROM exam_attempts WHERE schedule_id=? AND employee_pen=? AND exam_type=?",
            (sid, actor["pen"], exam_type),
        ).fetchone()
        if not attempt:
            raise APIError(404, "No active exam session found.")
        if attempt["submitted"]:
            raise APIError(409, "Single-attempt policy: This exam has already been submitted.")

        answers = body.get("answers") if isinstance(body.get("answers"), dict) else json.loads(attempt["answers_json"])
        auto_submitted = bool(body.get("auto_submitted", False))
        q_rows = conn.execute("SELECT id, correct_index FROM question_bank WHERE programme_code=? ORDER BY id LIMIT 10", (sch["programme_code"],)).fetchall()
        correct = 0
        for q in q_rows:
            chosen = answers.get(q["id"])
            if chosen is not None and int(chosen) == int(q["correct_index"]):
                correct += 1
        total_q = max(1, len(q_rows))
        score_pct = round((correct / total_q) * 100.0, 2)
        total_marks = sch["entrance_total_marks"] if exam_type == "entrance" else sch["final_total_marks"]
        raw_score = round((score_pct / 100.0) * total_marks, 1)
        now = utc_now_iso()
        conn.execute(
            "UPDATE exam_attempts SET answers_json=?, remaining_seconds=0, submitted=1, submitted_at=?, last_saved_at=?, auto_submitted=?, score_percent=?, raw_score=?, total_marks=? WHERE id=?",
            (json.dumps(answers), now, now, 1 if auto_submitted else 0, score_pct, raw_score, total_marks, attempt["id"]),
        )
        log_audit(
            conn, actor["pen"], actor["name"], actor["real_role"],
            "EXAM_SUBMITTED", "exam_attempt", attempt["id"],
            f"Submitted {exam_type} test for {sch['title']} (score={score_pct}%, auto={auto_submitted}).",
            {"submitted": False}, {"submitted": True, "score_percent": score_pct, "correct": correct, "total": total_q},
            preview_role=actor["preview_role"],
        )
        return {"score_percent": score_pct, "raw_score": raw_score, "total_marks": total_marks, "correct": correct, "total_questions": total_q, "submitted_at": now}

    def _submit_feedback(self, conn: sqlite3.Connection, actor: dict[str, Any], body: dict[str, Any]) -> dict[str, Any]:
        sid = str(body.get("schedule_id") or "").strip()
        sch = conn.execute("SELECT id, title FROM schedules WHERE id=?", (sid,)).fetchone()
        if not sch:
            raise APIError(404, "Schedule not found.")
        already = conn.execute("SELECT 1 FROM feedback_submissions WHERE schedule_id=? AND employee_pen=?", (sid, actor["pen"])).fetchone()
        if already:
            raise APIError(409, "You have already submitted anonymous feedback for this programme.")
        ratings = {}
        for k in ("content_rating", "faculty_rating", "logistics_rating", "overall_rating"):
            try:
                v = int(body.get(k, 0))
            except (TypeError, ValueError):
                raise APIError(400, f"Invalid rating for {k}")
            if v < 1 or v > 5:
                raise APIError(400, f"{k} must be between 1 and 5.")
            ratings[k] = v
        comments = str(body.get("comments") or "").strip()[:1000]
        now = utc_now_iso()
        # Store response WITHOUT employee_pen for strict anonymity
        conn.execute(
            "INSERT INTO feedback_responses (id, schedule_id, content_rating, faculty_rating, logistics_rating, overall_rating, comments, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (f"FBR-{secrets.token_hex(4).upper()}", sid, ratings["content_rating"], ratings["faculty_rating"], ratings["logistics_rating"], ratings["overall_rating"], comments, now),
        )
        # Separate marker table solely prevents duplicates
        conn.execute("INSERT INTO feedback_submissions (schedule_id, employee_pen, submitted_at) VALUES (?, ?, ?)", (sid, actor["pen"], now))
        log_audit(conn, "ANONYMOUS", "Anonymized Feedback", "employee", "FEEDBACK_SUBMITTED", "schedule", sid, f"Received anonymized post-training evaluation for {sch['title']}.")
        return {"ok": True}

    def _get_feedback_summary(self, conn: sqlite3.Connection, actor: dict[str, Any]) -> dict[str, Any]:
        eff = actor["effective_role"]
        submitted_ids = [
            r["schedule_id"] for r in conn.execute("SELECT schedule_id FROM feedback_submissions WHERE employee_pen=?", (actor["pen"],)).fetchall()
        ]
        completed_schedules = conn.execute(
            "SELECT id, title, programme_code, start_date, end_date FROM schedules WHERE status IN ('completed','attendance_locked') ORDER BY end_date DESC"
        ).fetchall()
        agg_rows = conn.execute(
            """
            SELECT s.id AS schedule_id, s.title, s.programme_code,
                   COUNT(f.id) AS responses,
                   ROUND(AVG(f.content_rating), 2) AS avg_content,
                   ROUND(AVG(f.faculty_rating), 2) AS avg_faculty,
                   ROUND(AVG(f.logistics_rating), 2) AS avg_logistics,
                   ROUND(AVG(f.overall_rating), 2) AS avg_overall
            FROM schedules s
            LEFT JOIN feedback_responses f ON f.schedule_id = s.id
            WHERE s.status IN ('completed','attendance_locked')
            GROUP BY s.id
            ORDER BY s.end_date DESC
            """
        ).fetchall()
        comments = []
        if eff in ("super_admin", "executive_director", "director_academics"):
            crows = conn.execute(
                "SELECT f.schedule_id, s.title, f.overall_rating, f.comments, f.submitted_at FROM feedback_responses f JOIN schedules s ON s.id = f.schedule_id WHERE f.comments != '' ORDER BY f.submitted_at DESC LIMIT 30"
            ).fetchall()
            comments = [dict(r) for r in crows]
        return {
            "submitted_schedule_ids": submitted_ids,
            "completed_schedules": [dict(r) for r in completed_schedules],
            "aggregates": [dict(r) for r in agg_rows],
            "anonymous_comments": comments,
        }

    def _get_hr_analytics(self, conn: sqlite3.Connection) -> dict[str, Any]:
        # 1. Organizational Skill Gaps (Application demand vs avg entrance score)
        skill_gaps = conn.execute(
            """
            SELECT p.code, p.name, COUNT(a.id) AS applicants,
                   ROUND(COALESCE(AVG(ee.score_percent), 0), 1) AS avg_entrance_score
            FROM schedules s
            JOIN programmes p ON p.code = s.programme_code
            LEFT JOIN applications a ON a.schedule_id = s.id
            LEFT JOIN exam_attempts ee ON ee.schedule_id = s.id AND ee.employee_pen = a.employee_pen AND ee.exam_type = 'entrance' AND ee.submitted = 1
            GROUP BY p.code
            ORDER BY applicants DESC
            """
        ).fetchall()

        # 2. Training ROI / Knowledge Lift (pre-training entrance vs post-training final)
        knowledge_lift = conn.execute(
            """
            SELECT s.id, s.title, s.programme_code,
                   COUNT(DISTINCT fe.employee_pen) AS assessed_count,
                   ROUND(AVG(ee.score_percent), 1) AS avg_pre_score,
                   ROUND(AVG(fe.score_percent), 1) AS avg_post_score,
                   ROUND(AVG(fe.score_percent) - AVG(ee.score_percent), 1) AS knowledge_lift
            FROM schedules s
            JOIN exam_attempts fe ON fe.schedule_id = s.id AND fe.exam_type = 'final' AND fe.submitted = 1
            LEFT JOIN exam_attempts ee ON ee.schedule_id = s.id AND ee.employee_pen = fe.employee_pen AND ee.exam_type = 'entrance' AND ee.submitted = 1
            GROUP BY s.id
            """
        ).fetchall()

        # 3. Talent Identification (high scorers >= 75% skipped by quota or cooling-off)
        talent_pool = conn.execute(
            """
            SELECT u.pen, u.name, u.designation, u.district,
                   ROUND(AVG(ee.score_percent), 1) AS avg_score,
                   COUNT(CASE WHEN a.selection_outcome IN ('skipped_quota','cooling_off_waitlist') THEN 1 END) AS times_skipped,
                   COUNT(ee.id) AS tests_taken
            FROM users u
            JOIN exam_attempts ee ON ee.employee_pen = u.pen AND ee.exam_type = 'entrance' AND ee.submitted = 1
            LEFT JOIN applications a ON a.employee_pen = u.pen AND a.schedule_id = ee.schedule_id
            GROUP BY u.pen
            HAVING avg_score >= 75
            ORDER BY times_skipped DESC, avg_score DESC
            LIMIT 10
            """
        ).fetchall()

        # 4. Managerial Engagement (Office Heads approvals + direct nominations)
        manager_engagement = conn.execute(
            """
            SELECT oh.pen, oh.name, oh.district, oh.office,
                   COUNT(DISTINCT a_rev.id) AS reviewed_count,
                   COUNT(DISTINCT a_nom.id) AS direct_nominations
            FROM users oh
            LEFT JOIN applications a_rev ON a_rev.reviewed_by_pen = oh.pen
            LEFT JOIN applications a_nom ON a_nom.submitted_by_pen = oh.pen AND a_nom.application_type = 'direct_nomination'
            WHERE oh.role = 'office_head'
            GROUP BY oh.pen
            ORDER BY (COUNT(DISTINCT a_rev.id) + COUNT(DISTINCT a_nom.id)) DESC
            """
        ).fetchall()

        # 5. District participation counts
        district_stats = conn.execute(
            """
            SELECT u.district,
                   COUNT(DISTINCT a.id) AS total_applications,
                   COUNT(DISTINCT c.cert_number) AS certificates_earned
            FROM users u
            LEFT JOIN applications a ON a.employee_pen = u.pen
            LEFT JOIN certificates c ON c.employee_pen = u.pen AND c.revoked = 0
            WHERE u.role = 'employee'
            GROUP BY u.district
            ORDER BY total_applications DESC, certificates_earned DESC
            """
        ).fetchall()

        return {
            "skill_gaps": [dict(r) for r in skill_gaps],
            "knowledge_lift": [dict(r) for r in knowledge_lift],
            "talent_pool": [dict(r) for r in talent_pool],
            "manager_engagement": [dict(r) for r in manager_engagement],
            "district_participation": [dict(r) for r in district_stats],
        }


def main() -> None:
    _bootstrap_db()
    host = os.environ.get("PYTHON_HOST", "127.0.0.1")
    port = int(os.environ.get("PYTHON_PORT", "8000"))
    server = ThreadingHTTPServer((host, port), ReachHandler)
    print(f"REACH Python 3.11 API listening on http://{host}:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
