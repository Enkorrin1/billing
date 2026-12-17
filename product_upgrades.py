"""Product upgrades: low-deposit alerts, monthly PDF reports, SLA traffic light,
morning digest, canned responses, and passwordless Magic Link login."""

from __future__ import annotations

import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone
from io import BytesIO
from typing import Any

from fastapi import HTTPException, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field


LOW_DEPOSIT_DEFAULT_RUB = 15000
SLA_WARN_MINUTES = 15
SLA_CRITICAL_MINUTES = 60
MAGIC_LINK_TTL_HOURS = 24


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _now_iso() -> str:
    return _now().isoformat(timespec="seconds")


def _parse_iso(val: str | None) -> datetime | None:
    if not val:
        return None
    try:
        dt = datetime.fromisoformat(val)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def init_schema(conn) -> None:
    conn.execute(
        """CREATE TABLE IF NOT EXISTS reply_templates (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            shortcut TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            body TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'general',
            estimated_hours REAL,
            created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )"""
    )
    conn.execute(
        """CREATE TABLE IF NOT EXISTS magic_links (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            token_hash TEXT NOT NULL UNIQUE,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            redirect_path TEXT NOT NULL DEFAULT '/',
            expires_at TEXT NOT NULL,
            used_at TEXT,
            created_at TEXT NOT NULL
        )"""
    )
    conn.execute(
        """CREATE TABLE IF NOT EXISTS low_deposit_alerts (
            organization_id INTEGER PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
            last_alerted_at TEXT NOT NULL,
            balance_rub REAL NOT NULL
        )"""
    )
    conn.execute(
        """CREATE TABLE IF NOT EXISTS topup_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
            requested_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            amount_rub REAL NOT NULL,
            note TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'new',
            created_at TEXT NOT NULL
        )"""
    )


def generate_monthly_pdf(conn, organization_id: int, month: str) -> bytes:
    """Build a monthly work & balance PDF report using reportlab."""
    org = conn.execute("SELECT * FROM organizations WHERE id=?", (organization_id,)).fetchone()
    if not org:
        raise HTTPException(404, "Компания не найдена")

    # Gather tickets updated/created in that YYYY-MM month
    like_month = f"{month}%"
    tickets = conn.execute(
        """SELECT *
        FROM tickets
        WHERE organization_id=? AND (created_at LIKE ? OR updated_at LIKE ?)
        ORDER BY id ASC""",
        (organization_id, like_month, like_month),
    ).fetchall()

    balance_rub = 0.0
    if "deposit_balance_rub" in org.keys():
        balance_rub = float(org["deposit_balance_rub"] or 0)

    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas

    buf = BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    width, height = A4
    y = height - 50

    c.setFont("Helvetica-Bold", 16)
    c.drawString(40, y, f"Monthly Report: {month}")
    y -= 24
    c.setFont("Helvetica", 11)
    c.drawString(40, y, f"Organization ID: {org['id']} | Balance: {balance_rub:,.0f} RUB")
    y -= 20
    c.drawString(40, y, f"Generated at: {_now_iso()}")
    y -= 28

    c.setFont("Helvetica-Bold", 12)
    c.drawString(40, y, f"Tickets ({len(tickets)}):")
    y -= 18
    c.setFont("Helvetica", 10)
    total_hours = 0.0
    for t in tickets:
        tkeys = t.keys()
        hrs = float((t["estimate_hours"] if "estimate_hours" in tkeys else None) or (t["estimated_hours"] if "estimated_hours" in tkeys else None) or 0)
        total_hours += hrs
        line = f"#{t['id']} [{t['status']}] ({hrs:.1f} h) - {str(t['title'])[:70]}"
        c.drawString(48, y, line)
        y -= 15
        if y < 60:
            c.showPage()
            c.setFont("Helvetica", 10)
            y = height - 50

    y -= 10
    c.setFont("Helvetica-Bold", 11)
    c.drawString(40, y, f"Total estimated hours: {total_hours:.1f} h")
    c.showPage()
    c.save()
    return buf.getvalue()


