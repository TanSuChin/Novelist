import json
import os
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from .auth import require_protected_user
from .database import get_db

router = APIRouter(prefix="/api/iot", tags=["iot"])

# In-memory real-time command queue: device_id -> list of pending commands
_PENDING_COMMANDS: Dict[int, List[Dict[str, Any]]] = {}

SOS_ALERT_TEMPLATE = (
    "NOVELIST EMERGENCY ALERT\n\n"
    "An emergency SOS has been activated by the Novelist Safety Band.\n\n"
    "Please contact the user and check whether immediate assistance is needed."
)

FALL_ALERT_TEMPLATE = (
    "NOVELIST SAFETY BAND ALERT (POSSIBLE FALL)\n\n"
    "A possible fall was detected by the Novelist Safety Band and the user did not cancel the countdown.\n\n"
    "Please contact the user to check whether assistance is needed."
)


class DeviceRegisterRequest(BaseModel):
    device_identifier: str = Field(..., min_length=3, max_length=80)
    device_name: str = Field(default="Novelist Safety Band", min_length=1, max_length=100)
    firmware_version: str = Field(default="1.2.0", max_length=32)
    mode: str = Field(default="simulation", pattern="^(simulation|real)$")
    monitoring_enabled: bool = True
    fall_detection_enabled: bool = True
    fall_countdown_seconds: int = Field(default=20, ge=5, le=120)


class DeviceStatusUpdate(BaseModel):
    connection_status: Optional[str] = Field(default=None, pattern="^(connected|disconnected|reconnecting)$")
    ble_rssi: Optional[int] = Field(default=None, ge=-120, le=0)
    battery_percent: Optional[int] = Field(default=None, ge=0, le=100)
    is_charging: Optional[bool] = None
    recording_state: Optional[str] = Field(default=None, pattern="^(idle|recording|saved|failed)$")
    sos_state: Optional[str] = Field(
        default=None,
        pattern="^(inactive|countdown|pending|awaiting_confirmation|sending|sent|failed|cancelled)$",
    )
    fall_state: Optional[str] = Field(
        default=None,
        pattern="^(monitoring|possible_fall|cancelled|alert_triggered)$",
    )
    monitoring_enabled: Optional[bool] = None
    fall_detection_enabled: Optional[bool] = None
    fall_countdown_seconds: Optional[int] = Field(default=None, ge=5, le=120)
    mode: Optional[str] = Field(default=None, pattern="^(simulation|real)$")
    real_alerts_consented: Optional[bool] = None


class IoTEventCreate(BaseModel):
    device_id: int
    event_type: str = Field(
        ...,
        pattern="^(device_connected|device_disconnected|recording_started|recording_stopped|recording_failed|sos_triggered|fall_detected|low_battery|charging_started|heartbeat)$",
    )
    source_mode: str = Field(default="simulation", pattern="^(simulation|real)$")
    summary: str = Field(default="", max_length=400)
    payload: Dict[str, Any] = Field(default_factory=dict)
    recording_id: Optional[int] = None


class EventActionRequest(BaseModel):
    selected_contact_ids: Optional[List[int]] = None
    reason: Optional[str] = None


class DeviceCommandRequest(BaseModel):
    command: str = Field(..., pattern="^(RECORD_TOGGLE|SOS_HOLD_3S|FALL_SIMULATE)$")
    payload: Dict[str, Any] = Field(default_factory=dict)


