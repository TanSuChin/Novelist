import os
import secrets
from datetime import datetime
from typing import Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .auth import create_access_token, get_current_user, hash_password, verify_password
from .database import AUDIO_DIR, get_db, init_db
from .detection import TranscriptionService, analyze_audio_and_text

app = FastAPI(title="Novelist API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

transcription_service = TranscriptionService()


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
    has_impact_sound: bool = False
    has_vocal_intensity_spike: bool = False
    threshold: int = Field(default=3, ge=1, le=5)
    mode: str = "silent"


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


# --- Health ---


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "asr_mode": transcription_service.mode,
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
def dashboard_summary(current_user: dict = Depends(get_current_user)):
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
def list_incidents(incident_type: Optional[str] = None, current_user: dict = Depends(get_current_user)):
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
def create_incident(req: IncidentCreate, current_user: dict = Depends(get_current_user)):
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
        conn.commit()
        return {"incident_id": cur.lastrowid, "status": "created"}
    finally:
        conn.close()


@app.patch("/api/incidents/{incident_id}")
def update_incident(incident_id: int, req: IncidentUpdate, current_user: dict = Depends(get_current_user)):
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
def delete_incident(incident_id: int, current_user: dict = Depends(get_current_user)):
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
def list_recordings(current_user: dict = Depends(get_current_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        rows = conn.execute(
            """
            SELECT r.*, i.incident_type
            FROM audio_recordings r
            LEFT JOIN incidents i ON r.incident_id = i.incident_id
            WHERE r.user_id = ?
            ORDER BY r.recording_date DESC, r.recording_time DESC
            """,
            (uid,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


@app.post("/api/recordings", status_code=status.HTTP_201_CREATED)
async def upload_recording(
    title: str = Form("Safety Session Recording"),
    duration: str = Form("00:30"),
    notes: str = Form(""),
    manual_transcript: str = Form(""),
    file: Optional[UploadFile] = File(None),
    current_user: dict = Depends(get_current_user),
):
    uid = current_user["sub"]
    now = datetime.now()
    filename = f"user_{uid}_{secrets.token_hex(6)}.webm"
    if file is not None:
        dest = AUDIO_DIR / filename
        content = await file.read()
        dest.write_bytes(content)

    stt = transcription_service.transcribe(filename, manual_transcript)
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


@app.delete("/api/recordings/{recording_id}")
def delete_recording(recording_id: int, current_user: dict = Depends(get_current_user)):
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
def analyze_session(req: AnalyzeRequest, current_user: dict = Depends(get_current_user)):
    uid = current_user["sub"]
    stt = transcription_service.transcribe("live_session.wav", req.transcript)
    analysis = analyze_audio_and_text(
        transcript=stt["text"],
        has_impact_sound=req.has_impact_sound,
        has_vocal_intensity_spike=req.has_vocal_intensity_spike,
        threshold=req.threshold,
    )

    created_incident_id = None
    if analysis.incident_type in ("psychological", "physical"):
        now = datetime.now()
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
                    now.strftime("%Y-%m-%d"),
                    now.strftime("%H:%M"),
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
        "note": analysis.note,
    }


# --- Reports ---


@app.get("/api/reports")
def list_reports(current_user: dict = Depends(get_current_user)):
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
def submit_report(incident_id: int, current_user: dict = Depends(get_current_user)):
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
def list_contacts(current_user: dict = Depends(get_current_user)):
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
def create_contact(req: ContactCreate, current_user: dict = Depends(get_current_user)):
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
def update_contact(contact_id: int, req: ContactUpdate, current_user: dict = Depends(get_current_user)):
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
def delete_contact(contact_id: int, current_user: dict = Depends(get_current_user)):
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
def notify_emergency(incident_id: int, current_user: dict = Depends(get_current_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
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
def list_supportive_messages(current_user: dict = Depends(get_current_user)):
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
def toggle_save_message(message_id: int, current_user: dict = Depends(get_current_user)):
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
