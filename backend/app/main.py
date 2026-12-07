import asyncio
import json
import os
import secrets
from datetime import datetime
from pathlib import Path
from typing import Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from .auth import (
    create_access_token,
    get_current_user,
    hash_password,
    require_protected_user,
    verify_password,
)
from .database import AUDIO_DIR, get_db, init_db
from .detection import TranscriptionService, analyze_audio_and_text
from .iot import router as iot_router
from .local_ai import LocalQwenAnalyzer

app = FastAPI(title="Novelist API", version="1.0.0")
app.include_router(iot_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

transcription_service = TranscriptionService()
local_ai_analyzer = LocalQwenAnalyzer()


@app.on_event("startup")
def on_startup() -> None:
    init_db()


# --- Pydantic Schemas ---


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: str = Field(..., min_length=3, max_length=160)
    username: str = Field(..., min_length=3, max_length=60)
    password: str = Field(..., min_length=6)
    secret_access_password: str = Field(..., min_length=4)
    trusted_contact_name: Optional[str] = None
    trusted_contact_phone: Optional[str] = None
    trusted_contact_relationship: Optional[str] = "Friend"


class LoginRequest(BaseModel):
    username: str
    password: str


class UnlockRequest(BaseModel):
    candidate_password: str


class IncidentCreate(BaseModel):
    incident_type: str = Field(..., pattern="^(psychological|physical)$")
    description: str = Field(..., min_length=1)
    notes: str = ""
    detected_phrases: str = ""
    incident_date: Optional[str] = None
    incident_time: Optional[str] = None
    severity: str = "medium"


class IncidentUpdate(BaseModel):
    description: Optional[str] = None
    notes: Optional[str] = None
    reporting_status: Optional[str] = None


class AnalyzeRequest(BaseModel):
    title: str = "Active Safety Session"
    transcript: str
    context: Optional[str] = None
    use_local_ai: bool = True
    recording_id: Optional[int] = None
    has_impact_sound: bool = False
    has_vocal_intensity_spike: bool = False
    threshold: int = Field(default=3, ge=1, le=5)
    mode: str = "silent"
    incident_date: Optional[str] = None
    incident_time: Optional[str] = None


class LocalAIAnalyzeRequest(BaseModel):
    transcript: str
    context: Optional[str] = None
    language_hint: Optional[str] = None
    recording_id: Optional[int] = None
    incident_id: Optional[int] = None
    save_report: bool = True


class ContactCreate(BaseModel):
    contact_name: str
    phone_number: str
    relationship: str
    notification_preference: str = "sms"
    priority: str = "primary"
    exclude_abuser_linked: bool = False


class ContactUpdate(BaseModel):
    contact_name: Optional[str] = None
    phone_number: Optional[str] = None
    relationship: Optional[str] = None
    notification_preference: Optional[str] = None
    priority: Optional[str] = None
    exclude_abuser_linked: Optional[bool] = None


class DailyCheckinRequest(BaseModel):
    mood: str = Field(..., pattern="^(calm|hopeful|anxious|overwhelmed|hurt)$")
    stress_level: int = Field(..., ge=0, le=100)
    reflection_note: str = ""
    checkin_date: Optional[str] = None


class WellbeingSettingsUpdate(BaseModel):
    auto_alert_on_zero_hearts: bool


class AICoachRequest(BaseModel):
    question: Optional[str] = None
    timeframe: str = Field(default="daily", pattern="^(daily|monthly)$")


# --- Health ---


class ClientLogRequest(BaseModel):
    level: str = Field(default="error", max_length=16)
    message: str = Field(..., max_length=2000)
    stack: Optional[str] = Field(default=None, max_length=4000)
    platform: Optional[str] = Field(default="mobile", max_length=32)


@app.post("/api/debug/client-log")
def receive_client_log(req: ClientLogRequest):
    """Print mobile client errors directly to the backend PC terminal."""
    print(f"[MOBILE {req.level.upper()} | {req.platform}] {req.message}", flush=True)
    if req.stack:
        print(f"  stack: {req.stack[:800]}", flush=True)
    return {"logged": True}


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "asr_mode": transcription_service.mode,
        "ai_provider": local_ai_analyzer.provider,
        "ai_model": local_ai_analyzer.model,
    }


# --- Authentication & Secret Access ---


@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register(req: RegisterRequest):
    conn = get_db()
    try:
        existing = conn.execute(
            "SELECT user_id FROM users WHERE username = ? OR email = ?",
            (req.username, req.email),
        ).fetchone()
        if existing:
            raise HTTPException(status_code=400, detail="Username or email already registered")

        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO users (name, email, username, password_hash, secret_access_password_hash)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                req.name.strip(),
                req.email.strip().lower(),
                req.username.strip(),
                hash_password(req.password),
                hash_password(req.secret_access_password),
            ),
        )
        user_id = cur.lastrowid

        if req.trusted_contact_name and req.trusted_contact_phone:
            cur.execute(
                """
                INSERT INTO trusted_contacts (user_id, contact_name, phone_number, relationship, notification_preference, priority)
                VALUES (?, ?, ?, ?, 'sms', 'primary')
                """,
                (
                    user_id,
                    req.trusted_contact_name.strip(),
                    req.trusted_contact_phone.strip(),
                    req.trusted_contact_relationship or "Friend",
                ),
            )
        conn.commit()
        token = create_access_token(user_id, req.username.strip(), protected_unlocked=False)
        return {
            "token": token,
            "user": {"user_id": user_id, "name": req.name.strip(), "username": req.username.strip()},
            "message": "Welcome to Novelist. Your reading account is ready.",
        }
    finally:
        conn.close()


