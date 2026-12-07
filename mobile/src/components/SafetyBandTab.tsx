import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import Svg, { Circle, G, Rect, Text as SvgText } from 'react-native-svg';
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
  Layers,
  Mic,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  Square,
} from 'lucide-react-native';
import { apiFetch } from '../api';
import { SafetyBandBleGateway, type BandBleEvent, type ScannedBandDevice } from '../ble/safetyBandBle';
import { LocalAiReportCardMobile } from './MobileCharts';

interface SafetyBandTabProps {
  contacts: any[];
  isRecording: boolean;
  recordSeconds: number;
  onStartNativeRecording: () => Promise<boolean>;
  onStopNativeRecording: () => Promise<string | null>;
  onDataChanged: () => void;
  onBanner: (msg: string) => void;
  wsConnected?: boolean;
  pairingInfo?: any;
  remoteRecordingEnabled?: boolean;
  onToggleRemoteRecording?: (enabled: boolean) => Promise<void>;
  onApprovePairingCode?: (code: string) => Promise<boolean>;
  onRevokePairing?: () => Promise<void>;
  remoteBandSignal?: { id: string; command: string; payload?: Record<string, any> } | null;
  diagnostics?: {
    backendReachable: 'unknown' | 'connected' | 'failed';
    protectedAuth: 'unknown' | 'valid' | 'invalid';
    wsAuth: 'unknown' | 'authenticated' | 'failed';
    qrPairing: 'not_tested' | 'success' | 'failed';
    manualPairing: 'not_tested' | 'success' | 'failed';
    micPermission: 'granted' | 'denied' | 'permanently_denied' | 'unknown';
    lastError: string;
  };
  onRunDiagnostics?: () => Promise<void>;
  apiBase?: string;
  username?: string;
}

const HARDWARE_SPECS = [
  { id: 'esp32', name: 'ESP32 Controller', part: 'ESP32-C3 / S3 BLE 5.0 SoC', fn: 'Main controller and Bluetooth Low Energy communication' },
  { id: 'record_button', name: 'Record Button', part: 'IP67 Tactile Dome Switch', fn: 'Controls phone audio recording via BLE RECORD_TOGGLE' },
  { id: 'sos_button', name: 'SOS Button', part: 'Recessed Tactile Switch (3s hold)', fn: 'Activates cancellable emergency SOS alerts' },
  { id: 'accelerometer', name: 'Accelerometer', part: 'LSM6DS3 3-Axis (±16g)', fn: 'Measures sudden acceleration and impact spikes' },
  { id: 'gyroscope', name: 'Gyroscope', part: 'LSM6DS3 3-Axis (±2000 dps)', fn: 'Detects wrist orientation and rotation shifts' },
  { id: 'vibration_motor', name: 'Vibration Motor', part: '8mm Coin LRA Haptic Actuator', fn: 'Provides silent haptic confirmation & countdown pulses' },
  { id: 'led', name: 'Status LED', part: 'Micro RGB SMD + Smoked Diffuser', fn: 'Shows connection, recording, SOS, fall & battery states' },
  { id: 'battery', name: 'Rechargeable Battery', part: '3.7V 180mAh LiPo + Protection IC', fn: 'Powers the wristband with magnetic pogo-pin charging' },
];

const SOS_HOLD_MS = 3000;

