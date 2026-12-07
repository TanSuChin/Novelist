import json
import mimetypes
import os
import re
import urllib.error
import urllib.request
import uuid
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
        self._preferred_mode = os.getenv("AI_DEFAULT_PROVIDER", "auto").strip().lower() or "auto"
        self._whisper_model = None

    @staticmethod
    def _is_cloud_env() -> bool:
        return bool(
            os.getenv("RENDER")
            or os.getenv("RAILWAY_ENVIRONMENT")
            or os.getenv("FLY_APP_NAME")
        )

    def set_preferred_mode(self, mode: str) -> str:
        clean = (mode or "auto").strip().lower()
        if clean not in ("auto", "local", "ilmu", "heuristic"):
            clean = "auto"
        self._preferred_mode = clean
        return clean

    def resolve_provider(self, override: Optional[str] = None) -> str:
        mode = (override or self._preferred_mode or "auto").strip().lower()
        key = self.api_key or os.getenv("ILMU_API_KEY", "").strip()
        if mode == "ilmu":
            return "ilmu" if key else "local"
        if mode in ("local", "heuristic"):
            return mode
        # auto: use ILMU in cloud deployment (e.g. Render), local faster-whisper in local testing
        default_env = os.getenv("AI_DEFAULT_PROVIDER", "").strip().lower()
        if key and (self._is_cloud_env() or default_env == "ilmu"):
            return "ilmu"
        return "local"

    @property
    def mode(self) -> str:
        return "ilmu-asr-v4.2" if self.resolve_provider() == "ilmu" else "faster-whisper/local"

    def _get_whisper_model(self):
        if self._whisper_model is None:
            from faster_whisper import WhisperModel
            model_size = os.getenv("WHISPER_MODEL_SIZE", "base")
            self._whisper_model = WhisperModel(model_size, device="cpu", compute_type="int8")
        return self._whisper_model

    def _transcribe_with_ilmu(
        self,
        file_path: str,
        filename: str,
        whisper_lang: Optional[str],
        manual_clean: str,
    ) -> dict:
        boundary = f"----NovelistIlmuBoundary{uuid.uuid4().hex}"
        safe_name = os.path.basename(filename or file_path) or "recording.m4a"
        content_type = mimetypes.guess_type(safe_name)[0] or "application/octet-stream"

        with open(file_path, "rb") as f:
            audio_bytes = f.read()

        parts: List[bytes] = []

        def add_field(name: str, value: str) -> None:
            parts.append(
                f"--{boundary}\r\n"
                f'Content-Disposition: form-data; name="{name}"\r\n\r\n'
                f"{value}\r\n".encode("utf-8")
            )

        add_field("model", self.model)
        add_field("response_format", "json")
        if whisper_lang:
            add_field("language", whisper_lang)

        parts.append(
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="file"; filename="{safe_name}"\r\n'
            f"Content-Type: {content_type}\r\n\r\n".encode("utf-8")
        )
        parts.append(audio_bytes)
        parts.append(f"\r\n--{boundary}--\r\n".encode("utf-8"))
        body = b"".join(parts)

        timeout_sec = int(os.getenv("ILMU_ASR_TIMEOUT_SECONDS", "60"))
        req = urllib.request.Request(
            self.endpoint,
            data=body,
            headers={
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": f"multipart/form-data; boundary={boundary}",
                "Accept": "application/json",
            },
            method="POST",
        )

        try:
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                raw_text = resp.read().decode("utf-8", errors="replace").strip()
            try:
                data = json.loads(raw_text)
                text = str(data.get("text", "")).strip()
                detected_lang = str(data.get("language") or whisper_lang or "en/ms")
            except json.JSONDecodeError:
                text = raw_text
                detected_lang = whisper_lang or "en/ms"

            if text:
                return {
                    "model": self.model,
                    "language": detected_lang,
                    "text": text,
                    "is_mock": False,
                    "speech_detected": True,
                    "status": "ok",
                }
            print(f"[STT] ILMU ASR detected no speech in {safe_name}")
            return {
                "model": self.model,
                "language": detected_lang,
                "text": manual_clean,
                "is_mock": False,
                "speech_detected": False,
                "status": "no_speech",
            }
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="replace")[:300]
            print(f"[STT] ILMU ASR HTTP {exc.code} for {safe_name}: {err_body}")
            return {
                "model": self.model,
                "language": whisper_lang or "en/ms",
                "text": manual_clean,
                "is_mock": False,
                "speech_detected": False,
                "status": "error",
                "error": f"ILMU ASR error ({exc.code}): {err_body or exc.reason}",
            }
        except Exception as exc:
            print(f"[STT] ILMU ASR error for {safe_name}: {exc}")
            return {
                "model": self.model,
                "language": whisper_lang or "en/ms",
                "text": manual_clean,
                "is_mock": False,
                "speech_detected": False,
                "status": "error",
                "error": f"ILMU ASR request failed: {exc}",
            }

    def transcribe(
        self,
        filename: str,
        manual_transcript: Optional[str] = None,
        file_path: Optional[str] = None,
        language: Optional[str] = None,
    ) -> dict:
        lang_clean = (language or "").strip().lower()
        whisper_lang = lang_clean if lang_clean in ("en", "ms") else None
        manual_clean = (manual_transcript or "").strip()

        if file_path and os.path.exists(file_path):
            file_size = os.path.getsize(file_path)
            if file_size == 0:
                print(f"[STT] Empty audio file (0 bytes) for {filename}")
                if manual_clean:
                    return {
                        "model": self.mode,
                        "language": whisper_lang or "en/ms",
                        "text": manual_clean,
                        "is_mock": False,
                        "speech_detected": False,
                        "status": "empty_audio",
                    }
                return {
                    "model": self.mode,
                    "language": whisper_lang or "en/ms",
                    "text": "",
                    "is_mock": False,
                    "speech_detected": False,
                    "status": "empty_audio",
                    "error": "Recorded audio file is empty.",
                }

            if self.resolve_provider() == "ilmu":
                return self._transcribe_with_ilmu(
                    file_path=file_path,
                    filename=filename,
                    whisper_lang=whisper_lang,
                    manual_clean=manual_clean,
                )

            try:
                model = self._get_whisper_model()
                transcribe_kwargs = {
                    "beam_size": 3,
                    "vad_filter": True,
                    "vad_parameters": {"min_silence_duration_ms": 500},
                    "condition_on_previous_text": False,
                }
                if whisper_lang:
                    transcribe_kwargs["language"] = whisper_lang

                segments, info = model.transcribe(file_path, **transcribe_kwargs)
                kept_parts: List[str] = []
                for s in segments:
                    seg_text = s.text.strip()
                    if not seg_text:
                        continue
                    # Drop likely hallucinations on low-confidence/non-speech audio
                    if getattr(s, "no_speech_prob", 0.0) > 0.75 and getattr(s, "avg_logprob", 0.0) < -1.0:
                        continue
                    kept_parts.append(seg_text)
                text = " ".join(kept_parts).strip()
                detected_lang = getattr(info, "language", None) or whisper_lang or "auto"
                if text:
                    return {
                        "model": "faster-whisper",
                        "language": detected_lang,
                        "text": text,
                        "is_mock": False,
                        "speech_detected": True,
                        "status": "ok",
                    }
                print(f"[STT] No speech detected in {filename} (lang={detected_lang}, size={file_size}B)")
                return {
                    "model": "faster-whisper",
                    "language": detected_lang,
                    "text": manual_clean,
                    "is_mock": False,
                    "speech_detected": False,
                    "status": "no_speech",
                }
            except Exception as exc:
                print(f"[STT] faster-whisper error for {filename}: {exc}")
                return {
                    "model": self.mode,
                    "language": whisper_lang or "en/ms",
                    "text": manual_clean,
                    "is_mock": False,
                    "speech_detected": False,
                    "status": "error",
                    "error": f"Speech recognition failed: {exc}",
                }

        if manual_clean:
            return {
                "model": self.mode,
                "language": whisper_lang or "en/ms",
                "text": manual_clean,
                "is_mock": not bool(self.api_key),
                "speech_detected": True,
                "status": "manual",
            }

        return {
            "model": self.mode,
            "language": whisper_lang or "en/ms",
            "text": f"[Mock {self.model} transcript for {filename}] Audio captured during active safety session.",
            "is_mock": True,
            "speech_detected": False,
            "status": "mock",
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
