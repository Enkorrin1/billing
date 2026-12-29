import unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

from tests import test_bots
import support_sla as sla

desk = test_bots.desk


class SupportTests(unittest.TestCase):
    tearDown = test_bots.Bots.tearDown

    def setUp(self):
        test_bots.Bots.setUp(self)
        self.path = f"/api/billing/support/user/{self.user['id']}"
        self.stamp = "2026-11-06T15:30:00+00:00"  # Friday 18:30 MSK
        now = patch.object(desk, "now", side_effect=lambda: self.stamp)
        now.start()
        self.addCleanup(now.stop)
        today = patch.object(desk.payroll, "work_today", side_effect=lambda: sla.local(self.stamp).date())
        today.start()
        self.addCleanup(today.stop)
        with desk.db() as conn:
            conn.execute("INSERT INTO staff_functions VALUES(?,'integrator')", (self.staff["id"],))

    def enable(self, code="plus", **kwargs):
        r = self.admin.put(self.path, json=dict(code=code, month="2026-11", **kwargs))
        self.assertEqual(r.status_code, 200, r.text)

    def new(self, priority="urgent", cover=True, **kwargs):
        r = self.client.post("/api/tickets", json=dict(title="Сбой LMS", description="Не открывается курс",
                             priority=priority, service_type="support", **kwargs))
        self.assertEqual(r.status_code, 201, r.text)
        tid = r.json()["id"]
        url = f"/api/tickets/{tid}"
        self.admin.patch(url + "/assignee", json={"assignee_id": self.staff["id"]}).raise_for_status()
        if cover:
            self.admin.put(f"/api/billing/support-ticket/{tid}", json={"kind": "diagnosis"}).raise_for_status()
        return url

    def read(self, url):
        return self.admin.get(url).json()["ticket"]

    def move(self, url, status="working"):
        self.admin.patch(url + "/status", json={"status": status}).raise_for_status()

    def log(self, url, mins, request_id="usage-001", **kw):
        return self.admin.post(url + "/time-entries", json=dict(minutes=mins, note="Внутренняя запись",
                                                                      request_id=request_id, **kw))

    def test_calendar_priorities_pause_and_reaction(self):
        self.enable(holidays=["2026-11-09"])
        url = self.new()
        self.assertEqual(self.read(url)["response_due_at"], "2026-11-10T07:30:00+00:00")
        self.assertEqual(self.read(url)["start_due_at"], "2026-11-10T09:30:00+00:00")
        self.stamp = "2026-11-06T15:45:00+00:00"
        self.move(url, "waiting")
        self.assertIsNone(self.read(url)["response_due_at"])
        self.stamp = "2026-11-10T07:00:00+00:00"
        self.client.post(url + "/messages", json=dict(body="Доступы выданы", request_id="reply-001")).raise_for_status()
        self.assertEqual(self.read(url)["response_due_at"], "2026-11-10T08:45:00+00:00")
        self.admin.patch(url + "/priority", json={"priority": "high"}).raise_for_status()
        self.assertEqual(self.read(url)["response_due_at"], "2026-11-10T10:45:00+00:00")
        self.admin.post(url + "/messages", json=dict(body="Принято, P2", request_id="answer-002")).raise_for_status()
        self.move(url)
        self.assertEqual(self.read(url)["work_started_at"], self.stamp)
        self.assertEqual(self.admin.get(self.path).json()["met"], 1)

    def test_atomic_usage_no_deposit_no_double_act_and_rollover(self):
        self.enable("standard")
        url = self.new()
        self.move(url)
        self.log(url, 16).raise_for_status()
        self.log(url, 16).raise_for_status()
        self.assertEqual(self.read(url)["actual_minutes"], 16)
        self.assertEqual(self.client.get(self.path).json()["used"], 30)
        with ThreadPoolExecutor(2) as pool:
            outcomes = list(pool.map(lambda i: self.log(url, 210, f"parallel-{i}").status_code, [1, 2]))
        self.assertEqual(sorted(outcomes), [201, 409])
        self.assertTrue(self.read(url)["support"]["hold"])
        self.assertEqual(self.log(url, 1, "over-limit").status_code, 409)
        self.assertEqual(self.client.get(self.path).json()["remaining"], 0)
        self.assertNotIn("Внутренняя запись", self.client.get(self.path).text)
        self.assertEqual(self.read(self.new(cover=False))["response_due_at"], "2026-12-01T14:00:00+00:00")
        self.move(url, "done")
        tid = self.read(url)["id"]
        self.assertEqual(self.admin.post("/api/billing/invoices", json=dict(doc_type="act", client_type="user",
                         client_id=self.user["id"], ticket_ids=[tid])).status_code, 409)
        self.stamp = "2026-11-30T21:00:00+00:00"
        self.assertEqual(self.client.get(self.path).json()["remaining"], 240)
        self.assertEqual(self.client.get(self.path + "?month=2026-11").json()["remaining"], 0)

    def test_plan_and_payment_permissions(self):
        self.assertEqual(self.other.get(self.path).status_code, 403)
        self.assertEqual(self.client.put(self.path, json={"code":"plus","month":"2026-11"}).status_code, 403)
        self.assertEqual(self.admin.put(self.path, json={"code":"plus","month":"2026-11","continuous":True}).status_code, 422)
        self.enable("premium", fee=230000, quota=2160, response=[30,60,120,240], start=[60,120,240,None], continuous=True)
        self.stamp = "2026-11-07T21:30:00+00:00"
        self.assertEqual(self.read(self.new())["response_due_at"], "2026-11-07T22:00:00+00:00")
        data = dict(doc_type="invoice", client_type="user", client_id=self.user["id"], support_month="2026-11")
        path = "/api/billing/invoices"
        response = self.admin.post(path, json=data)
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(response.json()["total_rub"], 230000)
        self.assertEqual(self.admin.post(path, json=data).status_code, 409)
        self.admin.patch(f"{path}/{response.json()['id']}/status", json={"status":"paid"}).raise_for_status()
        self.assertEqual(self.client.get("/api/billing/overview").json()["balance_rub"], 0)
        revision = self.admin.get(self.path).json()["revision"]
        for month, status in [("2026-11",409), ("2026-12",200), ("2026-12",409)]:
            self.assertEqual(self.admin.put(self.path, json=dict(code="pro", month=month, revision=revision)).status_code, status)
        self.assertEqual(self.client.get(self.path+"?month=2026-12").json()["plan"]["quota"], 960)

    def test_planned_work_explicit_approval_even_with_auto_limit(self):
        self.enable()
        url = self.new("low")
        with desk.db() as conn:
            conn.execute("UPDATE customer_profiles SET auto_approve_rub=100000")
        offer = self.admin.post(url + "/estimates", json=dict(effort_minutes=75, assessment_minutes=5)).json()
        self.assertEqual(offer["state"], "pending")
        self.assertEqual(offer["amount_rub"], 0)
        self.assertIn("75 мин", self.client.get(url).json()["estimates"][0]["note"])
        self.assertEqual(self.client.get(self.path).json()["tickets"][0]["decision"], "pending")
        self.assertEqual(self.admin.patch(url + "/status", json={"status":"working"}).status_code, 409)
        self.client.post(url + "/estimates/decision", json=dict(estimate_id=offer["id"], action="approve")).raise_for_status()
        self.log(url, 61).raise_for_status()
        self.assertEqual(self.log(url, 1, "another-01").status_code, 409)
        self.assertEqual(self.client.get("/api/billing/overview").json()["held_rub"], 0)
        self.assertEqual(self.client.get(self.path).json()["used"], 75)
        self.move(url, "done")
        self.assertEqual(self.admin.get("/api/billing/overview").json()["clients"][0]["unbilled_minutes"], 0)
        self.assertEqual(self.admin.post("/api/service-entries", json=dict(ticket_id=self.read(url)["id"],
            customer_id=self.user["id"], kind="call", minutes=10, note="Итоги")).status_code, 409)

    def test_credit_thresholds_and_manual_claim(self):
        self.enable()
        for i in range(5):
            self.stamp = "2026-11-10T06:00:00+00:00"
            url = self.new()
            self.stamp = "2026-11-10T08:17:59+00:00" if i < 4 else "2026-11-10T08:18:00+00:00"
            self.admin.post(url + "/messages", json=dict(body="Принято",request_id="reply-001")).raise_for_status()
        self.assertEqual(self.admin.get(self.path).json()["suggested"], 48)
        self.assertFalse(self.admin.get(self.path).json()["can_claim"])
        self.stamp = "2026-12-02T06:00:00+00:00"
        claim = dict(month="2026-11", received="2026-12-01", evidence="Письмо №3 по обращению №5")
        self.assertEqual(self.client.get(self.path).json()["remaining"], 480)
        self.assertTrue(self.admin.get(self.path + "?month=2026-11").json()["can_claim"])
        self.admin.post(self.path+"/credit", json=claim).raise_for_status()
        self.assertEqual(self.admin.post(self.path+"/credit", json=claim).status_code, 409)
        self.assertEqual(self.client.get(self.path).json()["remaining"], 528)
        self.assertNotIn("Письмо", self.client.get(self.path).text)
        self.assertEqual([sla.credit_percent(*pair) for pair in [(3,4),(9,10),(8,10),(7,10)]], [0,0,10,20])

    def test_yearly_fee_covers_twelve_months_and_cancellation_releases_period(self):
        self.enable("pro")
        path = "/api/billing/invoices"
        data = dict(client_type="user", client_id=self.user["id"], doc_type="invoice", support_month="2026-11")
        annual = self.admin.post(path, json=dict(data, support_annual=True))
        self.assertEqual(annual.status_code, 201, annual.text)
        self.assertEqual(annual.json()["total_rub"], 1294920)
        self.assertEqual(self.admin.post(path, json=dict(data, support_month="2026-12")).status_code, 409)
        last = self.client.get(self.path + "?month=2027-10").json()
        self.assertEqual(last["invoice"]["id"], annual.json()["id"])
        self.assertIsNone(self.client.get(self.path + "?month=2027-11").json()["invoice"])
        self.admin.patch(f"{path}/{annual.json()['id']}/status", json={"status": "cancelled"}).raise_for_status()
        self.admin.post(path, json=dict(data, support_month="2026-12")).raise_for_status()
        self.assertEqual(self.admin.post(path, json=dict(data, support_annual=True)).status_code, 409)

    def test_organization_scope_private_titles_and_shared_quota(self):
        with desk.db() as conn:
            oid = conn.execute("INSERT INTO organizations(name,created_at) VALUES('Центр',?)", (self.stamp,)).lastrowid
            for uid, role in [(self.user["id"], "member"), (self.other_user["id"], "owner")]:
                conn.execute("INSERT INTO organization_members VALUES(?,?,?,?)", (oid,uid,role,self.stamp))
        self.path = f"/api/billing/support/org/{oid}"
        self.enable()
        private = self.new()
        self.move(private)
        self.log(private, 24).raise_for_status()
        shared = self.new("low", visibility="organization")
        estimate = self.admin.post(shared + "/estimates", json=dict(effort_minutes=90,assessment_minutes=15)).json()
        body = dict(estimate_id=estimate["id"], action="approve")
        self.assertEqual(self.client.post(shared + "/estimates/decision", json=body).status_code, 403)
        self.other.post(shared + "/estimates/decision", json=body).raise_for_status()
        self.assertEqual(self.admin.get(self.path).json()["committed"], 90)
        self.log(shared, 44).raise_for_status()
        for who, count in [(self.client, 2), (self.other, 1)]:
            data = who.get(self.path).json()
            self.assertEqual(len(data["tickets"]), count)
            self.assertEqual(data["remaining"], 405)
            self.assertNotIn("assignee", data["tickets"][0])
            self.assertNotIn("deal", data)
        self.assertEqual(self.admin.get(self.path).json()["committed"], 45)

    def test_finance_totals_do_not_grant_access_to_ticket_details(self):
        self.enable()
        url = self.new()
        self.move(url)
        self.log(url, 21).raise_for_status()
        with desk.db() as conn:
            reader = dict(desk.create_user(conn, "Финансы", "finance@example.test", "password123", "employee"))
            data = sla.report(desk, conn, "user", self.user["id"], "2026-11", reader, self.stamp)
            self.assertEqual(data["used"], 30)
            self.assertEqual(data["tickets"], [])
            self.assertNotIn("deal", data)

    def test_pm_review_is_internal_and_excluded_work_cannot_spend(self):
        old = self.new(cover=False)
        self.enable("standard")
        self.assertIsNone(self.read(old)["support_plan_id"])
        with desk.db() as conn:
            conn.execute("UPDATE users SET role='employee',team_role='integrator' WHERE id=?", (self.other_user["id"],))
        url = self.new("normal",cover=False)
        tid = self.read(url)["id"]
        switch = f"/api/billing/support-ticket/{tid}"
        self.assertEqual(self.admin.put(switch,json={"kind":"update"}).status_code,409)
        self.assertEqual(self.client.put(switch,json={"kind":"diagnosis"}).status_code,403)
        self.admin.patch(url + "/assignee", json={"assignee_id": self.other_user["id"]}).raise_for_status()
        self.admin.put(switch,json={"kind":"consultation"}).raise_for_status()
        offer = self.other.post(url + "/estimates", json=dict(effort_minutes=35, assessment_minutes=10)).json()
        self.assertEqual(offer["state"], "pending_pm")
        self.assertIsNone(self.read(url)["first_staff_response_at"])
        target = url + f"/estimates/{offer['id']}/pm-review"
        self.assertEqual(self.admin.post(target, json={"pm_effort_minutes": 10}).status_code, 422)
        self.admin.post(target, json={"client_note":"Аудит настроек"}).raise_for_status()
        self.assertIn("45 мин", self.client.get(url).json()["estimates"][0]["note"])
        self.assertEqual(self.read(url)["first_staff_response_at"], self.stamp)
        self.assertEqual(self.admin.get(self.path).json()["proposed"],45)
        self.assertEqual(self.admin.put(switch,json={"kind":None}).status_code,409)

    def test_extra_paid_work_requires_explicit_approval_after_exhaustion(self):
        self.enable("standard")
        url = self.new()
        self.move(url)
        self.log(url, 240).raise_for_status()
        extra = self.new("high", cover=False)
        with desk.db() as conn:
            conn.execute("UPDATE customer_profiles SET auto_approve_rub=100000")
        offer = self.admin.post(extra + "/estimates", json=dict(effort_minutes=60, assessment_minutes=5)).json()
        self.assertEqual(offer["state"], "pending")
        self.assertTrue(self.read(extra)["support"]["hold"])
        self.client.post(extra + "/estimates/decision", json=dict(estimate_id=offer["id"], action="approve")).raise_for_status()
        self.assertFalse(self.read(extra)["support"]["hold"])
        self.log(extra, 55).raise_for_status()
        self.assertEqual(self.client.get("/api/billing/overview").json()["held_rub"], offer["amount_rub"])
        self.assertEqual(self.admin.get(self.path).json()["used"],240)