def compute_sla_overview(conn) -> dict[str, Any]:
    """Compute 'who is waiting for whom' and SLA traffic light for chats and active tickets."""
    now_dt = _now()
    chats = conn.execute(
        """SELECT c.id, COALESCE(o.name, u.name) AS name, c.assignee_id,
            (SELECT m.created_at FROM chat_messages m WHERE m.chat_id=c.id ORDER BY m.id DESC LIMIT 1) AS last_at,
            (SELECT u2.role FROM chat_messages m JOIN users u2 ON u2.id=m.author_id WHERE m.chat_id=c.id ORDER BY m.id DESC LIMIT 1) AS last_role
        FROM chats c
        JOIN users u ON u.id=c.customer_id
        LEFT JOIN organizations o ON o.id=c.organization_id
        ORDER BY c.updated_at DESC LIMIT 100"""
    ).fetchall()

    chat_items: list[dict[str, Any]] = []
    for ch in chats:
        if not ch["last_at"]:
            continue
        last_dt = _parse_iso(ch["last_at"])
        wait_min = int((now_dt - last_dt).total_seconds() // 60) if last_dt else 0
        waiting_for = "staff" if ch["last_role"] == "customer" else "customer"
        if waiting_for == "staff":
            level = "critical" if wait_min >= SLA_CRITICAL_MINUTES else ("warn" if wait_min >= SLA_WARN_MINUTES else "ok")
        else:
            level = "ok"
        chat_items.append(
            {
                "chat_id": ch["id"],
                "name": ch["name"],
                "assignee_id": ch["assignee_id"],
                "waiting_for": waiting_for,
                "wait_minutes": max(0, wait_min),
                "level": level,
            }
        )

    tickets = conn.execute(
        """SELECT t.id, t.title, t.status, t.assignee_id, t.updated_at, t.delivery_due_at,
            COALESCE(o.name, u.name) AS customer_name
        FROM tickets t
        JOIN users u ON u.id=t.customer_id
        LEFT JOIN organizations o ON o.id=t.organization_id
        WHERE t.status NOT IN ('closed')
        ORDER BY t.updated_at ASC LIMIT 100"""
    ).fetchall()

    ticket_items: list[dict[str, Any]] = []
    for t in tickets:
        upd_dt = _parse_iso(t["updated_at"])
        wait_min = int((now_dt - upd_dt).total_seconds() // 60) if upd_dt else 0
        due_dt = _parse_iso(t["delivery_due_at"])
        overdue = bool(due_dt and due_dt < now_dt)
        waiting_for = "customer" if t["status"] in ("waiting", "done") else "staff"
        level = "critical" if overdue else ("warn" if waiting_for == "staff" and wait_min >= 240 else "ok")
        ticket_items.append(
            {
                "ticket_id": t["id"],
                "title": t["title"],
                "customer_name": t["customer_name"],
                "status": t["status"],
                "waiting_for": waiting_for,
                "wait_minutes": max(0, wait_min),
                "overdue": overdue,
                "level": level,
            }
        )

    return {
        "generated_at": _now_iso(),
        "chats_needing_reply": [c for c in chat_items if c["waiting_for"] == "staff" and c["level"] != "ok"],
        "chats": chat_items,
        "tickets": ticket_items,
    }


def build_morning_digest(conn) -> dict[str, Any]:
    sla = compute_sla_overview(conn)
    overdue_tickets = [t for t in sla["tickets"] if t["overdue"]]
    stale_done = [t for t in sla["tickets"] if t["status"] == "done" and t["wait_minutes"] >= 48 * 60]
    waiting_chats = sla["chats_needing_reply"]

    lines = ["Утренний дайджест команды:"]
    lines.append(f"• Чаты без ответа (> {SLA_WARN_MINUTES} мин): {len(waiting_chats)}")
    lines.append(f"• Просроченные заявки: {len(overdue_tickets)}")
    lines.append(f"• На проверке у клиента > 48 ч: {len(stale_done)}")
    for c in waiting_chats[:5]:
        lines.append(f"  - Чат «{c['name']}»: ждёт {c['wait_minutes']} мин")
    for t in overdue_tickets[:5]:
        lines.append(f"  - Заявка №{t['ticket_id']} ({t['customer_name']}): {t['title']}")

    return {
        "generated_at": _now_iso(),
        "waiting_chats_count": len(waiting_chats),
        "overdue_tickets_count": len(overdue_tickets),
        "stale_done_count": len(stale_done),
        "text": "\n".join(lines),
    }


def check_low_deposits(conn, core, threshold_rub: float | None = None) -> int:
    """Send a gentle low-deposit alert into company chat at most once per 7 days."""
    limit_rub = threshold_rub if threshold_rub is not None else float(os.getenv("LOW_DEPOSIT_THRESHOLD_RUB", LOW_DEPOSIT_DEFAULT_RUB))
    if limit_rub <= 0:
        return 0
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(organizations)").fetchall()}
    if "deposit_balance_rub" not in cols:
        return 0

    orgs = conn.execute(
        "SELECT id, name, deposit_balance_rub FROM organizations WHERE deposit_balance_rub < ?",
        (limit_rub,),
    ).fetchall()
    admin_row = conn.execute("SELECT * FROM users WHERE role='admin' AND active=1 ORDER BY id LIMIT 1").fetchone()
    if not admin_row:
        return 0
    admin_user = dict(admin_row)

    sent = 0
    cutoff = _now() - timedelta(days=7)
    for org in orgs:
        prev = conn.execute(
            "SELECT last_alerted_at FROM low_deposit_alerts WHERE organization_id=?",
            (org["id"],),
        ).fetchone()
        if prev:
            prev_dt = _parse_iso(prev["last_alerted_at"])
            if prev_dt and prev_dt > cutoff:
                continue
        chat = conn.execute("SELECT id FROM chats WHERE organization_id=?", (org["id"],)).fetchone()
        if not chat:
            continue
        bal = float(org["deposit_balance_rub"] or 0)
        msg = core.MessageCreate(
            body=f"Напоминание: остаток депозита компании «{org['name']}» составляет {bal:,.0f} ₽ (ниже порога {limit_rub:,.0f} ₽). Вы можете запросить счёт на пополнение прямо в кабинете.",
            request_id=f"low-deposit:{org['id']}:{_now().strftime('%Y-%W')}",
        )
        core.add_chat_message_service(conn, admin_user, chat["id"], msg)
        conn.execute(
            """INSERT INTO low_deposit_alerts(organization_id, last_alerted_at, balance_rub)
            VALUES(?, ?, ?)
            ON CONFLICT(organization_id) DO UPDATE SET last_alerted_at=excluded.last_alerted_at, balance_rub=excluded.balance_rub""",
            (org["id"], _now_iso(), bal),
        )
        sent += 1
    return sent


class CannedResponseCreate(BaseModel):
    shortcut: str = Field(min_length=1, max_length=60)
    title: str = Field(min_length=1, max_length=160)
    body: str = Field(min_length=1, max_length=4000)
    category: str = "general"
    estimated_hours: float | None = None


class TopupRequestCreate(BaseModel):
    amount_rub: float = Field(gt=0)
    note: str = ""


class MagicLinkCreate(BaseModel):
    user_id: int
    redirect_path: str = "/"


def install_routes(app, core) -> None:
    def _require_staff(desk_session: str | None):
        user = core.current_user(desk_session)
        core.require_staff(user)
        return user

    # 1. Reply templates (canned responses with shortcuts & estimated hours)
    @app.get("/api/reply-templates")
    def list_reply_templates(desk_session: str | None = core.Cookie(default=None)):
        _require_staff(desk_session)
        with core.db(sync_billing=False) as conn:
            rows = conn.execute("SELECT * FROM reply_templates ORDER BY category, shortcut").fetchall()
            return [dict(r) for r in rows]

    @app.post("/api/reply-templates", status_code=201)
    def create_reply_template(data: CannedResponseCreate, desk_session: str | None = core.Cookie(default=None)):
        user = _require_staff(desk_session)
        stamp = _now_iso()
        shortcut = data.shortcut.strip().lstrip("/")
        with core.db(sync_billing=False) as conn:
            try:
                cur = conn.execute(
                    """INSERT INTO reply_templates(shortcut, title, body, category, estimated_hours, created_by, created_at, updated_at)
                    VALUES(?, ?, ?, ?, ?, ?, ?, ?)""",
                    (shortcut, data.title.strip(), data.body.strip(), data.category.strip() or "general", data.estimated_hours, user["id"], stamp, stamp),
                )
            except Exception:
                raise HTTPException(409, "Шаблон с таким сокращением уже существует")
            row = conn.execute("SELECT * FROM reply_templates WHERE id=?", (cur.lastrowid,)).fetchone()
            return dict(row)

    @app.delete("/api/reply-templates/{item_id}")
    def delete_reply_template(item_id: int, desk_session: str | None = core.Cookie(default=None)):
        _require_staff(desk_session)
        with core.db(sync_billing=False) as conn:
            conn.execute("DELETE FROM reply_templates WHERE id=?", (item_id,))
        return {"ok": True}

    # 2. SLA traffic light & morning digest
    @app.get("/api/sla/overview")
    def sla_overview(desk_session: str | None = core.Cookie(default=None)):
        _require_staff(desk_session)
        with core.db(sync_billing=False) as conn:
            return compute_sla_overview(conn)

    @app.get("/api/digest/morning")
    def get_morning_digest(desk_session: str | None = core.Cookie(default=None)):
        _require_staff(desk_session)
        with core.db(sync_billing=False) as conn:
            return build_morning_digest(conn)

    # 3. Monthly PDF report & top-up request
    @app.get("/api/organizations/{org_id}/monthly-report.pdf")
    def organization_monthly_pdf(
        org_id: int,
        month: str | None = None,
        desk_session: str | None = core.Cookie(default=None),
    ):
        user = core.current_user(desk_session)
        target_month = month or _now().strftime("%Y-%m")
        with core.db(sync_billing=False) as conn:
            if user["role"] == "customer":
                is_member = conn.execute(
                    "SELECT 1 FROM organization_members WHERE organization_id=? AND user_id=?",
                    (org_id, user["id"]),
                ).fetchone()
                if not is_member:
                    raise HTTPException(403, "Нет доступа к отчёту компании")
            pdf_bytes = generate_monthly_pdf(conn, org_id, target_month)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'inline; filename="report-{org_id}-{target_month}.pdf"'},
        )

    @app.post("/api/organizations/{org_id}/topup-request", status_code=201)
    def request_topup(org_id: int, data: TopupRequestCreate, desk_session: str | None = core.Cookie(default=None)):
        user = core.current_user(desk_session)
        with core.db(sync_billing=False) as conn:
            org = conn.execute("SELECT id, name FROM organizations WHERE id=?", (org_id,)).fetchone()
            if not org:
                raise HTTPException(404, "Компания не найдена")
            if user["role"] == "customer":
                is_member = conn.execute(
                    "SELECT 1 FROM organization_members WHERE organization_id=? AND user_id=?",
                    (org_id, user["id"]),
                ).fetchone()
                if not is_member:
                    raise HTTPException(403, "Нет доступа к компании")
            cur = conn.execute(
                """INSERT INTO topup_requests(organization_id, requested_by, amount_rub, note, status, created_at)
                VALUES(?, ?, ?, ?, 'new', ?)""",
                (org_id, user["id"], data.amount_rub, data.note.strip(), _now_iso()),
            )
            chat = conn.execute("SELECT id FROM chats WHERE organization_id=?", (org_id,)).fetchone()
            if chat:
                msg = core.MessageCreate(
                    body=f"Запрос счёта на пополнение депозита: {data.amount_rub:,.0f} ₽" + (f" ({data.note.strip()})" if data.note.strip() else ""),
                    request_id=f"topup-request:{cur.lastrowid}",
                )
                core.add_chat_message_service(conn, user, chat["id"], msg)
            return {"id": cur.lastrowid, "organization_id": org_id, "amount_rub": data.amount_rub, "status": "new"}

    # 4. Magic Link passwordless login
    @app.post("/api/auth/magic-link", status_code=201)
    def create_magic_link(data: MagicLinkCreate, desk_session: str | None = core.Cookie(default=None)):
        user = core.current_user(desk_session)
        if user["role"] != "admin" and not user.get("is_manager"):
            raise HTTPException(403, "Недостаточно прав")
        redirect_path = data.redirect_path if data.redirect_path.startswith("/") else "/"
        token = secrets.token_urlsafe(32)
        expires_at = (_now() + timedelta(hours=MAGIC_LINK_TTL_HOURS)).isoformat(timespec="seconds")
        with core.db(sync_billing=False) as conn:
            if not conn.execute("SELECT 1 FROM users WHERE id=? AND active=1", (data.user_id,)).fetchone():
                raise HTTPException(404, "Пользователь не найден")
            conn.execute(
                """INSERT INTO magic_links(token_hash, user_id, redirect_path, expires_at, created_at)
                VALUES(?, ?, ?, ?, ?)""",
                (_hash_token(token), data.user_id, redirect_path, expires_at, _now_iso()),
            )
        public_url = os.getenv("APP_PUBLIC_URL", "").strip().rstrip("/")
        url = f"{public_url}/auth/magic?token={token}" if public_url else f"/auth/magic?token={token}"
        return {"url": url, "token": token, "expires_at": expires_at}

    @app.get("/auth/magic")
    def consume_magic_link(token: str):
        token_hash = _hash_token(token)
        with core.db(sync_billing=False) as conn:
            row = conn.execute("SELECT * FROM magic_links WHERE token_hash=?", (token_hash,)).fetchone()
            if not row or row["used_at"]:
                raise HTTPException(400, "Ссылка недействительна или уже использована")
            exp = _parse_iso(row["expires_at"])
            if exp and exp < _now():
                raise HTTPException(410, "Срок действия ссылки истёк")
            user = conn.execute("SELECT id, active FROM users WHERE id=?", (row["user_id"],)).fetchone()
            if not user or not user["active"]:
                raise HTTPException(403, "Пользователь отключён")
            conn.execute("UPDATE magic_links SET used_at=? WHERE id=?", (_now_iso(), row["id"]))
            session_token = secrets.token_urlsafe(32)
            sess_exp = (_now() + timedelta(days=14)).isoformat(timespec="seconds")
            conn.execute(
                "INSERT INTO sessions VALUES(?, ?, ?)",
                (core.token_hash(session_token), user["id"], sess_exp),
            )
            redirect_path = row["redirect_path"] or "/"

        resp = RedirectResponse(url=redirect_path, status_code=302)
        secure = os.getenv("APP_SECURE_COOKIE", "0").strip() == "1"
        resp.set_cookie("desk_session", session_token, httponly=True, samesite="lax", secure=secure, max_age=14 * 86400)
        return resp