def _ensure_default_sim_device(conn, uid: int) -> None:
    """Provision a virtual Novelist Safety Band for the user if they have no registered device."""
    existing = conn.execute(
        "SELECT device_id FROM iot_devices WHERE user_id = ? LIMIT 1",
        (uid,),
    ).fetchone()
    if existing:
        return
    identifier = f"NVB-SIM-{uid:03d}"
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO iot_devices (
            user_id, device_identifier, device_name, firmware_version, mode,
            monitoring_enabled, fall_detection_enabled, fall_countdown_seconds, real_alerts_consented
        )
        VALUES (?, ?, 'Novelist Safety Band', '1.2.0', 'simulation', 1, 1, 20, 0)
        """,
        (uid, identifier),
    )
    did = cur.lastrowid
    cur.execute(
        """
        INSERT INTO iot_device_status (
            device_id, connection_status, ble_rssi, battery_percent, is_charging,
            recording_state, sos_state, fall_state
        )
        VALUES (?, 'connected', -56, 88, 0, 'idle', 'inactive', 'monitoring')
        """,
        (did,),
    )
    cur.execute(
        """
        INSERT INTO iot_events (device_id, user_id, event_type, source_mode, status, delivery_status, summary, payload_json)
        VALUES (?, ?, 'device_connected', 'simulation', 'success', 'not_applicable', 'Virtual Novelist Safety Band initialized (Simulation Mode).', '{}')
        """,
        (did, uid),
    )


def _fetch_device_with_status(conn, device_id: int, uid: int) -> Optional[dict]:
    row = conn.execute(
        """
        SELECT d.*, s.connection_status, s.ble_rssi, s.battery_percent, s.is_charging,
               s.recording_state, s.sos_state, s.fall_state, s.last_sync_at
        FROM iot_devices d
        LEFT JOIN iot_device_status s ON d.device_id = s.device_id
        WHERE d.device_id = ? AND d.user_id = ?
        """,
        (device_id, uid),
    ).fetchone()
    if not row:
        return None
    item = dict(row)
    item["monitoring_enabled"] = bool(item["monitoring_enabled"])
    item["fall_detection_enabled"] = bool(item["fall_detection_enabled"])
    item["real_alerts_consented"] = bool(item["real_alerts_consented"])
    item["is_charging"] = bool(item.get("is_charging", 0))
    return item


@router.post("/devices/register", status_code=status.HTTP_201_CREATED)
def register_device(req: DeviceRegisterRequest, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    identifier = req.device_identifier.strip()
    conn = get_db()
    try:
        existing = conn.execute(
            "SELECT device_id, user_id FROM iot_devices WHERE device_identifier = ?",
            (identifier,),
        ).fetchone()
        if existing:
            if existing["user_id"] != uid:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="This device identifier is registered to another account.",
                )
            conn.execute(
                """
                UPDATE iot_devices
                SET device_name = ?, firmware_version = ?, mode = ?, monitoring_enabled = ?,
                    fall_detection_enabled = ?, fall_countdown_seconds = ?
                WHERE device_id = ? AND user_id = ?
                """,
                (
                    req.device_name.strip(),
                    req.firmware_version.strip(),
                    req.mode,
                    1 if req.monitoring_enabled else 0,
                    1 if req.fall_detection_enabled else 0,
                    req.fall_countdown_seconds,
                    existing["device_id"],
                    uid,
                ),
            )
            conn.commit()
            return _fetch_device_with_status(conn, existing["device_id"], uid)

        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO iot_devices (
                user_id, device_identifier, device_name, firmware_version, mode,
                monitoring_enabled, fall_detection_enabled, fall_countdown_seconds, real_alerts_consented
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)
            """,
            (
                uid,
                identifier,
                req.device_name.strip(),
                req.firmware_version.strip(),
                req.mode,
                1 if req.monitoring_enabled else 0,
                1 if req.fall_detection_enabled else 0,
                req.fall_countdown_seconds,
            ),
        )
        did = cur.lastrowid
        cur.execute(
            """
            INSERT INTO iot_device_status (
                device_id, connection_status, ble_rssi, battery_percent, is_charging,
                recording_state, sos_state, fall_state
            )
            VALUES (?, 'connected', -58, 92, 0, 'idle', 'inactive', 'monitoring')
            """,
            (did,),
        )
        cur.execute(
            """
            INSERT INTO iot_events (device_id, user_id, event_type, source_mode, status, delivery_status, summary, payload_json)
            VALUES (?, ?, 'device_connected', ?, 'success', 'not_applicable', ?, '{}')
            """,
            (did, uid, req.mode, f"Registered {req.device_name.strip()} ({identifier})."),
        )
        conn.commit()
        return _fetch_device_with_status(conn, did, uid)
    finally:
        conn.close()


