import unittest

import test_bots


class IntakeTests(unittest.TestCase):
    setUp = test_bots.Bots.setUp
    tearDown = test_bots.Bots.tearDown
    ticket = test_bots.Bots.ticket

    def test_internal_intake_and_monthly_reference(self):
        one, two = [f"/api/tickets/{self.ticket()}" for _ in range(2)]
        read = lambda path: self.admin.get(path).json()["ticket"]["intake"]
        old = read(two)
        data = dict(version=read(one)["version"], source="meeting", plan="current", outcome="Загрузить отчёт",
                    inputs="waiting", note="Нужен доступ к журналу", deal="430")
        self.assertEqual(self.client.put(one+"/intake", json=data).status_code, 403)
        self.assertEqual(self.admin.put(one+"/intake", json=dict(data,note="")).status_code, 422)
        self.admin.put(one+"/intake", json=data).raise_for_status()
        self.assertEqual(read(two)["deal"], "430")
        self.assertEqual(read(two)["outcome"], "")
        self.assertEqual(self.admin.put(two+"/intake", json=dict(data, version=old["version"])).status_code, 409)
        self.assertEqual(self.admin.put(one+"/intake", json=data).status_code, 409)
        customer = self.client.get(one).json()
        self.assertNotIn("intake", customer["ticket"])
        self.assertNotIn(data["note"], str(customer))
        self.assertEqual(customer["ticket"]["status"], "new")
        with test_bots.desk.db() as conn:
            conn.execute("UPDATE tickets SET created_at='2024-01-31T23:00:00+00:00' WHERE id=?",(int(two.split("/")[-1]),))
        self.assertEqual(read(two)["month"], "2024-02")
        self.assertEqual(read(two)["deal"], "")

    def test_assignee_can_only_edit_technical_details(self):
        path = f"/api/tickets/{self.ticket()}"
        uid = self.other_user["id"]
        with test_bots.desk.db() as conn:
            conn.execute("UPDATE users SET role='employee' WHERE id=?", (uid,))
            conn.execute("UPDATE tickets SET assignee_id=? WHERE id=?", (uid, int(path.split("/")[-1])))
        info = self.other.get(path).json()["ticket"]["intake"]
        self.assertIsNone(info["deal"])
        data = dict(version=info["version"], inputs="ready", note="Проверено")
        for extra in [dict(deal="45"), dict(plan="current"), dict(source="meeting")]:
            self.assertEqual(self.other.put(path+"/intake", json={**data,**extra}).status_code, 403)
        self.other.put(path+"/intake", json=data).raise_for_status()
        self.assertEqual(self.admin.get(path).json()["ticket"]["intake"]["inputs"], "ready")
