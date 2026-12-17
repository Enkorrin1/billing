from datetime import datetime, timezone, timedelta
from email import policy
from email.parser import BytesParser
from pathlib import Path
import os
import unittest
from unittest.mock import Mock, patch

import test_bots

desk = test_bots.desk
url = "/api/notification-preferences"


class NoticeDelivery(unittest.TestCase):
    setUp = test_bots.Bots.setUp
    tearDown = test_bots.Bots.tearDown
    sql = test_bots.Bots.sql
    ticket = test_bots.Bots.ticket
    estimate = test_bots.Bots.estimate
    last_payload = test_bots.Bots.last_payload
    link = test_bots.Bots.link
    send = test_bots.Bots.send
    update = test_bots.Bots.update

    def prepare(self, group):
        self.link()
        env = patch.dict(os.environ, {"EMAIL_BACKEND": "file", "SMTP_HOST": "",
                                      "EMAIL_FILE_DIR": self.temp.name, "EMAIL_DELAY_SECONDS": "0"})
        env.start()
        self.addCleanup(env.stop)
        prefs = self.client.get(url).json()
        routes = {k: [] for k in prefs["groups"]}
        routes[group] = ["telegram", "email"]
        self.prefs = dict(routes=routes, email_enabled=True, bot_channel="telegram")
        self.client.put(url, json=self.prefs).raise_for_status()
        with desk.db() as conn:
            conn.execute("DELETE FROM bot_outbox")
            conn.execute("DELETE FROM email_outbox")
        tid = self.ticket()
        if group == "approvals":
            self.estimate(tid)
        else:
            self.admin.post(f"/api/tickets/{tid}/messages", json={
                "body": "Пришлите пример", "request_id": "staff-question"}).raise_for_status()
        self.assertFalse(self.sql("SELECT * FROM bot_outbox WHERE notification=1"))
        self.assertEqual(desk.run_reminders(datetime.now(timezone.utc) + timedelta(hours=50)), 1)
        return tid

    def test_role_defaults_and_personal_override(self):
        client = self.client.get(url).json()
        self.assertEqual(client["routes"], client["profile"]["routes"])
        self.assertNotIn("mentions", client["routes"])
        self.assertEqual(client["routes"]["other"], ["banner"])
        admin = self.admin.get(url).json()
        self.assertIn("escalations", admin["profile"]["immediate"])
        uid = self.staff["id"]
        with desk.db() as conn:
            conn.execute("UPDATE users SET role='employee',is_manager=0 WHERE id=?", (uid,))
        staff = self.admin.get(url).json()
        self.assertNotIn("email", staff["routes"]["approvals"])
        with desk.db() as conn:
            conn.execute("INSERT INTO client_team VALUES(?,?,?)", (self.user["id"], uid, "project_manager"))
            self.assertIn("email", desk.notice_routes(conn, uid, "reminder", ["estimate"]))
            conn.execute("UPDATE users SET team_role='programmer' WHERE id=?", (uid,))
        pm = self.admin.get(url).json()
        self.assertIn("email", pm["routes"]["assignments"])
        self.assertIn("email", pm["routes"]["approvals"])
        self.assertIn("sla_soon", pm["profile"]["immediate"])
        pm["routes"]["approvals"] = []
        self.admin.put(url, json=dict(routes=pm["routes"], email_enabled=False, bot_channel="off")).raise_for_status()
        with desk.db() as conn:
            conn.execute("UPDATE users SET role='admin' WHERE id=?", (uid,))
            self.assertEqual(desk.notice_routes(conn, uid, "reminder", ["estimate"]), [])
        self.assertEqual(self.admin.get(url).json()["routes"]["approvals"], [])
        self.assertEqual(self.client.get(url).json()["routes"], client["routes"])

    def test_edit_standards_without_touching_personal_choices(self):
        path = "/api/notification-profiles"
        self.assertEqual(self.client.get(path).status_code, 403)
        profiles = self.admin.get(path).json()
        self.assertEqual(set(profiles), set(desk.NOTICE_PROFILES))
        before = self.client.get(url).json()
        before["routes"]["messages"] = []
        before["schedule"].update(enabled=True, days=[4], immediate=["status"])
        saved = self.client.put(url, json={k: before[k] for k in
            ("routes", "schedule", "email_enabled", "bot_channel")}).json()
        data = {k: profiles["customer"][k] for k in ("routes", "immediate", "revision")}
        data["routes"]["messages"] = ["telegram"]
        endpoint = path + "/customer"
        self.assertEqual(self.client.put(endpoint, json=data).status_code, 403)
        for invalid in [dict(routes={}), dict(immediate=["sla_soon"]), dict(routes={**data["routes"], "status":["bad"]})]:
            self.assertEqual(self.admin.put(endpoint, json={**data, **invalid}).status_code, 422)
        data["immediate"] = ["critical"]
        self.admin.put(endpoint, json=data).raise_for_status()
        self.assertEqual(self.admin.put(endpoint, json=data).status_code, 409)
        updated = self.client.get(url).json()
        for k in ("routes", "schedule", "email_enabled", "bot_channel"):
            self.assertEqual(updated[k], saved[k])
        self.assertEqual(updated["profile"]["immediate"], ["critical"])
        fresh = self.other.get(url).json()
        self.assertEqual(fresh["routes"]["messages"], ["telegram"])
        self.assertEqual(fresh["schedule"]["immediate"], ["critical"])
        self.assertFalse(fresh["schedule"]["enabled"])
        with desk.db() as conn:
            self.assertEqual(desk.notice_routes(conn, self.user["id"], "message"), [])
            self.assertEqual(desk.notice_routes(conn, self.other_user["id"], "message"), ["telegram"])
        self.admin.put(endpoint, json=dict(revision=1, **profiles["customer"]["original"])).raise_for_status()
        self.assertEqual(self.other.get(url).json()["routes"], profiles["customer"]["original"]["routes"])
        self.assertEqual(self.client.get(url).json()["routes"]["messages"], [])

    def test_standard_preview_and_stale_audience(self):
        path = "/api/notification-profiles"
        endpoint = path + "/customer"
        preview = endpoint + "/preview"
        profile = self.admin.get(path).json()["customer"]
        data = {k: profile[k] for k in ("routes", "immediate", "revision")}
        data["immediate"] = ["critical"]
        self.assertEqual(self.client.post(preview, json=data).status_code, 403)
        suggestions = self.admin.post(preview, json=data).json()["people"]
        self.assertEqual(len(suggestions["suggested"]), 2)
        self.assertFalse(suggestions["changed"])
        data["routes"]["messages"].remove("telegram")
        initial = self.admin.post(preview, json=data).json()
        self.assertEqual(len(initial["people"]["changed"]), 2)
        self.assertEqual(self.sql("SELECT * FROM notification_profiles"), [])
        self.configure_schedule(days=[0]).raise_for_status()
        self.assertEqual(self.admin.put(endpoint, json=dict(data,preview=initial["preview"])).status_code, 409)
        updated = self.admin.post(preview, json=data).json()
        personal, = updated["people"]["personal"]
        self.assertEqual(personal["id"], self.user["id"])
        changed, = updated["people"]["changed"]
        self.assertEqual(changed["id"], self.other_user["id"])
        self.assertEqual(changed["routes"]["messages"]["removed"], ["telegram"])
        self.admin.put(endpoint, json=dict(data,preview=updated["preview"])).raise_for_status()
        self.assertIn("telegram", self.client.get(url).json()["routes"]["messages"])
        self.assertNotIn("telegram", self.other.get(url).json()["routes"]["messages"])

    def test_preview_merged_roles(self):
        path = "/api/notification-profiles"
        profile = self.admin.get(path).json()["project_manager"]
        data = {k: profile[k] for k in ("routes", "immediate", "revision")}
        data["routes"]["messages"].remove("telegram")
        with desk.db() as conn:
            conn.execute("UPDATE users SET role='employee',team_role='programmer' WHERE id=?",
                         (self.other_user["id"],))
            conn.execute("INSERT INTO client_team VALUES(?,?,?)",
                         (self.user["id"], self.other_user["id"], "project_manager"))
        result = self.admin.post(path + "/project_manager/preview", json=data).json()
        self.assertEqual(result["people"]["unchanged"][0]["id"], self.other_user["id"])
        self.assertFalse(result["people"]["changed"])

    def test_delivery_to_telegram_and_email(self):
        tid = self.prepare("replies")
        fake = Mock()
        fake.deliver.return_value = "telegram-1"
        self.assertTrue(test_bots.deliver_one(self.engine, {"telegram": fake}))
        chat, payload = fake.deliver.call_args.args
        self.assertEqual(str(chat), "101")
        self.assertNotIn("_notice", payload)
        self.assertIn(f"Заявка №{tid} ждёт вашего ответа", payload["text"])
        self.assertFalse(test_bots.deliver_one(self.engine, {"telegram": fake}))
        desk.deliver_emails()
        files = list(Path(self.temp.name).glob("*.eml"))
        self.assertEqual(len(files), 1)
        msg = BytesParser(policy=policy.default).parsebytes(files[0].read_bytes())
        self.assertEqual(msg["To"], self.user["email"])
        self.assertIn("ждёт вашего ответа", msg.get_body(("plain",)).get_content())

    def test_approval_and_preference_recheck(self):
        self.prepare("approvals")
        self.assertIn("решения по оценке", self.last_payload()["text"])
        self.prefs["routes"]["approvals"] = []
        self.client.put(url, json=self.prefs).raise_for_status()
        self.assertIsNone(test_bots.claim(self.engine))
        desk.deliver_emails()
        self.assertFalse(list(Path(self.temp.name).glob("*.eml")))
        self.assertEqual(self.client.get(url).json()["routes"], self.prefs["routes"])
        self.assertNotEqual(self.other.get(url).json()["routes"], self.prefs["routes"])
        self.assertEqual(self.client.put(url, json=dict(self.prefs, user_id=self.other_user["id"])).status_code, 422)

    def test_reply_cancels_both_queued_reminders(self):
        tid = self.prepare("replies")
        self.client.post(f"/api/tickets/{tid}/messages", json={
            "body": "Ответ", "request_id": "client-reply"}).raise_for_status()
        self.assertIsNone(test_bots.claim(self.engine))
        desk.deliver_emails()
        self.assertFalse(list(Path(self.temp.name).glob("*.eml")))

    def test_channels_are_independent(self):
        self.prepare("replies")
        self.prefs["routes"]["replies"] = ["email"]
        self.client.put(url, json=self.prefs).raise_for_status()
        self.assertIsNone(test_bots.claim(self.engine))
        desk.deliver_emails()
        self.assertEqual(len(list(Path(self.temp.name).glob("*.eml"))), 1)
        self.assertEqual(self.client.get("/api/notifications").json()[0]["kind"], "reminder")

    def configure_schedule(self, **overrides):
        prefs = self.client.get(url).json()
        schedule = dict(enabled=True, zone="Europe/Minsk", start="09:00", end="18:00", days=[0,1,2,3,4])
        schedule.update(overrides)
        return self.client.put(url, json=dict(schedule=schedule, routes=prefs["routes"],
                                             email_enabled=True, bot_channel=prefs["bot_channel"]))

    def test_urgent_reminder_and_mixed_mail(self):
        tid = self.prepare("replies")
        uid = self.user["id"]
        self.prefs["routes"]["messages"] = ["email"]
        self.client.put(url, json=self.prefs).raise_for_status()
        with desk.db() as conn:
            desk.notify(conn, uid, tid, "message", "Обычная запись")
        self.configure_schedule(immediate=["replies"]).raise_for_status()
        fake = Mock()
        fake.deliver.return_value = "telegram-1"
        with patch.object(desk.notice_schedule, "quiet", return_value=True):
            test_bots.deliver_one(self.engine, {"telegram": fake})
            desk.deliver_emails()
        fake.deliver.assert_called_once()
        file, = Path(self.temp.name).glob("*.eml")
        body = BytesParser(policy=policy.default).parsebytes(file.read_bytes()).get_body(("plain",)).get_content()
        self.assertIn("ждёт вашего ответа", body)
        self.assertNotIn("Обычная запись", body)
        self.assertEqual(len(self.sql("SELECT * FROM held_notices WHERE channel='email'")), 1)

    def test_critical_only_and_personal_rules(self):
        tid = self.ticket()
        uid = self.user["id"]
        for invalid in [["unknown"], ["mentions"], ["critical", "critical"]]:
            self.assertEqual(self.configure_schedule(immediate=invalid).status_code, 422)
        self.configure_schedule(immediate=["critical"]).raise_for_status()
        self.assertEqual(self.other.get(url).json()["schedule"]["immediate"], [])
        with patch.object(desk.notice_schedule, "quiet", return_value=True), patch.object(desk.web_push, "enqueue") as push:
            with desk.db() as conn:
                conn.execute("UPDATE tickets SET priority='normal' WHERE id=?", (tid,))
                desk.notify(conn, uid, tid, "message", "До повышения")
                push.assert_not_called()
                conn.execute("UPDATE tickets SET priority='urgent' WHERE id=?", (tid,))
                desk.notify(conn, uid, tid, "message", "После повышения")
                push.assert_called_once()
        desk.notice_schedule.flush(desk, datetime.fromisoformat("2026-12-21T06:00:00+00:00"))
        group, = self.client.get("/api/notice-summary").json()["groups"]
        self.assertEqual(group["text"], "До повышения")

    def test_schedule_validation_and_overnight(self):
        for invalid in [dict(days=[]), dict(days=[7]), dict(zone="Bad/Zone"), dict(start="24:00"),
                        dict(start="18:00"), dict(days=[False])]:
            self.assertEqual(self.configure_schedule(**invalid).status_code, 422)
        self.configure_schedule(days=[4], start="21:00", end="06:00").raise_for_status()
        self.assertFalse(self.other.get(url).json()["schedule"]["enabled"])
        cfg = desk.notice_schedule.Schedule(**self.client.get(url).json()["schedule"])
        for stamp, wanted in [("2026-12-18T17:59Z", False), ("2026-12-18T18:00Z", True),
                              ("2026-12-19T02:59Z", True), ("2026-12-19T03:00Z", False),
                              ("2026-12-19T18:00Z", False)]:
            self.assertEqual(cfg.includes(datetime.fromisoformat(stamp)), wanted)

    def test_weekend_single_summary_per_channel(self):
        self.link()
        env = patch.dict(os.environ, {"EMAIL_BACKEND": "file", "SMTP_HOST": "",
                                      "EMAIL_FILE_DIR": self.temp.name, "EMAIL_DELAY_SECONDS": "0"})
        env.start()
        self.addCleanup(env.stop)
        tid = self.ticket()
        cid = self.client.post("/api/chats").json()["id"]
        uid = self.user["id"]
        self.configure_schedule().raise_for_status()
        with desk.db() as conn:
            conn.execute("DELETE FROM email_outbox")
            conn.execute("DELETE FROM bot_outbox")
        monday = datetime.fromisoformat("2026-12-21T06:00:00+00:00")
        with patch.object(desk.notice_schedule, 'quiet', return_value=True), patch.object(desk.web_push, 'enqueue') as push:
            with desk.db() as conn:
                desk.notify(conn, uid, tid, "message", "Первая запись")
                desk.notify(conn, uid, tid, "message", "Вторая запись")
                desk.notify_chat(conn, uid, cid, "message", "В общем чате")
                desk.notify_chat(conn, uid, cid, "message", "Уже прочитано")
                conn.execute("UPDATE chat_notifications SET read_at=? WHERE text='Уже прочитано'", (desk.now(),))
            push.assert_not_called()
        desk.notice_schedule.flush(desk, monday-timedelta(minutes=1))
        self.assertFalse(self.sql("SELECT * FROM bot_outbox"))
        self.assertFalse(self.sql("SELECT * FROM email_outbox"))
        with patch.object(desk.web_push, "enqueue") as push:
            desk.notice_schedule.flush(desk, monday)
            desk.notice_schedule.flush(desk, monday)
            push.assert_called_once()
        data = self.client.get("/api/notice-summary").json()
        self.assertEqual(sum(r["count"] for r in data["groups"]), 3)
        self.assertEqual(self.other.get("/api/notice-summary").json(), {})
        self.assertEqual(len(self.sql("SELECT * FROM email_outbox")), 1)
        self.assertEqual(len(self.sql("SELECT * FROM bot_outbox")), 1)
        fake = Mock()
        fake.deliver.return_value = "test-message"
        with patch.object(desk.notice_schedule, "quiet", return_value=False):
            self.assertTrue(test_bots.deliver_one(self.engine, {"telegram": fake}))
            desk.deliver_emails()
        text = fake.deliver.call_args.args[1]["text"]
        self.assertIn("В общем чате", text)
        self.assertIn("Вторая запись", text)
        self.assertNotIn("Уже прочитано", text)
        files = list(Path(self.temp.name).glob("*.eml"))
        self.assertEqual(len(files), 1)
        msg = BytesParser(policy=policy.default).parsebytes(files[0].read_bytes())
        self.assertIn("событий: 3", msg["Subject"])
        self.assertIn("В общем чате", msg.get_body(("plain",)).get_content())
        self.client.delete("/api/notice-summary", params={"created_at": data["created_at"]}).raise_for_status()
        self.assertEqual(self.client.get("/api/notice-summary").json(), {})

    def test_postponed_worker_rechecks_and_cancelled_reminder(self):
        tid = self.prepare("replies")
        self.configure_schedule().raise_for_status()
        with patch.object(desk.notice_schedule, "quiet", return_value=True):
            self.assertIsNone(test_bots.claim(self.engine))
            desk.deliver_emails()
        self.assertEqual(len(self.sql("SELECT * FROM held_notices")), 2)
        self.client.post(f"/api/tickets/{tid}/messages", json={
            "body":"Ответ", "request_id":"client-during-quiet"}).raise_for_status()
        desk.notice_schedule.flush(desk, datetime.fromisoformat("2026-12-21T06:00:00+00:00"))
        self.assertFalse(self.sql("SELECT * FROM held_notices"))
        self.assertFalse(self.sql("SELECT * FROM bot_outbox WHERE state='pending'"))
        self.assertFalse(self.sql("SELECT * FROM email_outbox WHERE state='pending'"))
