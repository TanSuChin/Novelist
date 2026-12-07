import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  BatteryLow,
  BatteryMedium,
  Bluetooth,
  BluetoothOff,
  CheckCircle2,
  Cpu,
  Eye,
  Layers,
  Link2Off,
  Loader2,
  Mic,
  Play,
  QrCode,
  Radio,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  Smartphone,
  Square,
  UploadCloud,
  Vibrate,
  XCircle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { API_BASE, apiFetch, getIoTWebSocketUrl, getToken } from '../../api';
import { LocalAiReportCard } from '../LocalAiReportCard';
import { SafetyBand3D } from './SafetyBand3D';
import {
  HARDWARE_COMPONENTS,
  type BandMode,
  type CameraPreset,
  type ConnectionStatus,
  type FallState,
  type HardwareComponentId,
  type IoTDevice,
  type IoTEvent,
  type PhonePairingStatus,
  type RecordingState,
  type RemoteRecordingSession,
  type SosDeliveryState,
  type TelemetryReading,
} from './types';

interface SafetyBandViewProps {
  contacts: any[];
  onDataChanged: () => void;
  onStatusMessage: (msg: { text: string; tone: 'info' | 'error' }) => void;
}

const DEFAULT_TELEMETRY: TelemetryReading = {
  accelX: 0.04,
  accelY: 0.98,
  accelZ: 0.11,
  accelMagG: 0.99,
  gyroX: 1.2,
  gyroY: -0.8,
  gyroZ: 0.5,
  pitchDeg: 6,
  rollDeg: 2,
};

const SOS_HOLD_MS = 3000;

