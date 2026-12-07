import asyncio
import json
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Set

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect, status
from pydantic import BaseModel, Field

from .auth import decode_access_token, require_protected_user
from .database import get_db

router = APIRouter(prefix="/api/iot", tags=["iot"])

# In-memory real-time command queue fallback: device_id -> list of pending commands
_PENDING_COMMANDS: Dict[int, List[Dict[str, Any]]] = {}
# Active mobile heartbeat timestamps (UTC) for connection status checks even across polling fallback
_MOBILE_HEARTBEATS: Dict[int, datetime] = {}


class IoTConnectionManager:
    """Tracks authenticated WebSocket clients (web and mobile) per protected user."""

    def __init__(self) -> None:
        self._connections: Dict[int, Dict[str, Set[WebSocket]]] = {}

    async def connect(self, uid: int, client_type: str, ws: WebSocket) -> None:
        user_buckets = self._connections.setdefault(uid, {"web": set(), "mobile": set()})
        user_buckets.setdefault(client_type, set()).add(ws)
        if client_type == "mobile":
            _MOBILE_HEARTBEATS[uid] = datetime.now(timezone.utc)

    def disconnect(self, uid: int, client_type: str, ws: WebSocket) -> bool:
        user_buckets = self._connections.get(uid)
        if not user_buckets:
            return False
        bucket = user_buckets.get(client_type)
        if bucket and ws in bucket:
            bucket.discard(ws)
        if client_type == "mobile" and not user_buckets.get("mobile"):
            _MOBILE_HEARTBEATS.pop(uid, None)
            return True
        return False

    def is_mobile_connected(self, uid: int, max_idle_seconds: int = 20) -> bool:
        user_buckets = self._connections.get(uid)
        if user_buckets and len(user_buckets.get("mobile", set())) > 0:
            return True
        last_hb = _MOBILE_HEARTBEATS.get(uid)
        if last_hb and (datetime.now(timezone.utc) - last_hb) <= timedelta(seconds=max_idle_seconds):
            return True
        return False

    async def send_to_clients(self, uid: int, client_type: str, message: Dict[str, Any]) -> int:
        user_buckets = self._connections.get(uid)
        if not user_buckets:
            return 0
        targets = list(user_buckets.get(client_type, set()))
        sent = 0
        stale: List[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(message)
                sent += 1
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect(uid, client_type, ws)
        return sent


ws_manager = IoTConnectionManager()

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
    command: str = Field(
        ...,
        pattern="^(START_PHONE_RECORDING|STOP_PHONE_RECORDING|RECORD_TOGGLE|SOS_HOLD_3S|FALL_SIMULATE|BLE_DISCONNECT_SIM|LOW_BATTERY_SIM)$",
    )
    command_id: Optional[str] = Field(default=None, max_length=80)
    payload: Dict[str, Any] = Field(default_factory=dict)


class PairingCreateRequest(BaseModel):
    device_id: Optional[int] = None


class PairingApproveRequest(BaseModel):
    pairing_code: str = Field(..., min_length=4, max_length=128)
    phone_name: str = Field(default="Novelist Mobile", min_length=1, max_length=120)
    phone_platform: str = Field(default="mobile", max_length=32)
    remote_recording_enabled: bool = False
    mic_permission_status: str = Field(
        default="unknown",
        pattern="^(granted|denied|permanently_denied|unknown)$",
    )


class PairingPreferencesRequest(BaseModel):
    remote_recording_enabled: Optional[bool] = None
    mic_permission_status: Optional[str] = Field(
        default=None,
        pattern="^(granted|denied|permanently_denied|unknown)$",
    )
    phone_name: Optional[str] = Field(default=None, min_length=1, max_length=120)


class RemoteRecordingAckRequest(BaseModel):
    status: str = Field(
        ...,
        pattern="^(recording|rejected|stopping|uploading|transcribing|completed|failed)$",
    )
    duration_seconds: Optional[int] = Field(default=None, ge=0)
    error_message: Optional[str] = Field(default=None, max_length=500)
    recording_id: Optional[int] = None
    transcript: Optional[str] = None
    ai_analysis: Optional[Dict[str, Any]] = None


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


def _get_active_pairing(conn, uid: int) -> Optional[dict]:
    row = conn.execute(
        """
        SELECT * FROM phone_pairings
        WHERE user_id = ? AND status = 'paired'
        ORDER BY pairing_id DESC LIMIT 1
        """,
        (uid,),
    ).fetchone()
    if not row:
        return None
    item = dict(row)
    item["remote_recording_enabled"] = bool(item["remote_recording_enabled"])
    return item


def _format_remote_session(row) -> Optional[dict]:
    if not row:
        return None
    item = dict(row)
    if item.get("ai_analysis_json"):
        try:
            item["ai_analysis"] = json.loads(item["ai_analysis_json"])
        except Exception:
            item["ai_analysis"] = None
    else:
        item["ai_analysis"] = None
    return item


def _get_active_remote_session(conn, uid: int) -> Optional[dict]:
    row = conn.execute(
        """
        SELECT * FROM remote_recording_sessions
        WHERE user_id = ? AND status IN ('requested', 'recording', 'stopping', 'uploading', 'transcribing')
        ORDER BY rowid DESC LIMIT 1
        """,
        (uid,),
    ).fetchone()
    return _format_remote_session(row)


def _get_latest_remote_session(conn, uid: int) -> Optional[dict]:
    row = conn.execute(
        """
        SELECT * FROM remote_recording_sessions
        WHERE user_id = ?
        ORDER BY rowid DESC LIMIT 1
        """,
        (uid,),
    ).fetchone()
    return _format_remote_session(row)


def _pairing_status_payload(conn, uid: int) -> dict:
    pairing = _get_active_pairing(conn, uid)
    pending_row = conn.execute(
        """
        SELECT device_id, pairing_code, expires_at, created_at FROM phone_pairings
        WHERE user_id = ? AND status = 'pending'
        ORDER BY pairing_id DESC LIMIT 1
        """,
        (uid,),
    ).fetchone()
    phone_connected = bool(pairing and ws_manager.is_mobile_connected(uid))
    active_session = _get_active_remote_session(conn, uid)
    latest_session = active_session or _get_latest_remote_session(conn, uid)
    pairing_status = "paired" if pairing else ("pending" if pending_row else "unpaired")
    device_id = pairing["device_id"] if pairing else (pending_row["device_id"] if pending_row else None)
    return {
        "paired": bool(pairing),
        "pairing_status": pairing_status,
        "device_id": device_id,
        "user_id": uid,
        "pairing": pairing,
        "phone_connected": phone_connected,
        "remote_recording_enabled": bool(pairing["remote_recording_enabled"]) if pairing else False,
        "mic_permission_status": pairing["mic_permission_status"] if pairing else "unknown",
        "phone_name": pairing["phone_name"] if pairing else None,
        "last_connected_at": pairing["last_connected_at"] if pairing else None,
        "pending_code": pending_row["pairing_code"] if pending_row else None,
        "pending_expires_at": pending_row["expires_at"] if pending_row else None,
        "active_session": active_session,
        "latest_session": latest_session,
    }


@router.post("/pairing/create")
async def create_pairing_code(
    req: PairingCreateRequest = PairingCreateRequest(),
    current_user: dict = Depends(require_protected_user),
):
    uid = current_user["sub"]
    conn = get_db()
    try:
        _ensure_default_sim_device(conn, uid)
        device_id = req.device_id
        if device_id is None:
            row = conn.execute(
                "SELECT device_id FROM iot_devices WHERE user_id = ? ORDER BY device_id ASC LIMIT 1",
                (uid,),
            ).fetchone()
            device_id = row["device_id"]
        else:
            row = conn.execute(
                "SELECT device_id FROM iot_devices WHERE device_id = ? AND user_id = ?",
                (device_id, uid),
            ).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="IoT device not found")

        conn.execute(
            "UPDATE phone_pairings SET status = 'expired' WHERE user_id = ? AND status = 'pending'",
            (uid,),
        )
        alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        code = "".join(secrets.choice(alphabet) for _ in range(6))
        expires_at = (datetime.now(timezone.utc) + timedelta(minutes=5)).isoformat()
        conn.execute(
            """
            INSERT INTO phone_pairings (user_id, device_id, pairing_code, status, expires_at)
            VALUES (?, ?, ?, 'pending', ?)
            """,
            (uid, device_id, code, expires_at),
        )
        conn.commit()
        return {
            "pairing_code": code,
            "qr_payload": f"novelist://pair?code={code}",
            "device_id": device_id,
            "expires_at": expires_at,
        }
    finally:
        conn.close()