@app.post("/api/auth/login")
def login(req: LoginRequest):
    conn = get_db()
    try:
        user = conn.execute(
            "SELECT user_id, name, username, password_hash FROM users WHERE username = ? OR email = ?",
            (req.username.strip(), req.username.strip().lower()),
        ).fetchone()
        if not user or not verify_password(req.password, user["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid username or password")

        token = create_access_token(user["user_id"], user["username"], protected_unlocked=False)
        return {
            "token": token,
            "user": {"user_id": user["user_id"], "name": user["name"], "username": user["username"]},
            "redirect": "/decoy",
        }
    finally:
        conn.close()


@app.post("/api/auth/unlock-protected")
def unlock_protected(req: UnlockRequest, current_user: dict = Depends(get_current_user)):
    """
    Secret access mechanism disguised as a novel account password change.
    Never leaks whether the secret access feature exists on mismatch.
    """
    conn = get_db()
    try:
        user = conn.execute(
            "SELECT user_id, username, secret_access_password_hash FROM users WHERE user_id = ?",
            (current_user["sub"],),
        ).fetchone()
        if not user:
            raise HTTPException(status_code=404, detail="Account not found")

        if verify_password(req.candidate_password, user["secret_access_password_hash"]):
            new_token = create_access_token(user["user_id"], user["username"], protected_unlocked=True)
            return {"unlocked": True, "token": new_token}

        # Neutral decoy response
        return {
            "unlocked": False,
            "message": "Your reading account password could not be updated. Please ensure your current password is correct.",
        }
    finally:
        conn.close()


# --- Dashboard ---


@app.get("/api/dashboard/summary")
def dashboard_summary(current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        total_incidents = conn.execute("SELECT COUNT(*) FROM incidents WHERE user_id = ?", (uid,)).fetchone()[0]
        psych_count = conn.execute(
            "SELECT COUNT(*) FROM incidents WHERE user_id = ? AND incident_type = 'psychological'", (uid,)
        ).fetchone()[0]
        phys_count = conn.execute(
            "SELECT COUNT(*) FROM incidents WHERE user_id = ? AND incident_type = 'physical'", (uid,)
        ).fetchone()[0]
        audio_count = conn.execute("SELECT COUNT(*) FROM audio_recordings WHERE user_id = ?", (uid,)).fetchone()[0]
        pending_reports = conn.execute(
            "SELECT COUNT(*) FROM reports WHERE user_id = ? AND submission_status IN ('prepared', 'awaiting_confirmation')",
            (uid,),
        ).fetchone()[0]
        contacts_count = conn.execute(
            "SELECT COUNT(*) FROM trusted_contacts WHERE user_id = ? AND exclude_abuser_linked = 0", (uid,)
        ).fetchone()[0]
        recent = conn.execute(
            """
            SELECT incident_id, incident_type, description, incident_date, incident_time, severity, reporting_status, is_demo
            FROM incidents WHERE user_id = ? ORDER BY incident_date DESC, incident_time DESC LIMIT 5
            """,
            (uid,),
        ).fetchall()

        return {
            "total_incidents": total_incidents,
            "psychological_incidents": psych_count,
            "physical_incidents": phys_count,
            "audio_recordings": audio_count,
            "pending_reports": pending_reports,
            "trusted_contacts": contacts_count,
            "recent_incidents": [dict(r) for r in recent],
        }
    finally:
        conn.close()


# --- Incidents ---


@app.get("/api/incidents")
def list_incidents(incident_type: Optional[str] = None, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        if incident_type in ("psychological", "physical"):
            rows = conn.execute(
                "SELECT * FROM incidents WHERE user_id = ? AND incident_type = ? ORDER BY incident_date DESC, incident_time DESC",
                (uid, incident_type),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM incidents WHERE user_id = ? ORDER BY incident_date DESC, incident_time DESC",
                (uid,),
            ).fetchall()

        result = []
        for r in rows:
            item = dict(r)
            inds = conn.execute(
                "SELECT indicator_id, indicator_type, indicator_description, confidence_score FROM detection_indicators WHERE incident_id = ?",
                (r["incident_id"],),
            ).fetchall()
            item["indicators"] = [dict(i) for i in inds]
            result.append(item)
        return result
    finally:
        conn.close()


@app.post("/api/incidents", status_code=status.HTTP_201_CREATED)
def create_incident(req: IncidentCreate, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    now = datetime.now()
    inc_date = req.incident_date or now.strftime("%Y-%m-%d")
    inc_time = req.incident_time or now.strftime("%H:%M")
    conn = get_db()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO incidents (user_id, incident_type, description, notes, detected_phrases,
                                   incident_date, incident_time, severity, detection_confidence, reporting_status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1.0, 'private')
            """,
            (uid, req.incident_type, req.description, req.notes, req.detected_phrases, inc_date, inc_time, req.severity),
        )
        new_id = cur.lastrowid
        transition = _evaluate_heart_transition(conn, uid, latest_incident_id=new_id)
        conn.commit()
        return {"incident_id": new_id, "status": "created", **transition}
    finally:
        conn.close()


@app.patch("/api/incidents/{incident_id}")
def update_incident(incident_id: int, req: IncidentUpdate, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        row = conn.execute(
            "SELECT incident_id FROM incidents WHERE incident_id = ? AND user_id = ?", (incident_id, uid)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Incident not found")
        if req.description is not None:
            conn.execute("UPDATE incidents SET description = ? WHERE incident_id = ?", (req.description, incident_id))
        if req.notes is not None:
            conn.execute("UPDATE incidents SET notes = ? WHERE incident_id = ?", (req.notes, incident_id))
        if req.reporting_status is not None:
            conn.execute(
                "UPDATE incidents SET reporting_status = ? WHERE incident_id = ?", (req.reporting_status, incident_id)
            )
        conn.commit()
        return {"status": "updated"}
    finally:
        conn.close()


@app.delete("/api/incidents/{incident_id}")
def delete_incident(incident_id: int, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        cur = conn.execute("DELETE FROM incidents WHERE incident_id = ? AND user_id = ?", (incident_id, uid))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Incident not found")
        return {"status": "deleted"}
    finally:
        conn.close()


# --- Audio Recordings ---


@app.get("/api/recordings")
def list_recordings(current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        rows = conn.execute(
            """
            SELECT r.*, i.incident_type
            FROM audio_recordings r
            LEFT JOIN incidents i ON r.incident_id = i.incident_id
            WHERE r.user_id = ?
            ORDER BY r.recording_date DESC, r.recording_time DESC, r.recording_id DESC
            """,
            (uid,),
        ).fetchall()
        ai_rows = conn.execute(
            """
            SELECT analysis_id, recording_id, incident_id, model_used, ai_available,
                   overall_summary, findings_json, transcript, created_at
            FROM ai_analyses
            WHERE user_id = ?
            ORDER BY analysis_id DESC
            """,
            (uid,),
        ).fetchall()

        ai_by_recording: dict[int, dict] = {}
        ai_by_incident: dict[int, dict] = {}
        for a in ai_rows:
            try:
                findings = json.loads(a["findings_json"] or "[]")
            except Exception:
                findings = []
            potential_verbal = [
                f for f in findings if f.get("detection_category") in ("verbal_abuse", "controlling_language")
            ]
            potential_threats = [
                f for f in findings if f.get("detection_category") == "threats_and_intimidation"
            ]
            report = {
                "analysis_id": a["analysis_id"],
                "model_used": a["model_used"],
                "ai_available": bool(a["ai_available"]),
                "overall_summary": a["overall_summary"],
                "findings": findings,
                "potential_verbal_abuse": potential_verbal,
                "potential_threats_and_intimidation": potential_threats,
                "created_at": a["created_at"],
            }
            if a["recording_id"] and a["recording_id"] not in ai_by_recording:
                ai_by_recording[a["recording_id"]] = report
            if a["incident_id"] and a["incident_id"] not in ai_by_incident:
                ai_by_incident[a["incident_id"]] = report

        results = []
        for r in rows:
            item = dict(r)
            item["local_ai_report"] = (
                ai_by_recording.get(item["recording_id"])
                or (ai_by_incident.get(item["incident_id"]) if item.get("incident_id") else None)
            )
            results.append(item)
        return results
    finally:
        conn.close()


ALLOWED_AUDIO_EXTENSIONS = {".webm", ".m4a", ".mp4", ".wav", ".mp3", ".ogg", ".caf", ".3gp"}
AUDIO_MEDIA_TYPES = {
    ".webm": "audio/webm",
    ".m4a": "audio/mp4",
    ".mp4": "audio/mp4",
    ".wav": "audio/wav",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".caf": "audio/x-caf",
    ".3gp": "audio/3gpp",
}


@app.post("/api/recordings", status_code=status.HTTP_201_CREATED)
async def upload_recording(
    title: str = Form("Safety Session Recording"),
    duration: str = Form("00:30"),
    notes: str = Form(""),
    manual_transcript: str = Form(""),
    language: str = Form("auto"),
    file: Optional[UploadFile] = File(None),
    current_user: dict = Depends(require_protected_user),
):
    uid = current_user["sub"]
    now = datetime.now()
    ext = ".webm"
    if file is not None and file.filename:
        candidate = Path(file.filename).suffix.lower()
        if candidate in ALLOWED_AUDIO_EXTENSIONS:
            ext = candidate
    filename = f"user_{uid}_{secrets.token_hex(6)}{ext}"
    saved_path: Optional[str] = None
    if file is not None:
        dest = AUDIO_DIR / filename
        content = await file.read()
        dest.write_bytes(content)
        saved_path = str(dest)

    stt = await asyncio.to_thread(
        transcription_service.transcribe,
        filename,
        manual_transcript,
        file_path=saved_path,
        language=language,
    )
    conn = get_db()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO audio_recordings (user_id, title, file_reference, duration, recording_date, recording_time,
                                          recording_status, transcription, notes)
            VALUES (?, ?, ?, ?, ?, ?, 'saved', ?, ?)
            """,
            (uid, title, filename, duration, now.strftime("%Y-%m-%d"), now.strftime("%H:%M"), stt["text"], notes),
        )
        conn.commit()
        return {"recording_id": cur.lastrowid, "transcription": stt}
    finally:
        conn.close()


@app.get("/api/recordings/{recording_id}/audio")
def get_recording_audio(recording_id: int, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        row = conn.execute(
            "SELECT file_reference FROM audio_recordings WHERE recording_id = ? AND user_id = ?",
            (recording_id, uid),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Recording not found")
        file_path = AUDIO_DIR / row["file_reference"]
        if not file_path.exists():
            raise HTTPException(status_code=404, detail="No audio file stored for this recording")
        media_type = AUDIO_MEDIA_TYPES.get(file_path.suffix.lower(), "application/octet-stream")
        return FileResponse(path=str(file_path), media_type=media_type, filename=row["file_reference"])
    finally:
        conn.close()


@app.delete("/api/recordings/{recording_id}")
def delete_recording(recording_id: int, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        row = conn.execute(
            "SELECT file_reference FROM audio_recordings WHERE recording_id = ? AND user_id = ?",
            (recording_id, uid),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Recording not found")
        file_path = AUDIO_DIR / row["file_reference"]
        if file_path.exists():
            file_path.unlink()
        conn.execute("DELETE FROM audio_recordings WHERE recording_id = ?", (recording_id,))
        conn.commit()
        return {"status": "deleted"}
    finally:
        conn.close()


# --- AI Abuse Detection ---


@app.post("/api/detection/analyze")
def analyze_session(req: AnalyzeRequest, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    stt = transcription_service.transcribe("live_session.wav", req.transcript)
    analysis = analyze_audio_and_text(
        transcript=stt["text"],
        has_impact_sound=req.has_impact_sound,
        has_vocal_intensity_spike=req.has_vocal_intensity_spike,
        threshold=req.threshold,
    )

    local_ai_report = (
        local_ai_analyzer.analyze_transcript(stt["text"], context=req.context)
        if req.use_local_ai
        else None
    )

    # If the prototype regex heuristic was below threshold, promote high-confidence
    # Local AI findings (requires_human_review) into a private documented incident.
    if analysis.incident_type is None and local_ai_report:
        actionable = [
            f
            for f in (local_ai_report.get("findings") or [])
            if f.get("detection_category") in ("verbal_abuse", "threats_and_intimidation", "controlling_language")
            and f.get("recommended_review_status") == "requires_human_review"
            and float(f.get("confidence_level") or 0) >= 0.65
        ]
        if actionable:
            lower_text = stt["text"].lower()
            physical_cues = ("hurt", "punch", "hit", "slap", "beat", "kick", "choke", "kill", "pain", "pukul", "tampar", "bunuh", "cedera")
            has_threat = any(f.get("detection_category") == "threats_and_intimidation" for f in actionable)
            is_physical = bool(req.has_impact_sound or (has_threat and any(cue in lower_text for cue in physical_cues)))
            analysis.incident_type = "physical" if is_physical else "psychological"
            analysis.classification = "suspected_physical" if is_physical else "suspected_psychological"
            analysis.confidence_score = round(
                max(float(f.get("confidence_level") or 0.75) for f in actionable), 2
            )
            analysis.note = local_ai_report.get("overall_summary") or analysis.note
            for f in actionable:
                quote = str(f.get("flagged_statement") or "").strip()
                if quote and quote not in analysis.detected_phrases:
                    analysis.detected_phrases.append(quote[:120])

    created_incident_id = None
    if analysis.incident_type in ("psychological", "physical"):
        now = datetime.now()
        inc_date = req.incident_date or now.strftime("%Y-%m-%d")
        inc_time = req.incident_time or now.strftime("%H:%M")
        severity = "critical" if analysis.incident_type == "physical" else "high"
        rep_status = "prepared" if analysis.incident_type == "physical" else "private"
        conn = get_db()
        try:
            cur = conn.cursor()
            cur.execute(
                """
                INSERT INTO incidents (user_id, incident_type, description, notes, detected_phrases,
                                       incident_date, incident_time, severity, detection_confidence, reporting_status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    uid,
                    analysis.incident_type,
                    f"Auto-documented ({req.mode} mode): {req.title}",
                    analysis.note,
                    ", ".join(analysis.detected_phrases),
                    inc_date,
                    inc_time,
                    severity,
                    analysis.confidence_score,
                    rep_status,
                ),
            )
            created_incident_id = cur.lastrowid
            for ind in analysis.indicators:
                cur.execute(
                    """
                    INSERT INTO detection_indicators (incident_id, indicator_type, indicator_description, confidence_score)
                    VALUES (?, ?, ?, ?)
                    """,
                    (created_incident_id, ind.indicator_type, ind.indicator_description, ind.confidence_score),
                )
            if req.recording_id:
                cur.execute(
                    "UPDATE audio_recordings SET incident_id = ? WHERE recording_id = ? AND user_id = ?",
                    (created_incident_id, req.recording_id, uid),
                )
            else:
                cur.execute(
                    """
                    INSERT INTO audio_recordings (user_id, incident_id, title, file_reference, duration,
                                                  recording_date, recording_time, recording_status, transcription, notes)
                    VALUES (?, ?, ?, ?, '00:45', ?, ?, 'saved', ?, ?)
                    """,
                    (
                        uid,
                        created_incident_id,
                        req.title,
                        f"session_{secrets.token_hex(4)}.wav",
                        now.strftime("%Y-%m-%d"),
                        now.strftime("%H:%M"),
                        stt["text"],
                        f"Mode: {req.mode}",
                    ),
                )
            if analysis.incident_type == "physical":
                cur.execute(
                    """
                    INSERT INTO reports (incident_id, user_id, submission_status, submission_reference)
                    VALUES (?, ?, 'prepared', ?)
                    """,
                    (created_incident_id, uid, f"NOV-{now.strftime('%Y%m%d')}-{created_incident_id:03d}"),
                )
                # If Local AI also detected verbal/controlling abuse alongside physical threats,
                # record a paired psychological incident so History (Emotional + Physical) stays synchronized.
                if local_ai_report:
                    verbal_findings = [
                        f
                        for f in (local_ai_report.get("findings") or [])
                        if f.get("detection_category") in ("verbal_abuse", "controlling_language")
                        and f.get("recommended_review_status") == "requires_human_review"
                        and float(f.get("confidence_level") or 0) >= 0.65
                    ]
                    if verbal_findings:
                        verbal_phrases = ", ".join(
                            str(f.get("flagged_statement") or "").strip()[:120]
                            for f in verbal_findings
                            if str(f.get("flagged_statement") or "").strip()
                        )
                        verbal_conf = round(
                            max(float(f.get("confidence_level") or 0.75) for f in verbal_findings), 2
                        )
                        cur.execute(
                            """
                            INSERT INTO incidents (user_id, incident_type, description, notes, detected_phrases,
                                                   incident_date, incident_time, severity, detection_confidence, reporting_status)
                            VALUES (?, 'psychological', ?, ?, ?, ?, ?, 'high', ?, 'private')
                            """,
                            (
                                uid,
                                f"Auto-documented verbal abuse ({req.mode} mode): {req.title}",
                                verbal_findings[0].get("explanation") or analysis.note,
                                verbal_phrases,
                                inc_date,
                                inc_time,
                                verbal_conf,
                            ),
                        )
            transition = _evaluate_heart_transition(conn, uid, latest_incident_id=created_incident_id)
            conn.commit()
        finally:
            conn.close()
    else:
        transition = {
            "heart_alert_message": None,
            "auto_alert_triggered": False,
            "notified_contacts": [],
            "hearts_remaining": None,
        }

    if local_ai_report is not None:
        conn = get_db()
        try:
            cur = conn.cursor()
            cur.execute(
                """
                INSERT INTO ai_analyses (
                    user_id, incident_id, recording_id, model_used, ai_available,
                    overall_summary, findings_json, transcript, context
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    uid,
                    created_incident_id,
                    req.recording_id,
                    local_ai_report.get("model_used", local_ai_analyzer.model),
                    1 if local_ai_report.get("ai_available") else 0,
                    local_ai_report.get("overall_summary", ""),
                    json.dumps(local_ai_report.get("findings", [])),
                    stt["text"],
                    req.context or "",
                ),
            )
            local_ai_report["analysis_id"] = cur.lastrowid
            conn.commit()
        finally:
            conn.close()

    return {
        "classification": analysis.classification,
        "incident_type": analysis.incident_type,
        "confidence_score": analysis.confidence_score,
        "threshold_used": analysis.threshold_used,
        "detected_phrases": analysis.detected_phrases,
        "indicators": [
            {
                "indicator_type": i.indicator_type,
                "indicator_description": i.indicator_description,
                "confidence_score": i.confidence_score,
            }
            for i in analysis.indicators
        ],
        "created_incident_id": created_incident_id,
        "transcription": stt,
        "local_ai_report": local_ai_report,
        "note": analysis.note,
        **transition,
    }


# --- Local AI (Qwen3-4B via Ollama) ---


class AIProviderUpdateRequest(BaseModel):
    mode: str = Field(..., pattern="^(auto|local|ilmu|heuristic)$")


def _ai_provider_payload() -> dict:
    return {
        "mode": local_ai_analyzer.preferred_mode,
        "effective_ai_provider": local_ai_analyzer.provider,
        "effective_ai_model": local_ai_analyzer.model,
        "effective_asr_mode": transcription_service.mode,
        "ilmu_configured": bool(local_ai_analyzer.ilmu_api_key),
        "is_cloud_deployment": local_ai_analyzer._is_cloud_env(),
    }


@app.get("/api/ai/provider")
def get_ai_provider(current_user: dict = Depends(require_protected_user)):
    return _ai_provider_payload()


@app.post("/api/ai/provider")
def set_ai_provider(req: AIProviderUpdateRequest, current_user: dict = Depends(require_protected_user)):
    local_ai_analyzer.set_preferred_mode(req.mode)
    transcription_service.set_preferred_mode(req.mode)
    return _ai_provider_payload()


@app.get("/api/ai/status")
def get_local_ai_status(current_user: dict = Depends(require_protected_user)):
    return local_ai_analyzer.check_status()


@app.post("/api/ai/analyze")
def analyze_with_local_ai(req: LocalAIAnalyzeRequest, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    report = local_ai_analyzer.analyze_transcript(
        transcript=req.transcript,
        context=req.context,
        language_hint=req.language_hint,
    )

    analysis_id = None
    if req.save_report:
        conn = get_db()
        try:
            cur = conn.cursor()
            cur.execute(
                """
                INSERT INTO ai_analyses (
                    user_id, incident_id, recording_id, model_used, ai_available,
                    overall_summary, findings_json, transcript, context
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    uid,
                    req.incident_id,
                    req.recording_id,
                    report["model_used"],
                    1 if report["ai_available"] else 0,
                    report["overall_summary"],
                    json.dumps(report["findings"]),
                    req.transcript,
                    req.context,
                ),
            )
            analysis_id = cur.lastrowid
            conn.commit()
        finally:
            conn.close()

    return {"analysis_id": analysis_id, **report}


@app.get("/api/ai/reports")
def list_local_ai_reports(current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        rows = conn.execute(
            """
            SELECT analysis_id, incident_id, recording_id, model_used, ai_available,
                   overall_summary, findings_json, transcript, context, created_at
            FROM ai_analyses
            WHERE user_id = ?
            ORDER BY analysis_id DESC
            LIMIT 25
            """,
            (uid,),
        ).fetchall()
        results = []
        for r in rows:
            findings = json.loads(r["findings_json"]) if r["findings_json"] else []
            results.append(
                {
                    "analysis_id": r["analysis_id"],
                    "incident_id": r["incident_id"],
                    "recording_id": r["recording_id"],
                    "model_used": r["model_used"],
                    "ai_available": bool(r["ai_available"]),
                    "overall_summary": r["overall_summary"],
                    "findings": findings,
                    "potential_verbal_abuse": [
                        f for f in findings if f.get("detection_category") == "verbal_abuse"
                    ],
                    "potential_threats_and_intimidation": [
                        f for f in findings if f.get("detection_category") == "threats_and_intimidation"
                    ],
                    "transcript": r["transcript"],
                    "context": r["context"],
                    "created_at": r["created_at"],
                }
            )
        return results
    finally:
        conn.close()


# --- Reports ---


@app.get("/api/reports")
def list_reports(current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        rows = conn.execute(
            """
            SELECT r.*, i.incident_type, i.description, i.incident_date, i.incident_time,
                   i.severity, i.detection_confidence, u.name as victim_name
            FROM reports r
            JOIN incidents i ON r.incident_id = i.incident_id
            JOIN users u ON r.user_id = u.user_id
            WHERE r.user_id = ?
            ORDER BY r.submitted_at DESC
            """,
            (uid,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


@app.post("/api/reports/{incident_id}/submit")
def submit_report(incident_id: int, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        inc = conn.execute(
            "SELECT * FROM incidents WHERE incident_id = ? AND user_id = ?", (incident_id, uid)
        ).fetchone()
        if not inc:
            raise HTTPException(status_code=404, detail="Incident not found")

        ref = f"NOV-DEMO-{datetime.now().strftime('%Y%m%d')}-{incident_id:03d}"
        existing = conn.execute(
            "SELECT report_id FROM reports WHERE incident_id = ? AND user_id = ?", (incident_id, uid)
        ).fetchone()
        if existing:
            conn.execute(
                "UPDATE reports SET submission_status = 'submitted_demo', submitted_at = CURRENT_TIMESTAMP WHERE report_id = ?",
                (existing["report_id"],),
            )
        else:
            conn.execute(
                "INSERT INTO reports (incident_id, user_id, submission_status, submission_reference) VALUES (?, ?, 'submitted_demo', ?)",
                (incident_id, uid, ref),
            )
        conn.execute(
            "UPDATE incidents SET reporting_status = 'submitted_demo' WHERE incident_id = ?", (incident_id,)
        )
        conn.commit()
        return {
            "status": "submitted_demo",
            "submission_reference": ref,
            "notice": "Demo submission recorded. No external authorities were contacted.",
        }
    finally:
        conn.close()


# --- Trusted Contacts ---


@app.get("/api/contacts")
def list_contacts(current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        rows = conn.execute(
            "SELECT * FROM trusted_contacts WHERE user_id = ? ORDER BY priority ASC, contact_id ASC", (uid,)
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


@app.post("/api/contacts", status_code=status.HTTP_201_CREATED)
def create_contact(req: ContactCreate, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO trusted_contacts (user_id, contact_name, phone_number, relationship,
                                          notification_preference, priority, exclude_abuser_linked)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                uid,
                req.contact_name,
                req.phone_number,
                req.relationship,
                req.notification_preference,
                req.priority,
                1 if req.exclude_abuser_linked else 0,
            ),
        )
        conn.commit()
        return {"contact_id": cur.lastrowid, "status": "created"}
    finally:
        conn.close()


@app.patch("/api/contacts/{contact_id}")
def update_contact(contact_id: int, req: ContactUpdate, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        row = conn.execute(
            "SELECT contact_id FROM trusted_contacts WHERE contact_id = ? AND user_id = ?", (contact_id, uid)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Contact not found")
        fields = {
            "contact_name": req.contact_name,
            "phone_number": req.phone_number,
            "relationship": req.relationship,
            "notification_preference": req.notification_preference,
            "priority": req.priority,
        }
        for k, v in fields.items():
            if v is not None:
                conn.execute(f"UPDATE trusted_contacts SET {k} = ? WHERE contact_id = ?", (v, contact_id))
        if req.exclude_abuser_linked is not None:
            conn.execute(
                "UPDATE trusted_contacts SET exclude_abuser_linked = ? WHERE contact_id = ?",
                (1 if req.exclude_abuser_linked else 0, contact_id),
            )
        conn.commit()
        return {"status": "updated"}
    finally:
        conn.close()


@app.delete("/api/contacts/{contact_id}")
def delete_contact(contact_id: int, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        cur = conn.execute("DELETE FROM trusted_contacts WHERE contact_id = ? AND user_id = ?", (contact_id, uid))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Contact not found")
        return {"status": "deleted"}
    finally:
        conn.close()


@app.post("/api/contacts/notify-emergency")
def notify_emergency(incident_id: int, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        inc = conn.execute(
            "SELECT incident_id FROM incidents WHERE incident_id = ? AND user_id = ?",
            (incident_id, uid),
        ).fetchone()
        if not inc:
            raise HTTPException(status_code=404, detail="Incident not found")
        contacts = conn.execute(
            "SELECT * FROM trusted_contacts WHERE user_id = ? AND exclude_abuser_linked = 0", (uid,)
        ).fetchall()
        notified = []
        for c in contacts:
            conn.execute(
                "INSERT INTO emergency_notifications (contact_id, incident_id, notification_status) VALUES (?, ?, 'simulated_sent')",
                (c["contact_id"], incident_id),
            )
            notified.append({"contact_name": c["contact_name"], "status": "simulated_sent"})
        conn.commit()
        return {"notified": notified, "note": "Simulated notification workflow (no real SMS/call sent)."}
    finally:
        conn.close()


# --- Supportive Messages ---


@app.get("/api/supportive-messages")
def list_supportive_messages(current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        rows = conn.execute(
            """
            SELECT m.message_id, m.message_content, m.category,
                   CASE WHEN s.saved_message_id IS NOT NULL THEN 1 ELSE 0 END as is_saved
            FROM supportive_messages m
            LEFT JOIN saved_messages s ON m.message_id = s.message_id AND s.user_id = ?
            ORDER BY m.message_id ASC
            """,
            (uid,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


@app.post("/api/supportive-messages/{message_id}/toggle-save")
def toggle_save_message(message_id: int, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        existing = conn.execute(
            "SELECT saved_message_id FROM saved_messages WHERE user_id = ? AND message_id = ?", (uid, message_id)
        ).fetchone()
        if existing:
            conn.execute("DELETE FROM saved_messages WHERE saved_message_id = ?", (existing["saved_message_id"],))
            conn.commit()
            return {"saved": False}
        conn.execute("INSERT INTO saved_messages (user_id, message_id) VALUES (?, ?)", (uid, message_id))
        conn.commit()
        return {"saved": True}
    finally:
        conn.close()


# --- Wellbeing, 5-Heart Meter, Frequency Graph & Malaysia AI Guidance ---


def _build_malaysia_guidance(
    hearts_remaining: int,
    emotional_count: int,
    physical_count: int,
    private_count: int,
    latest_stress: int,
    avg_stress: int,
    recent_moods: list[str],
    question: Optional[str] = None,
) -> dict:
    """Generate trauma-informed, Malaysia-grounded guidance from stress, mood, and abuse history."""
    total_abuse = emotional_count + physical_count
    strained_moods = sum(1 for m in recent_moods if m in ("anxious", "overwhelmed", "hurt"))

    if physical_count > 0 or hearts_remaining <= 1:
        risk_level = "high"
        headline = "Your safety matters most right now."
    elif total_abuse >= 2 or avg_stress >= 65 or strained_moods >= 2:
        risk_level = "elevated"
        headline = "A repeating pattern is draining your wellbeing."
    else:
        risk_level = "steady"
        headline = "Keep checking in at your own pace."

    observations = []
    if total_abuse > 0:
        observations.append(
            f"You have documented {emotional_count} emotional and {physical_count} physical incident(s)"
            + (
                f", with {private_count} kept private without an official report yet."
                if private_count > 0
                else "."
            )
        )
    if recent_moods:
        observations.append(
            f"Your latest stress check-in is {latest_stress}% (recent average {avg_stress}%), "
            f"with recent moods leaning {', '.join(recent_moods[:3])}."
        )
    if hearts_remaining == 0:
        observations.append(
            "All 5 wellbeing hearts are gone—consider reaching out to a trusted person or Malaysian helpline today."
        )
    elif hearts_remaining <= 2:
        observations.append(
            f"Only {hearts_remaining} of 5 hearts remain. Repeated strain from a partner or fiancé is not something you must carry alone."
        )

    action_steps = [
        "Keep logging dates, words, and voice notes privately—even when you are not ready to report, a dated timeline protects you.",
        "Call Talian Kasih 15999 (24/7, free) or WAO (+603-3000 8858 / TINA WhatsApp +6018-988 8058) to talk through safety options confidentially without filing a police report.",
    ]
    if physical_count > 0 or hearts_remaining <= 1:
        action_steps.insert(
            0,
            "In Malaysia, under the Domestic Violence Act 1994 (Akta Keganasan Rumah Tangga), you can apply for an Interim Protection Order (IPO) via PDRM or JKM—call 999 immediately if in physical danger.",
        )
    if latest_stress >= 70 or "overwhelmed" in recent_moods[:2] or "hurt" in recent_moods[:2]:
        action_steps.append(
            "For emotional grounding and mental health support today, reach MOH HEAL Line 15555 (8 AM–12 AM) or Befrienders (+603-7627 2929, 24/7)."
        )

    custom_reply = None
    if question and question.strip():
        q_low = question.lower()
        if any(k in q_low for k in ("fiance", "fiancé", "partner", "boyfriend", "girlfriend", "husband", "wife", "overreact")):
            custom_reply = (
                "When someone you love—even a fiancé or partner—repeatedly insults, isolates, or threatens you, "
                "your stress response is a real signal, not an overreaction. Look at your frequency chart: "
                f"{total_abuse} recorded incident(s) and {avg_stress}% average stress show a measurable pattern."
            )
        elif any(k in q_low for k in ("report", "police", "pdrm", "law", "ipo")):
            custom_reply = (
                "You do not have to file an official police report until you feel safe to do so. In Malaysia, WAO "
                "(+603-3000 8858) and Talian Kasih (15999) can explain your rights under the Domestic Violence Act 1994, "
                "including Emergency/Interim Protection Orders (EPO/IPO) and safe shelter options, completely confidentially."
            )
        else:
            custom_reply = (
                f"Based on your {hearts_remaining}/5 hearts, {avg_stress}% average stress, and {total_abuse} recorded incident(s), "
                "focus on one small step today: stay connected with one trusted contact (not linked to the abuser) or speak quietly with Talian Kasih 15999."
            )

    return {
        "headline": headline,
        "risk_level": risk_level,
        "summary": " ".join(observations)
        or "Log a daily mood check-in or incident whenever you are ready so Novelist can tailor Malaysian support steps.",
        "custom_reply": custom_reply,
        "action_steps": action_steps,
    }


def _compute_wellbeing(conn, uid: int) -> dict:
    """Compute 5-heart score, abuse frequency series (daily/monthly), and AI guidance."""
    incidents = conn.execute(
        "SELECT incident_id, incident_type, incident_date, reporting_status FROM incidents WHERE user_id = ? ORDER BY incident_date ASC",
        (uid,),
    ).fetchall()
    checkins = conn.execute(
        "SELECT * FROM daily_checkins WHERE user_id = ? ORDER BY checkin_date DESC, checkin_id DESC",
        (uid,),
    ).fetchall()

    pref_row = conn.execute(
        "SELECT auto_alert_on_zero_hearts, last_known_hearts FROM user_safety_preferences WHERE user_id = ?",
        (uid,),
    ).fetchone()
    if not pref_row:
        conn.execute(
            "INSERT INTO user_safety_preferences (user_id, auto_alert_on_zero_hearts, last_known_hearts) VALUES (?, 0, 5)",
            (uid,),
        )
        auto_alert_enabled = False
        last_known_hearts = 5
    else:
        auto_alert_enabled = bool(pref_row["auto_alert_on_zero_hearts"])
        last_known_hearts = int(pref_row["last_known_hearts"])

    emotional_count = sum(1 for i in incidents if i["incident_type"] == "psychological")
    physical_count = sum(1 for i in incidents if i["incident_type"] == "physical")
    private_count = sum(1 for i in incidents if i["reporting_status"] == "private")

    recent_checkins = [dict(c) for c in checkins[:14]]
    latest_stress = int(recent_checkins[0]["stress_level"]) if recent_checkins else 0
    avg_stress = (
        round(sum(int(c["stress_level"]) for c in recent_checkins) / len(recent_checkins))
        if recent_checkins
        else 0
    )
    recent_moods = [c["mood"] for c in recent_checkins]

    # 5-heart calculation: emotional (-0.5 each), physical (-1.5 each), high stress/strained mood (-0.5 to -1.5)
    penalty = (emotional_count * 0.5) + (physical_count * 1.5)
    if recent_checkins:
        if latest_stress >= 80 or recent_checkins[0]["mood"] in ("hurt", "overwhelmed"):
            penalty += 1.0
        elif latest_stress >= 60 or recent_checkins[0]["mood"] == "anxious":
            penalty += 0.5
        if avg_stress >= 75 and len(recent_checkins) >= 3:
            penalty += 0.5

    hearts_remaining = max(0, min(5, int(round(5.0 - penalty))))
    hearts_lost = 5 - hearts_remaining

    # Build daily and monthly frequency + stress series
    daily_map: dict[str, dict] = {}
    monthly_map: dict[str, dict] = {}

    for inc in incidents:
        d = inc["incident_date"]
        m = d[:7]
        for target_map, key in ((daily_map, d), (monthly_map, m)):
            bucket = target_map.setdefault(
                key,
                {
                    "period": key,
                    "emotional": 0,
                    "physical": 0,
                    "private_unreported": 0,
                    "reported": 0,
                    "stress_sum": 0,
                    "stress_n": 0,
                },
            )
            if inc["incident_type"] == "psychological":
                bucket["emotional"] += 1
            else:
                bucket["physical"] += 1
            if inc["reporting_status"] == "private":
                bucket["private_unreported"] += 1
            else:
                bucket["reported"] += 1

    for c in checkins:
        d = c["checkin_date"]
        m = d[:7]
        for target_map, key in ((daily_map, d), (monthly_map, m)):
            bucket = target_map.setdefault(
                key,
                {
                    "period": key,
                    "emotional": 0,
                    "physical": 0,
                    "private_unreported": 0,
                    "reported": 0,
                    "stress_sum": 0,
                    "stress_n": 0,
                },
            )
            bucket["stress_sum"] += int(c["stress_level"])
            bucket["stress_n"] += 1

    def _finalize(raw_map: dict[str, dict]) -> list[dict]:
        rows = []
        for k in sorted(raw_map.keys()):
            b = raw_map[k]
            rows.append(
                {
                    "period": b["period"],
                    "emotional": b["emotional"],
                    "physical": b["physical"],
                    "total_abuse": b["emotional"] + b["physical"],
                    "private_unreported": b["private_unreported"],
                    "reported": b["reported"],
                    "stress_level": round(b["stress_sum"] / b["stress_n"]) if b["stress_n"] else 0,
                }
            )
        return rows

    daily_series = _finalize(daily_map)[-14:]
    monthly_series = _finalize(monthly_map)[-12:]

    pattern_warning = None
    if private_count >= 2 or (emotional_count + physical_count) >= 2:
        pattern_warning = (
            f"{emotional_count + physical_count} documented incident(s) ({private_count} kept private without an official report). "
            "Seeing repeated emotional or physical harm over time helps reveal when a partner or fiancé's behaviour is an ongoing pattern—not an isolated bad day."
        )

    guidance = _build_malaysia_guidance(
        hearts_remaining=hearts_remaining,
        emotional_count=emotional_count,
        physical_count=physical_count,
        private_count=private_count,
        latest_stress=latest_stress,
        avg_stress=avg_stress,
        recent_moods=recent_moods,
    )

    return {
        "hearts_remaining": hearts_remaining,
        "hearts_max": 5,
        "hearts_lost": hearts_lost,
        "last_known_hearts": last_known_hearts,
        "auto_alert_on_zero_hearts": auto_alert_enabled,
        "breakdown": {
            "emotional_count": emotional_count,
            "physical_count": physical_count,
            "private_unreported_count": private_count,
            "latest_stress": latest_stress,
            "avg_stress": avg_stress,
        },
        "pattern_warning": pattern_warning,
        "daily_series": daily_series,
        "monthly_series": monthly_series,
        "recent_checkins": recent_checkins,
        "ai_guidance": guidance,
    }


def _evaluate_heart_transition(conn, uid: int, latest_incident_id: Optional[int] = None) -> dict:
    """Detect heart loss, persist last_known_hearts, and run opt-in 0-heart simulated emergency dispatch."""
    state = _compute_wellbeing(conn, uid)
    hearts_now = state["hearts_remaining"]
    prev_hearts = state["last_known_hearts"]
    auto_alert_enabled = state["auto_alert_on_zero_hearts"]

    heart_alert_message = None
    auto_alert_triggered = False
    notified_contacts = []

    if hearts_now < prev_hearts:
        if hearts_now == 0:
            heart_alert_message = "All 5 hearts are gone (0/5 remaining)."
        else:
            lost_delta = prev_hearts - hearts_now
            heart_alert_message = (
                f"{lost_delta} heart(s) lost — {hearts_now}/5 remaining. "
                "Your recent stress and recorded incidents are affecting your wellbeing."
            )

    if hearts_now == 0 and auto_alert_enabled:
        target_inc = latest_incident_id
        if target_inc is None:
            row = conn.execute(
                "SELECT incident_id FROM incidents WHERE user_id = ? ORDER BY incident_id DESC LIMIT 1",
                (uid,),
            ).fetchone()
            target_inc = row["incident_id"] if row else None

        if target_inc is not None:
            contacts = conn.execute(
                "SELECT contact_id, contact_name FROM trusted_contacts WHERE user_id = ? AND exclude_abuser_linked = 0",
                (uid,),
            ).fetchall()
            for c in contacts:
                conn.execute(
                    "INSERT INTO emergency_notifications (contact_id, incident_id, notification_status) VALUES (?, ?, 'simulated_sent')",
                    (c["contact_id"], target_inc),
                )
                notified_contacts.append({"contact_name": c["contact_name"], "status": "simulated_sent"})

            existing_rep = conn.execute(
                "SELECT report_id FROM reports WHERE incident_id = ? AND user_id = ?",
                (target_inc, uid),
            ).fetchone()
            ref = f"NOV-HEART0-{datetime.now().strftime('%Y%m%d')}-{target_inc:03d}"
            if existing_rep:
                conn.execute(
                    "UPDATE reports SET submission_status = 'submitted_demo', submitted_at = CURRENT_TIMESTAMP WHERE report_id = ?",
                    (existing_rep["report_id"],),
                )
            else:
                conn.execute(
                    "INSERT INTO reports (incident_id, user_id, submission_status, submission_reference) VALUES (?, ?, 'submitted_demo', ?)",
                    (target_inc, uid, ref),
                )
            auto_alert_triggered = True
            heart_alert_message = (
                f"All 5 hearts are gone (0/5). Opt-in auto-alert triggered (simulated): "
                f"demo report {ref} prepared and {len(notified_contacts)} trusted contact(s) notified."
            )

    conn.execute(
        """
        INSERT INTO user_safety_preferences (user_id, auto_alert_on_zero_hearts, last_known_hearts, updated_at)
        VALUES (?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(user_id) DO UPDATE SET last_known_hearts = excluded.last_known_hearts, updated_at = CURRENT_TIMESTAMP
        """,
        (uid, 1 if auto_alert_enabled else 0, hearts_now),
    )

    return {
        "hearts_remaining": hearts_now,
        "heart_alert_message": heart_alert_message,
        "auto_alert_triggered": auto_alert_triggered,
        "notified_contacts": notified_contacts,
    }


@app.get("/api/wellbeing/status")
def get_wellbeing_status(current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        state = _compute_wellbeing(conn, uid)
        conn.commit()
        return state
    finally:
        conn.close()


@app.post("/api/wellbeing/checkin", status_code=status.HTTP_201_CREATED)
def submit_daily_checkin(req: DailyCheckinRequest, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    c_date = req.checkin_date or datetime.now().strftime("%Y-%m-%d")
    conn = get_db()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO daily_checkins (user_id, checkin_date, mood, stress_level, reflection_note)
            VALUES (?, ?, ?, ?, ?)
            """,
            (uid, c_date, req.mood, req.stress_level, req.reflection_note.strip()),
        )
        transition = _evaluate_heart_transition(conn, uid)
        state = _compute_wellbeing(conn, uid)
        conn.commit()
        return {**state, **transition}
    finally:
        conn.close()


@app.patch("/api/wellbeing/settings")
def update_wellbeing_settings(req: WellbeingSettingsUpdate, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        conn.execute(
            """
            INSERT INTO user_safety_preferences (user_id, auto_alert_on_zero_hearts, last_known_hearts, updated_at)
            VALUES (?, ?, 5, CURRENT_TIMESTAMP)
            ON CONFLICT(user_id) DO UPDATE SET auto_alert_on_zero_hearts = excluded.auto_alert_on_zero_hearts, updated_at = CURRENT_TIMESTAMP
            """,
            (uid, 1 if req.auto_alert_on_zero_hearts else 0),
        )
        transition = _evaluate_heart_transition(conn, uid)
        state = _compute_wellbeing(conn, uid)
        conn.commit()
        return {**state, **transition}
    finally:
        conn.close()


@app.post("/api/wellbeing/ai-coach")
def ask_ai_coach(req: AICoachRequest, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        state = _compute_wellbeing(conn, uid)
        b = state["breakdown"]
        moods = [c["mood"] for c in state["recent_checkins"]]
        guidance = _build_malaysia_guidance(
            hearts_remaining=state["hearts_remaining"],
            emotional_count=b["emotional_count"],
            physical_count=b["physical_count"],
            private_count=b["private_unreported_count"],
            latest_stress=b["latest_stress"],
            avg_stress=b["avg_stress"],
            recent_moods=moods,
            question=req.question,
        )
        def _tool_wellbeing_summary():
            return {
                "hearts_remaining": f"{state['hearts_remaining']}/5",
                "emotional_abuse_incidents": b["emotional_count"],
                "physical_abuse_incidents": b["physical_count"],
                "private_unreported_incidents": b["private_unreported_count"],
                "latest_stress_percent": b["latest_stress"],
                "average_stress_percent": b["avg_stress"],
                "recent_moods": moods,
            }

        def _tool_recent_incidents(limit: int = 3):
            safe_limit = max(1, min(5, int(limit)))
            rows = conn.execute(
                """
                SELECT incident_date, incident_time, incident_type, severity, description, detected_phrases
                FROM incidents
                WHERE user_id = ?
                ORDER BY incident_id DESC
                LIMIT ?
                """,
                (uid, safe_limit),
            ).fetchall()
            return [dict(r) for r in rows]

        def _tool_trusted_contacts():
            rows = conn.execute(
                """
                SELECT contact_name, relationship, phone_number
                FROM trusted_contacts
                WHERE user_id = ? AND exclude_abuser_linked = 0
                """,
                (uid,),
            ).fetchall()
            return [dict(r) for r in rows]

        def _tool_malaysia_helplines(category: str = "all"):
            helplines = [
                {"name": "PDRM Emergency", "number": "999", "category": "emergency", "hours": "24/7"},
                {"name": "Talian Kasih (KPWKM)", "number": "15999", "category": "emergency", "hours": "24/7 free"},
                {"name": "WAO Hotline / TINA WhatsApp", "number": "+603-3000 8858 / +6018-988 8058", "category": "shelter", "hours": "24/7"},
                {"name": "MOH HEAL Line", "number": "15555", "category": "emotional", "hours": "8 AM - 12 AM"},
                {"name": "Befrienders Malaysia", "number": "+603-7627 2929", "category": "emotional", "hours": "24/7"},
            ]
            if category and category != "all":
                return [h for h in helplines if h["category"] == category] or helplines
            return helplines

        agent_result = local_ai_analyzer.run_support_agent(
            question=req.question or "",
            tool_handlers={
                "get_wellbeing_summary": _tool_wellbeing_summary,
                "get_recent_incidents": _tool_recent_incidents,
                "get_trusted_contacts": _tool_trusted_contacts,
                "get_malaysia_helplines": _tool_malaysia_helplines,
            },
        )
        if agent_result and agent_result.get("answer"):
            guidance["custom_reply"] = agent_result["answer"]
            guidance["answer"] = agent_result["answer"]
            if agent_result.get("action_steps"):
                guidance["action_steps"] = agent_result["action_steps"]
            guidance["ai_available"] = True
            guidance["model_used"] = agent_result["model_used"]
            guidance["agent_tools_used"] = agent_result.get("tools_used", [])
        else:
            guidance["ai_available"] = False
            guidance["agent_tools_used"] = []
        return guidance
    finally:
        conn.close()