export const SafetyBandView: React.FC<SafetyBandViewProps> = ({
  contacts,
  onDataChanged,
  onStatusMessage,
}) => {
  // Backend synced device & events
  const [device, setDevice] = useState<IoTDevice | null>(null);
  const [events, setEvents] = useState<IoTEvent[]>([]);
  const [loadingDevice, setLoadingDevice] = useState(true);

  // 3D Viewer controls
  const [exploded, setExploded] = useState(false);
  const [showHotspots, setShowHotspots] = useState(true);
  const [showWrist, setShowWrist] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('default');
  const [selectedComponent, setSelectedComponent] = useState<HardwareComponentId | null>(null);

  // Live hardware simulation state
  const [mode, setMode] = useState<BandMode>('simulation');
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connected');
  const [bleRssi, setBleRssi] = useState(-56);
  const [batteryPercent, setBatteryPercent] = useState(88);
  const [isCharging, setIsCharging] = useState(false);
  const [monitoringEnabled, setMonitoringEnabled] = useState(true);
  const [fallDetectionEnabled, setFallDetectionEnabled] = useState(true);
  const [fallCountdownConfig, setFallCountdownConfig] = useState(20);
  const [realAlertsConsented, setRealAlertsConsented] = useState(false);

  // Recording state
  const [recordingState, setRecordingState] = useState<RecordingState>('idle');
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordBtnPressed, setRecordBtnPressed] = useState(false);
  const [bandTranscript, setBandTranscript] = useState('');
  const [bandAiAnalysis, setBandAiAnalysis] = useState<any>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<any>(null);
  const bandTranscriptRef = useRef('');

  // Remote Smartphone Pairing & Real-Time WebSocket Controller
  const [pairingStatus, setPairingStatus] = useState<PhonePairingStatus | null>(null);
  const [pairingCodeInfo, setPairingCodeInfo] = useState<{
    pairing_code: string;
    qr_payload: string;
    expires_at: string;
  } | null>(null);
  const [remoteSession, setRemoteSession] = useState<RemoteRecordingSession | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [creatingPairCode, setCreatingPairCode] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState<{
    backendReachable: 'unknown' | 'connected' | 'failed';
    protectedAuth: 'unknown' | 'valid' | 'invalid';
    wsAuth: 'unknown' | 'authenticated' | 'failed';
    lastError: string;
  }>({
    backendReachable: 'unknown',
    protectedAuth: 'unknown',
    wsAuth: 'unknown',
    lastError: '',
  });
  const remoteAckTimerRef = useRef<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  // SOS state
  const [sosBtnPressed, setSosBtnPressed] = useState(false);
  const [sosHoldProgress, setSosHoldProgress] = useState(0);
  const [sosState, setSosState] = useState<SosDeliveryState>('inactive');
  const [sosCountdown, setSosCountdown] = useState<number | null>(null);
  const [activeSosEventId, setActiveSosEventId] = useState<number | null>(null);
  const [lastAlertResult, setLastAlertResult] = useState<{
    alert_message: string;
    delivery_status: string;
    notice: string;
    deliveries: Array<{ contact_id: number; contact_name: string; relationship: string; phone_number: string; status: string }>;
  } | null>(null);

  // Fall detection state
  const [fallState, setFallState] = useState<FallState>('monitoring');
  const [fallCountdown, setFallCountdown] = useState<number | null>(null);
  const [activeFallEventId, setActiveFallEventId] = useState<number | null>(null);
  const [fallTiltPhase, setFallTiltPhase] = useState<'normal' | 'impact' | 'fallen'>('normal');
  const [telemetry, setTelemetry] = useState<TelemetryReading>(DEFAULT_TELEMETRY);

  // Haptics & scenario runner
  const [vibrating, setVibrating] = useState(false);
  const [activeScenario, setActiveScenario] = useState<string | null>(null);
  const [scenarioHint, setScenarioHint] = useState<string>('');

  const sosHoldIntervalRef = useRef<number | null>(null);
  const sosHoldStartRef = useRef<number>(0);
  const scenarioTimersRef = useRef<number[]>([]);
  const deviceRef = useRef<IoTDevice | null>(null);
  deviceRef.current = device;

  const eligibleContacts = contacts.filter((c) => c.exclude_abuser_linked === 0);
  const excludedContactsCount = contacts.length - eligibleContacts.length;
  const controlsDisabled = connectionStatus !== 'connected' || !monitoringEnabled;

  const pulseVibration = useCallback((durationMs = 900) => {
    setVibrating(true);
    window.setTimeout(() => setVibrating(false), durationMs);
  }, []);

  const clearScenarioTimers = useCallback(() => {
    scenarioTimersRef.current.forEach((id) => window.clearTimeout(id));
    scenarioTimersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    scenarioTimersRef.current.push(id);
    return id;
  }, []);

  const applyRemoteSession = useCallback(
    (sess: RemoteRecordingSession | null | undefined) => {
      if (!sess) return;
      setRemoteSession(sess);
      if (sess.status === 'recording') {
        if (remoteAckTimerRef.current) {
          window.clearTimeout(remoteAckTimerRef.current);
          remoteAckTimerRef.current = null;
        }
        setRecordingState('recording');
        if (sess.started_at) {
          const startedMs = new Date(sess.started_at).getTime();
          if (!Number.isNaN(startedMs)) {
            setRecordingSeconds(Math.max(0, Math.floor((Date.now() - startedMs) / 1000)));
          }
        }
      } else if (sess.status === 'stopping' || sess.status === 'uploading' || sess.status === 'transcribing') {
        setRecordingState('idle');
      } else if (sess.status === 'completed') {
        if (remoteAckTimerRef.current) {
          window.clearTimeout(remoteAckTimerRef.current);
          remoteAckTimerRef.current = null;
        }
        setRecordingState('saved');
        if (sess.transcript) setBandTranscript(sess.transcript);
        if (sess.ai_analysis) setBandAiAnalysis(sess.ai_analysis);
        onDataChanged();
      } else if (sess.status === 'failed' || sess.status === 'rejected') {
        if (remoteAckTimerRef.current) {
          window.clearTimeout(remoteAckTimerRef.current);
          remoteAckTimerRef.current = null;
        }
        setRecordingState('failed');
        if (sess.error_message) {
          onStatusMessage({ text: sess.error_message, tone: 'error' });
        }
      }
    },
    [onDataChanged, onStatusMessage]
  );

  const loadIoTData = useCallback(async () => {
    try {
      const [devices, pairing] = await Promise.all([
        apiFetch<IoTDevice[]>('/api/iot/devices'),
        apiFetch<PhonePairingStatus>('/api/iot/pairing/status').catch(() => null),
      ]);
      if (pairing) {
        setPairingStatus(pairing);
        setDiagnostics((d) => ({ ...d, backendReachable: 'connected', protectedAuth: 'valid' }));
        if (pairing.pending_code && pairing.pending_expires_at) {
          setPairingCodeInfo({
            pairing_code: pairing.pending_code,
            qr_payload: `novelist://pair?code=${pairing.pending_code}`,
            expires_at: pairing.pending_expires_at,
          });
        }
        if (pairing.active_session) {
          applyRemoteSession(pairing.active_session);
        } else if (pairing.latest_session && pairing.latest_session.status === 'completed') {
          setRemoteSession(pairing.latest_session);
        }
      }
      if (devices.length > 0) {
        const d = devices[0];
        setDevice(d);
        setMode(d.mode);
        setConnectionStatus(d.connection_status);
        setBleRssi(d.ble_rssi);
        setBatteryPercent(d.battery_percent);
        setIsCharging(d.is_charging);
        setMonitoringEnabled(d.monitoring_enabled);
        setFallDetectionEnabled(d.fall_detection_enabled);
        setFallCountdownConfig(d.fall_countdown_seconds);
        setRealAlertsConsented(d.real_alerts_consented);
        const evs = await apiFetch<IoTEvent[]>(`/api/iot/events?device_id=${d.device_id}&limit=30`);
        setEvents(evs);
      }
    } catch (err: any) {
      const msg = err.message || 'Could not load Safety Band status.';
      const isAuth = /401|403|Protected|session|Authentication/i.test(msg);
      setDiagnostics((d) => ({
        ...d,
        backendReachable: isAuth ? 'connected' : 'failed',
        protectedAuth: isAuth ? 'invalid' : d.protectedAuth,
        lastError: msg,
      }));
      onStatusMessage({ text: msg, tone: 'error' });
    } finally {
      setLoadingDevice(false);
    }
  }, [applyRemoteSession, onStatusMessage]);

  useEffect(() => {
    loadIoTData();

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;

    const connectWs = () => {
      if (cancelled) return;
      const token = getToken();
      if (!token) return;
      try {
        const ws = new WebSocket(getIoTWebSocketUrl('web'));
        wsRef.current = ws;
        ws.onopen = () => {
          attempt = 0;
          ws.send(JSON.stringify({ type: 'auth', token }));
        };
        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'auth_ok') {
              setWsConnected(true);
              setDiagnostics((d) => ({ ...d, wsAuth: 'authenticated', backendReachable: 'connected', protectedAuth: 'valid', lastError: '' }));
              if (msg.pairing) {
                setPairingStatus(msg.pairing);
                if (msg.pairing.active_session) applyRemoteSession(msg.pairing.active_session);
              }
              if (pingTimer) window.clearInterval(pingTimer);
              pingTimer = window.setInterval(() => {
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ type: 'ping' }));
                }
              }, 12000);
            } else if (msg.type === 'auth_error') {
              setDiagnostics((d) => ({
                ...d,
                wsAuth: 'failed',
                protectedAuth: 'invalid',
                lastError: msg.detail || 'WebSocket authentication failed.',
              }));
            } else if (msg.type === 'pairing_updated' && msg.data) {
              setPairingStatus(msg.data);
              if (msg.data.paired) setPairingCodeInfo(null);
            } else if (msg.type === 'remote_session_update' && msg.session) {
              applyRemoteSession(msg.session);
              if (msg.device) setDevice(msg.device);
              if (msg.device?.device_id) {
                apiFetch<IoTEvent[]>(`/api/iot/events?device_id=${msg.device.device_id}&limit=30`)
                  .then(setEvents)
                  .catch(() => {});
              }
            }
          } catch {
            // ignore malformed WS frames
          }
        };
        ws.onerror = () => {
          setDiagnostics((d) => ({
            ...d,
            wsAuth: d.wsAuth === 'authenticated' ? d.wsAuth : 'failed',
            lastError: `WebSocket handshake failed (${getIoTWebSocketUrl('web')}).`,
          }));
        };
        ws.onclose = () => {
          setWsConnected(false);
          if (pingTimer) {
            window.clearInterval(pingTimer);
            pingTimer = null;
          }
          if (!cancelled) {
            const delay = Math.min(15000, 2000 * Math.pow(2, attempt));
            attempt += 1;
            reconnectTimer = window.setTimeout(connectWs, delay);
          }
        };
      } catch {
        if (!cancelled) {
          reconnectTimer = window.setTimeout(connectWs, 5000);
        }
      }
    };

    connectWs();

    return () => {
      cancelled = true;
      clearScenarioTimers();
      if (sosHoldIntervalRef.current) window.clearInterval(sosHoldIntervalRef.current);
      if (remoteAckTimerRef.current) window.clearTimeout(remoteAckTimerRef.current);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      if (wsRef.current) {
        try { wsRef.current.close(); } catch {}
        wsRef.current = null;
      }
    };
  }, [loadIoTData, clearScenarioTimers, applyRemoteSession]);

  // Subtle ambient IMU sensor jitter while connected & normal
  useEffect(() => {
    if (connectionStatus !== 'connected' || fallTiltPhase !== 'normal') return;
    const id = window.setInterval(() => {
      const ax = Number((0.03 + (Math.random() - 0.5) * 0.08).toFixed(2));
      const ay = Number((0.98 + (Math.random() - 0.5) * 0.05).toFixed(2));
      const az = Number((0.08 + (Math.random() - 0.5) * 0.08).toFixed(2));
      const mag = Number(Math.sqrt(ax * ax + ay * ay + az * az).toFixed(2));
      setTelemetry({
        accelX: ax,
        accelY: ay,
        accelZ: az,
        accelMagG: mag,
        gyroX: Number(((Math.random() - 0.5) * 6).toFixed(1)),
        gyroY: Number(((Math.random() - 0.5) * 5).toFixed(1)),
        gyroZ: Number(((Math.random() - 0.5) * 4).toFixed(1)),
        pitchDeg: Math.round(5 + (Math.random() - 0.5) * 4),
        rollDeg: Math.round(2 + (Math.random() - 0.5) * 4),
      });
    }, 1200);
    return () => window.clearInterval(id);
  }, [connectionStatus, fallTiltPhase]);

  // Recording elapsed timer
  useEffect(() => {
    if (recordingState !== 'recording') return;
    const id = window.setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [recordingState]);

  // Live sync with Mobile App pairing & recording status while in Real Device Mode (WS fallback)
  useEffect(() => {
    if (mode !== 'real' || !device?.device_id) return;
    const id = window.setInterval(async () => {
      try {
        const [d, evs, pairing] = await Promise.all([
          apiFetch<IoTDevice>(`/api/iot/devices/${device.device_id}`),
          apiFetch<IoTEvent[]>(`/api/iot/events?device_id=${device.device_id}&limit=30`),
          apiFetch<PhonePairingStatus>('/api/iot/pairing/status').catch(() => null),
        ]);
        setDevice(d);
        setEvents(evs);
        if (pairing) {
          setPairingStatus(pairing);
          if (pairing.active_session) {
            applyRemoteSession(pairing.active_session);
          } else if (pairing.latest_session && remoteSession?.session_id === pairing.latest_session.session_id) {
            applyRemoteSession(pairing.latest_session);
          }
        }
      } catch {
        // ignore transient poll error
      }
    }, 3000);
    return () => window.clearInterval(id);
  }, [mode, device?.device_id, applyRemoteSession, remoteSession?.session_id]);

  const handleGeneratePairingCode = async () => {
    setCreatingPairCode(true);
    try {
      const res = await apiFetch<{ pairing_code: string; qr_payload: string; expires_at: string }>(
        '/api/iot/pairing/create',
        {
          method: 'POST',
          body: JSON.stringify({ device_id: deviceRef.current?.device_id ?? null }),
        }
      );
      setPairingCodeInfo(res);
      await loadIoTData();
      onStatusMessage({
        text: `Pairing code ${res.pairing_code} ready. Scan QR or enter code in Novelist Mobile -> Band.`,
        tone: 'info',
      });
    } catch (err: any) {
      onStatusMessage({ text: err.message || 'Could not generate pairing code.', tone: 'error' });
    } finally {
      setCreatingPairCode(false);
    }
  };

  const handleRevokePairing = async () => {
    try {
      const updated = await apiFetch<PhonePairingStatus>('/api/iot/pairing/revoke', { method: 'POST' });
      setPairingStatus(updated);
      setPairingCodeInfo(null);
      setRemoteSession(null);
      setRecordingState('idle');
      onStatusMessage({ text: 'Mobile phone unpaired from Website 3D Safety Band.', tone: 'info' });
    } catch (err: any) {
      onStatusMessage({ text: err.message || 'Could not revoke pairing.', tone: 'error' });
    }
  };

  const postIoTEvent = useCallback(
    async (
      event_type: string,
      summary: string,
      payload: Record<string, any> = {},
      recording_id?: number
    ): Promise<any | null> => {
      const currentDevice = deviceRef.current;
      if (!currentDevice) return null;
      try {
        const res = await apiFetch<any>('/api/iot/events', {
          method: 'POST',
          body: JSON.stringify({
            device_id: currentDevice.device_id,
            event_type,
            source_mode: mode,
            summary,
            payload,
            recording_id,
          }),
        });
        if (res.device) setDevice(res.device);
        const evs = await apiFetch<IoTEvent[]>(`/api/iot/events?device_id=${currentDevice.device_id}&limit=30`);
        setEvents(evs);
        return res;
      } catch (err: any) {
        onStatusMessage({ text: err.message || 'Failed to record Safety Band event.', tone: 'error' });
        return null;
      }
    },
    [mode, onStatusMessage]
  );

  // --- A. RECORD BUTTON SIMULATION ---
  const handleRecordButtonClick = useCallback(async () => {
    if (connectionStatus !== 'connected') {
      onStatusMessage({ text: 'Safety Band is disconnected. Reconnect Bluetooth before using hardware controls.', tone: 'error' });
      return;
    }
    if (!monitoringEnabled) {
      onStatusMessage({ text: 'Monitoring is currently disabled in Device Settings.', tone: 'error' });
      return;
    }

    setRecordBtnPressed(true);
    pulseVibration(320);
    window.setTimeout(() => setRecordBtnPressed(false), 260);

    // In Real Device Mode, website NEVER uses browser microphone/MediaRecorder.
    // It sends START_PHONE_RECORDING / STOP_PHONE_RECORDING to the paired mobile phone
    // and waits for real phone acknowledgement before showing recording as active.
    if (mode === 'real' && deviceRef.current) {
      if (!pairingStatus?.paired) {
        onStatusMessage({
          text: 'No phone paired. Generate a pairing QR/code in the Phone Connection Panel first.',
          tone: 'error',
        });
        return;
      }
      if (!pairingStatus?.phone_connected) {
        onStatusMessage({
          text: 'Paired phone is offline or Novelist mobile app is closed. Open the app on your phone.',
          tone: 'error',
        });
        return;
      }

      const isCurrentlyRecording =
        remoteSession?.status === 'recording' || recordingState === 'recording';
      const isStoppingOrUploading =
        remoteSession?.status === 'requested' ||
        remoteSession?.status === 'stopping' ||
        remoteSession?.status === 'uploading' ||
        remoteSession?.status === 'transcribing';

      if (isStoppingOrUploading) {
        onStatusMessage({
          text: `Phone recording is currently ${remoteSession?.status}. Please wait…`,
          tone: 'info',
        });
        return;
      }

      const cmd = isCurrentlyRecording ? 'STOP_PHONE_RECORDING' : 'START_PHONE_RECORDING';
      const commandId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      try {
        if (cmd === 'START_PHONE_RECORDING') {
          setBandTranscript('');
          setBandAiAnalysis(null);
          setRecordingSeconds(0);
        }
        const res = await apiFetch<{ session?: RemoteRecordingSession }>(
          `/api/iot/devices/${deviceRef.current.device_id}/command`,
          {
            method: 'POST',
            body: JSON.stringify({ command: cmd, command_id: commandId }),
          }
        );
        if (res.session) {
          setRemoteSession(res.session);
        }
        if (cmd === 'START_PHONE_RECORDING') {
          if (remoteAckTimerRef.current) window.clearTimeout(remoteAckTimerRef.current);
          remoteAckTimerRef.current = window.setTimeout(() => {
            setRemoteSession((cur) => {
              if (cur && cur.status === 'requested') {
                onStatusMessage({
                  text: 'Timed out waiting for phone to acknowledge microphone start. Check that Novelist is open on your phone.',
                  tone: 'error',
                });
                return { ...cur, status: 'failed', error_message: 'Phone did not acknowledge START_PHONE_RECORDING.' };
              }
              return cur;
            });
          }, 12000);
          onStatusMessage({
            text: 'Sent START_PHONE_RECORDING — waiting for paired phone microphone confirmation…',
            tone: 'info',
          });
        } else {
          onStatusMessage({
            text: 'Sent STOP_PHONE_RECORDING — stopping phone mic & uploading audio for faster-whisper transcription.',
            tone: 'info',
          });
        }
      } catch (err: any) {
        onStatusMessage({
          text: err.message || 'Could not send recording command to paired phone.',
          tone: 'error',
        });
      }
      return;
    }

    if (recordingState !== 'recording') {
      setRecordingSeconds(0);
      setBandTranscript('');
      bandTranscriptRef.current = '';
      setBandAiAnalysis(null);
      setRecordingState('recording');
      let micCaptured = false;
      if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          mediaStreamRef.current = stream;
          audioChunksRef.current = [];
          const recorder = new MediaRecorder(stream);
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
          };
          mediaRecorderRef.current = recorder;
          recorder.start();
          micCaptured = true;
        } catch {
          // Gracefully fall back to simulated recording if mic permission is denied/unavailable
        }
      }
      const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.continuous = true;
          rec.interimResults = true;
          rec.lang = 'en-MY';
          rec.onresult = (event: any) => {
            let finalText = '';
            let interimText = '';
            for (let i = 0; i < event.results.length; i++) {
              const t = event.results[i][0]?.transcript || '';
              if (event.results[i].isFinal) {
                finalText += t + ' ';
              } else {
                interimText += t + ' ';
              }
            }
            const combined = `${finalText} ${interimText}`.trim();
            if (combined) {
              bandTranscriptRef.current = combined;
              setBandTranscript(combined);
            }
          };
          rec.onerror = () => {};
          rec.start();
          speechRecRef.current = rec;
        } catch {
          // Ignore if browser blocks SpeechRecognition
        }
      }
      await postIoTEvent(
        'recording_started',
        micCaptured
          ? 'Recording started via Safety Band Record button (live browser microphone).'
          : mode === 'simulation'
          ? 'Simulated recording started via Safety Band Record button (browser simulation).'
          : 'BLE RECORD_START command sent to Novelist mobile app.'
      );
    } else {
      const durationStr = `${String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:${String(recordingSeconds % 60).padStart(2, '0')}`;
      try {
        speechRecRef.current?.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        await new Promise<void>((resolve) => {
          recorder.onstop = () => resolve();
          recorder.stop();
        });
      }
      mediaRecorderRef.current = null;
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }

      setRecordingState('idle');
      try {
        const audioBlob =
          audioChunksRef.current.length > 0 ? new Blob(audioChunksRef.current, { type: 'audio/webm' }) : null;
        audioChunksRef.current = [];
        const hasRealAudio = Boolean(audioBlob && audioBlob.size > 0);
        const finalTranscript =
          bandTranscriptRef.current.trim() ||
          `[Safety Band ${hasRealAudio ? 'Live Mic' : 'Simulated'} Session — ${durationStr}] Authorized recording triggered by tactile Record button.`;

        const formData = new FormData();
        formData.append('title', `Safety Band ${hasRealAudio ? 'Live Mic' : mode === 'simulation' ? 'Simulated' : 'BLE'} Recording (${durationStr})`);
        formData.append('duration', durationStr);
        formData.append(
          'notes',
          hasRealAudio
            ? 'Real microphone audio captured via Novelist Safety Band.'
            : 'Created via Novelist Safety Band browser simulator (no mic audio).'
        );
        formData.append('manual_transcript', finalTranscript);
        if (hasRealAudio && audioBlob) {
          formData.append('file', audioBlob, `band_${Date.now()}.webm`);
        }
        const saved = await apiFetch<{ recording_id: number; transcription?: { text?: string } }>('/api/recordings', {
          method: 'POST',
          body: formData,
        });
        const whisperOrLiveTranscript = saved?.transcription?.text?.trim() || finalTranscript;

        // Evaluate transcript with Three-Indicator Rule + Local Qwen 3.5 4B AI
        const analysis = await apiFetch<any>('/api/detection/analyze', {
          method: 'POST',
          body: JSON.stringify({
            title: `Safety Band Recording (${durationStr})`,
            transcript: whisperOrLiveTranscript,
            recording_id: saved.recording_id,
            mode: 'silent',
            use_local_ai: true,
          }),
        }).catch(() => null);
        if (analysis) setBandAiAnalysis(analysis);

        setRecordingState('saved');
        await postIoTEvent(
          'recording_stopped',
          `Recording saved (${durationStr}) — ${hasRealAudio ? 'real .webm audio' : 'simulated'} confirmed by backend (Recording #${saved.recording_id}).`,
          { duration: durationStr, simulated_audio: !hasRealAudio },
          saved.recording_id
        );
        onDataChanged();
      } catch (err: any) {
        setRecordingState('failed');
        await postIoTEvent('recording_failed', `Recording failed to save: ${err.message || 'Server error'}`);
        onStatusMessage({ text: 'Recording could not be confirmed by the backend.', tone: 'error' });
      }
    }
  }, [connectionStatus, monitoringEnabled, recordingState, recordingSeconds, mode, pairingStatus, remoteSession?.status, pulseVibration, postIoTEvent, onDataChanged, onStatusMessage]);

  // --- B. SOS EMERGENCY SIMULATION (3-second press & hold) ---
  const triggerSosCountdown = useCallback(async () => {
    if (connectionStatus !== 'connected' || !monitoringEnabled) return;
    pulseVibration(1400);
    setSosState('countdown');
    setSosCountdown(8);
    setLastAlertResult(null);

    const res = await postIoTEvent(
      'sos_triggered',
      'SOS button held for 3 seconds — emergency countdown active.',
      { hold_seconds: 3 }
    );
    if (res?.event_id) {
      setActiveSosEventId(res.event_id);
    }
    if (mode === 'real' && deviceRef.current && pairingStatus?.phone_connected) {
      apiFetch(`/api/iot/devices/${deviceRef.current.device_id}/command`, {
        method: 'POST',
        body: JSON.stringify({ command: 'SOS_HOLD_3S', payload: { source: 'website_3d_band' } }),
      }).catch(() => {});
    }
  }, [connectionStatus, monitoringEnabled, mode, pairingStatus?.phone_connected, pulseVibration, postIoTEvent]);

  const handleSosHoldStart = useCallback(() => {
    if (connectionStatus !== 'connected' || !monitoringEnabled || sosState === 'countdown') return;
    setSosBtnPressed(true);
    setSosHoldProgress(0);
    sosHoldStartRef.current = Date.now();
    if (sosHoldIntervalRef.current) window.clearInterval(sosHoldIntervalRef.current);

    sosHoldIntervalRef.current = window.setInterval(() => {
      const elapsed = Date.now() - sosHoldStartRef.current;
      const pct = Math.min(100, Math.round((elapsed / SOS_HOLD_MS) * 100));
      setSosHoldProgress(pct);
      if (elapsed >= SOS_HOLD_MS) {
        if (sosHoldIntervalRef.current) window.clearInterval(sosHoldIntervalRef.current);
        sosHoldIntervalRef.current = null;
        setSosBtnPressed(false);
        setSosHoldProgress(100);
        triggerSosCountdown();
      }
    }, 60);
  }, [connectionStatus, monitoringEnabled, sosState, triggerSosCountdown]);

  const handleSosHoldEnd = useCallback(() => {
    if (sosHoldIntervalRef.current) {
      window.clearInterval(sosHoldIntervalRef.current);
      sosHoldIntervalRef.current = null;
    }
    setSosBtnPressed(false);
    setSosHoldProgress(0);
  }, []);

  const confirmEmergencyEvent = useCallback(
    async (eventId: number, kind: 'sos' | 'fall') => {
      if (kind === 'sos') setSosState('sending');
      try {
        const res = await apiFetch<any>(`/api/iot/events/${eventId}/confirm`, {
          method: 'POST',
          body: JSON.stringify({
            selected_contact_ids: eligibleContacts.map((c) => c.contact_id),
          }),
        });
        setLastAlertResult({
          alert_message: res.alert_message,
          delivery_status: res.delivery_status,
          notice: res.notice,
          deliveries: res.deliveries || [],
        });
        if (kind === 'sos') {
          setSosState(res.delivery_status as SosDeliveryState);
          setSosCountdown(null);
          setActiveSosEventId(null);
        } else {
          setFallState(res.delivery_status === 'simulated' || res.delivery_status === 'sent' ? 'alert_triggered' : 'possible_fall');
          setFallCountdown(null);
          setActiveFallEventId(null);
        }
        if (res.device) setDevice(res.device);
        const currentDevice = deviceRef.current;
        if (currentDevice) {
          const evs = await apiFetch<IoTEvent[]>(`/api/iot/events?device_id=${currentDevice.device_id}&limit=30`);
          setEvents(evs);
        }
      } catch (err: any) {
        if (kind === 'sos') setSosState('failed');
        onStatusMessage({ text: err.message || 'Emergency escalation failed.', tone: 'error' });
      }
    },
    [eligibleContacts, onStatusMessage]
  );

  const cancelEmergencyEvent = useCallback(
    async (eventId: number | null, kind: 'sos' | 'fall') => {
      if (kind === 'sos') {
        setSosCountdown(null);
        setSosState('cancelled');
        setActiveSosEventId(null);
      } else {
        setFallCountdown(null);
        setFallState('cancelled');
        setFallTiltPhase('normal');
        setActiveFallEventId(null);
      }
      if (!eventId) return;
      try {
        const res = await apiFetch<any>(`/api/iot/events/${eventId}/cancel`, {
          method: 'POST',
          body: JSON.stringify({ reason: kind === 'fall' ? "User tapped I'm OK" : 'User cancelled SOS during countdown' }),
        });
        if (res.device) setDevice(res.device);
        const currentDevice = deviceRef.current;
        if (currentDevice) {
          const evs = await apiFetch<IoTEvent[]>(`/api/iot/events?device_id=${currentDevice.device_id}&limit=30`);
          setEvents(evs);
        }
      } catch (err: any) {
        onStatusMessage({ text: err.message || 'Could not cancel alert.', tone: 'error' });
      }
    },
    [onStatusMessage]
  );

  // SOS Countdown ticker
  useEffect(() => {
    if (sosCountdown === null) return;
    if (sosCountdown <= 0) {
      if (activeSosEventId) {
        confirmEmergencyEvent(activeSosEventId, 'sos');
      } else {
        setSosCountdown(null);
      }
      return;
    }
    const id = window.setTimeout(() => setSosCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => window.clearTimeout(id);
  }, [sosCountdown, activeSosEventId, confirmEmergencyEvent]);

  // --- C. FALL DETECTION SIMULATION ---
  const handleSimulateFall = useCallback(
    async (overrideCountdown?: number) => {
      if (connectionStatus !== 'connected' || !monitoringEnabled) {
        onStatusMessage({ text: 'Device must be connected with monitoring enabled to simulate a fall.', tone: 'error' });
        return;
      }
      if (!fallDetectionEnabled) {
        onStatusMessage({ text: 'Fall detection is toggled off in Device Settings.', tone: 'error' });
        return;
      }

      setLastAlertResult(null);
      setFallTiltPhase('impact');
      setTelemetry({
        accelX: 2.18,
        accelY: -2.45,
        accelZ: 1.12,
        accelMagG: 3.47,
        gyroX: 245.6,
        gyroY: -188.4,
        gyroZ: 94.2,
        pitchDeg: 48,
        rollDeg: -52,
      });
      pulseVibration(1200);

      scheduleTimer(async () => {
        setFallTiltPhase('fallen');
        setTelemetry({
          accelX: 0.94,
          accelY: 0.14,
          accelZ: 0.28,
          accelMagG: 0.99,
          gyroX: 2.1,
          gyroY: 1.4,
          gyroZ: -0.9,
          pitchDeg: 78,
          rollDeg: -82,
        });
        setFallState('possible_fall');
        const seconds = overrideCountdown ?? fallCountdownConfig;
        setFallCountdown(seconds);

        const res = await postIoTEvent(
          'fall_detected',
          `Possible fall detected (3.47g impact + 78° orientation shift) — ${seconds}s confirmation countdown started.`,
          {
            peak_accel_g: 3.47,
            orientation_pitch_deg: 78,
            orientation_roll_deg: -82,
            prototype_heuristic: true,
          }
        );
        if (res?.event_id) setActiveFallEventId(res.event_id);
        if (mode === 'real' && deviceRef.current && pairingStatus?.phone_connected) {
          apiFetch(`/api/iot/devices/${deviceRef.current.device_id}/command`, {
            method: 'POST',
            body: JSON.stringify({ command: 'FALL_SIMULATE', payload: { source: 'website_3d_band' } }),
          }).catch(() => {});
        }
      }, 650);
    },
    [connectionStatus, monitoringEnabled, fallDetectionEnabled, fallCountdownConfig, mode, pairingStatus?.phone_connected, pulseVibration, scheduleTimer, postIoTEvent, onStatusMessage]
  );

  // Fall Countdown ticker
  useEffect(() => {
    if (fallCountdown === null) return;
    if (fallCountdown <= 0) {
      if (activeFallEventId) {
        confirmEmergencyEvent(activeFallEventId, 'fall');
      } else {
        setFallCountdown(null);
      }
      return;
    }
    const id = window.setTimeout(() => setFallCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => window.clearTimeout(id);
  }, [fallCountdown, activeFallEventId, confirmEmergencyEvent]);

  // --- Connection & Battery Helpers ---
  const handleToggleConnection = useCallback(async () => {
    const currentDevice = deviceRef.current;
    if (!currentDevice) return;
    if (connectionStatus === 'connected') {
      setConnectionStatus('disconnected');
      setRecordingState('idle');
      setSosCountdown(null);
      setFallCountdown(null);
      await postIoTEvent('device_disconnected', 'Bluetooth link disconnected.');
      if (mode === 'real' && currentDevice && pairingStatus?.phone_connected) {
        apiFetch(`/api/iot/devices/${currentDevice.device_id}/command`, {
          method: 'POST',
          body: JSON.stringify({ command: 'BLE_DISCONNECT_SIM' }),
        }).catch(() => {});
      }
    } else {
      setConnectionStatus('reconnecting');
      scheduleTimer(async () => {
        setConnectionStatus('connected');
        setBleRssi(-54);
        pulseVibration(350);
        await postIoTEvent('device_connected', 'Bluetooth link reconnected to Novelist Safety Band.');
      }, 900);
    }
  }, [connectionStatus, postIoTEvent, pulseVibration, scheduleTimer]);

  const handleLowBatterySim = useCallback(async () => {
    setBatteryPercent(12);
    setIsCharging(false);
    pulseVibration(500);
    await postIoTEvent('low_battery', 'Battery dropped to 12% — low-battery warning active.', { battery_percent: 12 });
    if (mode === 'real' && deviceRef.current && pairingStatus?.phone_connected) {
      apiFetch(`/api/iot/devices/${deviceRef.current.device_id}/command`, {
        method: 'POST',
        body: JSON.stringify({ command: 'LOW_BATTERY_SIM' }),
      }).catch(() => {});
    }
  }, [mode, pairingStatus?.phone_connected, pulseVibration, postIoTEvent]);

  const handleToggleCharging = useCallback(async () => {
    const next = !isCharging;
    setIsCharging(next);
    const nextBatt = next ? Math.min(100, batteryPercent + 15) : batteryPercent;
    setBatteryPercent(nextBatt);
    if (next) {
      await postIoTEvent('charging_started', `Magnetic charger connected (${nextBatt}%).`, { battery_percent: nextBatt });
    } else if (deviceRef.current) {
      await apiFetch(`/api/iot/devices/${deviceRef.current.device_id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ is_charging: false, battery_percent: nextBatt }),
      });
    }
  }, [isCharging, batteryPercent, postIoTEvent]);

  const handleUpdateSetting = async (patch: Record<string, any>) => {
    if (!device) return;
    try {
      const updated = await apiFetch<IoTDevice>(`/api/iot/devices/${device.device_id}/status`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setDevice(updated);
      setMode(updated.mode);
      setMonitoringEnabled(updated.monitoring_enabled);
      setFallDetectionEnabled(updated.fall_detection_enabled);
      setFallCountdownConfig(updated.fall_countdown_seconds);
      setRealAlertsConsented(updated.real_alerts_consented);
    } catch (err: any) {
      onStatusMessage({ text: err.message || 'Could not update Safety Band setting.', tone: 'error' });
    }
  };

  // --- Reset Simulator ---
  const resetSimulation = useCallback(async () => {
    clearScenarioTimers();
    if (sosHoldIntervalRef.current) {
      window.clearInterval(sosHoldIntervalRef.current);
      sosHoldIntervalRef.current = null;
    }
    setActiveScenario(null);
    setScenarioHint('');
    setConnectionStatus('connected');
    setBleRssi(-56);
    setBatteryPercent(88);
    setIsCharging(false);
    setRecordingState('idle');
    setRecordingSeconds(0);
    setRecordBtnPressed(false);
    setSosBtnPressed(false);
    setSosHoldProgress(0);
    setSosState('inactive');
    setSosCountdown(null);
    setActiveSosEventId(null);
    setFallState('monitoring');
    setFallCountdown(null);
    setActiveFallEventId(null);
    setFallTiltPhase('normal');
    setTelemetry(DEFAULT_TELEMETRY);
    setLastAlertResult(null);
    setVibrating(false);

    if (deviceRef.current) {
      await apiFetch(`/api/iot/devices/${deviceRef.current.device_id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          connection_status: 'connected',
          battery_percent: 88,
          is_charging: false,
          recording_state: 'idle',
          sos_state: 'inactive',
          fall_state: 'monitoring',
        }),
      }).catch(() => {});
    }
  }, [clearScenarioTimers]);

  // --- 6 DEDICATED SIMULATION SCENARIOS ---
  const runScenario = async (id: string) => {
    await resetSimulation();
    setActiveScenario(id);

    if (id === 's1_recording') {
      setScenarioHint('Scenario 1: Pressing Record -> running 4s timer -> stopping & saving to backend.');
      scheduleTimer(() => {
        setRecordBtnPressed(true);
        pulseVibration(300);
        setRecordingState('recording');
        setRecordingSeconds(0);
        postIoTEvent('recording_started', '[Scenario 1] Recording started via Record button.');
        scheduleTimer(() => setRecordBtnPressed(false), 300);
      }, 400);
      scheduleTimer(async () => {
        setRecordBtnPressed(true);
        pulseVibration(300);
        scheduleTimer(() => setRecordBtnPressed(false), 300);
        const formData = new FormData();
        formData.append('title', 'Safety Band Scenario 1 Recording (00:04)');
        formData.append('duration', '00:04');
        formData.append('notes', 'Scenario 1 simulated recording');
        formData.append('manual_transcript', '[Scenario 1 Simulation] Recording started and stopped from Novelist Safety Band.');
        try {
          const saved = await apiFetch<{ recording_id: number }>('/api/recordings', { method: 'POST', body: formData });
          setRecordingState('saved');
          await postIoTEvent('recording_stopped', '[Scenario 1] Recording stopped and saved.', { duration: '00:04' }, saved.recording_id);
          onDataChanged();
        } catch {
          setRecordingState('failed');
        }
      }, 4600);
    } else if (id === 's2_sos') {
      setScenarioHint('Scenario 2: Holding SOS (3s) -> countdown -> automatic simulated alert to vetted contacts.');
      setSosBtnPressed(true);
      setSosHoldProgress(35);
      scheduleTimer(() => setSosHoldProgress(75), 900);
      scheduleTimer(() => {
        setSosBtnPressed(false);
        setSosHoldProgress(100);
        pulseVibration(1400);
        setSosState('countdown');
        setSosCountdown(4);
        postIoTEvent('sos_triggered', '[Scenario 2] SOS button held 3s — countdown started.').then((res) => {
          if (res?.event_id) setActiveSosEventId(res.event_id);
        });
      }, 1700);
    } else if (id === 's3_accidental_sos') {
      setScenarioHint('Scenario 3: Holding SOS -> countdown starts -> user cancels before escalation (0 contacts alerted).');
      setSosBtnPressed(true);
      setSosHoldProgress(50);
      scheduleTimer(() => {
        setSosBtnPressed(false);
        setSosHoldProgress(100);
        pulseVibration(800);
        setSosState('countdown');
        setSosCountdown(6);
        postIoTEvent('sos_triggered', '[Scenario 3] Accidental SOS triggered — awaiting cancellation.').then((res) => {
          const eid = res?.event_id || null;
          setActiveSosEventId(eid);
          scheduleTimer(() => {
            cancelEmergencyEvent(eid, 'sos');
            setScenarioHint('Scenario 3 complete: SOS cancelled in time. No trusted contact was notified.');
          }, 2600);
        });
      }, 1200);
    } else if (id === 's4_fall') {
      setScenarioHint('Scenario 4: Normal movement -> 3.47g impact + orientation change -> 5s countdown -> uncancelled escalation.');
      scheduleTimer(() => {
        handleSimulateFall(5);
      }, 500);
    } else if (id === 's5_disconnect') {
      setScenarioHint('Scenario 5: Bluetooth link dropped — hardware controls locked until reconnected.');
      scheduleTimer(async () => {
        setConnectionStatus('disconnected');
        setBleRssi(-115);
        await postIoTEvent('device_disconnected', '[Scenario 5] Bluetooth connection lost.');
      }, 400);
    } else if (id === 's6_low_battery') {
      setScenarioHint('Scenario 6: Battery dropped to 12% — LED blinks amber. Tap "Start Charging" to test charging state.');
      scheduleTimer(async () => {
        await handleLowBatterySim();
      }, 400);
    }
  };

  const selectedSpec = HARDWARE_COMPONENTS.find((c) => c.id === selectedComponent) || null;

  const scenarios = [
    { id: 's1_recording', title: '1. Recording an Incident', desc: 'Press Record, run timer, stop & save.' },
    { id: 's2_sos', title: '2. Emergency SOS', desc: 'Hold SOS, vibrate, countdown -> simulated alert.' },
    { id: 's3_accidental_sos', title: '3. Accidental SOS', desc: 'Hold SOS -> cancel before contacts are alerted.' },
    { id: 's4_fall', title: '4. Fall Detection', desc: 'Impact + tilt -> 5s countdown -> escalate.' },
    { id: 's5_disconnect', title: '5. Device Disconnected', desc: 'Drop BLE link, lock controls, reconnect.' },
    { id: 's6_low_battery', title: '6. Low Battery', desc: '12% warning LED -> demonstrate charging.' },
  ];

  const formatTime = (iso: string) => {
    try {
      const d = new Date(iso.endsWith('Z') ? iso : `${iso}Z`);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner + Mode Indicator */}
      <div className="bg-white rounded-2xl border border-[#dbe4f0] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-[#0f172a]">Novelist Safety Band</h1>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                mode === 'simulation'
                  ? 'bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe]'
                  : 'bg-[#f0fdfa] text-[#0f766e] border-[#99f6e4]'
              }`}
            >
              {mode === 'simulation' ? 'Simulation Mode (Browser)' : 'Real Device Mode (BLE Gateway)'}
            </span>
          </div>
          <p className="text-xs text-[#475569]">
            Interactive 3D wearable hardware prototype &amp; IoT simulator. Real microphone capture and BLE pairing run through the Novelist mobile app.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={resetSimulation}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] bg-white hover:bg-[#f3f6fa] text-xs font-semibold text-[#334155] flex items-center gap-1.5 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Simulator
          </button>
          <button
            type="button"
            onClick={() => handleUpdateSetting({ mode: mode === 'simulation' ? 'real' : 'simulation' })}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0f172a] hover:bg-[#1e293b] text-white text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Radio className="w-3.5 h-3.5" /> Switch to {mode === 'simulation' ? 'Real Device Mode' : 'Simulation Mode'}
          </button>
        </div>
      </div>

      {/* Active Countdown Banners (SOS / Fall) */}
      {sosCountdown !== null && (
        <div role="alert" className="rounded-2xl bg-[#be123c] text-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-md">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-bold text-base">
              <ShieldAlert className="w-5 h-5 animate-pulse" />
              <span>EMERGENCY SOS COUNTDOWN — {sosCountdown}s</span>
            </div>
            <p className="text-xs text-[#ffe4e6]">
              Wristband vibrating. {eligibleContacts.length} vetted trusted contact(s) will receive a{' '}
              {mode === 'simulation' ? 'simulated' : 'real'} alert unless cancelled.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => activeSosEventId && confirmEmergencyEvent(activeSosEventId, 'sos')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white text-[#be123c] text-xs font-bold"
            >
              Send Now
            </button>
            <button
              type="button"
              onClick={() => cancelEmergencyEvent(activeSosEventId, 'sos')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#881337] hover:bg-[#4c0519] text-white border border-[#fda4af] text-xs font-bold"
            >
              Cancel SOS
            </button>
          </div>
        </div>
      )}

      {fallCountdown !== null && (
        <div role="alert" className="rounded-2xl bg-[#c2410c] text-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-md">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-bold text-base">
              <AlertTriangle className="w-5 h-5 animate-pulse" />
              <span>POSSIBLE FALL DETECTED — {fallCountdown}s COUNTDOWN</span>
            </div>
            <p className="text-xs text-[#ffedd5]">
              Sudden impact (3.47g) + orientation change detected (prototype IMU heuristic — not medically validated, not classified as abuse).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => cancelEmergencyEvent(activeFallEventId, 'fall')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white text-[#9a3412] text-xs font-bold flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" /> I&apos;m OK
            </button>
            <button
              type="button"
              onClick={() => activeFallEventId && confirmEmergencyEvent(activeFallEventId, 'fall')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#7c2d12] hover:bg-[#431407] text-white border border-[#fdba74] text-xs font-bold"
            >
              Request Help
            </button>
          </div>
        </div>
      )}

      {scenarioHint && (
        <div className="rounded-xl bg-[#eff6ff] border border-[#bfdbfe] px-4 py-2.5 text-xs text-[#1e3a8a] flex items-center justify-between gap-2">
          <span>
            <strong>Active Scenario:</strong> {scenarioHint}
          </span>
          <button type="button" onClick={() => setScenarioHint('')} className="underline font-semibold shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* Main 3-Column Hardware Dashboard */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Phone Connection Panel + Device Status + Battery + Scenario Selector */}
        <div className="xl:col-span-3 space-y-4">
          {/* Phone Connection Panel (Website Remote Controller <-> Mobile App) */}
          <section className="bg-white rounded-2xl border border-[#dbe4f0] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#0f172a] flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-[#1d4ed8]" /> Phone Connection
              </h2>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  remoteSession?.status === 'recording'
                    ? 'bg-[#fff1f2] text-[#be123c] border border-[#fecdd3]'
                    : remoteSession?.status === 'uploading' || remoteSession?.status === 'transcribing'
                    ? 'bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe]'
                    : pairingStatus?.paired && pairingStatus?.phone_connected
                    ? 'bg-[#f0fdfa] text-[#0f766e] border border-[#99f6e4]'
                    : pairingStatus?.paired
                    ? 'bg-[#fff1f2] text-[#be123c] border border-[#fecdd3]'
                    : 'bg-[#f8fafc] text-[#475569] border border-[#cbd5e1]'
                }`}
              >
                {remoteSession?.status === 'recording'
                  ? 'Recording'
                  : remoteSession?.status === 'uploading' || remoteSession?.status === 'transcribing'
                  ? 'Uploading audio'
                  : pairingStatus?.paired && pairingStatus?.phone_connected
                  ? 'Phone connected'
                  : pairingStatus?.paired
                  ? 'Phone disconnected'
                  : 'Waiting for connection'}
              </span>
            </div>

            <dl className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                <dt className="text-[#64748b]">Paired Phone</dt>
                <dd className="font-bold text-[#0f172a] truncate">
                  {pairingStatus?.paired ? pairingStatus.phone_name || 'Novelist Mobile' : 'Not paired'}
                </dd>
              </div>
              <div className="p-2 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                <dt className="text-[#64748b]">Pairing Status</dt>
                <dd className="font-bold text-[#0f172a] capitalize">
                  {pairingStatus?.pairing_status || 'unpaired'}
                </dd>
              </div>
              <div className="p-2 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                <dt className="text-[#64748b]">Remote Mic Opt-In</dt>
                <dd className={`font-bold ${pairingStatus?.remote_recording_enabled ? 'text-[#0f766e]' : 'text-[#be123c]'}`}>
                  {pairingStatus?.remote_recording_enabled ? 'Enabled' : 'Disabled'}
                </dd>
              </div>
              <div className="p-2 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                <dt className="text-[#64748b]">Last Connection</dt>
                <dd className="font-bold text-[#0f172a] tabular-nums">
                  {pairingStatus?.last_connected_at ? formatTime(pairingStatus.last_connected_at) : 'Never'}
                </dd>
              </div>
            </dl>

            <p className="text-[11px] text-[#475569]">
              WebSocket: <strong className={wsConnected ? 'text-[#0f766e]' : 'text-[#64748b]'}>{wsConnected ? 'Live' : 'Reconnecting'}</strong>
              {pairingStatus?.paired ? ` • Phone Mic Permission: ${pairingStatus.mic_permission_status}` : ''}
            </p>

            {pairingCodeInfo && !pairingStatus?.paired && (
              <div className="p-3 rounded-xl bg-[#f8fafc] border border-[#cbd5e1] flex flex-col items-center gap-2 text-center">
                <QRCodeSVG value={pairingCodeInfo.qr_payload} size={136} />
                <p className="text-xs font-mono font-bold tracking-widest text-[#1e3a8a] bg-white px-3 py-1 rounded-lg border border-[#bfdbfe]">
                  {pairingCodeInfo.pairing_code}
                </p>
                <p className="text-[11px] text-[#475569]">
                  Scan QR or enter this 6-character code in <strong>Novelist Mobile → Band → Pair Phone</strong>.
                </p>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={creatingPairCode}
                onClick={handleGeneratePairingCode}
                className="flex-1 min-h-[38px] px-3 py-2 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-50"
              >
                <QrCode className="w-3.5 h-3.5" />
                {creatingPairCode ? 'Generating…' : pairingStatus?.paired ? 'Re-pair Phone' : 'Pair Phone (QR)'}
              </button>
              {pairingStatus?.paired && (
                <button
                  type="button"
                  onClick={handleRevokePairing}
                  className="min-h-[38px] px-3 py-2 rounded-xl border border-[#fecdd3] bg-[#fff1f2] text-[#be123c] text-xs font-semibold flex items-center gap-1"
                >
                  <Link2Off className="w-3.5 h-3.5" /> Unpair
                </button>
              )}
            </div>

            {/* Developer Connection Diagnostics */}
            <div className="pt-2 border-t border-[#e2e8f0] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowDiagnostics((v) => !v)}
                  className="text-[11px] font-bold text-[#1d4ed8] hover:underline"
                >
                  {showDiagnostics ? 'Hide Connection Diagnostics (Dev)' : 'Show Connection Diagnostics (Dev)'}
                </button>
                <button
                  type="button"
                  onClick={loadIoTData}
                  className="px-2 py-1 rounded-lg border border-[#cbd5e1] text-[11px] font-semibold text-[#334155] hover:bg-[#f8fafc]"
                >
                  Run Check
                </button>
              </div>
              {showDiagnostics && (
                <div className="p-2.5 rounded-xl bg-[#f8fafc] border border-[#cbd5e1] text-[11px] space-y-1 text-[#334155]">
                  <p className="font-mono break-all text-[#0f172a]">API: {API_BASE}</p>
                  <p>Backend reachable: <strong>{diagnostics.backendReachable}</strong></p>
                  <p>Protected auth: <strong>{diagnostics.protectedAuth}</strong> {pairingStatus?.user_id ? `(user_id=${pairingStatus.user_id})` : ''}</p>
                  <p>WebSocket connection: <strong>{wsConnected ? 'Connected' : 'Disconnected'}</strong></p>
                  <p>WebSocket auth: <strong>{diagnostics.wsAuth}</strong></p>
                  <p>Pairing session: <strong>{pairingStatus?.pairing_status || (pairingStatus?.paired ? 'paired' : 'missing')}</strong></p>
                  <p>Phone connected: <strong>{pairingStatus?.phone_connected ? 'Yes' : 'No'}</strong></p>
                  <p>Remote recording opt-in: <strong>{pairingStatus?.remote_recording_enabled ? 'Enabled' : 'Disabled'}</strong></p>
                  <p>Microphone permission: <strong>{pairingStatus?.mic_permission_status || 'unknown'}</strong></p>
                  {diagnostics.lastError && (
                    <p className="text-[#be123c] font-semibold">Last Error: {diagnostics.lastError}</p>
                  )}
                </div>
              )}
            </div>
          </section>

          <section className="bg-white rounded-2xl border border-[#dbe4f0] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0f172a]">Device Status</h2>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  connectionStatus === 'connected'
                    ? 'bg-[#f0fdfa] text-[#0f766e] border border-[#99f6e4]'
                    : connectionStatus === 'reconnecting'
                    ? 'bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe]'
                    : 'bg-[#fff1f2] text-[#be123c] border border-[#fecdd3]'
                }`}
              >
                {connectionStatus === 'connected' ? (
                  <Bluetooth className="w-3 h-3" />
                ) : (
                  <BluetoothOff className="w-3 h-3" />
                )}
                {connectionStatus === 'connected'
                  ? 'Connected'
                  : connectionStatus === 'reconnecting'
                  ? 'Reconnecting…'
                  : 'Disconnected'}
              </span>
            </div>

            {loadingDevice ? (
              <p className="text-xs text-[#475569]">Syncing device status…</p>
            ) : (
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                  <dt className="text-[#64748b]">Device ID</dt>
                  <dd className="font-mono font-bold text-[#0f172a] truncate">{device?.device_identifier || 'NVB-SIM-001'}</dd>
                </div>
                <div className="p-2 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                  <dt className="text-[#64748b]">Firmware</dt>
                  <dd className="font-mono font-bold text-[#0f172a]">v{device?.firmware_version || '1.2.0'}</dd>
                </div>
                <div className="p-2 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                  <dt className="text-[#64748b]">BLE Signal</dt>
                  <dd className="font-bold text-[#0f172a] tabular-nums">
                    {connectionStatus === 'connected' ? `${bleRssi} dBm` : 'No signal'}
                  </dd>
                </div>
                <div className="p-2 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                  <dt className="text-[#64748b]">Last Sync</dt>
                  <dd className="font-bold text-[#0f172a] tabular-nums">
                    {device?.last_sync_at ? formatTime(device.last_sync_at) : 'Just now'}
                  </dd>
                </div>
              </dl>
            )}

            {/* Battery Meter */}
            <div className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#334155] flex items-center gap-1.5">
                  {isCharging ? (
                    <BatteryCharging className="w-4 h-4 text-[#16a34a]" />
                  ) : batteryPercent <= 20 ? (
                    <BatteryLow className="w-4 h-4 text-[#d97706]" />
                  ) : (
                    <BatteryMedium className="w-4 h-4 text-[#0f766e]" />
                  )}
                  Battery {isCharging ? '(Charging)' : ''}
                </span>
                <span className={`font-bold tabular-nums ${batteryPercent <= 20 ? 'text-[#d97706]' : 'text-[#0f172a]'}`}>
                  {batteryPercent}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#e2e8f0] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isCharging ? 'bg-[#16a34a]' : batteryPercent <= 20 ? 'bg-[#f59e0b]' : 'bg-[#0f766e]'
                  }`}
                  style={{ width: `${batteryPercent}%` }}
                />
              </div>
              {batteryPercent <= 20 && !isCharging && (
                <p className="text-[11px] font-semibold text-[#b45309]">
                  Low battery warning: charge your Novelist Safety Band soon.
                </p>
              )}
              <div className="flex gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={handleToggleCharging}
                  className="flex-1 py-1.5 px-2 rounded-lg border border-[#cbd5e1] bg-white hover:bg-[#f1f5f9] text-[11px] font-semibold text-[#334155]"
                >
                  {isCharging ? 'Stop Charging' : 'Start Charging'}
                </button>
                <button
                  type="button"
                  onClick={handleLowBatterySim}
                  className="py-1.5 px-2 rounded-lg border border-[#fde68a] bg-[#fffbeb] hover:bg-[#fef3c7] text-[11px] font-semibold text-[#92400e]"
                >
                  Low (12%)
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={handleToggleConnection}
              className={`w-full min-h-[40px] py-2 rounded-xl text-xs font-semibold transition ${
                connectionStatus === 'connected'
                  ? 'border border-[#fecdd3] bg-[#fff1f2] text-[#be123c] hover:bg-[#ffe4e6]'
                  : 'bg-[#1d4ed8] text-white hover:bg-[#1e3a8a]'
              }`}
            >
              {connectionStatus === 'connected' ? 'Disconnect Bluetooth' : 'Reconnect Safety Band'}
            </button>
          </section>

          {/* Dedicated 6-Scenario Selector */}
          <section className="bg-white rounded-2xl border border-[#dbe4f0] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0f172a]">Simulation Scenarios</h2>
              <span className="text-[11px] text-[#64748b]">6 tests</span>
            </div>
            <div className="space-y-1.5">
              {scenarios.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => runScenario(s.id)}
                  className={`w-full text-left p-2.5 rounded-xl border transition ${
                    activeScenario === s.id
                      ? 'bg-[#eff6ff] border-[#1d4ed8]'
                      : 'bg-[#f8fafc] border-[#e2e8f0] hover:border-[#94a3b8]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0f172a]">{s.title}</span>
                    <Play className="w-3 h-3 text-[#1d4ed8] shrink-0" />
                  </div>
                  <p className="text-[11px] text-[#475569] mt-0.5">{s.desc}</p>
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* CENTER COLUMN: Interactive 3D Wristband Viewer + Component Inspector */}
        <div className="xl:col-span-5 space-y-4">
          <div className="bg-white rounded-2xl border border-[#dbe4f0] p-3.5 space-y-3">
            {/* Viewer Controls Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1">
                {(['default', 'top', 'side', 'bottom'] as CameraPreset[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setCameraPreset(p)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition ${
                      cameraPreset === p
                        ? 'bg-[#0f172a] text-white'
                        : 'bg-[#f3f6fa] text-[#475569] hover:text-[#0f172a]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  aria-pressed={exploded}
                  onClick={() => setExploded((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 border transition ${
                    exploded
                      ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]'
                      : 'bg-white text-[#334155] border-[#cbd5e1] hover:bg-[#f3f6fa]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" /> Exploded View
                </button>
                <button
                  type="button"
                  aria-pressed={showHotspots}
                  onClick={() => setShowHotspots((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 border transition ${
                    showHotspots
                      ? 'bg-[#f0fdfa] text-[#0f766e] border-[#99f6e4]'
                      : 'bg-white text-[#475569] border-[#cbd5e1]'
                  }`}
                >
                  <Cpu className="w-3.5 h-3.5" /> Hotspots
                </button>
                <button
                  type="button"
                  aria-pressed={showWrist}
                  onClick={() => setShowWrist((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 border transition ${
                    showWrist
                      ? 'bg-[#f8fafc] text-[#0f172a] border-[#cbd5e1]'
                      : 'bg-white text-[#64748b] border-[#e2e8f0]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" /> Wrist
                </button>
              </div>
            </div>

            {/* 3D Canvas */}
            <SafetyBand3D
              exploded={exploded}
              showHotspots={showHotspots}
              showWrist={showWrist}
              cameraPreset={cameraPreset}
              selectedComponent={selectedComponent}
              onSelectComponent={setSelectedComponent}
              connectionStatus={connectionStatus}
              recordingState={recordingState}
              sosState={sosState}
              fallState={fallState}
              batteryPercent={batteryPercent}
              isCharging={isCharging}
              vibrating={vibrating}
              recordBtnPressed={recordBtnPressed}
              sosBtnPressed={sosBtnPressed}
              fallTiltPhase={fallTiltPhase}
              onRecordButtonClick={handleRecordButtonClick}
              onSosHoldStart={handleSosHoldStart}
              onSosHoldEnd={handleSosHoldEnd}
            />

            {/* Selected Hardware Component Inspector */}
            {selectedSpec ? (
              <div className="p-3.5 rounded-xl bg-[#f8fafc] border border-[#cbd5e1] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#0f172a]">{selectedSpec.name}</h3>
                    <p className="text-[11px] font-mono text-[#1d4ed8]">{selectedSpec.partNumber}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedComponent(null)}
                    className="text-xs text-[#64748b] hover:text-[#0f172a] font-semibold"
                  >
                    Close
                  </button>
                </div>
                <p className="text-xs font-semibold text-[#334155]">{selectedSpec.function}</p>
                <p className="text-xs text-[#475569] leading-relaxed">{selectedSpec.details}</p>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-xs text-[#475569] flex flex-wrap items-center justify-between gap-2">
                <span>
                  Toggle <strong>Exploded View</strong> to inspect the ESP32, LSM6DS3 IMU, LRA vibration motor, LED, and LiPo battery.
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0f766e]">
                  <Vibrate className="w-3.5 h-3.5" /> {vibrating ? 'Haptic Active' : 'Haptic Idle'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Hardware Simulation Controls (Record, SOS, Fall, Settings) */}
        <div className="xl:col-span-4 space-y-4">
          {/* A. Recording Status & Remote Controller Panel */}
          <section className="bg-white rounded-2xl border border-[#dbe4f0] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0f172a] flex items-center gap-1.5">
                <Mic className="w-4 h-4 text-[#1d4ed8]" /> Recording Status
              </h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                  recordingState === 'recording'
                    ? 'bg-[#fff1f2] text-[#be123c] border border-[#fecdd3]'
                    : remoteSession?.status === 'requested' ||
                      remoteSession?.status === 'stopping' ||
                      remoteSession?.status === 'uploading' ||
                      remoteSession?.status === 'transcribing'
                    ? 'bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe]'
                    : recordingState === 'saved'
                    ? 'bg-[#f0fdfa] text-[#0f766e] border border-[#99f6e4]'
                    : recordingState === 'failed'
                    ? 'bg-[#fef2f2] text-[#b91c1c]'
                    : 'bg-[#f3f6fa] text-[#475569]'
                }`}
              >
                {mode === 'real' && remoteSession
                  ? remoteSession.status === 'requested'
                    ? 'Confirming Phone…'
                    : remoteSession.status === 'uploading'
                    ? 'Uploading Audio…'
                    : remoteSession.status === 'transcribing'
                    ? 'Transcribing…'
                    : remoteSession.status === 'recording'
                    ? 'Phone Mic Active'
                    : remoteSession.status
                  : recordingState === 'recording'
                  ? 'Recording Active'
                  : recordingState === 'saved'
                  ? 'Recording Saved'
                  : recordingState}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="p-2 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                <span className="text-[#64748b] block">Recording Source</span>
                <strong className="text-[#0f172a]">
                  {mode === 'real' ? 'Mobile Phone' : 'Browser Simulator'}
                </strong>
              </div>
              <div className="p-2 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
                <span className="text-[#64748b] block">Transcription Status</span>
                <strong className="text-[#0f172a] capitalize">
                  {mode === 'real' && remoteSession
                    ? remoteSession.status === 'completed'
                      ? 'Transcribed (faster-whisper)'
                      : remoteSession.status
                    : bandTranscript
                    ? 'Ready'
                    : 'Idle'}
                </strong>
              </div>
            </div>
            <p className="text-xs text-[#475569]">
              {mode === 'simulation'
                ? 'Browser simulation: saves a labelled simulated session via POST /api/recordings. Switch to Real Device Mode to control your paired phone mic.'
                : 'Remote Controller Mode: clicking Record on the 3D band activates your paired smartphone microphone via expo-audio (the browser mic is never used).'}
            </p>
            {(remoteSession?.status === 'uploading' || remoteSession?.status === 'transcribing') && (
              <div className="p-2.5 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] text-xs text-[#1e3a8a] flex items-center gap-2">
                <UploadCloud className="w-4 h-4 animate-bounce shrink-0" />
                <span>Phone stopped recording and is uploading audio for faster-whisper transcription…</span>
              </div>
            )}
            {remoteSession?.status === 'requested' && (
              <div className="p-2.5 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] text-xs text-[#1e3a8a] flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Waiting for paired phone to start its microphone…</span>
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={
                  controlsDisabled ||
                  (mode === 'real' &&
                    (!pairingStatus?.paired ||
                      !pairingStatus?.phone_connected ||
                      remoteSession?.status === 'requested' ||
                      remoteSession?.status === 'stopping' ||
                      remoteSession?.status === 'uploading'))
                }
                onClick={handleRecordButtonClick}
                className={`flex-1 min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition disabled:opacity-50 ${
                  recordingState === 'recording'
                    ? 'bg-[#be123c] hover:bg-[#9f1239] text-white'
                    : 'bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white'
                }`}
              >
                {recordingState === 'recording' ? (
                  <>
                    <Square className="w-4 h-4" /> Stop Recording
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" /> Press Record Button
                  </>
                )}
              </button>
              <div className="px-3 py-2 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-sm font-mono font-bold text-[#0f172a] tabular-nums">
                {String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:{String(recordingSeconds % 60).padStart(2, '0')}
              </div>
            </div>
            {bandTranscript ? (
              <div className="p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-xs text-[#334155]">
                <strong>Transcript:</strong> {bandTranscript}
              </div>
            ) : null}
            {bandAiAnalysis && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-[#1e3a8a]">
                  Classification:{' '}
                  <span className="capitalize">{String(bandAiAnalysis.classification || '').replace(/_/g, ' ')}</span>
                </p>
                <LocalAiReportCard report={bandAiAnalysis.local_ai_report} />
              </div>
            )}
          </section>

          {/* B. SOS Emergency Control */}
          <section className="bg-white rounded-2xl border border-[#dbe4f0] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0f172a] flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-[#be123c]" /> Emergency SOS
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#f3f6fa] text-[#334155] capitalize">
                {sosState.replace('_', ' ')}
              </span>
            </div>
            <p className="text-xs text-[#475569]">
              Press and hold for 3 seconds (here or on the 3D right button). Contacts excluded as abuser-linked ({excludedContactsCount}) are never notified.
            </p>
            <button
              type="button"
              disabled={controlsDisabled || sosCountdown !== null}
              onMouseDown={handleSosHoldStart}
              onMouseUp={handleSosHoldEnd}
              onMouseLeave={handleSosHoldEnd}
              onTouchStart={handleSosHoldStart}
              onTouchEnd={handleSosHoldEnd}
              className="w-full min-h-[46px] rounded-xl bg-[#be123c] hover:bg-[#9f1239] text-white text-xs font-bold relative overflow-hidden disabled:opacity-50 select-none"
            >
              <div
                className="absolute inset-y-0 left-0 bg-[#881337]/70 transition-all duration-75"
                style={{ width: `${sosHoldProgress}%` }}
              />
              <span className="relative z-10">
                {sosBtnPressed ? `Holding SOS… ${sosHoldProgress}%` : 'Press & Hold SOS (3s)'}
              </span>
            </button>

            <div className="p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-xs space-y-1">
              <p className="font-semibold text-[#334155]">
                Vetted Trusted Contacts ({eligibleContacts.length})
              </p>
              {eligibleContacts.length === 0 ? (
                <p className="text-[11px] text-[#64748b]">No active trusted contacts. Add one under Safety → Trusted Contacts.</p>
              ) : (
                <ul className="space-y-1">
                  {eligibleContacts.map((c) => (
                    <li key={c.contact_id} className="flex items-center justify-between text-[11px] text-[#334155]">
                      <span>
                        {c.contact_name} ({c.relationship})
                      </span>
                      <span className="font-mono text-[#64748b]">{c.phone_number}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {lastAlertResult && (
              <div className="p-3 rounded-xl bg-[#fff1f2] border border-[#fecdd3] text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <strong className="text-[#881337]">Alert Delivery Status</strong>
                  <span className="px-2 py-0.5 rounded-full bg-white border border-[#fecdd3] text-[#be123c] text-[11px] font-bold uppercase">
                    {lastAlertResult.delivery_status}
                  </span>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-[11px] text-[#334155] bg-white/90 p-2 rounded-lg border border-[#ffe4e6]">
                  {lastAlertResult.alert_message}
                </pre>
                {lastAlertResult.deliveries && lastAlertResult.deliveries.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-semibold text-[#881337]">
                      One-Tap WhatsApp (Vetted Contacts Only):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {lastAlertResult.deliveries.map((d) => {
                        const digits = String(d.phone_number || '').replace(/[^0-9]/g, '');
                        const intl = digits.startsWith('0') ? `6${digits}` : digits;
                        if (!intl) return null;
                        const waUrl = `https://wa.me/${intl}?text=${encodeURIComponent(lastAlertResult.alert_message)}`;
                        return (
                          <a
                            key={d.contact_id}
                            href={waUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0f766e] hover:bg-[#115e59] text-white text-[11px] font-semibold transition"
                          >
                            Send via WhatsApp · {d.contact_name}
                          </a>
                        );
                      })}
                    </div>
                  </div>
                )}
                <p className="text-[11px] text-[#881337]">{lastAlertResult.notice}</p>
              </div>
            )}
          </section>

          {/* C. Fall Detection Simulation */}
          <section className="bg-white rounded-2xl border border-[#dbe4f0] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#0f172a] flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[#c2410c]" /> Fall Detection (Prototype)
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#f3f6fa] text-[#334155] capitalize">
                {fallState.replace('_', ' ')}
              </span>
            </div>
            <p className="text-[11px] text-[#475569] leading-relaxed">
              Uses LSM6DS3 accelerometer + gyroscope thresholds. Prototype only — not medically validated, and never classified as abuse.
            </p>
            <div className="flex items-center justify-between gap-2 text-xs">
              <label htmlFor="fall-countdown-range" className="font-semibold text-[#334155]">
                Countdown: <span className="tabular-nums text-[#0f172a]">{fallCountdownConfig}s</span>
              </label>
              <input
                id="fall-countdown-range"
                type="range"
                min={5}
                max={30}
                step={5}
                value={fallCountdownConfig}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setFallCountdownConfig(v);
                  handleUpdateSetting({ fall_countdown_seconds: v });
                }}
                className="w-32 accent-[#1d4ed8]"
              />
            </div>
            <button
              type="button"
              disabled={controlsDisabled || !fallDetectionEnabled || fallCountdown !== null}
              onClick={() => handleSimulateFall()}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-[#ea580c] hover:bg-[#c2410c] text-white text-xs font-bold transition disabled:opacity-50"
            >
              Simulate Fall
            </button>
          </section>

          {/* D. Device Safety Settings */}
          <section className="bg-white rounded-2xl border border-[#dbe4f0] p-4 space-y-2.5 text-xs">
            <h2 className="text-sm font-bold text-[#0f172a] flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-[#0f766e]" /> Device Settings
            </h2>
            <label className="flex items-center justify-between gap-2 py-1">
              <span className="text-[#334155] font-medium">Enable Band Monitoring</span>
              <input
                type="checkbox"
                checked={monitoringEnabled}
                onChange={(e) => handleUpdateSetting({ monitoring_enabled: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-2 py-1">
              <span className="text-[#334155] font-medium">Prototype Fall Detection</span>
              <input
                type="checkbox"
                checked={fallDetectionEnabled}
                onChange={(e) => handleUpdateSetting({ fall_detection_enabled: e.target.checked })}
              />
            </label>
            <label className="flex items-center justify-between gap-2 py-1">
              <span className="text-[#334155] font-medium">Consent to Real External Alerts (Real Mode only)</span>
              <input
                type="checkbox"
                checked={realAlertsConsented}
                onChange={(e) => handleUpdateSetting({ real_alerts_consented: e.target.checked })}
              />
            </label>
          </section>
        </div>
      </div>

      {/* BOTTOM SECTION: Live IMU Sensor Telemetry + Chronological Activity Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-4 bg-white rounded-2xl border border-[#dbe4f0] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0f172a]">LSM6DS3 Live Sensor Telemetry</h2>
            <span className="text-[11px] font-mono text-[#64748b]">52 Hz (Sim)</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
            <div className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
              <p className="text-[11px] text-[#64748b]">Accel Magnitude</p>
              <p className={`text-lg font-bold ${telemetry.accelMagG > 2.5 ? 'text-[#be123c]' : 'text-[#0f172a]'}`}>
                {telemetry.accelMagG.toFixed(2)} g
              </p>
              <p className="text-[11px] font-mono text-[#64748b]">
                X:{telemetry.accelX} Y:{telemetry.accelY} Z:{telemetry.accelZ}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
              <p className="text-[11px] text-[#64748b]">Gyroscope (dps)</p>
              <p className="text-lg font-bold text-[#0f172a]">
                {Math.round(Math.abs(telemetry.gyroX) + Math.abs(telemetry.gyroY))} °/s
              </p>
              <p className="text-[11px] font-mono text-[#64748b]">
                X:{telemetry.gyroX} Y:{telemetry.gyroY}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] col-span-2 flex items-center justify-between">
              <div>
                <p className="text-[11px] text-[#64748b]">Wrist Orientation (Pitch / Roll)</p>
                <p className="text-sm font-bold text-[#0f172a]">
                  {telemetry.pitchDeg}° / {telemetry.rollDeg}°
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  fallTiltPhase === 'normal'
                    ? 'bg-[#f0fdfa] text-[#0f766e]'
                    : 'bg-[#fff1f2] text-[#be123c]'
                }`}
              >
                {fallTiltPhase === 'normal' ? 'Normal Posture' : fallTiltPhase === 'impact' ? 'Impact Spike!' : 'Tilted / Resting'}
              </span>
            </div>
          </div>
        </section>

        <section className="lg:col-span-8 bg-white rounded-2xl border border-[#dbe4f0] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#0f172a]">Safety Band Activity Log</h2>
            <button
              type="button"
              onClick={loadIoTData}
              className="px-2.5 py-1 rounded-lg border border-[#dbe4f0] text-xs font-semibold text-[#475569] hover:text-[#0f172a] flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" /> Refresh
            </button>
          </div>
          {events.length === 0 ? (
            <p className="text-xs text-[#475569] py-4">No Safety Band events logged yet.</p>
          ) : (
            <div className="overflow-x-auto max-h-64 overflow-y-auto border border-[#e2e8f0] rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f8fafc] text-[#475569] font-semibold sticky top-0">
                  <tr>
                    <th className="px-3 py-2">Time</th>
                    <th className="px-3 py-2">Event</th>
                    <th className="px-3 py-2">Mode</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2e8f0]">
                  {events.map((ev) => (
                    <tr key={ev.event_id} className="hover:bg-[#f8fafc]">
                      <td className="px-3 py-2 font-mono text-[11px] text-[#64748b] whitespace-nowrap">
                        {formatTime(ev.created_at)}
                      </td>
                      <td className="px-3 py-2 text-[#0f172a]">
                        <span className="font-semibold">{ev.event_type.replace(/_/g, ' ')}</span>
                        {ev.summary && <p className="text-[11px] text-[#475569]">{ev.summary}</p>}
                      </td>
                      <td className="px-3 py-2 capitalize text-[11px] text-[#475569]">{ev.source_mode}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold capitalize ${
                            ev.status === 'saved' || ev.status === 'success' || ev.status === 'charging'
                              ? 'bg-[#f0fdfa] text-[#0f766e]'
                              : ev.status === 'cancelled'
                              ? 'bg-[#f1f5f9] text-[#475569]'
                              : ev.status === 'failed' || ev.status === 'disconnected'
                              ? 'bg-[#fff1f2] text-[#be123c]'
                              : 'bg-[#eff6ff] text-[#1d4ed8]'
                          }`}
                        >
                          {ev.status === 'cancelled' && <XCircle className="w-3 h-3" />}
                          {ev.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