@router.post("/pairing/approve")
async def approve_pairing(
    req: PairingApproveRequest,
    current_user: dict = Depends(require_protected_user),
):
    uid = current_user["sub"]
    raw_code = req.pairing_code.strip().upper()
    if "CODE=" in raw_code:
        raw_code = raw_code.split("CODE=", 1)[1].split("&", 1)[0].strip()
    elif raw_code.startswith("NOVELIST-PAIR:"):
        raw_code = raw_code.split("NOVELIST-PAIR:", 1)[1].strip()

    conn = get_db()
    try:
        row = conn.execute(
            """
            SELECT * FROM phone_pairings
            WHERE pairing_code = ? AND user_id = ?
            ORDER BY pairing_id DESC LIMIT 1
            """,
            (raw_code, uid),
        ).fetchone()
        if not row:
            other_row = conn.execute(
                "SELECT pairing_id FROM phone_pairings WHERE pairing_code = ? ORDER BY pairing_id DESC LIMIT 1",
                (raw_code,),
            ).fetchone()
            if other_row:
                raise HTTPException(
                    status_code=403,
                    detail="Pairing code belongs to a different Novelist account. Sign into the same account on both Website and Mobile.",
                )
            raise HTTPException(
                status_code=404,
                detail="Pairing code not recognised. Check the 6-character code on the website.",
            )
        if row["status"] != "pending":
            raise HTTPException(
                status_code=400,
                detail=f"Pairing code is already {row['status']}. Generate a new code on the website.",
            )
        try:
            exp_dt = datetime.fromisoformat(row["expires_at"])
            if exp_dt.tzinfo is None:
                exp_dt = exp_dt.replace(tzinfo=timezone.utc)
            if datetime.now(timezone.utc) > exp_dt:
                conn.execute("UPDATE phone_pairings SET status = 'expired' WHERE pairing_id = ?", (row["pairing_id"],))
                conn.commit()
                raise HTTPException(status_code=400, detail="Pairing code has expired. Generate a new code on the website.")
        except HTTPException:
            raise
        except Exception:
            pass

        now_iso = datetime.now(timezone.utc).isoformat()
        # Revoke prior active pairings for this user
        conn.execute(
            "UPDATE phone_pairings SET status = 'revoked' WHERE user_id = ? AND status = 'paired'",
            (uid,),
        )
        conn.execute(
            """
            UPDATE phone_pairings
            SET status = 'paired', phone_name = ?, phone_platform = ?,
                remote_recording_enabled = ?, mic_permission_status = ?,
                last_connected_at = ?
            WHERE pairing_id = ?
            """,
            (
                req.phone_name.strip(),
                req.phone_platform.strip(),
                1 if req.remote_recording_enabled else 0,
                req.mic_permission_status,
                now_iso,
                row["pairing_id"],
            ),
        )
        _MOBILE_HEARTBEATS[uid] = datetime.now(timezone.utc)
        conn.commit()
        payload = _pairing_status_payload(conn, uid)
    finally:
        conn.close()

    await ws_manager.send_to_clients(uid, "web", {"type": "pairing_updated", "data": payload})
    return payload


