"""Tests for two-way Bitrix24 group chat synchronization (text + files + extranet/intranet authors)."""

from __future__ import annotations

import unittest
from pathlib import Path
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

import app as desk_app
import bitrix_sync


class FakeBitrixClient:
    def __init__(self):
        self.sent_messages: list[tuple[str, str, str | None]] = []
        self.uploaded_files: list[tuple[str, str, bytes, str]] = []
        self.created_chats: list[tuple[str, list[str] | None]] = []
        self.users: dict[str, dict] = {}
        self.files: dict[str, tuple[str, str, bytes]] = {}
        self._msg_seq = 5000

    def register_bot(self, handler_url: str) -> str:
        return "999"

    def send_message(self, dialog_id: str, message: str, *, bot_id: str | None = None) -> str:
        self._msg_seq += 1
        self.sent_messages.append((dialog_id, message, bot_id))
        return str(self._msg_seq)

    def get_user(self, bitrix_user_id: str) -> dict | None:
        return self.users.get(str(bitrix_user_id))

    def create_chat(self, title: str, user_ids: list[str] | None = None) -> str:
        self.created_chats.append((title, user_ids))
        return "chat777"

    def upload_chat_file(self, dialog_id: str, filename: str, file_bytes: bytes, message: str = "") -> str:
        self._msg_seq += 1
        self.uploaded_files.append((dialog_id, filename, file_bytes, message))
        return str(self._msg_seq)

    def download_file(self, file_id: str, max_bytes: int) -> tuple[str, str, bytes]:
        return self.files[str(file_id)]


class BitrixSyncTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(desk_app.app)
        self.fake_bx = FakeBitrixClient()
        self.orig_client = desk_app.bitrix_sync_service.client
        desk_app.bitrix_sync_service.client = self.fake_bx

        with desk_app.db(sync_billing=False) as conn:
            for tbl in ("bitrix_outbox", "bitrix_message_map", "bitrix_user_links", "bitrix_chat_links", "bitrix_settings"):
                conn.execute(f"DELETE FROM {tbl}")

            # Ensure admin, staff, and customer users exist
            self.admin_id = self._ensure_user(conn, "Админ", "bx-admin@example.com", "admin")
            self.staff_id = self._ensure_user(conn, "Иван Инженер", "ivan.staff@example.com", "employee")
            self.customer_id = self._ensure_user(conn, "Анна Клиент", "anna.client@example.com", "customer")

            # Create a chat for this customer assigned to staff
            existing_chat = conn.execute("SELECT id FROM chats WHERE customer_id=?", (self.customer_id,)).fetchone()
            if existing_chat:
                self.chat_id = existing_chat["id"]
                conn.execute("UPDATE chats SET assignee_id=? WHERE id=?", (self.staff_id, self.chat_id))
            else:
                stamp = desk_app.now()
                cur = conn.execute(
                    "INSERT INTO chats(customer_id, organization_id, assignee_id, created_at, updated_at) VALUES(?, NULL, ?, ?, ?)",
                    (self.customer_id, self.staff_id, stamp, stamp),
                )
                self.chat_id = cur.lastrowid

            # Configure Bitrix24 settings
            bitrix_sync.save_settings(
                conn,
                portal_url="https://demo.bitrix24.ru",
                access_token="tok-123",
                refresh_token="ref-123",
                application_token="app-secret-token",
                bot_id="999",
            )

        self.admin_cookie = self._login("bx-admin@example.com")
        self.staff_cookie = self._login("ivan.staff@example.com")

    def _login(self, email: str) -> str:
        resp = self.client.post("/api/login", json={"email": email, "password": "Password123!"})
        self.assertEqual(resp.status_code, 200, resp.text)
        return resp.cookies["desk_session"]

    def tearDown(self):
        desk_app.bitrix_sync_service.client = self.orig_client

    def _ensure_user(self, conn, name: str, email: str, role: str) -> int:
        row = conn.execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()
        if row:
            return row["id"]
        created = desk_app.create_user(conn, name, email, "Password123!", role)
        return created["id"] if not isinstance(created, int) else created

    def test_admin_link_and_two_way_text_and_files(self):
        # 1. Link billing chat to Bitrix24 dialog via admin API
        resp = self.client.post(
            "/api/admin/bitrix/links",
            json={"chat_id": self.chat_id, "dialog_id": "chat42", "bitrix_chat_title": "Группа Клиента"},
            cookies={"desk_session": self.admin_cookie},
        )
        self.assertEqual(resp.status_code, 201, resp.text)
        self.assertEqual(resp.json()["dialog_id"], "chat42")

        # 2. Inbound from Bitrix24: known extranet client (matched by email) + file
        self.fake_bx.users["101"] = {
            "ID": "101",
            "NAME": "Анна",
            "LAST_NAME": "Клиент",
            "EMAIL": "anna.client@example.com",
            "USER_TYPE": "extranet",
            "UF_DEPARTMENT": [],
        }
        self.fake_bx.files["701"] = ("contract.pdf", "application/pdf", b"%PDF-1.4 demo")

        wh = self.client.post(
            "/webhooks/bitrix",
            json={
                "event": "ONIMBOTMESSAGEADD",
                "auth": {"application_token": "app-secret-token"},
                "data": {
                    "PARAMS": {
                        "DIALOG_ID": "chat42",
                        "MESSAGE_ID": "bx-msg-1",
                        "FROM_USER_ID": "101",
                        "MESSAGE": "Привет из Битрикс24!",
                        "FILES": {"701": {"id": "701", "name": "contract.pdf"}},
                    }
                },
            },
        )
        self.assertEqual(wh.status_code, 200, wh.text)
        body = wh.json()
        self.assertTrue(body["ok"])
        self.assertEqual(body["chat_id"], self.chat_id)
        self.assertEqual(len(body["attachments"]), 1)

        # Verify message stored with customer author and NOT re-queued to outbox
        with desk_app.db(sync_billing=False) as conn:
            msg = conn.execute("SELECT * FROM chat_messages WHERE id=?", (body["message_id"],)).fetchone()
            self.assertEqual(msg["author_id"], self.customer_id)
            self.assertEqual(msg["body"], "Привет из Битрикс24!")
            att = conn.execute("SELECT * FROM attachments WHERE id=?", (body["attachments"][0],)).fetchone()
            self.assertEqual(att["filename"], "contract.pdf")
            outbox_count = conn.execute("SELECT COUNT(*) FROM bitrix_outbox").fetchone()[0]
            self.assertEqual(outbox_count, 0)

        # 3. Duplicate webhook is ignored
        wh_dup = self.client.post(
            "/webhooks/bitrix",
            json={
                "event": "ONIMBOTMESSAGEADD",
                "auth": {"application_token": "app-secret-token"},
                "data": {
                    "PARAMS": {
                        "DIALOG_ID": "chat42",
                        "MESSAGE_ID": "bx-msg-1",
                        "FROM_USER_ID": "101",
                        "MESSAGE": "Привет из Битрикс24!",
                    }
                },
            },
        )
        self.assertTrue(wh_dup.json().get("duplicate"))

        # 4. Unknown extranet user -> falls back to customer side with name prefix
        self.fake_bx.users["102"] = {
            "ID": "102",
            "NAME": "Олег",
            "LAST_NAME": "Заказчик",
            "EMAIL": "oleg.unknown@client.ru",
            "USER_TYPE": "extranet",
            "UF_DEPARTMENT": [],
        }
        wh_ext = self.client.post(
            "/webhooks/bitrix",
            json={
                "event": "ONIMBOTMESSAGEADD",
                "auth": {"application_token": "app-secret-token"},
                "data": {
                    "PARAMS": {
                        "DIALOG_ID": "chat42",
                        "MESSAGE_ID": "bx-msg-2",
                        "FROM_USER_ID": "102",
                        "MESSAGE": "Подтверждаю задачу",
                    }
                },
            },
        )
        with desk_app.db(sync_billing=False) as conn:
            msg2 = conn.execute("SELECT * FROM chat_messages WHERE id=?", (wh_ext.json()["message_id"],)).fetchone()
            self.assertEqual(msg2["author_id"], self.customer_id)
            self.assertIn("Олег Заказчик · Битрикс24", msg2["body"])

        # 5. Unknown intranet user -> falls back to staff (assignee) side with name prefix
        self.fake_bx.users["201"] = {
            "ID": "201",
            "NAME": "Пётр",
            "LAST_NAME": "Менеджер",
            "EMAIL": "petr.unknown@ourcompany.ru",
            "USER_TYPE": "employee",
            "UF_DEPARTMENT": [1],
        }
        wh_int = self.client.post(
            "/webhooks/bitrix",
            json={
                "event": "ONIMBOTMESSAGEADD",
                "auth": {"application_token": "app-secret-token"},
                "data": {
                    "PARAMS": {
                        "DIALOG_ID": "chat42",
                        "MESSAGE_ID": "bx-msg-3",
                        "FROM_USER_ID": "201",
                        "MESSAGE": "Берём в работу",
                    }
                },
            },
        )
        with desk_app.db(sync_billing=False) as conn:
            msg3 = conn.execute("SELECT * FROM chat_messages WHERE id=?", (wh_int.json()["message_id"],)).fetchone()
            self.assertEqual(msg3["author_id"], self.staff_id)
            self.assertIn("Пётр Менеджер · Битрикс24", msg3["body"])

        # 6. Bot self-message is ignored
        wh_bot = self.client.post(
            "/webhooks/bitrix",
            json={
                "event": "ONIMBOTMESSAGEADD",
                "auth": {"application_token": "app-secret-token"},
                "data": {
                    "PARAMS": {
                        "DIALOG_ID": "chat42",
                        "MESSAGE_ID": "bx-msg-bot",
                        "FROM_USER_ID": "999",
                        "MESSAGE": "Echo",
                    }
                },
            },
        )
        self.assertTrue(wh_bot.json().get("ignored"))

        # 7. Outbound: staff posts message & attachment in billing -> delivered to Bitrix24
        post_msg = self.client.post(
            f"/api/chats/{self.chat_id}/messages",
            json={"body": "Ответ из биллинга", "request_id": "req-bx-out-1"},
            cookies={"desk_session": self.staff_cookie},
        )
        self.assertEqual(post_msg.status_code, 201, post_msg.text)

        post_att = self.client.post(
            f"/api/chats/{self.chat_id}/attachments",
            files={"file": ("report.txt", b"hello report", "text/plain")},
            cookies={"desk_session": self.staff_cookie},
        )
        self.assertEqual(post_att.status_code, 201, post_att.text)

        processed = desk_app.bitrix_sync_service.process_outbox_batch()
        self.assertEqual(processed, 2)
        self.assertEqual(len(self.fake_bx.sent_messages), 1)
        self.assertEqual(self.fake_bx.sent_messages[0][0], "chat42")
        self.assertIn("Ответ из биллинга", self.fake_bx.sent_messages[0][1])
        self.assertEqual(len(self.fake_bx.uploaded_files), 1)
        self.assertEqual(self.fake_bx.uploaded_files[0][0], "chat42")
        self.assertEqual(self.fake_bx.uploaded_files[0][1], "report.txt")
        self.assertEqual(self.fake_bx.uploaded_files[0][2], b"hello report")


if __name__ == "__main__":
    unittest.main()
