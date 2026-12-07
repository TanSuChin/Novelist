import json
import os
import re
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional


DEFAULT_OLLAMA_URL = "http://localhost:11434"
DEFAULT_OLLAMA_MODEL = "qwen3.5:4b"
DEFAULT_ILMU_BASE_URL = "https://api.ilmu.ai/v1"
DEFAULT_ILMU_CHAT_MODEL = "ilmu-mini-v3.3"

SYSTEM_PROMPT = """You are a private, local AI assistant inside Novelist, a discreet safety and documentation app.
Your role is to analyze conversation transcripts (which may be in English, Bahasa Melayu, or Manglish / mixed Malay-English) along with any surrounding context, and identify POTENTIAL verbal abuse or threats/intimidation.

CRITICAL RULES:
1. NEVER conclude or label anyone as an "abuser" or "guilty". Always frame findings as POTENTIAL indicators requiring human/user review.
2. Distinguish genuine threats, intimidation, and verbal abuse (insults, humiliation, degrading language) from:
   - jokes or playful banter
   - quotations or retelling what someone else said
   - ordinary arguments or frustration without abuse/threats
   - hypothetical statements
   If a statement is a joke, quote, ordinary argument, or hypothetical, do NOT flag it as abuse (or if mentioned, classify it as "non_abusive_context" with "no_action_needed").
3. Support English, Bahasa Melayu (e.g., "bodoh", "tak berguna", "aku pukul kau", "kau akan menyesal"), and Manglish (e.g., "you ni memang useless lah", "jangan cabar I, nanti I hit you").
4. Extract timestamps if they appear in the transcript (e.g., "[00:12]" or "00:15 - 00:20"); otherwise set timestamp to null.
5. Respond ONLY with valid JSON matching this exact schema:
{
  "overall_summary": "Calm, non-judgmental summary of what was observed and whether human review is recommended.",
  "findings": [
    {
      "detection_category": "verbal_abuse" | "threats_and_intimidation" | "controlling_language" | "non_abusive_context",
      "flagged_statement": "exact quote from the transcript",
      "timestamp": "00:12" or null,
      "explanation": "Brief, objective explanation of why this may indicate potential abuse or why it appears non-abusive.",
      "confidence_level": 0.0 to 1.0,
      "recommended_review_status": "requires_human_review" | "low_priority_review" | "no_action_needed"
    }
  ]
}
"""


