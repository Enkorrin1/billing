import os
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import Mock

temp = tempfile.TemporaryDirectory()
os.environ.setdefault("APP_DB", str(Path(temp.name) / "sla.db"))
import app as service


class AnalyticsSLA(unittest.TestCase):
    def test_empty_metrics_are_not_successes(self):
        conn = Mock()
        conn.execute.return_value.fetchall.return_value = []
        report = service.calculate_analytics(conn)
        for key in ("response", "estimate", "delivery"):
            self.assertIsNone(report[f"sla_{key}_met_pct"])
            self.assertEqual(report[f"sla_{key}_total"], 0)

    def test_deadlines(self):
        as_of = datetime(2026, 12, 16, 10, tzinfo=timezone.utc)
        due = "2026-12-16T11:00:00+00:00"
        late = "2026-12-16T11:01:00+00:00"
        self.assertIsNone(service.sla_outcome(due, None, as_of))
        self.assertIs(service.sla_outcome(due, None, datetime.fromisoformat(late)), False)
        self.assertIs(service.sla_outcome(due, due, as_of), True)
        self.assertIs(service.sla_outcome(due, late, as_of), False)
