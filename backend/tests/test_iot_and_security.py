import os
import tempfile
import unittest

# Point to an isolated temporary SQLite database before importing app modules
_tmp_dir = tempfile.mkdtemp(prefix="novelist_iot_test_")
os.environ["NOVELIST_DB_PATH"] = os.path.join(_tmp_dir, "test_novelist.db")
os.environ["NOVELIST_AUDIO_DIR"] = os.path.join(_tmp_dir, "audio")

from fastapi.testclient import TestClient  # noqa: E402
from app.database import init_db  # noqa: E402
from app.main import app  # noqa: E402


class TestIoTAndProtectedSecurity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        init_db()
        cls.client = TestClient(app)

    def _login_and_unlock(self, username: str, password: str, pin: str):
        login_res = self.client.post("/api/auth/login", json={"username": username, "password": password})
        self.assertEqual(login_res.status_code, 200)
        decoy_token = login_res.json()["token"]

        unlock_res = self.client.post(
            "/api/auth/unlock-protected",
            json={"candidate_password": pin},
            headers={"Authorization": f"Bearer {decoy_token}"},
        )
        self.assertEqual(unlock_res.status_code, 200)
        self.assertTrue(unlock_res.json()["unlocked"])
        protected_token = unlock_res.json()["token"]
        return decoy_token, protected_token

    def test_decoy_token_blocked_from_protected_and_iot_endpoints(self):
        decoy_token, _ = self._login_and_unlock("demo_reader", "ReaderPassword123!", "safeplace")
        headers = {"Authorization": f"Bearer {decoy_token}"}

        for path in ("/api/incidents", "/api/wellbeing/status", "/api/iot/devices", "/api/iot/events"):
            res = self.client.get(path, headers=headers)
            self.assertEqual(res.status_code, 403, f"Expected 403 for decoy token on {path}")

    def test_iot_device_lifecycle_sos_cancel_fall_and_contact_exclusion(self):
        _, token = self._login_and_unlock("demo_reader", "ReaderPassword123!", "safeplace")
        headers = {"Authorization": f"Bearer {token}"}

        # 1. Auto-provisioned virtual Safety Band
        devs = self.client.get("/api/iot/devices", headers=headers)
        self.assertEqual(devs.status_code, 200)
        self.assertGreaterEqual(len(devs.json()), 1)
        device_id = devs.json()[0]["device_id"]

        # 2. Add an abuser-linked excluded contact and verify it is NOT notified
        ex_contact = self.client.post(
            "/api/contacts",
            json={
                "contact_name": "Excluded Relative",
                "phone_number": "+6011-0000000",
                "relationship": "Relative",
                "exclude_abuser_linked": True,
            },
            headers=headers,
        )
        self.assertEqual(ex_contact.status_code, 201)

        # 3. Trigger SOS + verify duplicate suppression within 15s
        sos1 = self.client.post(
            "/api/iot/events",
            json={"device_id": device_id, "event_type": "sos_triggered", "source_mode": "simulation"},
            headers=headers,
        )
        self.assertEqual(sos1.status_code, 201)
        sos_id = sos1.json()["event_id"]

        sos_dup = self.client.post(
            "/api/iot/events",
            json={"device_id": device_id, "event_type": "sos_triggered", "source_mode": "simulation"},
            headers=headers,
        )
        self.assertEqual(sos_dup.status_code, 201)
        self.assertTrue(sos_dup.json()["duplicate_suppressed"])

        # 4. Confirm SOS in simulation mode -> must be 'simulated', never 'sent', excluding abuser-linked contact
        confirm = self.client.post(f"/api/iot/events/{sos_id}/confirm", json={}, headers=headers)
        self.assertEqual(confirm.status_code, 200)
        data = confirm.json()
        self.assertEqual(data["delivery_status"], "simulated")
        notified_names = [d["contact_name"] for d in data["deliveries"]]
        self.assertNotIn("Excluded Relative", notified_names)

        # 5. Trigger Fall -> must NOT create an abuse incident, and can be cancelled
        before_incidents = len(self.client.get("/api/incidents", headers=headers).json())
        fall = self.client.post(
            "/api/iot/events",
            json={"device_id": device_id, "event_type": "fall_detected", "source_mode": "simulation"},
            headers=headers,
        )
        self.assertEqual(fall.status_code, 201)
        fall_id = fall.json()["event_id"]
        after_incidents = len(self.client.get("/api/incidents", headers=headers).json())
        self.assertEqual(before_incidents, after_incidents)

        cancel = self.client.post(f"/api/iot/events/{fall_id}/cancel", json={"reason": "I'm OK"}, headers=headers)
        self.assertEqual(cancel.status_code, 200)
        self.assertEqual(cancel.json()["status"], "cancelled")

    def test_create_incident_returns_id_and_notify_checks_ownership(self):
        _, token = self._login_and_unlock("demo_reader", "ReaderPassword123!", "safeplace")
        headers = {"Authorization": f"Bearer {token}"}

        inc = self.client.post(
            "/api/incidents",
            json={"incident_type": "psychological", "description": "Test incident entry"},
            headers=headers,
        )
        self.assertEqual(inc.status_code, 201)
        self.assertIsInstance(inc.json()["incident_id"], int)

        # Non-existent / unowned incident_id should 404
        bad_notify = self.client.post("/api/contacts/notify-emergency?incident_id=999999", headers=headers)
        self.assertEqual(bad_notify.status_code, 404)


if __name__ == "__main__":
    unittest.main()