@router.get("/pairing/status")
async def get_pairing_status(current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        return _pairing_status_payload(conn, uid)
    finally:
        conn.close()


@router.post("/pairing/preferences")
async def update_pairing_preferences(
    req: PairingPreferencesRequest,
    current_user: dict = Depends(require_protected_user),
):
    uid = current_user["sub"]
    conn = get_db()
    try:
        pairing = _get_active_pairing(conn, uid)
        if not pairing:
            return {"paired": False, "updated": False}
        now_iso = datetime.now(timezone.utc).isoformat()
        if req.remote_recording_enabled is not None:
            conn.execute(
                "UPDATE phone_pairings SET remote_recording_enabled = ?, last_connected_at = ? WHERE pairing_id = ?",
                (1 if req.remote_recording_enabled else 0, now_iso, pairing["pairing_id"]),
            )
        if req.mic_permission_status is not None:
            conn.execute(
                "UPDATE phone_pairings SET mic_permission_status = ?, last_connected_at = ? WHERE pairing_id = ?",
                (req.mic_permission_status, now_iso, pairing["pairing_id"]),
            )
        if req.phone_name is not None:
            conn.execute(
                "UPDATE phone_pairings SET phone_name = ?, last_connected_at = ? WHERE pairing_id = ?",
                (req.phone_name.strip(), now_iso, pairing["pairing_id"]),
            )
        _MOBILE_HEARTBEATS[uid] = datetime.now(timezone.utc)
        conn.commit()
        payload = _pairing_status_payload(conn, uid)
    finally:
        conn.close()

    await ws_manager.send_to_clients(uid, "web", {"type": "pairing_updated", "data": payload})
    return payload


@router.post("/pairing/revoke")
async def revoke_pairing(current_user: dict = Depends(require_protected_user)):
    uid = current_user["sub"]
    conn = get_db()
    try:
        conn.execute(
            "UPDATE phone_pairings SET status = 'revoked' WHERE user_id = ? AND status IN ('paired', 'pending')",
            (uid,),
        )
        conn.commit()
        payload = _pairing_status_payload(conn, uid)
    finally:
        conn.close()

    await ws_manager.send_to_clients(uid, "web", {"type": "pairing_updated", "data": payload})
    await ws_manager.send_to_clients(uid, "mobile", {"type": "pairing_revoked"})
    return payload


@router.post("/devices/{device_id}/command")
async def queue_device_command(
    device_id: int,
    req: DeviceCommandRequest,
    current_user: dict = Depends(require_protected_user),
):
    """Route and persist real-time remote commands from the Web 3D Safety Band to the Mobile App."""
    uid = current_user["sub"]
    command_id = (req.command_id or uuid.uuid4().hex).strip()
    now_iso = datetime.now(timezone.utc).isoformat()
    conn = get_db()
    ws_to_mobile: Optional[dict] = None
    ws_to_web: Optional[dict] = None
    try:
        device = _fetch_device_with_status(conn, device_id, uid)
        if not device:
            raise HTTPException(status_code=404, detail="IoT device not found")

        if req.command == "START_PHONE_RECORDING":
            # Idempotency check on command_id
            existing_cmd = conn.execute(
                "SELECT * FROM remote_recording_sessions WHERE command_id = ? AND user_id = ?",
                (command_id, uid),
            ).fetchone()
            if existing_cmd:
                return {
                    "queued": True,
                    "idempotent": True,
                    "device_id": device_id,
                    "command": req.command,
                    "command_id": command_id,
                    "session": _format_remote_session(existing_cmd),
                }

            pairing = _get_active_pairing(conn, uid)
            if not pairing:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="No smartphone paired. Pair your Novelist mobile app first.",
                )
            if not ws_manager.is_mobile_connected(uid):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Paired phone is offline or Novelist mobile app is closed.",
                )
            if not pairing["remote_recording_enabled"]:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Remote recording is disabled on the paired phone. Enable it in Mobile -> Band.",
                )
            if pairing["mic_permission_status"] in ("denied", "permanently_denied"):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Microphone permission is denied on the paired phone.",
                )

            active_sess = _get_active_remote_session(conn, uid)
            if active_sess:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A phone recording session is already active.",
                )

            session_id = uuid.uuid4().hex
            conn.execute(
                """
                INSERT INTO remote_recording_sessions (
                    session_id, user_id, device_id, command_id, source, status, started_at, updated_at
                )
                VALUES (?, ?, ?, ?, 'website_3d_band', 'requested', ?, ?)
                """,
                (session_id, uid, device_id, command_id, now_iso, now_iso),
            )
            conn.commit()
            session = _format_remote_session(
                conn.execute("SELECT * FROM remote_recording_sessions WHERE session_id = ?", (session_id,)).fetchone()
            )
            cmd_entry = {
                "command": "START_PHONE_RECORDING",
                "command_id": command_id,
                "session_id": session_id,
                "payload": req.payload,
                "queued_at": now_iso,
            }
            _PENDING_COMMANDS.setdefault(device_id, []).append(cmd_entry)
            ws_to_mobile = {"type": "remote_command", "device_id": device_id, **cmd_entry}
            ws_to_web = {"type": "remote_session_update", "session": session}
            result = {"queued": True, "device_id": device_id, "session": session, **cmd_entry}

        elif req.command == "STOP_PHONE_RECORDING":
            active_sess = _get_active_remote_session(conn, uid)
            if not active_sess:
                raise HTTPException(status_code=404, detail="No active phone recording session to stop.")
            session_id = active_sess["session_id"]
            conn.execute(
                """
                UPDATE remote_recording_sessions
                SET status = 'stopping', stopped_at = ?, updated_at = ?
                WHERE session_id = ? AND user_id = ?
                """,
                (now_iso, now_iso, session_id, uid),
            )
            conn.commit()
            session = _format_remote_session(
                conn.execute("SELECT * FROM remote_recording_sessions WHERE session_id = ?", (session_id,)).fetchone()
            )
            cmd_entry = {
                "command": "STOP_PHONE_RECORDING",
                "command_id": command_id,
                "session_id": session_id,
                "payload": req.payload,
                "queued_at": now_iso,
            }
            _PENDING_COMMANDS.setdefault(device_id, []).append(cmd_entry)
            ws_to_mobile = {"type": "remote_command", "device_id": device_id, **cmd_entry}
            ws_to_web = {"type": "remote_session_update", "session": session}
            result = {"queued": True, "device_id": device_id, "session": session, **cmd_entry}

        else:
            cmd_entry = {
                "command": req.command,
                "command_id": command_id,
                "payload": req.payload,
                "queued_at": now_iso,
            }
            _PENDING_COMMANDS.setdefault(device_id, []).append(cmd_entry)
            ws_to_mobile = {"type": "remote_command", "device_id": device_id, **cmd_entry}
            result = {"queued": True, "device_id": device_id, **cmd_entry}
    finally:
        conn.close()

    if ws_to_mobile:
        await ws_manager.send_to_clients(uid, "mobile", ws_to_mobile)
    if ws_to_web:
        await ws_manager.send_to_clients(uid, "web", ws_to_web)
    return result


