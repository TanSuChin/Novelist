import io
import os
import subprocess
import tempfile
import unittest
import wave
from pathlib import Path

from fastapi.testclient import TestClient

from app.database import AUDIO_DIR, init_db
from app.main import app


def _make_silent_wav(duration_sec: float = 1.5, sample_rate: int = 16000) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(b"\x00\x00" * int(duration_sec * sample_rate))
    return buf.getvalue()


def _make_tts_wav(text: str) -> bytes | None:
    """Synthesize a clean English WAV via Windows SAPI if available."""
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav_path = tf.name
    try:
        ps = (
            "Add-Type -AssemblyName System.Speech; "
            "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
            "$s.Rate = -1; "
            f"$s.SetOutputToWaveFile('{wav_path}'); "
            f"$s.Speak('{text}'); "
            "$s.Dispose();"
        )
        res = subprocess.run(
            ["powershell", "-NoProfile", "-Command", ps],
            capture_output=True,
            timeout=20,
        )
        if res.returncode == 0 and os.path.exists(wav_path) and os.path.getsize(wav_path) > 44:
            return Path(wav_path).read_bytes()
        return None
    except Exception:
        return None
    finally:
        if os.path.exists(wav_path):
            os.unlink(wav_path)


class TestSpeechToTextEndpoint(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import secrets
        init_db()
        cls.client = TestClient(app)
        uname = f"stt_test_{secrets.token_hex(4)}"
        reg = cls.client.post(
            "/api/auth/register",
            json={
                "name": "STT Test User",
                "email": f"{uname}@example.test",
                "username": uname,
                "password": "TestPassword#123",
                "secret_access_password": "TestSecret#123",
            },
        )
        assert reg.status_code == 201, reg.text
        decoy_token = reg.json()["token"]
        unlock = cls.client.post(
            "/api/auth/unlock-protected",
            headers={"Authorization": f"Bearer {decoy_token}"},
            json={"candidate_password": "TestSecret#123"},
        )
        assert unlock.status_code == 200 and unlock.json().get("unlocked"), unlock.text
        cls.headers = {"Authorization": f"Bearer {unlock.json()['token']}"}
        cls.created_ids: list[int] = []

    @classmethod
    def tearDownClass(cls):
        for rid in cls.created_ids:
            cls.client.delete(f"/api/recordings/{rid}", headers=cls.headers)

    def test_empty_audio_handled_gracefully(self):
        res = self.client.post(
            "/api/recordings",
            headers=self.headers,
            data={"title": "Empty Test", "duration": "00:00", "language": "auto"},
            files={"file": ("empty.m4a", b"", "audio/mp4")},
        )
        self.assertEqual(res.status_code, 201, res.text)
        body = res.json()
        self.created_ids.append(body["recording_id"])
        stt = body["transcription"]
        self.assertFalse(stt["speech_detected"])
        self.assertEqual(stt["status"], "empty_audio")
        self.assertEqual(stt["text"], "")

    def test_silent_wav_returns_no_speech_without_hallucination(self):
        silent_bytes = _make_silent_wav(2.0)
        res = self.client.post(
            "/api/recordings",
            headers=self.headers,
            data={"title": "Silent Test", "duration": "00:02", "language": "auto"},
            files={"file": ("silent.wav", silent_bytes, "audio/wav")},
        )
        self.assertEqual(res.status_code, 201, res.text)
        body = res.json()
        self.created_ids.append(body["recording_id"])
        stt = body["transcription"]
        self.assertFalse(stt["speech_detected"])
        self.assertEqual(stt["status"], "no_speech")
        self.assertEqual(stt["text"], "")

    def test_english_speech_transcribed_accurately(self):
        wav_bytes = _make_tts_wav("Please do not hurt me. I need help right now.")
        if wav_bytes is None:
            self.skipTest("Windows SAPI TTS not available in this environment")
        res = self.client.post(
            "/api/recordings",
            headers=self.headers,
            data={"title": "English STT Test", "duration": "00:04", "language": "en"},
            files={"file": ("speech.wav", wav_bytes, "audio/wav")},
        )
        self.assertEqual(res.status_code, 201, res.text)
        body = res.json()
        self.created_ids.append(body["recording_id"])
        stt = body["transcription"]
        self.assertTrue(stt["speech_detected"], stt)
        self.assertEqual(stt["status"], "ok")
        self.assertEqual(stt["language"], "en")
        lower = stt["text"].lower()
        self.assertTrue("hurt" in lower or "help" in lower, f"Unexpected transcript: {stt['text']}")

    def test_extension_preserved_for_m4a(self):
        res = self.client.post(
            "/api/recordings",
            headers=self.headers,
            data={"title": "Ext Test", "duration": "00:01", "language": "ms"},
            files={"file": ("session.m4a", b"", "audio/mp4")},
        )
        self.assertEqual(res.status_code, 201, res.text)
        rid = res.json()["recording_id"]
        self.created_ids.append(rid)
        recs = self.client.get("/api/recordings", headers=self.headers).json()
        match = next(r for r in recs if r["recording_id"] == rid)
        self.assertTrue(match["file_reference"].endswith(".m4a"), match["file_reference"])
        self.assertTrue((AUDIO_DIR / match["file_reference"]).exists())


if __name__ == "__main__":
    unittest.main()
