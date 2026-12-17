"""Tests for product upgrades: canned responses, SLA traffic light, morning digest,
monthly PDF report, top-up request, Magic Link login, and Bitrix24 /ticket & /approve."""

from __future__ import annotations

import unittest

from fastapi.testclient import TestClient

import app as desk_app
import bitrix_sync
import product_upgrades
from tests.test_bitrix_sync import FakeBitrixClient


class ProductUpgradesTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(desk_app.app)
        self.fake_bx = FakeBitrixClient()
        self.orig_client = desk_app.bitrix_sync_service.client
        desk_app.bitrix_sync_service.client = self.fake_bx

        with desk_app.db(sync_billing=False) as conn:
            for tbl in ("reply_templates", "magic_links", "low_deposit_alerts", "topup_requests", "bitrix_message_map", "bitrix_chat_links"):
                conn.execute(f"DELETE FROM {tbl}")
            self.admin_id = self._ensure_user(conn, "Админ Апгрейд", "upg-admin@example.com", "admin")
            self.customer_id = self._ensure_user(conn, "Клиент Апгрейд", "upg-client@example.com", "customer")
            org = conn.execute("SELECT id FROM organizations WHERE name='ООО Апгрейд'").fetchone()
            if org:
                self.org_id = org["id"]
            else:
                stamp = desk_app.now()
                cur = conn.execute(
                    "INSERT INTO organizations(name, created_at) VALUES(?, ?)",
                    ("ООО Апгрейд", stamp),
                )
                self.org_id = cur.lastrowid
            conn.execute(
                "INSERT OR REPLACE INTO organization_members(organization_id, user_id, role, joined_at) VALUES(?, ?, 'owner', ?)",
                (self.org_id, self.customer_id, desk_app.now()),
            )
            ch = conn.execute("SELECT id FROM chats WHERE organization_id=?", (self.org_id,)).fetchone()
            if ch:
                self.chat_id = ch["id"]
            else:
                stamp = desk_app.now()
                cur = conn.execute(
                    "INSERT INTO chats(customer_id, organization_id, assignee_id, created_at, updated_at) VALUES(?, ?, ?, ?, ?)",
                    (self.customer_id, self.org_id, self.admin_id, stamp, stamp),
                )
                self.chat_id = cur.lastrowid

            bitrix_sync.save_settings(
                conn,
                portal_url="https://demo.bitrix24.ru",
                access_token="tok",
                application_token="upg-secret",
                bot_id="999",
            )
            conn.execute(
                """INSERT OR REPLACE INTO bitrix_chat_links(chat_id, dialog_id, bitrix_chat_title, enabled, created_at, updated_at)
                VALUES(?, 'chat900', 'Группа Апгрейд', 1, ?, ?)""",
                (self.chat_id, desk_app.now(), desk_app.now()),
            )

        self.admin_cookie = self._login("upg-admin@example.com")
        self.customer_cookie = self._login("upg-client@example.com")

    def tearDown(self):
        desk_app.bitrix_sync_service.client = self.orig_client

    def _ensure_user(self, conn, name: str, email: str, role: str) -> int:
        row = conn.execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()
        if row:
            return row["id"]
        created = desk_app.create_user(conn, name, email, "Password123!", role)
        return created["id"] if not isinstance(created, int) else created

    def _login(self, email: str) -> str:
        resp = self.client.post("/api/login", json={"email": email, "password": "Password123!"})
        self.assertEqual(resp.status_code, 200, resp.text)
        return resp.cookies["desk_session"]

    def test_canned_responses_crud(self):
        r = self.client.post(
            "/api/reply-templates",
            json={"shortcut": "/deploy", "title": "Деплой на прод", "body": "Выкатываем релиз сегодня в 18:00.", "estimated_hours": 1.5},
            cookies={"desk_session": self.admin_cookie},
        )
        self.assertEqual(r.status_code, 201, r.text)
        cid = r.json()["id"]
        self.assertEqual(r.json()["shortcut"], "deploy")

        listed = self.client.get("/api/reply-templates", cookies={"desk_session": self.admin_cookie})
        self.assertEqual(listed.status_code, 200)
        self.assertTrue(any(item["id"] == cid for item in listed.json()))

        deleted = self.client.delete(f"/api/reply-templates/{cid}", cookies={"desk_session": self.admin_cookie})
        self.assertEqual(deleted.status_code, 200)

    def test_sla_overview_and_morning_digest(self):
        sla = self.client.get("/api/sla/overview", cookies={"desk_session": self.admin_cookie})
        self.assertEqual(sla.status_code, 200, sla.text)
        self.assertIn("chats_needing_reply", sla.json())

        digest = self.client.get("/api/digest/morning", cookies={"desk_session": self.admin_cookie})
        self.assertEqual(digest.status_code, 200, digest.text)
        self.assertIn("Утренний дайджест команды:", digest.json()["text"])

    def test_monthly_pdf_and_topup_request(self):
        pdf = self.client.get(
            f"/api/organizations/{self.org_id}/monthly-report.pdf?month=2026-12",
            cookies={"desk_session": self.customer_cookie},
        )
        self.assertEqual(pdf.status_code, 200, pdf.text)
        self.assertEqual(pdf.headers["content-type"], "application/pdf")
        self.assertTrue(pdf.content.startswith(b"%PDF-"))

        topup = self.client.post(
            f"/api/organizations/{self.org_id}/topup-request",
            json={"amount_rub": 50000, "note": "На декабрь"},
            cookies={"desk_session": self.customer_cookie},
        )
        self.assertEqual(topup.status_code, 201, topup.text)
        self.assertEqual(topup.json()["amount_rub"], 50000)

    def test_magic_link_one_time_login(self):
        created = self.client.post(
            "/api/auth/magic-link",
            json={"user_id": self.customer_id, "redirect_path": "/#chat"},
            cookies={"desk_session": self.admin_cookie},
        )
        self.assertEqual(created.status_code, 201, created.text)
        token = created.json()["token"]

        # First use succeeds and sets desk_session cookie
        resp = self.client.get(f"/auth/magic?token={token}", follow_redirects=False)
        self.assertEqual(resp.status_code, 302)
        self.assertEqual(resp.headers["location"], "/#chat")
        self.assertIn("desk_session", resp.cookies)

        # Second use fails (one-time)
        resp2 = self.client.get(f"/auth/magic?token={token}", follow_redirects=False)
        self.assertEqual(resp2.status_code, 400)

    def test_bitrix_slash_ticket_and_approve(self):
        self.fake_bx.users["301"] = {
            "ID": "301",
            "NAME": "Клиент",
            "EMAIL": "upg-client@example.com",
            "USER_TYPE": "extranet",
            "UF_DEPARTMENT": [],
        }
        r_ticket = self.client.post(
            "/webhooks/bitrix",
            json={
                "event": "ONIMBOTMESSAGEADD",
                "auth": {"application_token": "upg-secret"},
                "data": {
                    "PARAMS": {
                        "DIALOG_ID": "chat900",
                        "MESSAGE_ID": "bx-cmd-1",
                        "FROM_USER_ID": "301",
                        "MESSAGE": "/ticket Починить выгрузку 1С",
                    }
                },
            },
        )
        self.assertEqual(r_ticket.status_code, 200, r_ticket.text)
        tid = r_ticket.json()["ticket_id"]
        self.assertTrue(any(f"Создана заявка №{tid}" in m[1] for m in self.fake_bx.sent_messages))

        r_approve = self.client.post(
            "/webhooks/bitrix",
            json={
                "event": "ONIMBOTMESSAGEADD",
                "auth": {"application_token": "upg-secret"},
                "data": {
                    "PARAMS": {
                        "DIALOG_ID": "chat900",
                        "MESSAGE_ID": "bx-cmd-2",
                        "FROM_USER_ID": "301",
                        "MESSAGE": f"/approve {tid}",
                    }
                },
            },
        )
        self.assertEqual(r_approve.status_code, 200, r_approve.text)
        with desk_app.db(sync_billing=False) as conn:
            t = conn.execute("SELECT status FROM tickets WHERE id=?", (tid,)).fetchone()
            self.assertEqual(t["status"], "working")


if __name__ == "__main__":
    unittest.main()
