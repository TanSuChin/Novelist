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


if __name__ == "__main__":
    unittest.main()