@router.get("/devices/{device_id}/commands")
async def poll_device_commands(
    device_id: int,
    current_user: dict = Depends(require_protected_user),
):
    """Pop and return pending remote commands for the Mobile App (fallback when WS is reconnecting)."""
    uid = current_user["sub"]
    conn = get_db()
    try:
        device = _fetch_device_with_status(conn, device_id, uid)
        if not device:
            raise HTTPException(status_code=404, detail="IoT device not found")
        _MOBILE_HEARTBEATS[uid] = datetime.now(timezone.utc)
        cmds = _PENDING_COMMANDS.pop(device_id, [])
        return {"device_id": device_id, "commands": cmds}
    finally:
        conn.close()


@router.post("/remote-recording/{session_id}/ack")
async def ack_remote_recording(
    session_id: str,
    req: RemoteRecordingAckRequest,
    current_user: dict = Depends(require_protected_user),
):
    """Mobile acknowledgement & status updates for a website-controlled phone recording session."""
    uid = current_user["sub"]
    now_iso = datetime.now(timezone.utc).isoformat()
    conn = get_db()
    try:
        row = conn.execute(
            "SELECT * FROM remote_recording_sessions WHERE session_id = ? AND user_id = ?",
            (session_id, uid),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Remote recording session not found")

        device_id = row["device_id"]
        _MOBILE_HEARTBEATS[uid] = datetime.now(timezone.utc)
        ai_json = json.dumps(req.ai_analysis) if req.ai_analysis is not None else row["ai_analysis_json"]

        conn.execute(
            """
            UPDATE remote_recording_sessions
            SET status = ?,
                duration_seconds = COALESCE(?, duration_seconds),
                error_message = COALESCE(?, error_message),
                recording_id = COALESCE(?, recording_id),
                transcript = COALESCE(?, transcript),
                ai_analysis_json = ?,
                started_at = CASE WHEN ? = 'recording' THEN ? ELSE started_at END,
                stopped_at = CASE WHEN ? IN ('completed', 'failed', 'rejected') THEN ? ELSE stopped_at END,
                updated_at = ?
            WHERE session_id = ? AND user_id = ?
            """,
            (
                req.status,
                req.duration_seconds,
                req.error_message,
                req.recording_id,
                req.transcript,
                ai_json,
                req.status,
                now_iso,
                req.status,
                now_iso,
                now_iso,
                session_id,
                uid,
            ),
        )

        # Keep device status and IoT log synchronized with phone reality
        if req.status == "recording":
            conn.execute(
                "UPDATE iot_device_status SET recording_state = 'recording', last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (device_id,),
            )
            conn.execute(
                """
                INSERT INTO iot_events (device_id, user_id, event_type, source_mode, status, delivery_status, summary, payload_json)
                VALUES (?, ?, 'recording_started', 'real', 'active', 'not_applicable', 'Phone microphone recording started via Website 3D Band.', ?)
                """,
                (device_id, uid, json.dumps({"origin": "website_remote_controller", "session_id": session_id})),
            )
        elif req.status == "completed":
            conn.execute(
                "UPDATE iot_device_status SET recording_state = 'saved', last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (device_id,),
            )
            conn.execute(
                """
                INSERT INTO iot_events (device_id, user_id, event_type, source_mode, status, delivery_status, summary, payload_json, recording_id)
                VALUES (?, ?, 'recording_stopped', 'real', 'saved', 'not_applicable', 'Phone audio uploaded and transcribed via Website 3D Band.', ?, ?)
                """,
                (
                    device_id,
                    uid,
                    json.dumps({"origin": "website_remote_controller", "session_id": session_id, "duration_seconds": req.duration_seconds}),
                    req.recording_id,
                ),
            )
        elif req.status in ("failed", "rejected"):
            conn.execute(
                "UPDATE iot_device_status SET recording_state = 'failed', last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                (device_id,),
            )
            conn.execute(
                """
                INSERT INTO iot_events (device_id, user_id, event_type, source_mode, status, delivery_status, summary, payload_json)
                VALUES (?, ?, 'recording_failed', 'real', 'failed', 'not_applicable', ?, ?)
                """,
                (
                    device_id,
                    uid,
                    req.error_message or f"Remote phone recording {req.status}.",
                    json.dumps({"origin": "website_remote_controller", "session_id": session_id, "reason": req.status}),
                ),
            )

        conn.commit()
        session = _format_remote_session(
            conn.execute("SELECT * FROM remote_recording_sessions WHERE session_id = ?", (session_id,)).fetchone()
        )
        device = _fetch_device_with_status(conn, device_id, uid)
    finally:
        conn.close()

    await ws_manager.send_to_clients(
        uid,
        "web",
        {"type": "remote_session_update", "session": session, "device": device},
    )
    return {"ok": True, "session": session, "device": device}


@router.get("/remote-recording/{session_id}")
async def get_remote_recording_session(
    session_id: str,
    current_user: dict = Depends(require_protected_user),
):
    uid = current_user["sub"]
    conn = get_db()
    try:
        row = conn.execute(
            "SELECT * FROM remote_recording_sessions WHERE session_id = ? AND user_id = ?",
            (session_id, uid),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Remote recording session not found")
        return _format_remote_session(row)
    finally:
        conn.close()


@router.websocket("/ws")
async def iot_websocket(websocket: WebSocket, client_type: str = "web"):
    """
    Authenticated WebSocket channel for real-time Website <-> Mobile synchronization.
    Tokens are sent in the first JSON frame ({type: 'auth', token: '...'}), never in the URL.
    """
    if client_type not in ("web", "mobile"):
        await websocket.close(code=1008)
        return

    await websocket.accept()
    uid: Optional[int] = None
    try:
        raw_auth = await asyncio.wait_for(websocket.receive_text(), timeout=8.0)
        auth_msg = json.loads(raw_auth)
        if auth_msg.get("type") != "auth" or not auth_msg.get("token"):
            await websocket.send_json({"type": "auth_error", "detail": "Missing auth frame"})
            await websocket.close(code=1008)
            return

        payload = decode_access_token(str(auth_msg["token"]))
        if not payload or not payload.get("protected"):
            await websocket.send_json({"type": "auth_error", "detail": "Protected session token required"})
            await websocket.close(code=1008)
            return

        uid = int(payload["sub"])
        await ws_manager.connect(uid, client_type, websocket)

        conn = get_db()
        try:
            if client_type == "mobile":
                now_iso = datetime.now(timezone.utc).isoformat()
                conn.execute(
                    "UPDATE phone_pairings SET last_connected_at = ? WHERE user_id = ? AND status = 'paired'",
                    (now_iso, uid),
                )
                conn.commit()
            status_payload = _pairing_status_payload(conn, uid)
        finally:
            conn.close()

        await websocket.send_json({"type": "auth_ok", "client_type": client_type, "pairing": status_payload})
        print(f"[IoT WS] Authenticated {client_type} client for user_id={uid}", flush=True)
        if client_type == "mobile":
            await ws_manager.send_to_clients(uid, "web", {"type": "pairing_updated", "data": status_payload})

        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except Exception:
                continue
            mtype = msg.get("type")
            if mtype == "ping":
                if client_type == "mobile":
                    _MOBILE_HEARTBEATS[uid] = datetime.now(timezone.utc)
                await websocket.send_json({"type": "pong", "ts": datetime.now(timezone.utc).isoformat()})
            elif mtype == "device_event" and client_type == "web":
                await ws_manager.send_to_clients(uid, "mobile", msg)
            elif mtype == "mobile_status" and client_type == "mobile":
                await ws_manager.send_to_clients(uid, "web", msg)
    except (WebSocketDisconnect, asyncio.TimeoutError):
        pass
    except Exception:
        pass
    finally:
        if uid is not None:
            went_offline = ws_manager.disconnect(uid, client_type, websocket)
            if went_offline:
                interrupted_session = None
                conn = get_db()
                try:
                    active = _get_active_remote_session(conn, uid)
                    if active and active["status"] in ("requested", "recording"):
                        now_iso = datetime.now(timezone.utc).isoformat()
                        conn.execute(
                            """
                            UPDATE remote_recording_sessions
                            SET status = 'failed',
                                error_message = 'Phone disconnected or app was closed while recording.',
                                stopped_at = ?,
                                updated_at = ?
                            WHERE session_id = ? AND user_id = ?
                            """,
                            (now_iso, now_iso, active["session_id"], uid),
                        )
                        conn.execute(
                            "UPDATE iot_device_status SET recording_state = 'failed', last_sync_at = CURRENT_TIMESTAMP WHERE device_id = ?",
                            (active["device_id"],),
                        )
                        conn.commit()
                        interrupted_session = _format_remote_session(
                            conn.execute(
                                "SELECT * FROM remote_recording_sessions WHERE session_id = ?",
                                (active["session_id"],),
                            ).fetchone()
                        )
                    status_payload = _pairing_status_payload(conn, uid)
                finally:
                    conn.close()
                await ws_manager.send_to_clients(uid, "web", {"type": "pairing_updated", "data": status_payload})
                if interrupted_session:
                    await ws_manager.send_to_clients(
                        uid,
                        "web",
                        {"type": "remote_session_update", "session": interrupted_session},
                    )
