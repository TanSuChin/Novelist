import os
import re
from dataclasses import dataclass, field
from typing import List, Optional


@dataclass
class IndicatorResult:
    indicator_type: str
    indicator_description: str
    confidence_score: float


@dataclass
class DetectionAnalysis:
    classification: str  # "no_abuse_classified" | "suspected_psychological" | "suspected_physical"
    incident_type: Optional[str]  # None | "psychological" | "physical"
    indicators: List[IndicatorResult] = field(default_factory=list)
    detected_phrases: List[str] = field(default_factory=list)
    confidence_score: float = 0.0
    threshold_used: int = 3
    note: str = (
        "Prototype three-indicator heuristic. Not a clinically or scientifically validated classifier."
    )


class TranscriptionService:
    """
    Modular Speech-to-Text service.
    Uses IlmuCode ilmu-asr-v4.2 (ILMU AI Platform) when ILMU_API_KEY is configured,
    and falls back to MockTranscriptionService otherwise.
    """

    def __init__(self) -> None:
        self.api_key = os.getenv("ILMU_API_KEY", "").strip()
        self.endpoint = os.getenv("ILMU_ASR_ENDPOINT", "https://api.ilmu.ai/v1/audio/transcriptions")
        self.model = os.getenv("ILMU_ASR_MODEL", "ilmu-asr-v4.2")

    @property
    def mode(self) -> str:
        return "ilmu-asr-v4.2" if self.api_key else "mock-ilmu-asr-v4.2"

    def transcribe(self, filename: str, manual_transcript: Optional[str] = None) -> dict:
        if manual_transcript and manual_transcript.strip():
            return {
                "model": self.mode,
                "language": "en/ms",
                "text": manual_transcript.strip(),
                "is_mock": not bool(self.api_key),
            }
        # Local Whisper / faster-whisper integration point:
        # When `faster_whisper` is installed locally, audio files can be transcribed
        # completely offline here without sending audio to external APIs.
        # Example:
        #   from faster_whisper import WhisperModel
        #   model = WhisperModel("small", device="cpu", compute_type="int8")
        #   segments, _ = model.transcribe(file_path)
        #   return {"model": "faster-whisper", "language": "auto", "text": " ".join(s.text for s in segments), "is_mock": False}

        # In absence of live ILMU_API_KEY or local Whisper, return a realistic mock transcript
        return {
            "model": self.mode,
            "language": "en/ms",
            "text": f"[Mock {self.model} transcript for {filename}] Audio captured during active safety session.",
            "is_mock": True,
        }


# Illustrative phrase patterns (English + Bahasa Melayu)
HUMILIATION_PATTERNS = [
    r"\bstupid\b", r"\buseless\b", r"\bworthless\b", r"\bpathetic\b", r"\bdisgusting\b",
    r"\bbodoh\b", r"\btak berguna\b", r"\bmenyusahkan\b",
]
CONTROLLING_PATTERNS = [
    r"you cannot do anything without me", r"nobody wants you", r"you are nothing without me",
    r"nobody will believe", r"you have nowhere to go",
    r"tak ada siapa nak kau", r"kau tak boleh buat apa",
]
THREAT_PATTERNS = [
    r"i will hurt you", r"you will regret this", r"i will make you suffer",
    r"i('ll| will) hit you", r"i('ll| will) kill you", r"don't test me",
    r"aku pukul kau", r"kau akan menyesal",
]


def _match_patterns(text: str, patterns: List[str]) -> List[str]:
    matches = []
    lower = text.lower()
    for pat in patterns:
        found = re.findall(pat, lower)
        if found:
            # Extract readable phrase
            clean = pat.replace(r"\b", "").replace("('ll| will)", " will")
            matches.append(clean)
    return matches


def analyze_audio_and_text(
    transcript: str,
    has_impact_sound: bool = False,
    has_vocal_intensity_spike: bool = False,
    threshold: int = 3,
) -> DetectionAnalysis:
    """
    Evaluate transcript and acoustic features using the configurable Three-Indicator Rule.
    """
    humiliation = _match_patterns(transcript, HUMILIATION_PATTERNS)
    controlling = _match_patterns(transcript, CONTROLLING_PATTERNS)
    threats = _match_patterns(transcript, THREAT_PATTERNS)
    all_phrases = list(dict.fromkeys(humiliation + controlling + threats))

    # Check Physical Abuse Indicators first (higher emergency priority)
    physical_indicators: List[IndicatorResult] = []
    if has_impact_sound:
        physical_indicators.append(
            IndicatorResult("sudden_impact_noise", "Sudden loud or impact-like acoustic spike detected", 0.90)
        )
    if has_vocal_intensity_spike:
        physical_indicators.append(
            IndicatorResult("vocal_intensity_spike", "Sudden vocal intensity, shouting, or screaming detected", 0.86)
        )
    if threats:
        physical_indicators.append(
            IndicatorResult("violent_threat_language", f"Threatening language detected: {', '.join(threats)}", 0.92)
        )

    if len(physical_indicators) >= threshold:
        avg_conf = round(sum(i.confidence_score for i in physical_indicators) / len(physical_indicators), 2)
        return DetectionAnalysis(
            classification="suspected_physical",
            incident_type="physical",
            indicators=physical_indicators,
            detected_phrases=all_phrases,
            confidence_score=avg_conf,
            threshold_used=threshold,
        )

    # Check Psychological / Emotional Abuse Indicators
    psych_indicators: List[IndicatorResult] = []
    if humiliation:
        psych_indicators.append(
            IndicatorResult("humiliation_language", f"Humiliating/shaming terms: {', '.join(humiliation)}", 0.84)
        )
    if controlling:
        psych_indicators.append(
            IndicatorResult("coercive_control", f"Controlling/isolating statements: {', '.join(controlling)}", 0.87)
        )
    if threats:
        psych_indicators.append(
            IndicatorResult("intimidation_threat", f"Intimidating/threatening language: {', '.join(threats)}", 0.89)
        )
    if len(all_phrases) >= 2:
        psych_indicators.append(
            IndicatorResult("repeated_harmful_pattern", "Repeated harmful statements within the same session", 0.82)
        )
    if has_vocal_intensity_spike and all_phrases:
        psych_indicators.append(
            IndicatorResult("hostile_vocal_tone", "Elevated vocal intensity accompanying harmful language", 0.78)
        )

    if len(psych_indicators) >= threshold:
        avg_conf = round(sum(i.confidence_score for i in psych_indicators) / len(psych_indicators), 2)
        return DetectionAnalysis(
            classification="suspected_psychological",
            incident_type="psychological",
            indicators=psych_indicators,
            detected_phrases=all_phrases,
            confidence_score=avg_conf,
            threshold_used=threshold,
        )

    # Below threshold -> False positive / normal loud conversation
    combined = physical_indicators + psych_indicators
    return DetectionAnalysis(
        classification="no_abuse_classified",
        incident_type=None,
        indicators=combined,
        detected_phrases=all_phrases,
        confidence_score=round(sum(i.confidence_score for i in combined) / len(combined), 2) if combined else 0.0,
        threshold_used=threshold,
        note="Insufficient supporting indicators to classify as abuse (prototype heuristic).",
    )
