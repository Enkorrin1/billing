import unittest

import test_flows


class CommunicationFeedTests(unittest.TestCase):
    setUp = test_flows.Flows.setUp

    def test_scoped_history_and_file_search(self):
        uid = self.customer.get("/api/me").json()["id"]
        feed = f"/api/communication-feed?space=user-{uid}"
        tid = self.customer.post("/api/tickets", json={
            "title": "Подключение", "description": "Уточнить настройки"
        }).json()["id"]
        ticket = f"/api/tickets/{tid}"
        chat = "/api/chats/" + str(self.customer.post("/api/chats").json()["id"])
        self.admin.post(ticket + "/internal-notes", json={"body": "Внутренняя заметка"}).raise_for_status()
        self.admin.post(ticket + "/messages", json={
            "body": "Ответ команды", "request_id": "ticket-space-1"
        }).raise_for_status()
        self.customer.post(chat + "/messages", json={
            "body": "Общий вопрос", "request_id": "general-space-1"
        }).raise_for_status()
        self.customer.post(ticket + "/attachments", files={
            "file": ("Отчёт.txt", b"test", "text/plain")
        }).raise_for_status()
        for viewer in (self.other, self.employee):
            self.assertEqual(viewer.get(feed).json(), [])
        items = self.customer.get(feed).json()
        self.assertEqual({m["body"] for m in items}, {"Ответ команды", "Общий вопрос", "Отчёт.txt"})
        reply = next(m for m in items if m["body"] == "Ответ команды")
        self.assertEqual(reply["author"], test_flows.service.SUPPORT_NAME)
        self.assertEqual(self.admin.get(feed + "&q=внутренняя").json(), [])
        self.assertEqual(self.customer.get(feed + "&q=ОТЧЁТ").json()[0]["category"], "file")
        self.assertEqual(self.customer.get(feed + "&offset=1").json(), items[1:])

    def test_reply_turn_survives_reads_and_reopens_on_new_message(self):
        tid = self.customer.post("/api/tickets", json={
            "title": "Проверка очереди", "description": "Уточнить настройки"
        }).json()["id"]
        path = f"/api/tickets/{tid}"
        flag = f"/api/communication-replies/ticket/{tid}"

        def attention(client):
            return next(t["attention"] for t in client.get("/api/tickets").json() if t["id"] == tid)

        self.assertEqual(attention(self.admin)["reply"]["owner"], "team")
        self.admin.post(path + "/messages", json={"body": "Пришлите пример", "request_id": "staff-msg-1"}).raise_for_status()
        self.assertEqual(attention(self.admin)["reply"]["owner"], "customer")
        self.customer.post(path + "/messages", json={"body": "Пример", "request_id": "client-msg-1"}).raise_for_status()
        first = attention(self.admin)
        self.admin.get(path).raise_for_status()
        self.admin.post(path + "/internal-notes", json={"body": "Проверим"}).raise_for_status()
        self.assertEqual(attention(self.admin), first)
        self.customer.post(path + "/messages", json={"body": "Детали", "request_id": "client-msg-2"}).raise_for_status()
        payload = {"token": first["token"], "resolved": True}
        self.assertEqual(self.admin.patch(flag, json=payload).status_code, 409)
        self.assertEqual(self.customer.patch(flag, json=payload).status_code, 403)
        self.assertEqual(self.employee.patch(flag, json=payload).status_code, 404)
        second = attention(self.admin)
        self.assertEqual(second["reply"], first["reply"])
        self.assertNotIn("token", attention(self.customer))
        self.admin.patch(flag, json=dict(payload, token=second["token"])).raise_for_status()
        self.assertNotIn("reply", attention(self.customer))
        self.customer.post(path + "/messages", json={"body": "Вопрос", "request_id": "client-msg-3"}).raise_for_status()
        new = attention(self.admin)
        self.assertEqual(new["reply"]["owner"], "team")
        self.assertGreater(new["reply"]["since"], second["reply"]["since"])
        self.admin.patch(flag, json=dict(payload, token=new["token"])).raise_for_status()
        self.assertNotIn("reply", attention(self.admin))
        self.admin.patch(flag, json={"token": new["token"], "resolved": False}).raise_for_status()
        self.assertIn("reply", attention(self.admin))
        with test_flows.service.db() as conn:
            conn.execute("UPDATE tickets SET status='closed' WHERE id=?", (tid,))
        self.assertEqual(attention(self.admin), {})

    def test_approval_clock_restarts_on_handoff(self):
        tid = self.customer.post("/api/tickets", json={
            "title": "Проверка сроков", "description": "Сроки согласования"
        }).json()["id"]
        path = f"/api/tickets/{tid}"
        self.admin.patch(path + "/assignee", json={"assignee_id": self.staff["id"]}).raise_for_status()
        est = self.employee.post(path + "/estimates", json={"effort_minutes": 60, "assessment_minutes": 5}).json()
        def checks(client):
            return next(t["attention"]["approvals"] for t in client.get("/api/tickets").json() if t["id"] == tid)
        self.assertEqual(checks(self.customer), [])
        self.assertEqual(checks(self.admin)[0]["owner"], "pm")
        self.admin.post(path + f"/estimates/{est['id']}/pm-review",
                        json={"action": "send_to_customer"}).raise_for_status()
        stamp = self.admin.get(path).json()["estimates"][0]["pm_reviewed_at"]
        self.assertEqual(checks(self.customer), [{"kind": "estimate", "owner": "customer", "since": stamp}])
