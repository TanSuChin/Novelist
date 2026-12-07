import io
import json
import secrets
import unittest
import wave

from fastapi.testclient import TestClient

from app.database import init_db
from app.main import app


def _make_silent_wav(duration_sec: float = 1.0, sample_rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(b"\x00\x00" * int(duration_sec * sample_rate))
    return buf.getvalue()


class TestRemoteSmartBandWorkflow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        init_db()
        cls.client = TestClient(app)
        uname = f"remote_band_{secrets.token_hex(4)}"
        reg = cls.client.post(
            "/api/auth/register",
            json={
                "name": "Remote Band User",
                "email": f"{uname}@example.test",
                "username": uname,
                "password": "TestPassword#123",
                "secret_access_password": "TestSecret#123",
            },
        )
        assert reg.status_code == 201, reg.text
        cls.decoy_token = reg.json()["token"]
        unlock = cls.client.post(
            "/api/auth/unlock-protected",
            headers={"Authorization": f"Bearer {cls.decoy_token}"},
            json={"candidate_password": "TestSecret#123"},
        )
        assert unlock.status_code == 200 and unlock.json().get("unlocked"), unlock.text
        cls.token = unlock.json()["token"]
        cls.headers = {"Authorization": f"Bearer {cls.token}"}

        devices = cls.client.get("/api/iot/devices", headers=cls.headers).json()
        assert len(devices) >= 1
        cls.device_id = devices[0]["device_id"]

    def test_01_rejects_start_when_unpaired_or_disconnected(self):
        # Ensure unpaired
        self.client.post("/api/iot/pairing/revoke", headers=self.headers)
        res = self.client.post(
            f"/api/iot/devices/{self.device_id}/command",
            headers=self.headers,
            json={"command": "START_PHONE_RECORDING", "command_id": "cmd-unpaired-1"},
        )
        self.assertEqual(res.status_code, 400)

        # Pair phone, but do not connect mobile WebSocket
        pair = self.client.post("/api/iot/pairing/create", headers=self.headers, json={"device_id": self.device_id})
        self.assertEqual(pair.status_code, 200)
        code = pair.json()["pairing_code"]

        approve = self.client.post(
            "/api/iot/pairing/approve",
            headers=self.headers,
            json={
                "pairing_code": code,
                "phone_name": "Pixel 9 Pro",
                "phone_platform": "android",
                "remote_recording_enabled": True,
                "mic_permission_status": "granted",
            },
        )
        self.assertEqual(approve.status_code, 200)
        self.assertTrue(approve.json()["paired"])

        # Connect and immediately disconnect mobile WS so _MOBILE_HEARTBEATS is cleared
        with self.client.websocket_connect("/api/iot/ws?client_type=mobile") as ws:
            ws.send_text(json.dumps({"type": "auth", "token": self.token}))
            auth_ok = json.loads(ws.receive_text())
            self.assertEqual(auth_ok["type"], "auth_ok")

        res_offline = self.client.post(
            f"/api/iot/devices/{self.device_id}/command",
            headers=self.headers,
            json={"command": "START_PHONE_RECORDING", "command_id": "cmd-offline-1"},
        )
        self.assertEqual(res_offline.status_code, 409)

    def test_02_enforces_opt_in_and_mic_permission(self):
        with self.client.websocket_connect("/api/iot/ws?client_type=mobile") as mobile_ws:
            mobile_ws.send_text(json.dumps({"type": "auth", "token": self.token}))
            self.assertEqual(json.loads(mobile_ws.receive_text())["type"], "auth_ok")

            # Disable remote recording opt-in
            self.client.post(
                "/api/iot/pairing/preferences",
                headers=self.headers,
                json={"remote_recording_enabled": False, "mic_permission_status": "granted"},
            )
            r1 = self.client.post(
                f"/api/iot/devices/{self.device_id}/command",
                headers=self.headers,
                json={"command": "START_PHONE_RECORDING", "command_id": "cmd-optout-1"},
            )
            self.assertEqual(r1.status_code, 403)

            # Enable opt-in but deny mic permission
            self.client.post(
                "/api/iot/pairing/preferences",
                headers=self.headers,
                json={"remote_recording_enabled": True, "mic_permission_status": "denied"},
            )
            r2 = self.client.post(
                f"/api/iot/devices/{self.device_id}/command",
                headers=self.headers,
                json={"command": "START_PHONE_RECORDING", "command_id": "cmd-nomic-1"},
            )
            self.assertEqual(r2.status_code, 403)

    def test_03_full_websocket_remote_recording_idempotency_and_completion(self):
        self.client.post(
            "/api/iot/pairing/preferences",
            headers=self.headers,
            json={"remote_recording_enabled": True, "mic_permission_status": "granted"},
        )

        with self.client.websocket_connect("/api/iot/ws?client_type=web") as web_ws, \
             self.client.websocket_connect("/api/iot/ws?client_type=mobile") as mobile_ws:
            web_ws.send_text(json.dumps({"type": "auth", "token": self.token}))
            self.assertEqual(json.loads(web_ws.receive_text())["type"], "auth_ok")

            mobile_ws.send_text(json.dumps({"type": "auth", "token": self.token}))
            self.assertEqual(json.loads(mobile_ws.receive_text())["type"], "auth_ok")

            # Website sends START_PHONE_RECORDING
            start_res = self.client.post(
                f"/api/iot/devices/{self.device_id}/command",
                headers=self.headers,
                json={"command": "START_PHONE_RECORDING", "command_id": "cmd-start-unique-1"},
            )
            self.assertEqual(start_res.status_code, 200, start_res.text)
            session_id = start_res.json()["session"]["session_id"]

            # Mobile receives START_PHONE_RECORDING over WebSocket
            cmd_msg = json.loads(mobile_ws.receive_text())
            self.assertEqual(cmd_msg["type"], "remote_command")
            self.assertEqual(cmd_msg["command"], "START_PHONE_RECORDING")
            self.assertEqual(cmd_msg["session_id"], session_id)

            # Idempotent replay of exact same command_id returns existing session without conflict
            replay_res = self.client.post(
                f"/api/iot/devices/{self.device_id}/command",
                headers=self.headers,
                json={"command": "START_PHONE_RECORDING", "command_id": "cmd-start-unique-1"},
            )
            self.assertEqual(replay_res.status_code, 200)
            self.assertTrue(replay_res.json().get("idempotent"))

            # Duplicate START with new command_id while active is rejected (409)
            dup_res = self.client.post(
                f"/api/iot/devices/{self.device_id}/command",
                headers=self.headers,
                json={"command": "START_PHONE_RECORDING", "command_id": "cmd-start-dup-2"},
            )
            self.assertEqual(dup_res.status_code, 409)

            # Mobile acknowledges microphone actually started
            ack_rec = self.client.post(
                f"/api/iot/remote-recording/{session_id}/ack",
                headers=self.headers,
                json={"status": "recording", "duration_seconds": 0},
            )
            self.assertEqual(ack_rec.status_code, 200)

            # Website stops recording
            stop_res = self.client.post(
                f"/api/iot/devices/{self.device_id}/command",
                headers=self.headers,
                json={"command": "STOP_PHONE_RECORDING", "command_id": "cmd-stop-1"},
            )
            self.assertEqual(stop_res.status_code, 200)
            stop_msg = json.loads(mobile_ws.receive_text())
            self.assertEqual(stop_msg["command"], "STOP_PHONE_RECORDING")

            # Mobile uploads audio & completes session
            upload = self.client.post(
                "/api/recordings",
                headers=self.headers,
                data={"title": "Remote Phone Recording", "duration": "00:02", "language": "auto"},
                files={"file": ("remote.wav", _make_silent_wav(1.0), "audio/wav")},
            )
            self.assertEqual(upload.status_code, 201)
            rid = upload.json()["recording_id"]

            ack_done = self.client.post(
                f"/api/iot/remote-recording/{session_id}/ack",
                headers=self.headers,
                json={
                    "status": "completed",
                    "duration_seconds": 2,
                    "recording_id": rid,
                    "transcript": "Simulated remote transcript",
                },
            )
            self.assertEqual(ack_done.status_code, 200)
            self.assertEqual(ack_done.json()["session"]["status"], "completed")
            self.assertEqual(ack_done.json()["session"]["recording_id"], rid)

            # Clean up uploaded recording
            self.client.delete(f"/api/recordings/{rid}", headers=self.headers)

    def test_04_qr_payload_parsing_status_fields_and_cross_account_error(self):
        # Create a fresh pairing code
        self.client.post("/api/iot/pairing/revoke", headers=self.headers)
        pair = self.client.post("/api/iot/pairing/create", headers=self.headers, json={"device_id": self.device_id})
        self.assertEqual(pair.status_code, 200)
        code = pair.json()["pairing_code"]

        # Status must expose pairing_status='pending' and device_id
        st_pending = self.client.get("/api/iot/pairing/status", headers=self.headers).json()
        self.assertEqual(st_pending["pairing_status"], "pending")
        self.assertEqual(st_pending["device_id"], self.device_id)

        # Different user attempting to approve gets clear 403 account-mismatch error
        other_uname = f"other_{secrets.token_hex(4)}"
        r_reg = self.client.post(
            "/api/auth/register",
            json={
                "name": "Other User",
                "email": f"{other_uname}@example.test",
                "username": other_uname,
                "password": "TestPassword#123",
                "secret_access_password": "TestSecret#123",
            },
        )
        r_un = self.client.post(
            "/api/auth/unlock-protected",
            headers={"Authorization": f"Bearer {r_reg.json()['token']}"},
            json={"candidate_password": "TestSecret#123"},
        )
        other_headers = {"Authorization": f"Bearer {r_un.json()['token']}"}
        mismatch = self.client.post(
            "/api/iot/pairing/approve",
            headers=other_headers,
            json={"pairing_code": code, "phone_name": "Other Phone", "phone_platform": "android"},
        )
        self.assertEqual(mismatch.status_code, 403)
        self.assertIn("different Novelist account", mismatch.json()["detail"])

        # Approving a full QR URI (>32 chars) works cleanly
        full_qr = f"novelist://pair?code={code}&device_id={self.device_id}"
        ok = self.client.post(
            "/api/iot/pairing/approve",
            headers=self.headers,
            json={"pairing_code": full_qr, "phone_name": "Pixel 9", "phone_platform": "android"},
        )
        self.assertEqual(ok.status_code, 200, ok.text)
        self.assertEqual(ok.json()["pairing_status"], "paired")
        self.assertEqual(ok.json()["device_id"], self.device_id)


if __name__ == "__main__":
    unittest.main()
