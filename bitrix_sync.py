"""Two-way synchronization between billing chats and Bitrix24 group chats (text + files)."""

from __future__ import annotations

import base64
import hmac
import os
import re
import secrets
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs

import httpx
from fastapi import HTTPException, Request
from pydantic import BaseModel, Field


BITRIX_OAUTH_URL = "https://oauth.bitrix.info/oauth/token/"
BITRIX_TIMEOUT_SECONDS = 15
BITRIX_MAX_ATTEMPTS = 8
BITRIX_RETRY_BASE_SECONDS = 15
BITRIX_RETRY_MAX_SECONDS = 3600


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _future_iso(seconds: int) -> str:
    return (datetime.now(timezone.utc) + timedelta(seconds=seconds)).isoformat(timespec="seconds")


def _parse_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _env(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def _verify_tls() -> str | bool:
    bundle = _env("BOT_CA_BUNDLE")
    return bundle if bundle else True


def _normalize_portal_url(url: str) -> str:
    url = (url or "").strip().rstrip("/")
    if url and not url.startswith(("http://", "https://")):
        url = "https://" + url
    return url


def _safe_filename(name: str) -> str:
    cleaned = Path(name or "file").name.strip()
    cleaned = re.sub(r"[^\w.\- ()А-Яа-яЁё]", "_", cleaned)
    return cleaned[:180] or "file"


def init_schema(conn) -> None:
    """Create Bitrix24 synchronization tables."""
    conn.execute(
        """CREATE TABLE IF NOT EXISTS bitrix_settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            portal_url TEXT NOT NULL DEFAULT '',
            access_token TEXT NOT NULL DEFAULT '',
            refresh_token TEXT NOT NULL DEFAULT '',
            expires_at TEXT,
            application_token TEXT NOT NULL DEFAULT '',
            bot_id TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL DEFAULT ''
        )"""
    )
    conn.execute(
        """CREATE TABLE IF NOT EXISTS bitrix_chat_links (
            chat_id INTEGER PRIMARY KEY REFERENCES chats(id) ON DELETE CASCADE,
            dialog_id TEXT NOT NULL UNIQUE,
            bitrix_chat_title TEXT NOT NULL DEFAULT '',
            enabled INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )"""
    )
    conn.execute(
        """CREATE TABLE IF NOT EXISTS bitrix_user_links (
            bitrix_user_id TEXT PRIMARY KEY,
            user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
            bitrix_name TEXT NOT NULL DEFAULT '',
            bitrix_email TEXT NOT NULL DEFAULT '',
            is_extranet INTEGER NOT NULL DEFAULT 0,
            manual INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL
        )"""
    )
    conn.execute(
        """CREATE TABLE IF NOT EXISTS bitrix_message_map (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chat_id INTEGER NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
            chat_message_id INTEGER REFERENCES chat_messages(id) ON DELETE CASCADE,
            attachment_id INTEGER REFERENCES attachments(id) ON DELETE CASCADE,
            bitrix_message_id TEXT NOT NULL UNIQUE,
            direction TEXT NOT NULL,
            created_at TEXT NOT NULL
        )"""
    )
    conn.execute(
        """CREATE TABLE IF NOT EXISTS bitrix_outbox (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chat_id INTEGER NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
            chat_message_id INTEGER REFERENCES chat_messages(id) ON DELETE CASCADE,
            attachment_id INTEGER REFERENCES attachments(id) ON DELETE CASCADE,
            status TEXT NOT NULL DEFAULT 'pending',
            attempts INTEGER NOT NULL DEFAULT 0,
            next_attempt_at TEXT NOT NULL,
            last_error TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )"""
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS idx_bitrix_outbox_due ON bitrix_outbox(status, next_attempt_at)"
    )


def get_settings(conn) -> dict[str, Any]:
    row = conn.execute("SELECT * FROM bitrix_settings WHERE id=1").fetchone()
    if row:
        data = dict(row)
    else:
        data = {
            "id": 1,
            "portal_url": "",
            "access_token": "",
            "refresh_token": "",
            "expires_at": None,
            "application_token": "",
            "bot_id": "",
            "updated_at": "",
        }
    if not data["portal_url"]:
        data["portal_url"] = _normalize_portal_url(_env("BITRIX_PORTAL_URL"))
    if not data["application_token"]:
        data["application_token"] = _env("BITRIX_WEBHOOK_SECRET")
    return data


def save_settings(
    conn,
    *,
    portal_url: str | None = None,
    access_token: str | None = None,
    refresh_token: str | None = None,
    expires_at: str | None = None,
    application_token: str | None = None,
    bot_id: str | None = None,
) -> dict[str, Any]:
    current = get_settings(conn)
    updated = {
        "portal_url": _normalize_portal_url(portal_url) if portal_url is not None else current["portal_url"],
        "access_token": access_token if access_token is not None else current["access_token"],
        "refresh_token": refresh_token if refresh_token is not None else current["refresh_token"],
        "expires_at": expires_at if expires_at is not None else current["expires_at"],
        "application_token": application_token if application_token is not None else current["application_token"],
        "bot_id": str(bot_id) if bot_id is not None else str(current["bot_id"] or ""),
        "updated_at": _now_iso(),
    }
    conn.execute(
        """INSERT INTO bitrix_settings(id, portal_url, access_token, refresh_token, expires_at, application_token, bot_id, updated_at)
        VALUES(1, :portal_url, :access_token, :refresh_token, :expires_at, :application_token, :bot_id, :updated_at)
        ON CONFLICT(id) DO UPDATE SET
            portal_url=excluded.portal_url,
            access_token=excluded.access_token,
            refresh_token=excluded.refresh_token,
            expires_at=excluded.expires_at,
            application_token=excluded.application_token,
            bot_id=excluded.bot_id,
            updated_at=excluded.updated_at""",
        updated,
    )
    return get_settings(conn)


class BitrixAPIError(RuntimeError):
    def __init__(self, message: str, *, status_code: int | None = None, error_code: str = ""):
        super().__init__(message)
        self.status_code = status_code
        self.error_code = error_code


class BitrixClient:
    """Bitrix24 REST API client with automatic OAuth token refresh."""

    def __init__(self, db_factory, http_client: httpx.Client | None = None):
        self.db_factory = db_factory
        self._http = http_client

    def _client(self) -> httpx.Client:
        if self._http is not None:
            return self._http
        return httpx.Client(timeout=BITRIX_TIMEOUT_SECONDS, verify=_verify_tls())

    def _refresh_token(self, conn, settings: dict[str, Any]) -> dict[str, Any]:
        client_id = _env("BITRIX_CLIENT_ID")
        client_secret = _env("BITRIX_CLIENT_SECRET")
        refresh_token = settings.get("refresh_token") or ""
        if not (client_id and client_secret and refresh_token):
            raise BitrixAPIError("Не настроены BITRIX_CLIENT_ID / BITRIX_CLIENT_SECRET / refresh_token")
        client = self._client()
        close_after = self._http is None
        try:
            resp = client.get(
                BITRIX_OAUTH_URL,
                params={
                    "grant_type": "refresh_token",
                    "client_id": client_id,
                    "client_secret": client_secret,
                    "refresh_token": refresh_token,
                },
            )
        finally:
            if close_after:
                client.close()
        if resp.status_code >= 400:
            raise BitrixAPIError(f"Ошибка обновления токена Bitrix24: HTTP {resp.status_code}", status_code=resp.status_code)
        payload = resp.json()
        if "access_token" not in payload:
            raise BitrixAPIError(f"Bitrix24 OAuth error: {payload.get('error_description') or payload.get('error')}")
        expires_in = int(payload.get("expires_in") or 3600)
        return save_settings(
            conn,
            access_token=payload["access_token"],
            refresh_token=payload.get("refresh_token") or refresh_token,
            expires_at=_future_iso(max(60, expires_in - 60)),
        )

    def call(self, method: str, params: dict[str, Any] | None = None, *, retry_auth: bool = True) -> Any:
        with self.db_factory() as conn:
            settings = get_settings(conn)
            portal_url = settings["portal_url"]
            access_token = settings["access_token"]
            if not portal_url or not access_token:
                raise BitrixAPIError("Интеграция Битрикс24 не настроена (нет portal_url или access_token)")
            expires_at = _parse_iso(settings.get("expires_at"))
            if expires_at and expires_at <= datetime.now(timezone.utc) and settings.get("refresh_token"):
                settings = self._refresh_token(conn, settings)
                access_token = settings["access_token"]

        url = f"{portal_url}/rest/{method}.json"
        body = dict(params or {})
        body["auth"] = access_token

        client = self._client()
        close_after = self._http is None
        try:
            resp = client.post(url, json=body)
        finally:
            if close_after:
                client.close()

        data = resp.json() if resp.content else {}
        error_code = str(data.get("error") or "")
        if (resp.status_code == 401 or error_code in {"expired_token", "INVALID_CREDENTIALS"}) and retry_auth:
            with self.db_factory() as conn:
                settings = get_settings(conn)
                if settings.get("refresh_token"):
                    self._refresh_token(conn, settings)
            return self.call(method, params, retry_auth=False)

        if resp.status_code >= 400 or error_code:
            msg = data.get("error_description") or error_code or f"HTTP {resp.status_code}"
            raise BitrixAPIError(f"Bitrix24 {method}: {msg}", status_code=resp.status_code, error_code=error_code)
        return data.get("result")

    def register_bot(self, handler_url: str) -> str:
        code = _env("BITRIX_BOT_CODE", "billing_chat_sync")
        name = _env("BITRIX_BOT_NAME", "Чат биллинга")
        result = self.call(
            "imbot.register",
            {
                "CODE": code,
                "TYPE": "B",
                "EVENT_MESSAGE_ADD": handler_url,
                "EVENT_WELCOME_MESSAGE": handler_url,
                "EVENT_BOT_DELETE": handler_url,
                "PROPERTIES": {
                    "NAME": name,
                    "WORK_POSITION": "Синхронизация чата с биллингом",
                    "COLOR": "AZURE",
                },
            },
        )
        return str(result)

    def send_message(self, dialog_id: str, message: str, *, bot_id: str | None = None) -> str:
        params: dict[str, Any] = {
            "DIALOG_ID": dialog_id,
            "MESSAGE": message,
        }
        if bot_id:
            params["BOT_ID"] = bot_id
            result = self.call("imbot.message.add", params)
        else:
            result = self.call("im.message.add", params)
        return str(result)

    def get_user(self, bitrix_user_id: str) -> dict[str, Any] | None:
        result = self.call("user.get", {"ID": bitrix_user_id})
        if isinstance(result, list) and result:
            return result[0]
        if isinstance(result, dict):
            return result
        return None

    def create_chat(self, title: str, user_ids: list[str] | None = None) -> str:
        params: dict[str, Any] = {"TYPE": "CHAT", "TITLE": title}
        if user_ids:
            params["USERS"] = user_ids
        chat_num = self.call("im.chat.add", params)
        return f"chat{chat_num}"

    def upload_chat_file(
        self,
        dialog_id: str,
        filename: str,
        file_bytes: bytes,
        message: str = "",
    ) -> str:
        chat_num = dialog_id[4:] if dialog_id.startswith("chat") else dialog_id
        folder = self.call("im.disk.folder.get", {"CHAT_ID": chat_num})
        folder_id = folder.get("ID") if isinstance(folder, dict) else folder
        if not folder_id:
            raise BitrixAPIError("Не удалось получить папку диска чата Bitrix24")

        encoded = base64.b64encode(file_bytes).decode("ascii")
        uploaded = self.call(
            "disk.folder.uploadfile",
            {
                "id": folder_id,
                "data": {"NAME": _safe_filename(filename)},
                "fileContent": [_safe_filename(filename), encoded],
                "generateUniqueName": True,
            },
        )
        upload_id = uploaded.get("ID") if isinstance(uploaded, dict) else None
        if not upload_id:
            raise BitrixAPIError("Bitrix24 не вернул ID загруженного файла")

        committed = self.call(
            "im.disk.file.commit",
            {
                "CHAT_ID": chat_num,
                "UPLOAD_ID": upload_id,
                "MESSAGE": message,
            },
        )
        if isinstance(committed, dict):
            return str(committed.get("MESSAGE_ID") or committed.get("ID") or upload_id)
        return str(committed or upload_id)

    def download_file(self, file_id: str, max_bytes: int) -> tuple[str, str, bytes]:
        meta = self.call("disk.file.get", {"id": file_id})
        if not isinstance(meta, dict):
            raise BitrixAPIError("Не удалось получить метаданные файла Bitrix24")
        download_url = meta.get("DOWNLOAD_URL")
        filename = _safe_filename(meta.get("NAME") or f"bitrix_file_{file_id}")
        if not download_url:
            raise BitrixAPIError("Bitrix24 не вернул DOWNLOAD_URL для файла")

        client = self._client()
        close_after = self._http is None
        try:
            with client.stream("GET", download_url, follow_redirects=True) as resp:
                if resp.status_code >= 400:
                    raise BitrixAPIError(f"Ошибка скачивания файла Bitrix24: HTTP {resp.status_code}")
                content_type = resp.headers.get("content-type", "application/octet-stream").split(";")[0].strip()
                chunks: list[bytes] = []
                total = 0
                for chunk in resp.iter_bytes():
                    total += len(chunk)
                    if total > max_bytes:
                        raise BitrixAPIError(f"Файл {filename} превышает лимит {max_bytes} байт")
                    chunks.append(chunk)
        finally:
            if close_after:
                client.close()
        return filename, content_type, b"".join(chunks)


def _parse_nested_form(raw_body: bytes) -> dict[str, Any]:
    """Parse PHP/Bitrix24 bracket-style form-urlencoded body into nested dicts."""
    parsed = parse_qs(raw_body.decode("utf-8", errors="replace"), keep_blank_values=True)
    root: dict[str, Any] = {}
    for key, values in parsed.items():
        val = values[-1] if values else ""
        parts = [p for p in re.split(r"\[|\]", key) if p != ""]
        if not parts:
            continue
        cursor = root
        for part in parts[:-1]:
            if part not in cursor or not isinstance(cursor[part], dict):
                cursor[part] = {}
            cursor = cursor[part]
        cursor[parts[-1]] = val
    return root


def _is_bitrix_extranet(user_info: dict[str, Any] | None) -> bool:
    if not user_info:
        return False
    user_type = str(user_info.get("USER_TYPE") or "").lower()
    if user_type == "extranet":
        return True
    if user_info.get("EXTRANET") in (True, "Y", "1", 1):
        return True
    dept = user_info.get("UF_DEPARTMENT")
    if dept is not None and (dept == [] or dept == "" or dept == {}):
        return True
    return False


def _format_bitrix_name(user_info: dict[str, Any] | None, fallback_id: str) -> str:
    if not user_info:
        return f"Пользователь Bitrix #{fallback_id}"
    full = " ".join(
        p for p in [str(user_info.get("NAME") or "").strip(), str(user_info.get("LAST_NAME") or "").strip()] if p
    )
    if full:
        return full
    return str(user_info.get("EMAIL") or f"Пользователь Bitrix #{fallback_id}")


def enqueue_chat_message(conn, chat_id: int, chat_message_id: int) -> bool:
    """Queue a billing chat message for delivery to linked Bitrix24 chat."""
    link = conn.execute(
        "SELECT dialog_id FROM bitrix_chat_links WHERE chat_id=? AND enabled=1",
        (chat_id,),
    ).fetchone()
    if not link:
        return False
    already_mapped = conn.execute(
        "SELECT 1 FROM bitrix_message_map WHERE chat_message_id=? AND direction='inbound'",
        (chat_message_id,),
    ).fetchone()
    if already_mapped:
        return False
    stamp = _now_iso()
    conn.execute(
        """INSERT INTO bitrix_outbox(chat_id, chat_message_id, attachment_id, status, attempts, next_attempt_at, created_at, updated_at)
        VALUES(?, ?, NULL, 'pending', 0, ?, ?, ?)""",
        (chat_id, chat_message_id, stamp, stamp, stamp),
    )
    return True


def enqueue_chat_attachment(conn, chat_id: int, attachment_id: int) -> bool:
    """Queue a billing chat attachment for delivery to linked Bitrix24 chat."""
    link = conn.execute(
        "SELECT dialog_id FROM bitrix_chat_links WHERE chat_id=? AND enabled=1",
        (chat_id,),
    ).fetchone()
    if not link:
        return False
    already_mapped = conn.execute(
        "SELECT 1 FROM bitrix_message_map WHERE attachment_id=? AND direction='inbound'",
        (attachment_id,),
    ).fetchone()
    if already_mapped:
        return False
    stamp = _now_iso()
    conn.execute(
        """INSERT INTO bitrix_outbox(chat_id, chat_message_id, attachment_id, status, attempts, next_attempt_at, created_at, updated_at)
        VALUES(?, NULL, ?, 'pending', 0, ?, ?, ?)""",
        (chat_id, attachment_id, stamp, stamp, stamp),
    )
    return True


class BitrixSyncService:
    def __init__(self, core, client: BitrixClient | None = None):
        self.core = core
        self.client = client or BitrixClient(lambda: core.db(sync_billing=False))

    def resolve_author(
        self,
        conn,
        chat: dict[str, Any],
        bitrix_user_id: str,
        inline_user: dict[str, Any] | None = None,
    ) -> tuple[dict[str, Any], str | None]:
        """Resolve Bitrix24 user to a billing user row and optional display prefix."""
        link = conn.execute(
            "SELECT * FROM bitrix_user_links WHERE bitrix_user_id=?",
            (bitrix_user_id,),
        ).fetchone()
        user_info = inline_user
        if not link:
            if not user_info:
                try:
                    user_info = self.client.get_user(bitrix_user_id)
                except Exception:
                    user_info = None
            name = _format_bitrix_name(user_info, bitrix_user_id)
            email = str((user_info or {}).get("EMAIL") or "").strip().lower()
            is_extranet = 1 if _is_bitrix_extranet(user_info) else 0
            matched_user_id = None
            if email:
                matched = conn.execute(
                    "SELECT id FROM users WHERE lower(email)=? AND active=1",
                    (email,),
                ).fetchone()
                if matched:
                    matched_user_id = matched["id"]
            conn.execute(
                """INSERT OR REPLACE INTO bitrix_user_links(bitrix_user_id, user_id, bitrix_name, bitrix_email, is_extranet, manual, updated_at)
                VALUES(?, ?, ?, ?, ?, 0, ?)""",
                (bitrix_user_id, matched_user_id, name, email, is_extranet, _now_iso()),
            )
            link = conn.execute(
                "SELECT * FROM bitrix_user_links WHERE bitrix_user_id=?",
                (bitrix_user_id,),
            ).fetchone()

        if link["user_id"]:
            user_row = conn.execute("SELECT * FROM users WHERE id=?", (link["user_id"],)).fetchone()
            if user_row:
                return dict(user_row), None

        # Fallback: preserve side (extranet -> customer side, intranet -> staff side)
        display_name = link["bitrix_name"] or f"Пользователь Bitrix #{bitrix_user_id}"
        if link["is_extranet"]:
            fallback = conn.execute("SELECT * FROM users WHERE id=?", (chat["customer_id"],)).fetchone()
        else:
            fallback = None
            if chat.get("assignee_id"):
                fallback = conn.execute("SELECT * FROM users WHERE id=?", (chat["assignee_id"],)).fetchone()
            if not fallback:
                fallback = conn.execute(
                    "SELECT * FROM users WHERE role='admin' AND active=1 ORDER BY id LIMIT 1"
                ).fetchone()
            if not fallback:
                fallback = conn.execute(
                    "SELECT * FROM users WHERE role='employee' AND active=1 ORDER BY id LIMIT 1"
                ).fetchone()
        if not fallback:
            fallback = conn.execute("SELECT * FROM users WHERE id=?", (chat["customer_id"],)).fetchone()
        return dict(fallback), f"[{display_name} · Битрикс24]"

    def handle_webhook(self, payload: dict[str, Any], query_secret: str = "") -> dict[str, Any]:
        event = str(payload.get("event") or "").upper()
        auth = payload.get("auth") if isinstance(payload.get("auth"), dict) else {}
        data = payload.get("data") if isinstance(payload.get("data"), dict) else {}

        with self.core.db(sync_billing=False) as conn:
            settings = get_settings(conn)
            expected = settings.get("application_token") or _env("BITRIX_WEBHOOK_SECRET")
            provided = str(auth.get("application_token") or query_secret or "")
            if expected and not hmac.compare_digest(expected, provided):
                raise HTTPException(403, "Неверный токен Bitrix24")

            if event == "ONAPPINSTALL":
                domain = str(auth.get("domain") or "")
                expires_in = int(auth.get("expires_in") or 3600)
                save_settings(
                    conn,
                    portal_url=_normalize_portal_url(domain) if domain else None,
                    access_token=auth.get("access_token") or None,
                    refresh_token=auth.get("refresh_token") or None,
                    expires_at=_future_iso(max(60, expires_in - 60)) if auth.get("access_token") else None,
                    application_token=auth.get("application_token") or None,
                )
                return {"ok": True, "event": "ONAPPINSTALL"}

            if event != "ONIMBOTMESSAGEADD":
                return {"ok": True, "ignored": True, "event": event}

            params = data.get("PARAMS") if isinstance(data.get("PARAMS"), dict) else {}
            user_block = data.get("USER") if isinstance(data.get("USER"), dict) else {}
            dialog_id = str(params.get("DIALOG_ID") or "")
            if not dialog_id and params.get("CHAT_ID"):
                dialog_id = f"chat{params['CHAT_ID']}"
            bitrix_msg_id = str(params.get("MESSAGE_ID") or "")
            from_user_id = str(params.get("FROM_USER_ID") or params.get("AUTHOR_ID") or user_block.get("ID") or "")
            is_bot = str(user_block.get("IS_BOT") or params.get("BOT") or "").upper() == "Y"

            if not dialog_id or not bitrix_msg_id:
                return {"ok": True, "ignored": True, "reason": "missing_dialog_or_message_id"}
            if is_bot or (settings.get("bot_id") and from_user_id == str(settings["bot_id"])):
                return {"ok": True, "ignored": True, "reason": "bot_self_message"}

            if conn.execute(
                "SELECT 1 FROM bitrix_message_map WHERE bitrix_message_id=?",
                (bitrix_msg_id,),
            ).fetchone():
                return {"ok": True, "duplicate": True}

            link = conn.execute(
                "SELECT chat_id FROM bitrix_chat_links WHERE dialog_id=? AND enabled=1",
                (dialog_id,),
            ).fetchone()
            if not link:
                return {"ok": True, "ignored": True, "reason": "unlinked_dialog"}

            chat_row = conn.execute("SELECT * FROM chats WHERE id=?", (link["chat_id"],)).fetchone()
            if not chat_row:
                return {"ok": True, "ignored": True, "reason": "chat_not_found"}
            chat = dict(chat_row)

            author, prefix = self.resolve_author(conn, chat, from_user_id, inline_user=user_block or None)
            raw_text = str(params.get("MESSAGE") or "").strip()
            files_block = params.get("FILES")
            file_ids: list[str] = []
            if isinstance(files_block, dict):
                for key, item in files_block.items():
                    if isinstance(item, dict) and item.get("id"):
                        file_ids.append(str(item["id"]))
                    elif key:
                        file_ids.append(str(key))
            elif isinstance(files_block, list):
                for item in files_block:
                    if isinstance(item, dict) and item.get("id"):
                        file_ids.append(str(item["id"]))
                    elif item:
                        file_ids.append(str(item))

            # Handle slash commands directly in Bitrix24 group chat: /ticket <title> and /approve <ticket_id>
            if raw_text.startswith("/ticket "):
                title = raw_text[len("/ticket "):].strip()
                if title:
                    stamp = _now_iso()
                    cur = conn.execute(
                        """INSERT INTO tickets(customer_id, organization_id, assignee_id, title, description, status, priority, service_type, created_at, updated_at)
                        VALUES(?, ?, ?, ?, ?, 'new', 'normal', 'support', ?, ?)""",
                        (chat["customer_id"], chat.get("organization_id"), chat.get("assignee_id"), title[:200], title, stamp, stamp),
                    )
                    tid = cur.lastrowid
                    self.core.support_sla.register(conn, tid)
                    conn.execute(
                        """INSERT INTO bitrix_message_map(chat_id, chat_message_id, attachment_id, bitrix_message_id, direction, created_at)
                        VALUES(?, NULL, NULL, ?, 'inbound', ?)""",
                        (chat["id"], bitrix_msg_id, stamp),
                    )
                    pub = _env("APP_PUBLIC_URL").rstrip("/")
                    link_str = f" {pub}/#ticket/{tid}" if pub else ""
                    try:
                        self.client.send_message(dialog_id, f"Создана заявка №{tid}: {title[:120]}{link_str}", bot_id=settings.get("bot_id") or None)
                    except Exception:
                        pass
                    return {"ok": True, "command": "ticket", "ticket_id": tid}

            if raw_text.startswith("/approve "):
                raw_tid = raw_text[len("/approve "):].strip().lstrip("#№")
                if raw_tid.isdigit():
                    tid = int(raw_tid)
                    ticket = conn.execute("SELECT id, customer_id, organization_id, status FROM tickets WHERE id=? AND support_plan_id IS NULL", (tid,)).fetchone()
                    if ticket and (ticket["customer_id"] == chat["customer_id"] or (chat.get("organization_id") and ticket["organization_id"] == chat.get("organization_id"))):
                        stamp = _now_iso()
                        conn.execute(
                            "UPDATE tickets SET status='working', updated_at=? WHERE id=? AND status IN ('new','waiting')",
                            (stamp, tid),
                        )
                        conn.execute(
                            """INSERT INTO bitrix_message_map(chat_id, chat_message_id, attachment_id, bitrix_message_id, direction, created_at)
                            VALUES(?, NULL, NULL, ?, 'inbound', ?)""",
                            (chat["id"], bitrix_msg_id, stamp),
                        )
                        try:
                            self.client.send_message(dialog_id, f"Заявка №{tid} согласована и переведена в работу.", bot_id=settings.get("bot_id") or None)
                        except Exception:
                            pass
                        return {"ok": True, "command": "approve", "ticket_id": tid}

            body = raw_text
            if not body and file_ids:
                body = "Вложение из Битрикс24"
            if not body:
                return {"ok": True, "ignored": True, "reason": "empty_message"}
            if prefix:
                body = f"{prefix} {body}"

            # Insert chat message without re-enqueueing to Bitrix24
            msg_data = self.core.MessageCreate(body=body, request_id=f"bitrix:{bitrix_msg_id}")
            created = self.core.add_chat_message_service(
                conn,
                author,
                chat["id"],
                msg_data,
                skip_bitrix=True,
            )
            chat_message_id = created["id"]
            conn.execute(
                """INSERT INTO bitrix_message_map(chat_id, chat_message_id, attachment_id, bitrix_message_id, direction, created_at)
                VALUES(?, ?, NULL, ?, 'inbound', ?)""",
                (chat["id"], chat_message_id, bitrix_msg_id, _now_iso()),
            )

            saved_attachments: list[int] = []
            for fid in file_ids:
                try:
                    filename, content_type, content = self.client.download_file(fid, self.core.MAX_ATTACHMENT_BYTES)
                    if not content:
                        continue
                    self.core.ATTACHMENT_DIR.mkdir(parents=True, exist_ok=True)
                    stored_name = f"{secrets.token_hex(16)}{Path(filename).suffix[:16]}"
                    (self.core.ATTACHMENT_DIR / stored_name).write_bytes(content)
                    cur = conn.execute(
                        """INSERT INTO attachments(chat_id, chat_message_id, author_id, filename, stored_name, content_type, size, created_at)
                        VALUES(?, ?, ?, ?, ?, ?, ?, ?)""",
                        (chat["id"], chat_message_id, author["id"], filename, stored_name, content_type, len(content), _now_iso()),
                    )
                    att_id = cur.lastrowid
                    saved_attachments.append(att_id)
                    conn.execute(
                        """INSERT OR IGNORE INTO bitrix_message_map(chat_id, chat_message_id, attachment_id, bitrix_message_id, direction, created_at)
                        VALUES(?, ?, ?, ?, 'inbound', ?)""",
                        (chat["id"], chat_message_id, att_id, f"{bitrix_msg_id}:file:{fid}", _now_iso()),
                    )
                except Exception as exc:
                    print(f"bitrix inbound file {fid} failed: {exc}", file=sys.stderr, flush=True)

            return {"ok": True, "chat_id": chat["id"], "message_id": chat_message_id, "attachments": saved_attachments}

    def process_outbox_batch(self, limit: int = 10) -> int:
        processed = 0
        now_stamp = _now_iso()
        with self.core.db(sync_billing=False) as conn:
            settings = get_settings(conn)
            if not settings.get("portal_url") or not settings.get("access_token"):
                return 0
            rows = conn.execute(
                """SELECT o.*, l.dialog_id
                FROM bitrix_outbox o
                JOIN bitrix_chat_links l ON l.chat_id = o.chat_id AND l.enabled = 1
                WHERE o.status = 'pending' AND o.next_attempt_at <= ?
                ORDER BY o.id ASC LIMIT ?""",
                (now_stamp, limit),
            ).fetchall()
            items = [dict(r) for r in rows]
            bot_id = settings.get("bot_id") or None

        for item in items:
            processed += 1
            try:
                bitrix_msg_id = self._deliver_item(item, bot_id)
                with self.core.db(sync_billing=False) as conn:
                    conn.execute(
                        "UPDATE bitrix_outbox SET status='sent', updated_at=?, last_error='' WHERE id=?",
                        (_now_iso(), item["id"]),
                    )
                    if bitrix_msg_id:
                        conn.execute(
                            """INSERT OR IGNORE INTO bitrix_message_map(chat_id, chat_message_id, attachment_id, bitrix_message_id, direction, created_at)
                            VALUES(?, ?, ?, ?, 'outbound', ?)""",
                            (
                                item["chat_id"],
                                item["chat_message_id"],
                                item["attachment_id"],
                                str(bitrix_msg_id),
                                _now_iso(),
                            ),
                        )
            except Exception as exc:
                attempts = int(item["attempts"]) + 1
                status = "failed" if attempts >= BITRIX_MAX_ATTEMPTS else "pending"
                delay = min(BITRIX_RETRY_MAX_SECONDS, BITRIX_RETRY_BASE_SECONDS * (2 ** (attempts - 1)))
                with self.core.db(sync_billing=False) as conn:
                    conn.execute(
                        """UPDATE bitrix_outbox
                        SET status=?, attempts=?, next_attempt_at=?, last_error=?, updated_at=?
                        WHERE id=?""",
                        (status, attempts, _future_iso(delay), str(exc)[:500], _now_iso(), item["id"]),
                    )
        return processed

    def _deliver_item(self, item: dict[str, Any], bot_id: str | None) -> str | None:
        with self.core.db(sync_billing=False) as conn:
            if item["chat_message_id"]:
                msg = conn.execute(
                    """SELECT m.body, u.name AS author_name
                    FROM chat_messages m JOIN users u ON u.id = m.author_id
                    WHERE m.id=?""",
                    (item["chat_message_id"],),
                ).fetchone()
                if not msg:
                    return None
                text = f"[{msg['author_name']}]: {msg['body']}"
                return self.client.send_message(item["dialog_id"], text, bot_id=bot_id)

            if item["attachment_id"]:
                att = conn.execute(
                    """SELECT a.filename, a.stored_name, u.name AS author_name
                    FROM attachments a JOIN users u ON u.id = a.author_id
                    WHERE a.id=?""",
                    (item["attachment_id"],),
                ).fetchone()
                if not att:
                    return None
                path = self.core.ATTACHMENT_DIR / att["stored_name"]
                if not path.is_file():
                    path = self.core.LEGACY_ATTACHMENT_DIR / att["stored_name"]
                if not path.is_file():
                    raise FileNotFoundError(f"Файл вложения не найден: {att['stored_name']}")
                file_bytes = path.read_bytes()
                caption = f"[{att['author_name']}]: {att['filename']}"
                return self.client.upload_chat_file(item["dialog_id"], att["filename"], file_bytes, message=caption)
        return None


class BitrixConfigUpdate(BaseModel):
    portal_url: str | None = None
    access_token: str | None = None
    refresh_token: str | None = None
    application_token: str | None = None
    bot_id: str | None = None
    register_bot: bool = False


class BitrixChatLinkCreate(BaseModel):
    chat_id: int
    dialog_id: str | None = None
    bitrix_chat_title: str = ""
    create_in_bitrix: bool = False
    bitrix_user_ids: list[str] = Field(default_factory=list)


class BitrixUserLinkUpdate(BaseModel):
    user_id: int | None = None
    is_extranet: bool | None = None


def install_routes(app, core) -> BitrixSyncService:
    service = BitrixSyncService(core)

    def _require_admin_or_manager(desk_session: str | None):
        user = core.current_user(desk_session)
        if user["role"] != "admin" and not user.get("is_manager"):
            raise HTTPException(403, "Недостаточно прав")
        return user

    @app.post("/webhooks/bitrix")
    async def bitrix_webhook(request: Request, secret: str = ""):
        content_type = (request.headers.get("content-type") or "").lower()
        raw = await request.body()
        if "application/json" in content_type:
            payload = await request.json()
        else:
            payload = _parse_nested_form(raw)
        return service.handle_webhook(payload, query_secret=secret)

    @app.get("/api/admin/bitrix/status")
    def bitrix_status(desk_session: str | None = core.Cookie(default=None)):
        _require_admin_or_manager(desk_session)
        with core.db(sync_billing=False) as conn:
            settings = get_settings(conn)
            links_count = conn.execute("SELECT COUNT(*) FROM bitrix_chat_links WHERE enabled=1").fetchone()[0]
            pending_count = conn.execute("SELECT COUNT(*) FROM bitrix_outbox WHERE status='pending'").fetchone()[0]
            failed_count = conn.execute("SELECT COUNT(*) FROM bitrix_outbox WHERE status='failed'").fetchone()[0]
            return {
                "configured": bool(settings["portal_url"] and settings["access_token"]),
                "portal_url": settings["portal_url"],
                "has_access_token": bool(settings["access_token"]),
                "has_refresh_token": bool(settings["refresh_token"]),
                "has_application_token": bool(settings["application_token"]),
                "bot_id": settings["bot_id"],
                "webhook_url": f"{_env('APP_PUBLIC_URL').rstrip('/')}/webhooks/bitrix" if _env("APP_PUBLIC_URL") else "/webhooks/bitrix",
                "links_count": links_count,
                "outbox_pending": pending_count,
                "outbox_failed": failed_count,
            }

    @app.post("/api/admin/bitrix/config")
    def bitrix_update_config(data: BitrixConfigUpdate, desk_session: str | None = core.Cookie(default=None)):
        _require_admin_or_manager(desk_session)
        with core.db(sync_billing=False) as conn:
            settings = save_settings(
                conn,
                portal_url=data.portal_url,
                access_token=data.access_token,
                refresh_token=data.refresh_token,
                application_token=data.application_token,
                bot_id=data.bot_id,
            )
        if data.register_bot:
            public_url = _env("APP_PUBLIC_URL").rstrip("/")
            if not public_url:
                raise HTTPException(400, "Задайте APP_PUBLIC_URL для регистрации бота в Битрикс24")
            secret = settings.get("application_token") or _env("BITRIX_WEBHOOK_SECRET")
            handler_url = f"{public_url}/webhooks/bitrix" + (f"?secret={secret}" if secret else "")
            bot_id = service.client.register_bot(handler_url)
            with core.db(sync_billing=False) as conn:
                settings = save_settings(conn, bot_id=bot_id)
        return {"ok": True, "portal_url": settings["portal_url"], "bot_id": settings["bot_id"]}

    @app.get("/api/admin/bitrix/links")
    def bitrix_list_links(desk_session: str | None = core.Cookie(default=None)):
        _require_admin_or_manager(desk_session)
        with core.db(sync_billing=False) as conn:
            rows = conn.execute(
                """SELECT l.*, COALESCE(o.name, u.name) AS chat_name
                FROM bitrix_chat_links l
                JOIN chats c ON c.id = l.chat_id
                JOIN users u ON u.id = c.customer_id
                LEFT JOIN organizations o ON o.id = c.organization_id
                ORDER BY l.updated_at DESC"""
            ).fetchall()
            return [dict(r) for r in rows]

    @app.post("/api/admin/bitrix/links", status_code=201)
    def bitrix_create_link(data: BitrixChatLinkCreate, desk_session: str | None = core.Cookie(default=None)):
        _require_admin_or_manager(desk_session)
        with core.db(sync_billing=False) as conn:
            chat = conn.execute(
                """SELECT c.id, COALESCE(o.name, u.name) AS chat_name
                FROM chats c JOIN users u ON u.id=c.customer_id
                LEFT JOIN organizations o ON o.id=c.organization_id
                WHERE c.id=?""",
                (data.chat_id,),
            ).fetchone()
            if not chat:
                raise HTTPException(404, "Чат не найден")
            title = data.bitrix_chat_title.strip() or f"Чат: {chat['chat_name']}"

        dialog_id = (data.dialog_id or "").strip()
        if data.create_in_bitrix:
            dialog_id = service.client.create_chat(title, data.bitrix_user_ids or None)
        if not dialog_id:
            raise HTTPException(422, "Укажите dialog_id чата Битрикс24 (например chat123) или create_in_bitrix=true")

        stamp = _now_iso()
        with core.db(sync_billing=False) as conn:
            conn.execute(
                """INSERT INTO bitrix_chat_links(chat_id, dialog_id, bitrix_chat_title, enabled, created_at, updated_at)
                VALUES(?, ?, ?, 1, ?, ?)
                ON CONFLICT(chat_id) DO UPDATE SET
                    dialog_id=excluded.dialog_id,
                    bitrix_chat_title=excluded.bitrix_chat_title,
                    enabled=1,
                    updated_at=excluded.updated_at""",
                (data.chat_id, dialog_id, title, stamp, stamp),
            )
            row = conn.execute("SELECT * FROM bitrix_chat_links WHERE chat_id=?", (data.chat_id,)).fetchone()
            return dict(row)

    @app.delete("/api/admin/bitrix/links/{chat_id}")
    def bitrix_delete_link(chat_id: int, desk_session: str | None = core.Cookie(default=None)):
        _require_admin_or_manager(desk_session)
        with core.db(sync_billing=False) as conn:
            conn.execute("DELETE FROM bitrix_chat_links WHERE chat_id=?", (chat_id,))
        return {"ok": True}

    @app.get("/api/admin/bitrix/users")
    def bitrix_list_users(desk_session: str | None = core.Cookie(default=None)):
        _require_admin_or_manager(desk_session)
        with core.db(sync_billing=False) as conn:
            rows = conn.execute(
                """SELECT b.*, u.name AS billing_user_name, u.email AS billing_user_email, u.role AS billing_user_role
                FROM bitrix_user_links b
                LEFT JOIN users u ON u.id = b.user_id
                ORDER BY b.updated_at DESC"""
            ).fetchall()
            return [dict(r) for r in rows]

    @app.post("/api/admin/bitrix/users/{bitrix_user_id}")
    def bitrix_update_user(
        bitrix_user_id: str,
        data: BitrixUserLinkUpdate,
        desk_session: str | None = core.Cookie(default=None),
    ):
        _require_admin_or_manager(desk_session)
        with core.db(sync_billing=False) as conn:
            existing = conn.execute(
                "SELECT * FROM bitrix_user_links WHERE bitrix_user_id=?",
                (bitrix_user_id,),
            ).fetchone()
            if data.user_id is not None and not conn.execute(
                "SELECT 1 FROM users WHERE id=?", (data.user_id,)
            ).fetchone():
                raise HTTPException(404, "Пользователь биллинга не найден")
            is_extranet = (
                (1 if data.is_extranet else 0)
                if data.is_extranet is not None
                else (existing["is_extranet"] if existing else 0)
            )
            conn.execute(
                """INSERT INTO bitrix_user_links(bitrix_user_id, user_id, bitrix_name, bitrix_email, is_extranet, manual, updated_at)
                VALUES(?, ?, ?, ?, ?, 1, ?)
                ON CONFLICT(bitrix_user_id) DO UPDATE SET
                    user_id=excluded.user_id,
                    is_extranet=excluded.is_extranet,
                    manual=1,
                    updated_at=excluded.updated_at""",
                (
                    bitrix_user_id,
                    data.user_id,
                    existing["bitrix_name"] if existing else "",
                    existing["bitrix_email"] if existing else "",
                    is_extranet,
                    _now_iso(),
                ),
            )
            row = conn.execute(
                "SELECT * FROM bitrix_user_links WHERE bitrix_user_id=?", (bitrix_user_id,)
            ).fetchone()
            return dict(row)

    return service
