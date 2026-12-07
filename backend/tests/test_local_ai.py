import json
import unittest
from unittest.mock import MagicMock, patch

from app.local_ai import LocalQwenAnalyzer


class TestLocalQwenAnalyzer(unittest.TestCase):
    def test_offline_fallback_does_not_crash(self):
        analyzer = LocalQwenAnalyzer(base_url="http://127.0.0.1:19999", timeout_seconds=1)
        report = analyzer.analyze_transcript(
            transcript="[00:10] Kau ni memang bodoh dan tak berguna!",
            context="Argument after dinner.",
        )
        self.assertFalse(report["ai_available"])
        self.assertEqual(report["findings"], [])
        self.assertIn("offline", report["overall_summary"].lower())
        self.assertIsNotNone(report["error"])

    @patch("app.local_ai.urllib.request.urlopen")
    def test_malay_english_manglish_structured_output(self, mock_urlopen):
        mock_payload = {
            "message": {
                "content": json.dumps(
                    {
                        "overall_summary": "Potential verbal abuse and intimidation detected for user review.",
                        "findings": [
                            {
                                "detection_category": "verbal_abuse",
                                "flagged_statement": "You ni memang useless lah, bodoh!",
                                "timestamp": "00:14",
                                "explanation": "Contains degrading Manglish/Malay insults.",
                                "confidence_level": 0.88,
                                "recommended_review_status": "requires_human_review",
                            },
                            {
                                "detection_category": "threats_and_intimidation",
                                "flagged_statement": "Jangan cabar I, nanti aku pukul kau.",
                                "timestamp": "00:29",
                                "explanation": "Contains a direct threat of physical harm.",
                                "confidence_level": 0.94,
                                "recommended_review_status": "requires_human_review",
                            },
                            {
                                "detection_category": "non_abusive_context",
                                "flagged_statement": "If it rains tomorrow, we can stay home.",
                                "timestamp": "00:41",
                                "explanation": "Ordinary hypothetical statement.",
                                "confidence_level": 0.95,
                                "recommended_review_status": "no_action_needed",
                            },
                        ],
                    }
                )
            }
        }
        mock_resp = MagicMock()
        mock_resp.read.return_value = json.dumps(mock_payload).encode("utf-8")
        mock_resp.__enter__.return_value = mock_resp
        mock_urlopen.return_value = mock_resp

        analyzer = LocalQwenAnalyzer()
        report = analyzer.analyze_transcript(
            transcript=(
                "[00:14] You ni memang useless lah, bodoh!\n"
                "[00:29] Jangan cabar I, nanti aku pukul kau.\n"
                "[00:41] If it rains tomorrow, we can stay home."
            ),
            context="Recorded during Silent Mode session.",
        )

        self.assertTrue(report["ai_available"])
        self.assertEqual(len(report["potential_verbal_abuse"]), 1)
        self.assertEqual(len(report["potential_threats_and_intimidation"]), 1)
        self.assertEqual(len(report["findings"]), 3)
        self.assertEqual(report["potential_verbal_abuse"][0]["timestamp"], "00:14")
        self.assertEqual(
            report["potential_threats_and_intimidation"][0]["recommended_review_status"],
            "requires_human_review",
        )

    @patch("app.local_ai.urllib.request.urlopen")
    def test_support_guidance_includes_stress_mood_and_abuse_counts(self, mock_urlopen):
        mock_resp = MagicMock()
        mock_resp.read.return_value = json.dumps(
            {"message": {"content": "With 64% stress and 2 recorded incidents, your feelings are valid."}}
        ).encode("utf-8")
        mock_resp.__enter__.return_value = mock_resp
        mock_urlopen.return_value = mock_resp

        analyzer = LocalQwenAnalyzer()
        state_summary = (
            "Hearts remaining: 4/5; Emotional abuse incidents: 2; Physical abuse incidents: 0; "
            "Latest stress: 64%; Average stress: 68%; Recent moods: anxious, overwhelmed."
        )
        answer = analyzer.generate_support_guidance(
            question="My partner says I am overreacting",
            state_summary=state_summary,
        )

        self.assertIsNotNone(answer)
        self.assertIn("64%", answer)
        sent_body = json.loads(mock_urlopen.call_args[0][0].data.decode("utf-8"))
        user_msg = sent_body["messages"][1]["content"]
        self.assertIn("Emotional abuse incidents: 2", user_msg)
        self.assertIn("Latest stress: 64%", user_msg)
        self.assertIn("anxious, overwhelmed", user_msg)

    @patch("app.local_ai.urllib.request.urlopen")
    def test_ilmu_api_chat_completions_mode(self, mock_urlopen):
        mock_payload = {
            "choices": [
                {
                    "message": {
                        "role": "assistant",
                        "content": json.dumps(
                            {
                                "overall_summary": "Potential threats detected by ILMU.",
                                "findings": [
                                    {
                                        "detection_category": "threats_and_intimidation",
                                        "flagged_statement": "Jangan cabar aku, nanti aku pukul kau.",
                                        "timestamp": None,
                                        "explanation": "Direct physical threat.",
                                        "confidence_level": 0.91,
                                        "recommended_review_status": "requires_human_review",
                                    }
                                ],
                            }
                        ),
                    }
                }
            ]
        }
        mock_resp = MagicMock()
        mock_resp.read.return_value = json.dumps(mock_payload).encode("utf-8")
        mock_resp.__enter__.return_value = mock_resp
        mock_urlopen.return_value = mock_resp

        analyzer = LocalQwenAnalyzer(ilmu_api_key="ilmu_test_key")
        self.assertEqual(analyzer.provider, "ilmu")
        self.assertEqual(analyzer.model, "ilmu-mini-v3.3")

        report = analyzer.analyze_transcript("Jangan cabar aku, nanti aku pukul kau.")
        self.assertTrue(report["ai_available"])
        self.assertEqual(report["model_used"], "ilmu-mini-v3.3")
        self.assertEqual(len(report["potential_threats_and_intimidation"]), 1)

        sent_req = mock_urlopen.call_args[0][0]
        self.assertEqual(sent_req.full_url, "https://api.ilmu.ai/v1/chat/completions")
        self.assertEqual(sent_req.get_header("Authorization"), "Bearer ilmu_test_key")
        sent_body = json.loads(sent_req.data.decode("utf-8"))
        self.assertEqual(sent_body["model"], "ilmu-mini-v3.3")

    @patch("app.detection.urllib.request.urlopen")
    def test_ilmu_asr_transcription_mode(self, mock_urlopen):
        import os
        import tempfile
        from app.detection import TranscriptionService

        mock_resp = MagicMock()
        mock_resp.read.return_value = json.dumps(
            {"text": "Tolong jangan pukul saya", "language": "ms"}
        ).encode("utf-8")
        mock_resp.__enter__.return_value = mock_resp
        mock_urlopen.return_value = mock_resp

        with tempfile.NamedTemporaryFile(suffix=".m4a", delete=False) as tf:
            tf.write(b"fake-m4a-audio-bytes")
            tmp_path = tf.name

        try:
            with patch.dict(os.environ, {"ILMU_API_KEY": "ilmu_asr_test_key", "RENDER": "true"}):
                svc = TranscriptionService()
                self.assertEqual(svc.mode, "ilmu-asr-v4.2")
                result = svc.transcribe("clip.m4a", file_path=tmp_path, language="ms")

            self.assertTrue(result["speech_detected"])
            self.assertEqual(result["status"], "ok")
            self.assertEqual(result["model"], "ilmu-asr-v4.2")
            self.assertEqual(result["text"], "Tolong jangan pukul saya")

            sent_req = mock_urlopen.call_args[0][0]
            self.assertEqual(sent_req.full_url, "https://api.ilmu.ai/v1/audio/transcriptions")
            self.assertEqual(sent_req.get_header("Authorization"), "Bearer ilmu_asr_test_key")
            self.assertIn(b'name="model"\r\n\r\nilmu-asr-v4.2', sent_req.data)
            self.assertIn(b'name="language"\r\n\r\nms', sent_req.data)
        finally:
            if os.path.exists(tmp_path):
                os.unlink(tmp_path)

    def test_auto_provider_prefers_local_in_dev_and_ilmu_on_render(self):
        import os
        from app.detection import TranscriptionService

        with patch.dict(os.environ, {"ILMU_API_KEY": "key_123"}, clear=False):
            os.environ.pop("RENDER", None)
            os.environ.pop("AI_DEFAULT_PROVIDER", None)
            dev_ai = LocalQwenAnalyzer()
            dev_stt = TranscriptionService()
            self.assertEqual(dev_ai.provider, "ollama")
            self.assertEqual(dev_stt.resolve_provider(), "local")

            # Switching at runtime works immediately
            dev_ai.set_preferred_mode("ilmu")
            dev_stt.set_preferred_mode("ilmu")
            self.assertEqual(dev_ai.provider, "ilmu")
            self.assertEqual(dev_stt.resolve_provider(), "ilmu")

            dev_ai.set_preferred_mode("heuristic")
            self.assertEqual(dev_ai.provider, "heuristic")
            rep = dev_ai.analyze_transcript("You are useless")
            self.assertFalse(rep["ai_available"])

        with patch.dict(os.environ, {"ILMU_API_KEY": "key_123", "RENDER": "true"}, clear=False):
            cloud_ai = LocalQwenAnalyzer()
            cloud_stt = TranscriptionService()
            self.assertEqual(cloud_ai.provider, "ilmu")
            self.assertEqual(cloud_stt.resolve_provider(), "ilmu")


if __name__ == "__main__":
    unittest.main()
