import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

import test_client_care

service = test_client_care.service


class CommunicationReminderTests(unittest.TestCase):
    setUp = test_client_care.ClientCare.setUp
    tearDown = test_client_care.ClientCare.tearDown
    ticket = test_client_care.ClientCare.ticket

    def test_staff_escalation_and_turn_change(self):
        tid = self.ticket()
        path = f"/api/tickets/{tid}"
        now = datetime.now(timezone.utc)
        self.assertEqual(service.run_reminders(now + timedelta(hours=3)), 0)
        self.assertEqual(service.run_reminders(now + timedelta(hours=5)), 1)
        self.assertEqual(service.run_reminders(now + timedelta(hours=6)), 0)
        self.assertEqual(service.run_reminders(now + timedelta(hours=30)), 1)
        self.assertEqual(self.admin.get("/api/notifications").json()[0]["kind"], "staff_silent")
        row = self.employee.get("/api/tickets").json()[0]
        self.assertEqual(row["attention"]["reply"]["reminders"]["count"], 2)
        self.employee.post(path + "/messages", json={"body": "Пришлите пример", "request_id": "staff-request-1"}).raise_for_status()
        self.assertEqual(service.run_reminders(now + timedelta(hours=32)), 0)
        self.assertEqual(service.run_reminders(now + timedelta(hours=50)), 1)
        self.assertEqual(self.customer.get("/api/notifications").json()[0]["kind"], "reminder")
        self.customer.post(path + "/messages", json={"body": "Готово", "request_id": "client-answer-1"}).raise_for_status()
        self.assertEqual(service.run_reminders(now + timedelta(hours=51)), 1)
        row = self.employee.get("/api/tickets").json()[0]
        self.assertEqual(row["attention"]["reply"]["reminders"]["count"], 1)
        self.admin.patch(f"/api/communication-replies/ticket/{tid}",
                         json={"token": row["attention"]["token"], "resolved": True}).raise_for_status()
        self.assertEqual(service.run_reminders(now + timedelta(days=8)), 0)

    def test_general_chat_and_stale_mail(self):
        cid = self.customer.post("/api/chats").json()["id"]
        path = f"/api/chats/{cid}/messages"
        self.customer.post(path, json={"body": "Вопрос", "request_id": "customer-question"}).raise_for_status()
        now = datetime.now(timezone.utc)
        self.assertEqual(service.run_reminders(now + timedelta(hours=5)), 1)
        self.assertEqual(self.admin.get("/api/chat-notifications").json()[0]["kind"], "reminder")
        self.admin.post(path, json={"body": "Уточните дату", "request_id": "staff-question"}).raise_for_status()
        with service.db() as conn:
            conn.execute("DELETE FROM email_outbox")
        self.assertEqual(service.run_reminders(now + timedelta(hours=50)), 1)
        self.assertEqual(service.run_reminders(now + timedelta(hours=51)), 0)
        with service.db() as conn:
            job = conn.execute("SELECT * FROM email_outbox WHERE state='pending'").fetchone()
            self.assertIsNotNone(job)
        self.customer.post(path, json={"body": "Сегодня", "request_id": "customer-answer"}).raise_for_status()
        with service.db() as conn:
            self.assertIsNone(service.render_outbox_email(conn, job))

    def test_inbox_only_and_closed(self):
        tid = self.ticket()
        now = datetime.now(timezone.utc)
        with mock.patch.object(service, "notify", side_effect=AssertionError):
            self.assertEqual(service.run_reminders(now + timedelta(hours=8), inbox_only=True), 1)
        self.assertEqual(self.employee.get("/api/notifications").json()[0]["kind"], "reminder")
        with service.db() as conn:
            conn.execute("UPDATE tickets SET status='closed' WHERE id=?", (tid,))
        self.assertEqual(service.run_reminders(now + timedelta(days=8)), 0)

    def test_friday_reminder_is_not_repeated_with_monday_summary(self):
        ticket = self.ticket()
        url = "/api/notification-preferences"
        prefs = self.employee.get(url).json()
        self.employee.put(url, json=dict(routes=prefs["routes"], bot_channel="off", email_enabled=False,
            schedule={"enabled": True, "zone": "Europe/Minsk", "days": [0,1,2,3,4],
                      "start":"09:00", "end":"18:00"})).raise_for_status()
        friday = datetime.fromisoformat("2026-12-18T19:00:00+00:00")
        monday = datetime.fromisoformat("2026-12-21T06:00:00+00:00")
        with service.db() as conn:
            conn.execute("UPDATE tickets SET created_at=? WHERE id=?", ((friday-timedelta(hours=6)).isoformat(),ticket))
        self.assertEqual(service.run_reminders(friday, inbox_only=True, personal_only=True), 1)
        self.assertEqual(service.run_reminders(friday+timedelta(days=2), inbox_only=True), 0)
        self.assertEqual(self.employee.get("/api/notice-summary").json(), {})
        service.notice_schedule.flush(service, monday)
        summary = self.employee.get("/api/notice-summary").json()
        self.assertEqual(summary["groups"][0]["count"], 1)
        self.assertEqual(service.run_reminders(monday, inbox_only=True), 0)
        self.assertEqual(service.run_reminders(monday+timedelta(days=1), inbox_only=True), 1)