@router.get("/devices")
def list_devices(current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        _ensure_default_sim_device(conn, uid)
        conn.commit()
        rows = conn.execute(
            """
            SELECT d.*, s.connection_status, s.ble_rssi, s.battery_percent, s.is_charging,
                   s.recording_state, s.sos_state, s.fall_state, s.last_sync_at
            FROM iot_devices d
            LEFT JOIN iot_device_status s ON d.device_id = s.device_id
            WHERE d.user_id = ?
            ORDER BY d.device_id ASC
            """,
            (uid,),
        ).fetchall()
        results = []
        for row in rows:
            item = dict(row)
            item["monitoring_enabled"] = bool(item["monitoring_enabled"])
            item["fall_detection_enabled"] = bool(item["fall_detection_enabled"])
            item["real_alerts_consented"] = bool(item["real_alerts_consented"])
            item["is_charging"] = bool(item.get("is_charging", 0))
            results.append(item)
        return results
    finally:
        conn.close()


@router.get("/devices/{device_id}")
def get_device(device_id: int, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        device = _fetch_device_with_status(conn, device_id, uid)
        if not device:
            raise HTTPException(status_code=404, detail="IoT device not found")
        return device
    finally:
        conn.close()


@router.patch("/devices/{device_id}/status")
def update_device_status(
    device_id: int,
    req: DeviceStatusUpdate,
    current_user: dict = Depends(require_protected_user),
):
    uid = current_user["sub"]
    conn = get_db()
    try:
        existing = conn.execute(
            "SELECT device_id FROM iot_devices WHERE device_id = ? AND user_id = ?",
            (device_id, uid),
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="IoT device not found")

        device_updates = {
            "monitoring_enabled": (1 if req.monitoring_enabled else 0) if req.monitoring_enabled is not None else None,
            "fall_detection_enabled": (1 if req.fall_detection_enabled else 0) if req.fall_detection_enabled is not None else None,
            "fall_countdown_seconds": req.fall_countdown_seconds,
            "mode": req.mode,
            "real_alerts_consented": (1 if req.real_alerts_consented else 0) if req.real_alerts_consented is not None else None,
        }
        for col, val in device_updates.items():
            if val is not None:
                conn.execute(f"UPDATE iot_devices SET {col} = ? WHERE device_id = ? AND user_id = ?", (val, device_id, uid))

        status_updates = {
            "connection_status": req.connection_status,
            "ble_rssi": req.ble_rssi,
            "battery_percent": req.battery_percent,
            "is_charging": (1 if req.is_charging else 0) if req.is_charging is not None else None,
            "recording_state": req.recording_state,
            "sos_state": req.sos_state,
            "fall_state": req.fall_state,
        }
        for col, val in status_updates.items():
            if val is not None:
                conn.execute(
                    f"UPDATE iot_device_status SET {col} = ?, last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                    (val, device_id),
                )

        conn.commit()
        return _fetch_device_with_status(conn, device_id, uid)
    finally:
        conn.close()


@router.post("/events", status_code=status.HTTP_201_CREATED)
def create_iot_event(req: IoTEventCreate, current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        device = _fetch_device_with_status(conn, req.device_id, uid)
        if not device:
            raise HTTPException(status_code=404, detail="IoT device not found")

        # Deduplicate rapid duplicate SOS triggers within 15 seconds
        if req.event_type == "sos_triggered":
            recent_sos = conn.execute(
                """
                SELECT event_id, status, delivery_status, created_at
                FROM iot_events
                WHERE device_id = ? AND user_id = ? AND event_type = 'sos_triggered'
                  AND status IN ('awaiting_confirmation', 'pending', 'sending')
                ORDER BY event_id DESC LIMIT 1
                """,
                (req.device_id, uid),
            ).fetchone()
            if recent_sos:
                try:
                    created_dt = datetime.strptime(recent_sos["created_at"], "%Y-%m-%d %H:%M:%S").replace(
                        tzinfo=timezone.utc
                    )
                    if datetime.now(timezone.utc) - created_dt < timedelta(seconds=15):
                        return {
                            "event_id": recent_sos["event_id"],
                            "duplicate_suppressed": True,
                            "status": recent_sos["status"],
                            "delivery_status": recent_sos["delivery_status"],
                            "device": device,
                        }
                except Exception:
                    pass

        # Determine initial event & device state transitions (never auto-send real alerts on raw sensor readings)
        event_status = "recorded"
        delivery_status = "not_applicable"
        summary = req.summary.strip()

        if req.event_type == "device_connected":
            event_status = "success"
            summary = summary or "Bluetooth connected to Novelist Safety Band."
            conn.execute(
                "UPDATE iot_device_status SET connection_status = 'connected', last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (req.device_id,),
            )
        elif req.event_type == "device_disconnected":
            event_status = "disconnected"
            summary = summary or "Bluetooth connection lost."
            conn.execute(
                "UPDATE iot_device_status SET connection_status = 'disconnected', recording_state = 'idle', last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (req.device_id,),
            )
        elif req.event_type == "recording_started":
            event_status = "active"
            summary = summary or f"Recording started ({req.source_mode} mode)."
            conn.execute(
                "UPDATE iot_device_status SET recording_state = 'recording', last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (req.device_id,),
            )
        elif req.event_type == "recording_stopped":
            event_status = "saved"
            summary = summary or f"Recording saved ({req.source_mode} mode)."
            conn.execute(
                "UPDATE iot_device_status SET recording_state = 'saved', last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (req.device_id,),
            )
        elif req.event_type == "recording_failed":
            event_status = "failed"
            summary = summary or "Recording failed to start or save."
            conn.execute(
                "UPDATE iot_device_status SET recording_state = 'failed', last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (req.device_id,),
            )
        elif req.event_type == "sos_triggered":
            event_status = "awaiting_confirmation"
            delivery_status = "awaiting_confirmation"
            summary = summary or "SOS button held (3s) — emergency countdown started."
            conn.execute(
                "UPDATE iot_device_status SET sos_state = 'awaiting_confirmation', last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (req.device_id,),
            )
        elif req.event_type == "fall_detected":
            # IMPORTANT: Never classify a fall as abuse. Keep strictly as a safety/fall event.
            event_status = "awaiting_confirmation"
            delivery_status = "awaiting_confirmation"
            summary = summary or "Possible fall detected (prototype IMU threshold) — awaiting user confirmation."
            conn.execute(
                "UPDATE iot_device_status SET fall_state = 'possible_fall', last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (req.device_id,),
            )
        elif req.event_type == "low_battery":
            event_status = "warning"
            batt = req.payload.get("battery_percent", 12)
            summary = summary or f"Low battery warning ({batt}%)."
            conn.execute(
                "UPDATE iot_device_status SET battery_percent = ?, is_charging = 0, last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (max(0, min(100, int(batt))), req.device_id),
            )
        elif req.event_type == "charging_started":
            event_status = "charging"
            batt = req.payload.get("battery_percent", device.get("battery_percent", 20))
            summary = summary or f"Safety Band connected to charger ({batt}%)."
            conn.execute(
                "UPDATE iot_device_status SET battery_percent = ?, is_charging = 1, last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (max(0, min(100, int(batt))), req.device_id),
            )

        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO iot_events (
                device_id, user_id, event_type, source_mode, status, delivery_status,
                summary, payload_json, recording_id
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                req.device_id,
                uid,
                req.event_type,
                req.source_mode,
                event_status,
                delivery_status,
                summary,
                json.dumps(req.payload),
                req.recording_id,
            ),
        )
        event_id = cur.lastrowid
        conn.commit()
        updated_device = _fetch_device_with_status(conn, req.device_id, uid)
        return {
            "event_id": event_id,
            "duplicate_suppressed": False,
            "event_type": req.event_type,
            "source_mode": req.source_mode,
            "status": event_status,
            "delivery_status": delivery_status,
            "summary": summary,
            "device": updated_device,
        }
    finally:
        conn.close()


@router.get("/events")
def list_iot_events(
    device_id: Optional[int] = None,
    limit: int = 50,
    current_user: dict = Depends(require_protected_user),
):
    uid = current_user["sub"]
    safe_limit = max(1, min(100, limit))
    conn = get_db()
    try:
        if device_id is not None:
            rows = conn.execute(
                """
                SELECT * FROM iot_events
                WHERE user_id = ? AND device_id = ?
                ORDER BY event_id DESC LIMIT ?
                """,
                (uid, device_id, safe_limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT * FROM iot_events
                WHERE user_id = ?
                ORDER BY event_id DESC LIMIT ?
                """,
                (uid, safe_limit),
            ).fetchall()
        results = []
        for r in rows:
            item = dict(r)
            try:
                item["payload"] = json.loads(item.get("payload_json") or "{}")
            except Exception:
                item["payload"] = {}
            results.append(item)
        return results
    finally:
        conn.close()


@router.post("/events/{event_id}/confirm")
def confirm_iot_event(
    event_id: int,
    req: EventActionRequest = EventActionRequest(),
    current_user: dict = Depends(require_protected_user),
):
    """
    Confirm an SOS or Possible Fall escalation event.
    - Simulation mode (default): never sends real SMS/calls; marks delivery as 'simulated'.
    - Real mode: requires explicit consent AND configured Twilio provider; if unconfigured,
      marks delivery as 'failed' and never falsely claims 'sent'.
    - Strictly filters out contacts marked exclude_abuser_linked = 1.
    """
    uid = current_user["sub"]
    conn = get_db()
    try:
        ev = conn.execute(
            "SELECT * FROM iot_events WHERE event_id = ? AND user_id = ?",
            (event_id, uid),
        ).fetchone()
        if not ev:
            raise HTTPException(status_code=404, detail="IoT event not found")
        if ev["status"] == "cancelled":
            raise HTTPException(status_code=400, detail="Cancelled events cannot be confirmed.")

        device = _fetch_device_with_status(conn, ev["device_id"], uid)
        if not device:
            raise HTTPException(status_code=404, detail="Associated IoT device not found")

        # Fetch only vetted non-excluded trusted contacts
        contacts = conn.execute(
            "SELECT * FROM trusted_contacts WHERE user_id = ? AND exclude_abuser_linked = 0 ORDER BY priority ASC, contact_id ASC",
            (uid,),
        ).fetchall()
        if req.selected_contact_ids:
            allowed_ids = set(req.selected_contact_ids)
            contacts = [c for c in contacts if c["contact_id"] in allowed_ids]

        message_body = FALL_ALERT_TEMPLATE if ev["event_type"] == "fall_detected" else SOS_ALERT_TEMPLATE
        is_simulation = ev["source_mode"] == "simulation" or device["mode"] == "simulation"
        deliveries = []

        if len(contacts) == 0:
            new_delivery_status = "failed"
            new_event_status = "failed"
            notice = "No eligible non-excluded trusted contacts configured. Add a trusted contact first."
        elif is_simulation:
            new_delivery_status = "simulated"
            new_event_status = "simulated"
            notice = "Simulation Mode: Alert workflow demonstrated locally. No real SMS or emergency call was sent."
            for c in contacts:
                deliveries.append(
                    {
                        "contact_id": c["contact_id"],
                        "contact_name": c["contact_name"],
                        "relationship": c["relationship"],
                        "phone_number": c["phone_number"],
                        "status": "simulated",
                    }
                )
        else:
            # Real Device Mode requires explicit user consent + configured provider
            has_provider = bool(
                os.getenv("TWILIO_ACCOUNT_SID", "").strip()
                and os.getenv("TWILIO_AUTH_TOKEN", "").strip()
                and os.getenv("TWILIO_FROM_NUMBER", "").strip()
            )
            if not device["real_alerts_consented"]:
                new_delivery_status = "awaiting_confirmation"
                new_event_status = "awaiting_confirmation"
                notice = "Explicit user consent is required in Safety Band settings before sending real external alerts."
            elif not has_provider:
                new_delivery_status = "failed"
                new_event_status = "failed"
                notice = "Real notification provider (Twilio) is not configured. Delivery failed; no SMS was sent."
                for c in contacts:
                    deliveries.append(
                        {
                            "contact_id": c["contact_id"],
                            "contact_name": c["contact_name"],
                            "relationship": c["relationship"],
                            "phone_number": c["phone_number"],
                            "status": "failed",
                        }
                    )
            else:
                # Provider env vars exist, but live HTTP dispatch is not wired in this local prototype
                new_delivery_status = "failed"
                new_event_status = "failed"
                notice = "Live provider dispatch requires verified webhook/gateway confirmation; marked failed instead of falsely reporting Sent."
                for c in contacts:
                    deliveries.append(
                        {
                            "contact_id": c["contact_id"],
                            "contact_name": c["contact_name"],
                            "relationship": c["relationship"],
                            "phone_number": c["phone_number"],
                            "status": "failed",
                        }
                    )

        try:
            payload = json.loads(ev["payload_json"] or "{}")
        except Exception:
            payload = {}
        payload["deliveries"] = deliveries
        payload["alert_message"] = message_body
        payload["notice"] = notice

        conn.execute(
            """
            UPDATE iot_events
            SET status = ?, delivery_status = ?, payload_json = ?, updated_at = CURRENT_TIMESTAMP
            WHERE event_id = ? AND user_id = ?
            """,
            (new_event_status, new_delivery_status, json.dumps(payload), event_id, uid),
        )

        if ev["event_type"] == "fall_detected":
            next_fall_state = "alert_triggered" if new_delivery_status in ("simulated", "sent") else "possible_fall"
            conn.execute(
                "UPDATE iot_device_status SET fall_state = ?, last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (next_fall_state, ev["device_id"]),
            )
        else:
            next_sos_state = (
                "sent" if new_delivery_status == "sent"
                else "failed" if new_delivery_status == "failed"
                else "pending" if new_delivery_status == "simulated"
                else "awaiting_confirmation"
            )
            conn.execute(
                "UPDATE iot_device_status SET sos_state = ?, last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (next_sos_state, ev["device_id"]),
            )

        conn.commit()
        return {
            "event_id": event_id,
            "event_type": ev["event_type"],
            "status": new_event_status,
            "delivery_status": new_delivery_status,
            "alert_message": message_body,
            "deliveries": deliveries,
            "notice": notice,
            "device": _fetch_device_with_status(conn, ev["device_id"], uid),
        }
    finally:
        conn.close()


@router.post("/events/{event_id}/cancel")
def cancel_iot_event(
    event_id: int,
    req: EventActionRequest = EventActionRequest(),
    current_user: dict = Depends(require_protected_user),
):
    uid = current_user["sub"]
    conn = get_db()
    try:
        ev = conn.execute(
            "SELECT * FROM iot_events WHERE event_id = ? AND user_id = ?",
            (event_id, uid),
        ).fetchone()
        if not ev:
            raise HTTPException(status_code=404, detail="IoT event not found")

        try:
            payload = json.loads(ev["payload_json"] or "{}")
        except Exception:
            payload = {}
        payload["cancel_reason"] = req.reason or "User cancelled during countdown"

        conn.execute(
            """
            UPDATE iot_events
            SET status = 'cancelled', delivery_status = 'cancelled', payload_json = ?, updated_at = CURRENT_TIMESTAMP
            WHERE event_id = ? AND user_id = ?
            """,
            (json.dumps(payload), event_id, uid),
        )
        if ev["event_type"] == "fall_detected":
            conn.execute(
                "UPDATE iot_device_status SET fall_state = 'cancelled', last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (ev["device_id"],),
            )
        else:
            conn.execute(
                "UPDATE iot_device_status SET sos_state = 'cancelled', last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (ev["device_id"],),
            )
        conn.commit()
        return {
            "event_id": event_id,
            "status": "cancelled",
            "delivery_status": "cancelled",
            "notice": "Alert cancelled. No contacts were notified.",
            "device": _fetch_device_with_status(conn, ev["device_id"], uid),
        }
    finally:
        conn.close()


@router.post("/devices/{device_id}/command")
def queue_device_command(
    device_id: int,
    req: DeviceCommandRequest,
    current_user: dict = Depends(require_protected_user),
):
    """Queue a real-time remote command from the Web 3D Safety Band to the Mobile App."""
    uid = current_user["sub"]
    conn = get_db()
    try:
        device = _fetch_device_with_status(conn, device_id, uid)
        if not device:
            raise HTTPException(status_code=404, detail="IoT device not found")
        cmd_entry = {
            "command": req.command,
            "payload": req.payload,
            "queued_at": datetime.utcnow().isoformat() + "Z",
        }
        _PENDING_COMMANDS.setdefault(device_id, []).append(cmd_entry)
        return {"queued": True, "device_id": device_id, **cmd_entry}
    finally:
        conn.close()


@router.get("/devices/{device_id}/commands")
def poll_device_commands(
    device_id: int,
    current_user: dict = Depends(require_protected_user),
):
    """Pop and return pending remote commands for the Mobile App."""
    uid = current_user["sub"]
    conn = get_db()
    try:
        device = _fetch_device_with_status(conn, device_id, uid)
        if not device:
            raise HTTPException(status_code=404, detail="IoT device not found")
        cmds = _PENDING_COMMANDS.pop(device_id, [])
        return {"device_id": device_id, "commands": cmds}
    finally:
        conn.close()