class LocalQwenAnalyzer:
    """
    AI analyzer supporting:
      1. ILMU AI Platform (YTL AI Labs, e.g. ilmu-mini-v3.3) via OpenAI-compatible API
         when ILMU_API_KEY is configured (recommended for cloud deployments like Render).
      2. Local-only Qwen3-4B Instruct (Q4_K_M) via Ollama when running locally without ILMU_API_KEY.
    """

    def __init__(
        self,
        base_url: Optional[str] = None,
        model: Optional[str] = None,
        timeout_seconds: Optional[int] = None,
        ilmu_api_key: Optional[str] = None,
    ) -> None:
        self._explicit_base_url = base_url is not None
        self._explicit_ilmu_key = ilmu_api_key is not None
        self.ilmu_api_key = (
            ilmu_api_key if ilmu_api_key is not None else os.getenv("ILMU_API_KEY", "")
        ).strip()
        self.ilmu_base_url = os.getenv("ILMU_BASE_URL", DEFAULT_ILMU_BASE_URL).strip().rstrip("/")
        self.ilmu_model = (model if self._explicit_ilmu_key and model else os.getenv("ILMU_CHAT_MODEL", DEFAULT_ILMU_CHAT_MODEL)).strip()
        self.ollama_base_url = (base_url or os.getenv("OLLAMA_BASE_URL", DEFAULT_OLLAMA_URL)).strip().rstrip("/")
        self.ollama_model = (model if not self._explicit_ilmu_key and model else os.getenv("OLLAMA_MODEL", DEFAULT_OLLAMA_MODEL)).strip()
        self._preferred_mode = (
            "ilmu"
            if (self._explicit_ilmu_key and self.ilmu_api_key and not self._explicit_base_url)
            else (
                "local"
                if self._explicit_base_url
                else (os.getenv("AI_DEFAULT_PROVIDER", "auto").strip().lower() or "auto")
            )
        )
        self.timeout_seconds = timeout_seconds or int(os.getenv("OLLAMA_TIMEOUT_SECONDS", "45"))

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

    @property
    def preferred_mode(self) -> str:
        return self._preferred_mode

    @property
    def provider(self) -> str:
        mode = self._preferred_mode
        if mode == "heuristic":
            return "heuristic"
        if mode == "ilmu" and self.ilmu_api_key:
            return "ilmu"
        if mode == "local":
            return "ollama"
        # auto mode: use ILMU in cloud deployment (e.g. Render), local Ollama in local testing
        default_env = os.getenv("AI_DEFAULT_PROVIDER", "").strip().lower()
        if self.ilmu_api_key and not self._explicit_base_url and (self._is_cloud_env() or default_env == "ilmu"):
            return "ilmu"
        return "ollama"

    @property
    def base_url(self) -> str:
        return self.ilmu_base_url if self.provider == "ilmu" else self.ollama_base_url

    @property
    def model(self) -> str:
        if self.provider == "ilmu":
            return self.ilmu_model
        if self.provider == "heuristic":
            return "rule-based"
        return self.ollama_model

    def _chat_request(
        self,
        messages: List[Dict[str, Any]],
        temperature: float = 0.1,
        json_mode: bool = False,
        tools: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """Send a chat completion request to either ILMU API or local Ollama and return the assistant message dict."""
        if self.provider == "ilmu":
            url = f"{self.base_url}/chat/completions"
            headers = {
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.ilmu_api_key}",
            }
            payload: Dict[str, Any] = {
                "model": self.model,
                "messages": messages,
                "temperature": temperature,
            }
            if tools:
                payload["tools"] = tools
            elif json_mode:
                payload["response_format"] = {"type": "json_object"}

            def _send(p: Dict[str, Any]) -> Dict[str, Any]:
                req = urllib.request.Request(
                    url,
                    data=json.dumps(p).encode("utf-8"),
                    headers=headers,
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=self.timeout_seconds) as resp:
                    raw = json.loads(resp.read().decode("utf-8"))
                choices = raw.get("choices") or []
                if choices and isinstance(choices[0], dict):
                    return choices[0].get("message") or {}
                return {}

            try:
                return _send(payload)
            except urllib.error.HTTPError as exc:
                if exc.code == 400 and "response_format" in payload:
                    payload.pop("response_format", None)
                    return _send(payload)
                raise

        # Default: local Ollama /api/chat
        payload = {
            "model": self.model,
            "messages": messages,
            "stream": False,
            "think": False,
            "options": {"temperature": temperature},
        }
        if tools:
            payload["tools"] = tools
        if json_mode and not tools:
            payload["format"] = "json"

        url = f"{self.base_url}/api/chat"
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=self.timeout_seconds) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        return raw.get("message") or {}

    def check_status(self) -> Dict[str, Any]:
        """Check whether the configured AI backend (ILMU API or local Ollama) is reachable."""
        if self.provider == "heuristic":
            return {
                "ollama_online": False,
                "provider": "heuristic",
                "model_configured": "rule-based",
                "model_available": True,
                "available_models": [],
            }
        if self.provider == "ilmu":
            url = f"{self.base_url}/models"
            req = urllib.request.Request(
                url,
                headers={"Authorization": f"Bearer {self.ilmu_api_key}"},
                method="GET",
            )
            try:
                with urllib.request.urlopen(req, timeout=5) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                    models = [m.get("id", "") for m in data.get("data", []) if isinstance(m, dict)]
                    model_loaded = (not models) or any(m == self.model for m in models)
                    return {
                        "ollama_online": True,
                        "provider": "ilmu",
                        "model_configured": self.model,
                        "model_available": model_loaded,
                        "available_models": models,
                    }
            except Exception as exc:
                return {
                    "ollama_online": False,
                    "provider": "ilmu",
                    "model_configured": self.model,
                    "model_available": False,
                    "available_models": [],
                    "error": f"ILMU API is unavailable: {exc}",
                }

        url = f"{self.base_url}/api/tags"
        req = urllib.request.Request(url, method="GET")
        try:
            with urllib.request.urlopen(req, timeout=3) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                models = [m.get("name", "") for m in data.get("models", [])]
                model_loaded = any(
                    m == self.model or m.startswith(self.model.split(":")[0])
                    for m in models
                )
                return {
                    "ollama_online": True,
                    "provider": "ollama",
                    "model_configured": self.model,
                    "model_available": model_loaded,
                    "available_models": models,
                }
        except Exception as exc:
            return {
                "ollama_online": False,
                "provider": "ollama",
                "model_configured": self.model,
                "model_available": False,
                "available_models": [],
                "error": f"Local Ollama service is unavailable: {exc}",
            }

    def analyze_transcript(
        self,
        transcript: str,
        context: Optional[str] = None,
        language_hint: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Send transcript and surrounding context to local Qwen3-4B via Ollama.
        Returns structured JSON with potential abuse findings and graceful offline fallback.
        """
        if self.provider == "heuristic":
            return self._offline_fallback(
                "Rule-based only mode is active (AI API paused to save credits)."
            )
        if not transcript or not transcript.strip():
            return {
                "ai_available": True,
                "model_used": self.model,
                "overall_summary": "No transcript text was provided for local AI analysis.",
                "potential_verbal_abuse": [],
                "potential_threats_and_intimidation": [],
                "findings": [],
                "error": None,
            }

        user_prompt_parts = [f"Transcript to analyze:\n\"\"\"\n{transcript.strip()}\n\"\"\""]
        if context and context.strip():
            user_prompt_parts.append(f"Surrounding conversation context:\n\"\"\"\n{context.strip()}\n\"\"\"")
        if language_hint and language_hint.strip():
            user_prompt_parts.append(f"Language hint: {language_hint.strip()}")

        messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": "\n\n".join(user_prompt_parts)},
        ]

        try:
            msg = self._chat_request(messages=messages, temperature=0.1, json_mode=True)
            content = msg.get("content", "{}") or "{}"
            parsed = self._parse_model_json(content)
            return self._normalize_report(parsed)
        except urllib.error.HTTPError as exc:
            err_body = exc.read().decode("utf-8", errors="replace")[:240]
            return self._offline_fallback(
                f"AI service returned HTTP {exc.code}: {err_body or exc.reason}"
            )
        except urllib.error.URLError as exc:
            return self._offline_fallback(f"AI service is offline or unreachable ({exc.reason}).")
        except TimeoutError:
            return self._offline_fallback("AI analysis timed out. The rest of Novelist continues to work normally.")
        except Exception as exc:
            return self._offline_fallback(f"AI analysis could not complete: {exc}")

    def run_support_agent(
        self,
        question: str,
        tool_handlers: Dict[str, Any],
        max_steps: int = 3,
    ) -> Optional[Dict[str, Any]]:
        """
        Local Agentic AI loop using Ollama native tool-calling with Qwen3.5:4B.
        The agent autonomously decides which local read-only tools to invoke
        (wellbeing summary, recent incidents, trusted contacts, Malaysia helplines)
        before composing a grounded, supportive reply.
        """
        if self.provider == "heuristic" or not question or not question.strip():
            return None

        tools_schema = [
            {
                "type": "function",
                "function": {
                    "name": "get_wellbeing_summary",
                    "description": "Get the user's current hearts remaining, stress levels, recent moods, and abuse incident counts.",
                    "parameters": {"type": "object", "properties": {}, "required": []},
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_recent_incidents",
                    "description": "Get the user's most recent privately documented incidents (dates, types, severity, detected phrases).",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "limit": {"type": "integer", "description": "Max incidents to return (1-5)."}
                        },
                        "required": [],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_trusted_contacts",
                    "description": "Get the user's safe trusted contacts (excluding abuser-linked contacts).",
                    "parameters": {"type": "object", "properties": {}, "required": []},
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_malaysia_helplines",
                    "description": "Get verified Malaysian support helplines (Talian Kasih 15999, WAO, PDRM 999, MOH HEAL 15555, Befrienders).",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "category": {
                                "type": "string",
                                "description": "Category: emergency, shelter, emotional, or all.",
                            }
                        },
                        "required": [],
                    },
                },
            },
        ]

        messages: List[Dict[str, Any]] = [
            {
                "role": "system",
                "content": (
                    "You are Novelist's private, local Agentic AI Support Guide in Malaysia. "
                    "Use your tools when helpful to check the user's wellbeing metrics (stress, moods, hearts, abuse counts), "
                    "recent incidents, trusted contacts, or verified Malaysian helplines before answering. "
                    "Never blame the user, never auto-trigger emergencies, and never conclude anyone is an abuser. "
                    "When you are ready to give your final response (no more tool calls), respond ONLY with valid JSON: "
                    '{"answer": "Calm, concise 2-3 sentence reply matching the user language (English, Malay, or Manglish).", '
                    '"action_steps": ["Actionable step 1 tailored to Malaysia and the user data", "Actionable step 2", "Actionable step 3"]}'
                ),
            },
            {"role": "user", "content": question.strip()},
        ]

        tools_used: List[str] = []

        try:
            for _ in range(max_steps):
                msg = self._chat_request(
                    messages=messages,
                    temperature=0.2,
                    tools=tools_schema,
                )
                tool_calls = msg.get("tool_calls") or []
                if not tool_calls:
                    content = (msg.get("content") or "").strip()
                    if content:
                        return self._parse_agent_response(content, tools_used)
                    return None

                messages.append(msg)
                for tc in tool_calls:
                    fn = tc.get("function", {})
                    name = fn.get("name", "")
                    args = fn.get("arguments") or {}
                    if isinstance(args, str):
                        try:
                            args = json.loads(args)
                        except Exception:
                            args = {}
                    handler = tool_handlers.get(name)
                    if handler:
                        tools_used.append(name)
                        try:
                            result = handler(**args) if isinstance(args, dict) else handler()
                        except Exception as tool_exc:
                            result = {"error": str(tool_exc)}
                    else:
                        result = {"error": f"Unknown tool: {name}"}
                    tool_msg: Dict[str, Any] = {"role": "tool", "content": json.dumps(result)}
                    if tc.get("id"):
                        tool_msg["tool_call_id"] = tc["id"]
                    messages.append(tool_msg)

            # Final synthesis call if max_steps reached with tool calls
            final_msg = self._chat_request(messages=messages, temperature=0.2)
            content = (final_msg.get("content") or "").strip()
            if content:
                return self._parse_agent_response(content, tools_used)
            return None
        except Exception as exc:
            print(f"[LocalAI] run_support_agent error: {exc}")
            return None

    def _parse_agent_response(self, content: str, tools_used: List[str]) -> Dict[str, Any]:
        answer = content
        action_steps: List[str] = []
        try:
            parsed = self._parse_model_json(content)
            if isinstance(parsed, dict):
                if parsed.get("answer"):
                    answer = str(parsed["answer"]).strip()
                raw_steps = parsed.get("action_steps")
                if isinstance(raw_steps, list):
                    action_steps = [str(s).strip() for s in raw_steps if str(s).strip()][:4]
        except Exception:
            pass
        return {
            "answer": answer,
            "action_steps": action_steps,
            "tools_used": list(dict.fromkeys(tools_used)),
            "model_used": self.model,
        }

    def generate_support_guidance(self, question: str, state_summary: str) -> Optional[str]:
        """
        Generate calm, supportive, non-judgmental guidance using local Qwen3-4B.
        Returns None if Ollama is offline so callers can fall back to rule-based guidance.
        """
        if self.provider == "heuristic" or not question or not question.strip():
            return None

        messages = [
            {
                "role": "system",
                "content": (
                    "You are a calm, supportive, non-judgmental safety guide in Novelist (Malaysia). "
                    "Respond briefly (2-3 sentences) in plain text. Never blame the user or conclude anyone is an abuser. "
                    "Support English, Bahasa Melayu, and Manglish."
                ),
            },
            {
                "role": "user",
                "content": f"User context: {state_summary}\n\nUser question: {question.strip()}",
            },
        ]
        try:
            msg = self._chat_request(messages=messages, temperature=0.3)
            content = (msg.get("content") or "").strip()
            return content or None
        except Exception as exc:
            print(f"[LocalAI] generate_support_guidance error: {exc}")
            return None

    def _parse_model_json(self, content: str) -> Dict[str, Any]:
        text = content.strip()
        # Strip reasoning <think>...</think> blocks if emitted by a reasoning model
        text = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL).strip()
        # Strip markdown code fences if the model included them
        if text.startswith("```"):
            lines = text.splitlines()
            if lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].strip() == "```":
                lines = lines[:-1]
            text = "\n".join(lines).strip()
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            # Fallback: extract outermost JSON object if surrounded by extra text
            start = text.find("{")
            end = text.rfind("}")
            if start != -1 and end != -1 and end > start:
                return json.loads(text[start : end + 1])
            raise

    def _normalize_report(self, parsed: Dict[str, Any]) -> Dict[str, Any]:
        raw_findings = parsed.get("findings", [])
        if not isinstance(raw_findings, list):
            raw_findings = []

        findings: List[Dict[str, Any]] = []
        verbal_abuse: List[Dict[str, Any]] = []
        threats: List[Dict[str, Any]] = []

        for item in raw_findings:
            if not isinstance(item, dict):
                continue
            category = str(item.get("detection_category", "verbal_abuse"))
            try:
                conf = float(item.get("confidence_level", 0.5))
            except (TypeError, ValueError):
                conf = 0.5
            conf = max(0.0, min(1.0, round(conf, 2)))

            normalized = {
                "detection_category": category,
                "flagged_statement": str(item.get("flagged_statement", "")).strip(),
                "timestamp": item.get("timestamp") if item.get("timestamp") else None,
                "explanation": str(item.get("explanation", "")).strip(),
                "confidence_level": conf,
                "recommended_review_status": str(
                    item.get("recommended_review_status", "requires_human_review")
                ),
            }
            findings.append(normalized)
            if category == "verbal_abuse":
                verbal_abuse.append(normalized)
            elif category == "threats_and_intimidation":
                threats.append(normalized)

        return {
            "ai_available": True,
            "model_used": self.model,
            "overall_summary": str(
                parsed.get(
                    "overall_summary",
                    "Local AI analysis completed. Please review any flagged statements below.",
                )
            ).strip(),
            "potential_verbal_abuse": verbal_abuse,
            "potential_threats_and_intimidation": threats,
            "findings": findings,
            "error": None,
        }

    def _offline_fallback(self, error_message: str) -> Dict[str, Any]:
        return {
            "ai_available": False,
            "model_used": self.model,
            "overall_summary": (
                "Local Qwen3-4B AI is currently offline. Your transcript and recording remain "
                "safely stored locally, and rule-based detection is still active."
            ),
            "potential_verbal_abuse": [],
            "potential_threats_and_intimidation": [],
            "findings": [],
            "error": error_message,
        }