export const SafetyBandTab: React.FC<SafetyBandTabProps> = ({
  contacts,
  isRecording,
  recordSeconds,
  onStartNativeRecording,
  onStopNativeRecording,
  onDataChanged,
  onBanner,
  wsConnected = false,
  pairingInfo,
  remoteRecordingEnabled = false,
  onToggleRemoteRecording,
  onApprovePairingCode,
  onRevokePairing,
  remoteBandSignal,
  diagnostics,
  onRunDiagnostics,
  apiBase,
  username,
}) => {
  const bleGatewayRef = useRef<SafetyBandBleGateway | null>(null);
  if (!bleGatewayRef.current) bleGatewayRef.current = new SafetyBandBleGateway();

  const [device, setDevice] = useState<any>(null);
  const [events, setEvents] = useState<any[]>([]);
  const [mode, setMode] = useState<'simulation' | 'real'>('simulation');
  const [connectionStatus, setConnectionStatus] = useState<'connected' | 'disconnected' | 'reconnecting'>('connected');
  const [bleRssi, setBleRssi] = useState(-56);
  const [batteryPercent, setBatteryPercent] = useState(88);
  const [isCharging, setIsCharging] = useState(false);
  const [monitoringEnabled, setMonitoringEnabled] = useState(true);
  const [fallDetectionEnabled, setFallDetectionEnabled] = useState(true);
  const [fallCountdownConfig, setFallCountdownConfig] = useState(20);
  const [realAlertsConsented, setRealAlertsConsented] = useState(false);

  // Visual inspector
  const [exploded, setExploded] = useState(false);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);

  // Recording / AI result
  const [recordingState, setRecordingState] = useState<'idle' | 'recording' | 'processing' | 'saved' | 'failed'>('idle');
  const [bandAiAnalysis, setBandAiAnalysis] = useState<any>(null);

  // SOS & Fall countdowns
  const [sosHolding, setSosHolding] = useState(false);
  const [sosHoldPct, setSosHoldPct] = useState(0);
  const [sosState, setSosState] = useState<string>('inactive');
  const [sosCountdown, setSosCountdown] = useState<number | null>(null);
  const [activeSosEventId, setActiveSosEventId] = useState<number | null>(null);
  const [lastAlertResult, setLastAlertResult] = useState<any>(null);

  const [fallState, setFallState] = useState<string>('monitoring');
  const [fallCountdown, setFallCountdown] = useState<number | null>(null);
  const [activeFallEventId, setActiveFallEventId] = useState<number | null>(null);
  const [telemetry, setTelemetry] = useState({ magG: 0.99, gyroDps: 4, pitch: 6, roll: 2, phase: 'Normal Posture' });

  // BLE scanning & Website Remote Pairing
  const [scanning, setScanning] = useState(false);
  const [scannedBands, setScannedBands] = useState<ScannedBandDevice[]>([]);
  const [scenarioHint, setScenarioHint] = useState('');
  const [pairCodeInput, setPairCodeInput] = useState('');
  const [pairingBusy, setPairingBusy] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const lastRemoteSignalIdRef = useRef<string | null>(null);

  const sosHoldTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const sosHoldStart = useRef(0);
  const deviceRef = useRef<any>(null);
  deviceRef.current = device;
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;
  const handleRecordToggleRef = useRef<() => Promise<void>>(async () => {});

  const eligibleContacts = contacts.filter((c) => c.exclude_abuser_linked === 0);
  const excludedCount = contacts.length - eligibleContacts.length;
  const controlsDisabled = connectionStatus !== 'connected' || !monitoringEnabled;

  const loadIoTData = useCallback(async () => {
    try {
      const devices = await apiFetch<any[]>('/api/iot/devices');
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
        const evs = await apiFetch<any[]>(`/api/iot/events?device_id=${d.device_id}&limit=25`);
        setEvents(evs);
      }
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    loadIoTData();
    return () => {
      if (sosHoldTimer.current) clearInterval(sosHoldTimer.current);
    };
  }, [loadIoTData]);

  // Handle non-recording remote events forwarded from Website 3D Band via ProtectedTabs
  useEffect(() => {
    if (!remoteBandSignal || remoteBandSignal.id === lastRemoteSignalIdRef.current) return;
    lastRemoteSignalIdRef.current = remoteBandSignal.id;
    const cmd = remoteBandSignal.command;
    if (cmd === 'RECORD_TOGGLE') {
      handleRecordToggleRef.current();
    } else if (cmd === 'SOS_HOLD_3S') {
      triggerSosCountdown();
      onBanner('Remote SOS event received from Website 3D Band (confirmation countdown active).');
    } else if (cmd === 'FALL_SIMULATE') {
      simulateFall(20);
      onBanner('Remote fall detection event received from Website 3D Band.');
    } else if (cmd === 'BLE_DISCONNECT_SIM') {
      setConnectionStatus('disconnected');
      onBanner('Remote BLE disconnect simulation received from Website.');
    } else if (cmd === 'LOW_BATTERY_SIM') {
      setBatteryPercent(12);
      setIsCharging(false);
      onBanner('Remote low battery (12%) simulation received from Website.');
    }
  }, [remoteBandSignal]);

  const postIoTEvent = useCallback(
    async (event_type: string, summary: string, payload: Record<string, any> = {}) => {
      const cur = deviceRef.current;
      if (!cur) return null;
      try {
        const res = await apiFetch<any>('/api/iot/events', {
          method: 'POST',
          body: JSON.stringify({
            device_id: cur.device_id,
            event_type,
            source_mode: mode,
            summary,
            payload,
          }),
        });
        if (res.device) setDevice(res.device);
        const evs = await apiFetch<any[]>(`/api/iot/events?device_id=${cur.device_id}&limit=25`);
        setEvents(evs);
        return res;
      } catch (e: any) {
        onBanner(e.message || 'Failed to sync Safety Band event.');
        return null;
      }
    },
    [mode, onBanner]
  );

  const handleRecordToggle = useCallback(async () => {
    if (controlsDisabled) {
      onBanner('Safety Band is disconnected or monitoring is off.');
      return;
    }
    Vibration.vibrate(120);
    if (!isRecordingRef.current) {
      const started = await onStartNativeRecording();
      if (!started) {
        setRecordingState('failed');
        return;
      }
      setRecordingState('recording');
      setBandAiAnalysis(null);
      await bleGatewayRef.current?.sendCommand('LED_RECORD_ON');
      await postIoTEvent('recording_started', 'Phone microphone recording started via Safety Band Record button.');
    } else {
      const durationStr = `${String(Math.floor(recordSeconds / 60)).padStart(2, '0')}:${String(recordSeconds % 60).padStart(2, '0')}`;
      setRecordingState('processing');
      const realTranscript = await onStopNativeRecording();
      await bleGatewayRef.current?.sendCommand('LED_RECORD_OFF');
      if (!realTranscript) {
        setRecordingState('idle');
        await postIoTEvent('recording_stopped', `Phone recording stopped (${durationStr}) — no speech detected.`, { duration: durationStr });
        onDataChanged();
        return;
      }
      setRecordingState('saved');
      const analysis = await apiFetch<any>('/api/detection/analyze', {
        method: 'POST',
        body: JSON.stringify({
          title: `Safety Band Recording (${durationStr})`,
          transcript: realTranscript,
          mode: 'silent',
          use_local_ai: true,
        }),
      }).catch(() => null);
      if (analysis) setBandAiAnalysis(analysis);
      await postIoTEvent('recording_stopped', `Phone recording stopped & transcribed (${durationStr}).`, { duration: durationStr });
      onDataChanged();
    }
  }, [controlsDisabled, onStartNativeRecording, onStopNativeRecording, postIoTEvent, recordSeconds, onDataChanged, onBanner]);
  handleRecordToggleRef.current = handleRecordToggle;

  const triggerSosCountdown = useCallback(async (seconds = 8) => {
    if (controlsDisabled) return;
    Vibration.vibrate([0, 300, 120, 300]);
    setSosState('countdown');
    setSosCountdown(seconds);
    setLastAlertResult(null);
    const res = await postIoTEvent('sos_triggered', 'SOS button held for 3s — emergency countdown active.', { hold_seconds: 3 });
    if (res?.event_id) setActiveSosEventId(res.event_id);
  }, [controlsDisabled, postIoTEvent]);

  const startSosHold = () => {
    if (controlsDisabled || sosCountdown !== null) return;
    setSosHolding(true);
    setSosHoldPct(0);
    sosHoldStart.current = Date.now();
    if (sosHoldTimer.current) clearInterval(sosHoldTimer.current);
    sosHoldTimer.current = setInterval(() => {
      const pct = Math.min(100, Math.round(((Date.now() - sosHoldStart.current) / SOS_HOLD_MS) * 100));
      setSosHoldPct(pct);
      if (pct >= 100) {
        if (sosHoldTimer.current) clearInterval(sosHoldTimer.current);
        sosHoldTimer.current = null;
        setSosHolding(false);
        triggerSosCountdown();
      }
    }, 80);
  };

  const endSosHold = () => {
    if (sosHoldTimer.current) {
      clearInterval(sosHoldTimer.current);
      sosHoldTimer.current = null;
    }
    setSosHolding(false);
    setSosHoldPct(0);
  };

  const confirmEmergency = useCallback(
    async (eventId: number, kind: 'sos' | 'fall') => {
      if (kind === 'sos') setSosState('sending');
      try {
        const res = await apiFetch<any>(`/api/iot/events/${eventId}/confirm`, {
          method: 'POST',
          body: JSON.stringify({ selected_contact_ids: eligibleContacts.map((c) => c.contact_id) }),
        });
        setLastAlertResult(res);
        if (kind === 'sos') {
          setSosState(res.delivery_status);
          setSosCountdown(null);
          setActiveSosEventId(null);
        } else {
          setFallState(res.delivery_status === 'simulated' || res.delivery_status === 'sent' ? 'alert_triggered' : 'possible_fall');
          setFallCountdown(null);
          setActiveFallEventId(null);
        }
        await loadIoTData();
      } catch (e: any) {
        if (kind === 'sos') setSosState('failed');
        onBanner(e.message || 'Emergency alert failed.');
      }
    },
    [eligibleContacts, loadIoTData, onBanner]
  );

  const cancelEmergency = useCallback(
    async (eventId: number | null, kind: 'sos' | 'fall') => {
      if (kind === 'sos') {
        setSosCountdown(null);
        setSosState('cancelled');
        setActiveSosEventId(null);
      } else {
        setFallCountdown(null);
        setFallState('cancelled');
        setTelemetry({ magG: 0.99, gyroDps: 4, pitch: 6, roll: 2, phase: 'Normal Posture' });
        setActiveFallEventId(null);
      }
      await bleGatewayRef.current?.sendCommand('HAPTIC_CANCEL');
      if (eventId) {
        await apiFetch(`/api/iot/events/${eventId}/cancel`, {
          method: 'POST',
          body: JSON.stringify({ reason: kind === 'fall' ? "User tapped I'm OK" : 'User cancelled SOS' }),
        }).catch(() => {});
        await loadIoTData();
      }
    },
    [loadIoTData]
  );

  useEffect(() => {
    if (sosCountdown === null) return;
    if (sosCountdown <= 0) {
      if (activeSosEventId) confirmEmergency(activeSosEventId, 'sos');
      else setSosCountdown(null);
      return;
    }
    const t = setTimeout(() => setSosCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => clearTimeout(t);
  }, [sosCountdown, activeSosEventId, confirmEmergency]);

  useEffect(() => {
    if (fallCountdown === null) return;
    if (fallCountdown <= 0) {
      if (activeFallEventId) confirmEmergency(activeFallEventId, 'fall');
      else setFallCountdown(null);
      return;
    }
    const t = setTimeout(() => setFallCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => clearTimeout(t);
  }, [fallCountdown, activeFallEventId, confirmEmergency]);

  const simulateFall = async (overrideSec?: number) => {
    if (controlsDisabled || !fallDetectionEnabled) {
      onBanner('Device must be connected with fall detection enabled.');
      return;
    }
    Vibration.vibrate([0, 250, 100, 250]);
    setLastAlertResult(null);
    setTelemetry({ magG: 3.47, gyroDps: 245, pitch: 78, roll: -82, phase: 'Tilted / Resting' });
    setFallState('possible_fall');
    const sec = overrideSec ?? fallCountdownConfig;
    setFallCountdown(sec);
    const res = await postIoTEvent(
      'fall_detected',
      `Possible fall detected (3.47g impact + 78° orientation shift) — ${sec}s countdown.`,
      { peak_accel_g: 3.47, orientation_pitch_deg: 78, prototype_heuristic: true }
    );
    if (res?.event_id) setActiveFallEventId(res.event_id);
  };

  const updateSetting = async (patch: Record<string, any>) => {
    if (!device) return;
    try {
      const updated = await apiFetch<any>(`/api/iot/devices/${device.device_id}/status`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setDevice(updated);
      setMode(updated.mode);
      setMonitoringEnabled(updated.monitoring_enabled);
      setFallDetectionEnabled(updated.fall_detection_enabled);
      setFallCountdownConfig(updated.fall_countdown_seconds);
      setRealAlertsConsented(updated.real_alerts_consented);
    } catch (e: any) {
      onBanner(e.message || 'Could not update setting.');
    }
  };

  const resetSimulator = async () => {
    setScenarioHint('');
    setConnectionStatus('connected');
    setBleRssi(-56);
    setBatteryPercent(88);
    setIsCharging(false);
    setRecordingState('idle');
    setSosState('inactive');
    setSosCountdown(null);
    setFallState('monitoring');
    setFallCountdown(null);
    setLastAlertResult(null);
    setTelemetry({ magG: 0.99, gyroDps: 4, pitch: 6, roll: 2, phase: 'Normal Posture' });
    if (device) {
      await updateSetting({
        connection_status: 'connected',
        battery_percent: 88,
        is_charging: false,
        recording_state: 'idle',
        sos_state: 'inactive',
        fall_state: 'monitoring',
      });
    }
  };

  const runScenario = async (id: string) => {
    await resetSimulator();
    if (id === 's1') {
      setScenarioHint('Scenario 1: Starting native phone recording for 4s, then saving.');
      await handleRecordToggle();
      setTimeout(() => {
        if (isRecordingRef.current) handleRecordToggle();
      }, 4200);
    } else if (id === 's2') {
      setScenarioHint('Scenario 2: Emergency SOS countdown (4s) -> simulated alert.');
      await triggerSosCountdown(4);
    } else if (id === 's3') {
      setScenarioHint('Scenario 3: Accidental SOS -> auto-cancelled before escalation.');
      await triggerSosCountdown(6);
      setTimeout(() => {
        cancelEmergency(activeSosEventId, 'sos');
        setScenarioHint('Scenario 3 complete: SOS cancelled. 0 contacts alerted.');
      }, 2400);
    } else if (id === 's4') {
      setScenarioHint('Scenario 4: Impact 3.47g + tilt -> 5s fall countdown -> escalate.');
      await simulateFall(5);
    } else if (id === 's5') {
      setScenarioHint('Scenario 5: Bluetooth disconnected — hardware controls locked.');
      setConnectionStatus('disconnected');
      await postIoTEvent('device_disconnected', '[Scenario 5] Bluetooth connection lost.');
    } else if (id === 's6') {
      setScenarioHint('Scenario 6: Battery dropped to 12% — LED blinks amber.');
      setBatteryPercent(12);
      setIsCharging(false);
      await postIoTEvent('low_battery', '[Scenario 6] Battery dropped to 12%.', { battery_percent: 12 });
    }
  };

  const scanBle = async () => {
    const gw = bleGatewayRef.current;
    if (!gw?.isNativeBleAvailable()) {
      Alert.alert(
        'Expo Development Build Required',
        'Native BLE (react-native-ble-plx) is not bundled in Expo Go. Use an Expo Development Build for physical ESP32 pairing, or continue testing in Simulation Mode.'
      );
      return;
    }
    setScanning(true);
    setScannedBands([]);
    try {
      await gw.scanForBands((d) => setScannedBands((prev) => (prev.some((x) => x.id === d.id) ? prev : [...prev, d])));
    } catch (e: any) {
      onBanner(e.message || 'BLE scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const connectBle = async (scanned: ScannedBandDevice) => {
    const gw = bleGatewayRef.current;
    if (!gw) return;
    try {
      const info = await gw.connect(scanned.id, {
        onEvent: (evt: BandBleEvent) => {
          if (evt.evt === 'RECORD_TOGGLE') handleRecordToggle();
          else if (evt.evt === 'SOS_HOLD_3S') triggerSosCountdown();
          else if (evt.evt === 'FALL_POSSIBLE') simulateFall();
        },
        onBattery: (pct, chg) => {
          setBatteryPercent(pct);
          setIsCharging(chg);
        },
        onDisconnected: () => setConnectionStatus('disconnected'),
      });
      setMode('real');
      setConnectionStatus('connected');
      await apiFetch('/api/iot/devices/register', {
        method: 'POST',
        body: JSON.stringify({
          device_identifier: info.deviceIdentifier,
          device_name: scanned.name,
          firmware_version: info.firmware,
          mode: 'real',
        }),
      });
      await loadIoTData();
    } catch (e: any) {
      onBanner(e.message || 'Could not pair ESP32 band.');
    }
  };

  const ledColor =
    connectionStatus === 'disconnected'
      ? '#475569'
      : sosCountdown !== null || sosState === 'simulated'
      ? '#f43f5e'
      : fallState === 'possible_fall'
      ? '#f97316'
      : isRecording
      ? '#ef4444'
      : isCharging
      ? '#22c55e'
      : batteryPercent <= 20
      ? '#f59e0b'
      : '#2dd4bf';

  const selectedSpec = HARDWARE_SPECS.find((s) => s.id === selectedPartId) || null;

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      {/* Header & Mode Banner */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.title}>Novelist Safety Band</Text>
          <View style={[styles.pill, mode === 'simulation' ? styles.pillBlue : styles.pillTeal]}>
            <Text style={[styles.pillTxt, { color: mode === 'simulation' ? '#1d4ed8' : '#0f766e' }]}>
              {mode === 'simulation' ? 'Simulation Mode' : 'Real Device Mode'}
            </Text>
          </View>
        </View>
        <Text style={styles.sub}>
          Interactive wearable hardware simulator &amp; BLE gateway for native phone microphone recording, SOS, and prototype fall detection.
        </Text>
        <View style={styles.rowGap}>
          <TouchableOpacity style={styles.outlineBtn} onPress={resetSimulator}>
            <RotateCcw size={13} color="#334155" />
            <Text style={styles.outlineBtnTxt}>Reset</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.darkBtn}
            onPress={() => updateSetting({ mode: mode === 'simulation' ? 'real' : 'simulation' })}
          >
            <Radio size={13} color="#fff" />
            <Text style={styles.darkBtnTxt}>
              Switch to {mode === 'simulation' ? 'Real Mode' : 'Simulation'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Active SOS Countdown Banner */}
      {sosCountdown !== null && (
        <View style={styles.sosBanner}>
          <Text style={styles.bannerTitle}>EMERGENCY SOS COUNTDOWN — {sosCountdown}s</Text>
          <Text style={styles.bannerSub}>
            {eligibleContacts.length} vetted trusted contact(s) will receive a {mode} alert unless cancelled.
          </Text>
          <View style={styles.rowGap}>
            <TouchableOpacity
              style={styles.whiteBtn}
              onPress={() => activeSosEventId && confirmEmergency(activeSosEventId, 'sos')}
            >
              <Text style={{ color: '#be123c', fontWeight: '700', fontSize: 12 }}>Send Now</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.cancelDarkBtn}
              onPress={() => cancelEmergency(activeSosEventId, 'sos')}
            >
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>Cancel SOS</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Active Fall Countdown Banner */}
      {fallCountdown !== null && (
        <View style={styles.fallBanner}>
          <Text style={styles.bannerTitle}>POSSIBLE FALL DETECTED — {fallCountdown}s</Text>
          <Text style={styles.bannerSub}>
            3.47g impact + orientation change (prototype only — not medically validated, not classified as abuse).
          </Text>
          <View style={styles.rowGap}>
            <TouchableOpacity
              style={styles.whiteBtn}
              onPress={() => cancelEmergency(activeFallEventId, 'fall')}
            >
              <CheckCircle2 size={14} color="#9a3412" />
              <Text style={{ color: '#9a3412', fontWeight: '700', fontSize: 12 }}>I&apos;m OK</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.cancelDarkBtn}
              onPress={() => activeFallEventId && confirmEmergency(activeFallEventId, 'fall')}
            >
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>Request Help</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {scenarioHint ? (
        <View style={styles.hintBox}>
          <Text style={styles.hintTxt}>{scenarioHint}</Text>
        </View>
      ) : null}

      {/* Website 3D Smart Band Remote Control & Pairing */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.secTitle}>Website 3D Band Remote Control</Text>
          <View style={[styles.pill, wsConnected ? styles.pillTeal : styles.pillRose]}>
            <Text style={[styles.pillTxt, { color: wsConnected ? '#0f766e' : '#be123c' }]}>
              {wsConnected ? 'WS Connected' : 'WS Offline'}
            </Text>
          </View>
        </View>
        <Text style={styles.sub}>
          {pairingInfo?.paired
            ? `Paired as "${pairingInfo.phone_name || 'Novelist Mobile'}". Mic permission: ${pairingInfo.mic_permission_status || 'unknown'}.`
            : 'Pair with the Novelist website to let the 3D Safety Band trigger real phone microphone recording.'}
        </Text>
        <View style={styles.rowBetween}>
          <Text style={[styles.sub, { flex: 1, fontWeight: '600', color: '#0f172a' }]}>
            Allow Website 3D Band to Record via Phone Mic
          </Text>
          <Switch
            value={remoteRecordingEnabled}
            onValueChange={(v) => { onToggleRemoteRecording?.(v); }}
          />
        </View>
        {isRecording && (
          <Text style={{ fontSize: 12, fontWeight: '700', color: '#be123c' }}>
            Phone microphone is actively recording ({String(Math.floor(recordSeconds / 60)).padStart(2, '0')}:
            {String(recordSeconds % 60).padStart(2, '0')}).
          </Text>
        )}
        <View style={styles.rowGap}>
          <TextInput
            style={styles.codeInput}
            placeholder="Enter 6-char code or paste QR link..."
            autoCapitalize="characters"
            value={pairCodeInput}
            onChangeText={setPairCodeInput}
          />
          <TouchableOpacity
            style={[styles.darkBtn, pairingBusy && { opacity: 0.6 }]}
            disabled={pairingBusy || !pairCodeInput.trim()}
            onPress={() => {
              const code = pairCodeInput.trim();
              Alert.alert(
                'Approve Website Pairing?',
                `Allow your authenticated Novelist website session to link with this phone (Code: ${code})?`,
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Approve',
                    onPress: async () => {
                      if (!onApprovePairingCode) return;
                      setPairingBusy(true);
                      const ok = await onApprovePairingCode(code);
                      setPairingBusy(false);
                      if (ok) setPairCodeInput('');
                    },
                  },
                ]
              );
            }}
          >
            <Text style={styles.darkBtnTxt}>{pairingBusy ? 'Pairing…' : 'Pair Phone'}</Text>
          </TouchableOpacity>
          {pairingInfo?.paired && onRevokePairing && (
            <TouchableOpacity
              style={styles.outlineBtn}
              onPress={() =>
                Alert.alert('Unpair Phone?', 'Disconnect this phone from the website 3D Band controller?', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Unpair', style: 'destructive', onPress: () => { onRevokePairing(); } },
                ])
              }
            >
              <Text style={styles.outlineBtnTxt}>Unpair</Text>
            </TouchableOpacity>
          )}
        </View>
        {diagnostics && (
          <View style={{ marginTop: 6, borderTopWidth: 1, borderTopColor: '#e2e8f0', paddingTop: 8, gap: 6 }}>
            <View style={styles.rowBetween}>
              <TouchableOpacity onPress={() => setShowDiagnostics((v) => !v)}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#1d4ed8' }}>
                  {showDiagnostics ? 'Hide Connection Diagnostics (Dev)' : 'Show Connection Diagnostics (Dev)'}
                </Text>
              </TouchableOpacity>
              {onRunDiagnostics && (
                <TouchableOpacity style={styles.chipBtn} onPress={() => { onRunDiagnostics(); }}>
                  <RefreshCw size={12} color="#334155" />
                  <Text style={styles.chipTxt}>Run Check</Text>
                </TouchableOpacity>
              )}
            </View>
            {showDiagnostics && (
              <View style={styles.specCard}>
                <Text style={styles.sub}>Server: {apiBase || 'default'} • User: @{username || '-'}</Text>
                <Text style={styles.sub}>Backend reachable: {diagnostics.backendReachable}</Text>
                <Text style={styles.sub}>Protected auth: {diagnostics.protectedAuth}</Text>
                <Text style={styles.sub}>WebSocket connection: {wsConnected ? 'Connected' : 'Disconnected'}</Text>
                <Text style={styles.sub}>WebSocket auth: {diagnostics.wsAuth}</Text>
                <Text style={styles.sub}>Pairing session: {pairingInfo?.pairing_status || (pairingInfo?.paired ? 'paired' : 'missing')}</Text>
                <Text style={styles.sub}>QR pairing: {diagnostics.qrPairing} • Manual pairing: {diagnostics.manualPairing}</Text>
                <Text style={styles.sub}>Phone connected: {pairingInfo?.phone_connected ? 'Yes' : 'No'}</Text>
                <Text style={styles.sub}>Remote recording permission: {remoteRecordingEnabled ? 'Enabled' : 'Disabled'}</Text>
                <Text style={styles.sub}>Microphone permission: {diagnostics.micPermission}</Text>
                {diagnostics.lastError ? (
                  <Text style={{ fontSize: 11, fontWeight: '600', color: '#be123c' }}>
                    Last Error: {diagnostics.lastError}
                  </Text>
                ) : null}
              </View>
            )}
          </View>
        )}
      </View>

      {/* Interactive Wearable Visual + Exploded Hardware Inspector */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.secTitle}>Interactive Safety Band</Text>
          <TouchableOpacity
            style={[styles.chipBtn, exploded && styles.chipBtnActive]}
            onPress={() => setExploded((v) => !v)}
          >
            <Layers size={13} color={exploded ? '#fff' : '#334155'} />
            <Text style={[styles.chipTxt, exploded && { color: '#fff' }]}>
              {exploded ? 'Assembled View' : 'Exploded View'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.stageBox}>
          <Svg width="100%" height={190} viewBox="0 0 320 190">
            {/* Wrist */}
            {!exploded && (
              <Rect x="20" y="64" width="280" height="62" rx="31" fill="#d6b49c" />
            )}
            {/* Charcoal Silicone Strap */}
            <Rect
              x="124"
              y="26"
              width="72"
              height="138"
              rx="18"
              fill="#1e2229"
              opacity={exploded ? 0.35 : 1}
            />
            {/* Central Anodized Module */}
            <G transform={exploded ? 'translate(0, -18)' : 'translate(0, 0)'}>
              <Rect x="108" y="54" width="104" height="82" rx="18" fill="#181c23" stroke="#334155" strokeWidth="2" />
              <Rect x="118" y="64" width="84" height="62" rx="12" fill="#0b0f17" />
              {/* Flush Status LED */}
              <Rect x="146" y="72" width="28" height="6" rx="3" fill={ledColor} />
              <SvgText x="160" y="102" fontSize="10" fill="#94a3b8" textAnchor="middle" fontWeight="bold">
                NOVELIST
              </SvgText>
            </G>
            {/* Left Button: Record */}
            <Rect
              x={exploded ? '86' : '100'}
              y="76"
              width="10"
              height="24"
              rx="4"
              fill={isRecording ? '#ef4444' : '#3b82f6'}
            />
            {/* Right Button: SOS */}
            <Rect
              x={exploded ? '224' : '210'}
              y="90"
              width="10"
              height="26"
              rx="4"
              fill={sosHolding || sosCountdown !== null ? '#f43f5e' : '#be123c'}
            />
            {/* Exploded Internal PCB & Battery */}
            {exploded && (
              <G>
                <Rect x="118" y="122" width="84" height="20" rx="4" fill="#0f3d3e" stroke="#14b8a6" strokeWidth="1" />
                <Rect x="148" y="126" width="24" height="12" rx="2" fill="#94a3b8" />
                <Circle cx="190" cy="132" r="6" fill="#cbd5e1" />
                <Rect x="122" y="150" width="76" height="16" rx="4" fill="#475569" stroke="#eab308" strokeWidth="1" />
              </G>
            )}
          </Svg>
          <Text style={styles.stageCaption}>
            LED: {isRecording ? 'Recording (Red)' : sosCountdown !== null ? 'SOS Active' : isCharging ? 'Charging (Green)' : batteryPercent <= 20 ? 'Low Battery (Amber)' : connectionStatus === 'connected' ? 'Connected (Teal)' : 'Disconnected'}
          </Text>
        </View>

        {/* 8 Hardware Components Hotspots */}
        <View style={styles.hotspotWrap}>
          {HARDWARE_SPECS.map((sp) => (
            <TouchableOpacity
              key={sp.id}
              onPress={() => setSelectedPartId(selectedPartId === sp.id ? null : sp.id)}
              style={[styles.chipBtn, selectedPartId === sp.id && styles.chipBtnActive]}
            >
              <Cpu size={11} color={selectedPartId === sp.id ? '#fff' : '#334155'} />
              <Text style={[styles.chipTxt, selectedPartId === sp.id && { color: '#fff' }]}>{sp.name}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {selectedSpec && (
          <View style={styles.specCard}>
            <Text style={styles.secTitle}>{selectedSpec.name}</Text>
            <Text style={{ fontSize: 11, color: '#1d4ed8', fontWeight: '600' }}>{selectedSpec.part}</Text>
            <Text style={styles.sub}>{selectedSpec.fn}</Text>
          </View>
        )}
      </View>

      {/* Device Status & BLE Pairing */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.secTitle}>Device Status</Text>
          <View style={[styles.pill, connectionStatus === 'connected' ? styles.pillTeal : styles.pillRose]}>
            {connectionStatus === 'connected' ? <Bluetooth size={11} color="#0f766e" /> : <BluetoothOff size={11} color="#be123c" />}
            <Text style={[styles.pillTxt, { color: connectionStatus === 'connected' ? '#0f766e' : '#be123c' }]}>
              {connectionStatus}
            </Text>
          </View>
        </View>
        <Text style={styles.sub}>
          ID: {device?.device_identifier || 'NVB-SIM-001'} • FW v{device?.firmware_version || '1.2.0'} • Signal: {connectionStatus === 'connected' ? `${bleRssi} dBm` : 'None'}
        </Text>
        <View style={styles.rowBetween}>
          <View style={styles.rowGap}>
            {isCharging ? (
              <BatteryCharging size={16} color="#16a34a" />
            ) : batteryPercent <= 20 ? (
              <BatteryLow size={16} color="#d97706" />
            ) : (
              <BatteryMedium size={16} color="#0f766e" />
            )}
            <Text style={styles.secTitle}>Battery {batteryPercent}% {isCharging ? '(Charging)' : ''}</Text>
          </View>
          <View style={styles.rowGap}>
            <TouchableOpacity
              style={styles.chipBtn}
              onPress={async () => {
                const next = !isCharging;
                const nextBatt = next ? Math.min(100, batteryPercent + 15) : batteryPercent;
                setIsCharging(next);
                setBatteryPercent(nextBatt);
                if (next) await postIoTEvent('charging_started', `Charger connected (${nextBatt}%).`, { battery_percent: nextBatt });
              }}
            >
              <Text style={styles.chipTxt}>{isCharging ? 'Stop Charge' : 'Charge'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.chipBtn}
              onPress={async () => {
                setBatteryPercent(12);
                setIsCharging(false);
                await postIoTEvent('low_battery', 'Battery dropped to 12%.', { battery_percent: 12 });
              }}
            >
              <Text style={styles.chipTxt}>Low 12%</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.rowGap}>
          <TouchableOpacity
            style={styles.outlineBtn}
            onPress={async () => {
              if (connectionStatus === 'connected') {
                setConnectionStatus('disconnected');
                await postIoTEvent('device_disconnected', 'Bluetooth link disconnected.');
              } else {
                setConnectionStatus('connected');
                await postIoTEvent('device_connected', 'Bluetooth link reconnected.');
              }
            }}
          >
            <Text style={styles.outlineBtnTxt}>
              {connectionStatus === 'connected' ? 'Disconnect BLE' : 'Reconnect Band'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.darkBtn} onPress={scanBle} disabled={scanning}>
            <Bluetooth size={13} color="#fff" />
            <Text style={styles.darkBtnTxt}>{scanning ? 'Scanning…' : 'Scan ESP32 Band'}</Text>
          </TouchableOpacity>
        </View>
        {scannedBands.map((b) => (
          <TouchableOpacity key={b.id} style={styles.chipBtn} onPress={() => connectBle(b)}>
            <Text style={styles.chipTxt}>Pair {b.name} ({b.rssi ?? '--'} dBm)</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Record Control (Native Phone Mic) */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.secTitle}>Record Control (Phone Mic)</Text>
          <Text style={styles.sub}>
            {String(Math.floor(recordSeconds / 60)).padStart(2, '0')}:{String(recordSeconds % 60).padStart(2, '0')} · {recordingState}
          </Text>
        </View>
        <TouchableOpacity
          disabled={controlsDisabled}
          onPress={handleRecordToggle}
          style={[styles.primaryBtn, isRecording && { backgroundColor: '#be123c' }, controlsDisabled && { opacity: 0.5 }]}
        >
          {isRecording ? <Square size={16} color="#fff" /> : <Mic size={16} color="#fff" />}
          <Text style={styles.primaryBtnTxt}>
            {isRecording ? 'Stop & Upload Phone Recording' : 'Press Record Button'}
          </Text>
        </TouchableOpacity>
        {bandAiAnalysis?.local_ai_report && <LocalAiReportCardMobile report={bandAiAnalysis.local_ai_report} />}
      </View>

      {/* Emergency SOS + One-Tap WhatsApp */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.secTitle}>Emergency SOS</Text>
          <Text style={styles.sub}>{sosState.replace('_', ' ')}</Text>
        </View>
        <Text style={styles.sub}>
          Press &amp; hold for 3s. Vetted contacts: {eligibleContacts.length} (excluded: {excludedCount}).
        </Text>
        <TouchableOpacity
          disabled={controlsDisabled || sosCountdown !== null}
          onPressIn={startSosHold}
          onPressOut={endSosHold}
          style={[styles.primaryBtn, { backgroundColor: '#be123c' }, controlsDisabled && { opacity: 0.5 }]}
        >
          <ShieldAlert size={16} color="#fff" />
          <Text style={styles.primaryBtnTxt}>
            {sosHolding ? `Holding SOS… ${sosHoldPct}%` : 'Press & Hold SOS (3s)'}
          </Text>
        </TouchableOpacity>

        {lastAlertResult && (
          <View style={styles.alertCard}>
            <Text style={{ fontWeight: '700', color: '#881337', fontSize: 12 }}>
              Alert Status: {String(lastAlertResult.delivery_status || '').toUpperCase()}
            </Text>
            <Text style={styles.sub}>{lastAlertResult.alert_message}</Text>
            {(lastAlertResult.deliveries || []).map((d: any) => {
              const digits = String(d.phone_number || '').replace(/[^0-9]/g, '');
              const intl = digits.startsWith('0') ? `6${digits}` : digits;
              if (!intl) return null;
              return (
                <TouchableOpacity
                  key={d.contact_id}
                  style={styles.waBtn}
                  onPress={() =>
                    Linking.openURL(`https://wa.me/${intl}?text=${encodeURIComponent(lastAlertResult.alert_message)}`)
                  }
                >
                  <Text style={styles.darkBtnTxt}>Send via WhatsApp · {d.contact_name}</Text>
                </TouchableOpacity>
              );
            })}
            <Text style={{ fontSize: 11, color: '#881337' }}>{lastAlertResult.notice}</Text>
          </View>
        )}
      </View>

      {/* Fall Detection (Prototype) */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.secTitle}>Fall Detection (Prototype)</Text>
          <Text style={styles.sub}>{fallState.replace('_', ' ')}</Text>
        </View>
        <Text style={styles.sub}>
          LSM6DS3 heuristic — not medically validated, never classified as abuse. Countdown: {fallCountdownConfig}s.
        </Text>
        <View style={styles.rowGap}>
          {[5, 10, 20, 30].map((s) => (
            <TouchableOpacity
              key={s}
              onPress={() => {
                setFallCountdownConfig(s);
                updateSetting({ fall_countdown_seconds: s });
              }}
              style={[styles.chipBtn, fallCountdownConfig === s && styles.chipBtnActive]}
            >
              <Text style={[styles.chipTxt, fallCountdownConfig === s && { color: '#fff' }]}>{s}s</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity
          disabled={controlsDisabled || !fallDetectionEnabled || fallCountdown !== null}
          onPress={() => simulateFall()}
          style={[styles.primaryBtn, { backgroundColor: '#ea580c' }, controlsDisabled && { opacity: 0.5 }]}
        >
          <Activity size={16} color="#fff" />
          <Text style={styles.primaryBtnTxt}>Simulate Fall</Text>
        </TouchableOpacity>
      </View>

      {/* 6 Simulation Scenarios */}
      <View style={styles.card}>
        <Text style={styles.secTitle}>6 Simulation Scenarios</Text>
        {[
          { id: 's1', title: '1. Recording an Incident', desc: 'Press Record -> 4s timer -> save.' },
          { id: 's2', title: '2. Emergency SOS', desc: 'SOS countdown -> simulated alert.' },
          { id: 's3', title: '3. Accidental SOS', desc: 'SOS countdown -> cancelled (0 alerts).' },
          { id: 's4', title: '4. Fall Detection', desc: 'Impact + tilt -> 5s countdown -> escalate.' },
          { id: 's5', title: '5. Device Disconnected', desc: 'Drop BLE link -> lock controls.' },
          { id: 's6', title: '6. Low Battery', desc: '12% warning LED -> test charging.' },
        ].map((sc) => (
          <TouchableOpacity key={sc.id} style={styles.scenBtn} onPress={() => runScenario(sc.id)}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#0f172a' }}>{sc.title}</Text>
              <Text style={styles.sub}>{sc.desc}</Text>
            </View>
            <Play size={14} color="#1d4ed8" />
          </TouchableOpacity>
        ))}
      </View>

      {/* Device Settings */}
      <View style={styles.card}>
        <View style={styles.rowGap}>
          <Shield size={15} color="#0f766e" />
          <Text style={styles.secTitle}>Device Settings</Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={styles.sub}>Enable Band Monitoring</Text>
          <Switch value={monitoringEnabled} onValueChange={(v) => updateSetting({ monitoring_enabled: v })} />
        </View>
        <View style={styles.rowBetween}>
          <Text style={styles.sub}>Prototype Fall Detection</Text>
          <Switch value={fallDetectionEnabled} onValueChange={(v) => updateSetting({ fall_detection_enabled: v })} />
        </View>
        <View style={styles.rowBetween}>
          <Text style={styles.sub}>Consent to Real External Alerts</Text>
          <Switch value={realAlertsConsented} onValueChange={(v) => updateSetting({ real_alerts_consented: v })} />
        </View>
      </View>

      {/* Live Telemetry & Activity Log */}
      <View style={styles.card}>
        <Text style={styles.secTitle}>LSM6DS3 Live Sensor Telemetry</Text>
        <Text style={styles.sub}>
          Accel: {telemetry.magG.toFixed(2)}g • Gyro: {telemetry.gyroDps} °/s • Pitch/Roll: {telemetry.pitch}° / {telemetry.roll}° ({telemetry.phase})
        </Text>
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.secTitle}>Safety Band Activity Log</Text>
          <TouchableOpacity onPress={loadIoTData}>
            <RefreshCw size={14} color="#475569" />
          </TouchableOpacity>
        </View>
        {events.length === 0 ? (
          <Text style={styles.sub}>No events recorded yet.</Text>
        ) : (
          events.slice(0, 12).map((ev) => (
            <View key={ev.event_id} style={styles.logRow}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#0f172a' }}>
                  {String(ev.event_type).replace(/_/g, ' ')} ({ev.source_mode})
                </Text>
                <Text style={styles.sub}>{ev.summary}</Text>
              </View>
              <Text style={[styles.pillTxt, { color: '#1d4ed8' }]}>{ev.status}</Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scroll: { padding: 14, gap: 12 },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#dbe4f0', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  title: { fontSize: 17, fontWeight: '700', color: '#0f172a' },
  secTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  sub: { fontSize: 12, color: '#475569', lineHeight: 17 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12, borderWidth: 1 },
  pillBlue: { backgroundColor: '#eff6ff', borderColor: '#bfdbfe' },
  pillTeal: { backgroundColor: '#f0fdfa', borderColor: '#99f6e4' },
  pillRose: { backgroundColor: '#fff1f2', borderColor: '#fecdd3' },
  pillTxt: { fontSize: 10, fontWeight: '700', textTransform: 'capitalize' },
  outlineBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#fff' },
  outlineBtnTxt: { fontSize: 12, fontWeight: '600', color: '#334155' },
  darkBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: '#0f172a' },
  darkBtnTxt: { fontSize: 12, fontWeight: '600', color: '#fff' },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13, borderRadius: 12, backgroundColor: '#1d4ed8' },
  primaryBtnTxt: { color: '#fff', fontSize: 13, fontWeight: '700' },
  stageBox: { backgroundColor: '#111827', borderRadius: 14, padding: 10, alignItems: 'center' },
  stageCaption: { color: '#cbd5e1', fontSize: 11, marginTop: 4 },
  hotspotWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chipBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc' },
  chipBtnActive: { backgroundColor: '#1d4ed8', borderColor: '#1d4ed8' },
  chipTxt: { fontSize: 11, fontWeight: '600', color: '#334155' },
  specCard: { backgroundColor: '#f8fafc', borderRadius: 12, padding: 10, borderWidth: 1, borderColor: '#cbd5e1', gap: 3 },
  sosBanner: { backgroundColor: '#be123c', borderRadius: 14, padding: 14, gap: 8 },
  fallBanner: { backgroundColor: '#c2410c', borderRadius: 14, padding: 14, gap: 8 },
  bannerTitle: { color: '#fff', fontWeight: '700', fontSize: 14 },
  bannerSub: { color: '#ffe4e6', fontSize: 12 },
  whiteBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  cancelDarkBtn: { backgroundColor: 'rgba(0,0,0,0.35)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' },
  hintBox: { backgroundColor: '#eff6ff', borderWidth: 1, borderColor: '#bfdbfe', borderRadius: 12, padding: 10 },
  hintTxt: { fontSize: 12, color: '#1e3a8a', fontWeight: '600' },
  alertCard: { backgroundColor: '#fff1f2', borderWidth: 1, borderColor: '#fecdd3', borderRadius: 12, padding: 10, gap: 6 },
  waBtn: { backgroundColor: '#0f766e', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, alignSelf: 'flex-start' },
  scenBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 10, borderRadius: 12, backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#e2e8f0' },
  codeInput: { flex: 1, minWidth: 150, borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 12, backgroundColor: '#f8fafc', color: '#0f172a' },
  logRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#e2e8f0', paddingTop: 8, gap: 8 },
});
