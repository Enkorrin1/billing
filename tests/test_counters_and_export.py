"""Tests for unified /api/counters, payroll CSV export, Russian 422 errors, and viewer recurring guard."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from datetime import date, timedelta
from fastapi.testclient import TestClient

import app as desk


class CountersAndExportTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        database = patch.object(desk, "DB_PATH", Path(tmp.name) / "counters.db")
        database.start()
        self.addCleanup(database.stop)
        desk.init_db()
        self.client = TestClient(desk.app)
        self.addCleanup(self.client.close)
        self.admin_id = self._create_user("admin@test.local", "Admin", "admin")
        self.emp_id = self._create_user("emp@test.local", "Employee", "employee")
        self.cust_id = self._create_user("cust@test.local", "Customer", "customer")
        self.viewer_id = self._create_user("viewer@test.local", "Viewer", "customer")

    def _create_user(self, email, name, role):
        with desk.db() as conn:
            cur = conn.execute(
                "INSERT INTO users(email, name, password_hash, role, active, created_at) VALUES(?,?,?,?,1,?)",
                (email, name, desk.password_hash("Password123!"), role, desk.now()),
            )
            return cur.lastrowid

    def _login(self, email):
        r = self.client.post("/api/login", json={"email": email, "password": "Password123!"})
        self.assertEqual(r.status_code, 200, r.text)

    def test_unified_counters_and_russian_422(self):
        self._login("admin@test.local")
        r = self.client.get("/api/counters")
        self.assertEqual(r.status_code, 200)
        data = r.json()
        self.assertEqual(set(data.keys()), {"tickets_open", "tickets_mine", "tasks_open", "unread_notifications", "unread_chats"})
        self.assertEqual(data["tickets_open"], 0)

        # Validation error should be in Russian, not raw English Pydantic message
        bad = self.client.post("/api/tickets", json={"title": "a", "description": "b"})
        self.assertEqual(bad.status_code, 422)
        detail = bad.json()["detail"]
        self.assertIsInstance(detail, str)
        self.assertNotIn("String should have at least", detail)
        self.assertIn("минимум", detail)

    def test_payroll_csv_export_scopes_by_role(self):
        today = date.today()
        start = (today - timedelta(days=30)).isoformat()
        end = today.isoformat()

        self._login("admin@test.local")
        r = self.client.get(f"/api/payroll/export.csv?period_start={start}&period_end={end}")
        self.assertEqual(r.status_code, 200)
        self.assertIn("text/csv", r.headers["content-type"])
        self.assertIn("Исполнитель", r.text)

        self._login("cust@test.local")
        r_cust = self.client.get(f"/api/payroll/export.csv?period_start={start}&period_end={end}")
        self.assertEqual(r_cust.status_code, 403)

    def test_viewer_cannot_create_org_recurring_ticket(self):
        with desk.db() as conn:
            org_id = conn.execute(
                "INSERT INTO organizations(name, created_at) VALUES('TestOrg', ?)", (desk.now(),)
            ).lastrowid
            conn.execute(
                "INSERT INTO organization_members(organization_id, user_id, role, joined_at) VALUES(?,?,?,?)",
                (org_id, self.viewer_id, "viewer", desk.now()),
            )
        self._login("viewer@test.local")
        r = self.client.post(
            "/api/recurring-tickets",
            json={
                "title": "Monthly check",
                "description": "Check backups and logs",
                "service_type": "maintenance",
                "priority": "normal",
                "visibility": "organization",
                "frequency": "monthly",
                "day": 1,
            },
        )
        self.assertEqual(r.status_code, 403)


if __name__ == "__main__":
    unittest.main()
