import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import {
  AlertTriangle,
  Bookmark,
  Bot,
  FileText,
  Heart,
  Home,
  LogOut,
  Mic,
  Phone,
  Play,
  Plus,
  RefreshCw,
  Shield,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Watch,
} from 'lucide-react-native';
import {
  API_BASE,
  apiFetch,
  apiUpload,
  getIoTWebSocketUrl,
  getLastDailyMessageIndex,
  getRemoteRecordingEnabled,
  getToken,
  setLastDailyMessageIndex,
  setRemoteRecordingEnabledPref,
  syncOfflineIncidents,
  type UserSession,
} from '../api';
import {
  AbuseFrequencyChartMobile,
  LocalAiReportCardMobile,
  MalaysiaTrendChartMobile,
} from '../components/MobileCharts';
import { SafetyBandTab } from '../components/SafetyBandTab';
import { DAILY_SUPPORTIVE_MESSAGES, MALAYSIA_HELPLINES } from '../data';

const Tab = createBottomTabNavigator();

const VOICE_RECORDING_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
};

type SttLanguage = 'auto' | 'en' | 'ms';

interface TranscriptionResponse {
  recording_id: number;
  transcription?: {
    text?: string;
    language?: string;
    model?: string;
    is_mock?: boolean;
    speech_detected?: boolean;
    status?: string;
    error?: string;
  };
}

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function inferAudioUploadMeta(uri: string): { name: string; type: string } {
  const clean = uri.split('?')[0].toLowerCase();
  if (clean.endsWith('.wav')) return { name: 'session.wav', type: 'audio/wav' };
  if (clean.endsWith('.webm')) return { name: 'session.webm', type: 'audio/webm' };
  if (clean.endsWith('.caf')) return { name: 'session.caf', type: 'audio/x-caf' };
  if (clean.endsWith('.3gp')) return { name: 'session.3gp', type: 'audio/3gpp' };
  if (clean.endsWith('.mp3')) return { name: 'session.mp3', type: 'audio/mpeg' };
  return { name: 'session.m4a', type: 'audio/mp4' };
}

interface ProtectedTabsProps {
  user: UserSession;
  onQuickExit: () => void;
}

export const ProtectedTabs: React.FC<ProtectedTabsProps> = ({ user, onQuickExit }) => {
  const [summary, setSummary] = useState<any>(null);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [recordings, setRecordings] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [wellbeing, setWellbeing] = useState<any>(null);
  const [aiProviderState, setAiProviderState] = useState<{
    mode: 'auto' | 'local' | 'ilmu' | 'heuristic';
    effective_ai_provider: string;
    effective_ai_model: string;
    effective_asr_mode: string;
    ilmu_configured: boolean;
  } | null>(null);
  const [aiProviderBusy, setAiProviderBusy] = useState(false);
  const [banner, setBanner] = useState('');
  const [dailyMessage, setDailyMessage] = useState<string>(DAILY_SUPPORTIVE_MESSAGES[0]);

  // Sub-tab states mirroring Vercel Web App
  const [recordsTab, setRecordsTab] = useState<'history' | 'trends' | 'audio' | 'reports'>('history');
  const [supportTab, setSupportTab] = useState<'helplines' | 'ai_guide' | 'messages' | 'learn'>('helplines');
  const [safetyTab, setSafetyTab] = useState<'monitor' | 'contacts'>('monitor');
  const [logMode, setLogMode] = useState<'journal' | 'voice'>('journal');

  // Filters
  const [recordSearch, setRecordSearch] = useState('');
  const [recordFilter, setRecordFilter] = useState<'all' | 'psychological' | 'physical'>('all');
  const [msgFilter, setMsgFilter] = useState<'all' | 'saved'>('all');

  // Daily Check-in
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [checkinMood, setCheckinMood] = useState<'calm' | 'hopeful' | 'anxious' | 'overwhelmed' | 'hurt'>('calm');
  const [checkinStress, setCheckinStress] = useState(40);
  const [checkinNote, setCheckinNote] = useState('');

  // Malaysia AI Support Guide
  const [coachQuestion, setCoachQuestion] = useState('');
  const [coachReply, setCoachReply] = useState<any>(null);
  const [coachBusy, setCoachBusy] = useState(false);

  // Written Incident Log & Voice Note
  const [journalText, setJournalText] = useState('');
  const [journalResult, setJournalResult] = useState<any>(null);
  const [journalBusy, setJournalBusy] = useState(false);
  const [voiceNoteText, setVoiceNoteText] = useState('');
  const [voiceResult, setVoiceResult] = useState<any>(null);
  const [lastTranscript, setLastTranscript] = useState<{ text: string; language: string } | null>(null);
  const [sttLanguage, setSttLanguage] = useState<SttLanguage>('auto');

  // Audio Recording (expo-audio)
  const audioRecorder = useAudioRecorder(VOICE_RECORDING_OPTIONS, (status) => {
    if (status.hasError && status.error) {
      console.warn('[VoiceSTT] Recorder status error:', status.error);
      if (mountedRef.current) {
        setBanner(`Microphone error: ${status.error}`);
      }
      const activeRemoteId = activeRemoteSessionIdRef.current;
      if (activeRemoteId) {
        activeRemoteSessionIdRef.current = null;
        isRecordingRef.current = false;
        setIsRecording(false);
        apiFetch(`/api/iot/remote-recording/${activeRemoteId}/ack`, {
          method: 'POST',
          body: JSON.stringify({
            status: 'failed',
            error_message: `Recording interrupted by OS: ${status.error}`,
          }),
        }).catch(() => {});
      }
    }
  });
  const recorderState = useAudioRecorderState(audioRecorder, 300);
  const audioPlayer = useAudioPlayer(null);
  const playerStatus = useAudioPlayerStatus(audioPlayer);
  const [playingRecordingId, setPlayingRecordingId] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [safetyMode, setSafetyMode] = useState<'silent' | 'siren'>('silent');
  const [sirenActive, setSirenActive] = useState(false);

  // Remote Smart Band Controller state (Website 3D Band <-> Mobile)
  const [remoteRecordingEnabled, setRemoteRecordingEnabled] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [pairingInfo, setPairingInfo] = useState<any>(null);
  const [remoteBandSignal, setRemoteBandSignal] = useState<{
    id: string;
    command: string;
    payload?: Record<string, any>;
  } | null>(null);
  const [diagnostics, setDiagnostics] = useState<{
    backendReachable: 'unknown' | 'connected' | 'failed';
    protectedAuth: 'unknown' | 'valid' | 'invalid';
    wsAuth: 'unknown' | 'authenticated' | 'failed';
    qrPairing: 'not_tested' | 'success' | 'failed';
    manualPairing: 'not_tested' | 'success' | 'failed';
    micPermission: 'granted' | 'denied' | 'permanently_denied' | 'unknown';
    lastError: string;
  }>({
    backendReachable: 'unknown',
    protectedAuth: 'unknown',
    wsAuth: 'unknown',
    qrPairing: 'not_tested',
    manualPairing: 'not_tested',
    micPermission: 'unknown',
    lastError: '',
  });

  const isRecordingRef = useRef(false);
  const isStoppingRef = useRef(false);
  const isTranscribingRef = useRef(false);
  isTranscribingRef.current = isTranscribing;
  const recordSecondsRef = useRef(0);
  const mountedRef = useRef(true);
  const remoteRecordingEnabledRef = useRef(false);
  remoteRecordingEnabledRef.current = remoteRecordingEnabled;
  const activeRemoteSessionIdRef = useRef<string | null>(null);
  const lastRecordErrorRef = useRef<string | null>(null);
  const lastUploadResultRef = useRef<{
    recordingId: number;
    transcript: string;
    aiAnalysis: any;
    durationSeconds: number;
  } | null>(null);
  const processedCommandIdsRef = useRef<Set<string>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);
  const pairingDeviceIdRef = useRef<number | null>(null);

  // New Trusted Contact
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactRel, setContactRel] = useState('Friend');
  const [contactExclude, setContactExclude] = useState(false);

  const pickDailyMessage = async () => {
    const lastIdx = await getLastDailyMessageIndex();
    const candidates = DAILY_SUPPORTIVE_MESSAGES.map((_, i) => i).filter((i) => i !== lastIdx);
    const nextIdx = candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
    await setLastDailyMessageIndex(nextIdx);
    setDailyMessage(DAILY_SUPPORTIVE_MESSAGES[nextIdx]);
  };

  const loadAll = async () => {
    try {
      await syncOfflineIncidents();
      const [sum, inc, rec, rep, con, msg, wb, aiProv] = await Promise.all([
        apiFetch('/api/dashboard/summary'),
        apiFetch<any[]>('/api/incidents'),
        apiFetch<any[]>('/api/recordings'),
        apiFetch<any[]>('/api/reports').catch(() => []),
        apiFetch<any[]>('/api/contacts'),
        apiFetch<any[]>('/api/supportive-messages'),
        apiFetch<any>('/api/wellbeing/status').catch(() => null),
        apiFetch<any>('/api/ai/provider').catch(() => null),
      ]);
      setSummary(sum);
      setIncidents(inc);
      setRecordings(rec);
      setReports(rep);
      setContacts(con);
      setMessages(msg);
      if (wb) setWellbeing(wb);
      if (aiProv) setAiProviderState(aiProv);
    } catch (e: any) {
      setBanner(e.message || 'Offline or server unreachable');
    }
  };

  const syncMicPermissionStatus = async (): Promise<'granted' | 'denied' | 'permanently_denied' | 'unknown'> => {
    try {
      const perm = await AudioModule.getRecordingPermissionsAsync();
      if (perm.granted) return 'granted';
      return perm.canAskAgain === false ? 'permanently_denied' : 'denied';
    } catch {
      return 'unknown';
    }
  };

  const refreshPairingStatus = async () => {
    try {
      const st = await apiFetch<any>('/api/iot/pairing/status');
      if (mountedRef.current) {
        setPairingInfo(st);
        const devId = st?.device_id ?? st?.pairing?.device_id;
        if (devId) pairingDeviceIdRef.current = devId;
        setDiagnostics((d) => ({ ...d, backendReachable: 'connected', protectedAuth: 'valid' }));
      }
      return st;
    } catch (e: any) {
      if (mountedRef.current) {
        const msg = e?.message || 'Could not reach backend.';
        const isAuth = /401|403|Protected|session|Authentication/i.test(msg);
        setDiagnostics((d) => ({
          ...d,
          backendReachable: isAuth ? 'connected' : 'failed',
          protectedAuth: isAuth ? 'invalid' : d.protectedAuth,
          lastError: msg,
        }));
      }
      return null;
    }
  };

  const runDiagnostics = async () => {
    const micStatus = await syncMicPermissionStatus();
    let backendReachable: 'connected' | 'failed' = 'failed';
    let protectedAuth: 'valid' | 'invalid' = 'invalid';
    let lastError = '';
    try {
      await apiFetch('/api/health', { timeoutMs: 8000 });
      backendReachable = 'connected';
      const st = await apiFetch<any>('/api/iot/pairing/status', { timeoutMs: 8000 });
      protectedAuth = 'valid';
      if (mountedRef.current) {
        setPairingInfo(st);
        const devId = st?.device_id ?? st?.pairing?.device_id;
        if (devId) pairingDeviceIdRef.current = devId;
      }
    } catch (e: any) {
      lastError = e?.message || 'Backend unreachable.';
    }
    if (mountedRef.current) {
      setDiagnostics((d) => ({
        ...d,
        backendReachable,
        protectedAuth,
        micPermission: micStatus,
        lastError,
      }));
    }
  };

  const handleToggleRemoteRecording = async (enabled: boolean) => {
    setRemoteRecordingEnabled(enabled);
    remoteRecordingEnabledRef.current = enabled;
    await setRemoteRecordingEnabledPref(enabled);
    const micStatus = await syncMicPermissionStatus();
    if (enabled && micStatus !== 'granted') {
      const reqPerm = await AudioModule.requestRecordingPermissionsAsync().catch(() => null);
      const nextMic = reqPerm?.granted ? 'granted' : reqPerm?.canAskAgain === false ? 'permanently_denied' : 'denied';
      await apiFetch('/api/iot/pairing/preferences', {
        method: 'POST',
        body: JSON.stringify({ remote_recording_enabled: enabled, mic_permission_status: nextMic }),
      }).catch(() => {});
      await refreshPairingStatus();
      return;
    }
    await apiFetch('/api/iot/pairing/preferences', {
      method: 'POST',
      body: JSON.stringify({ remote_recording_enabled: enabled, mic_permission_status: micStatus }),
    }).catch(() => {});
    await refreshPairingStatus();
  };

  const handleApprovePairingCode = async (
    rawCode: string,
    method: 'manual' | 'qr' = 'manual'
  ): Promise<boolean> => {
    let cleanCode = rawCode.trim();
    const match = cleanCode.match(/code=([A-Za-z0-9]+)/i);
    if (match?.[1]) {
      cleanCode = match[1].toUpperCase();
    } else if (cleanCode.toUpperCase().startsWith('NOVELIST-PAIR:')) {
      cleanCode = cleanCode.slice('NOVELIST-PAIR:'.length).trim().toUpperCase();
    } else {
      cleanCode = cleanCode.toUpperCase();
    }
    if (!cleanCode) return false;
    try {
      const micStatus = await syncMicPermissionStatus();
      const phoneName = Platform.OS === 'ios' ? 'Novelist iPhone' : 'Novelist Android Phone';
      const res = await apiFetch<any>('/api/iot/pairing/approve', {
        method: 'POST',
        body: JSON.stringify({
          pairing_code: cleanCode,
          phone_name: phoneName,
          phone_platform: Platform.OS,
          remote_recording_enabled: remoteRecordingEnabledRef.current,
          mic_permission_status: micStatus,
        }),
      });
      if (mountedRef.current) {
        setPairingInfo(res);
        const devId = res?.device_id ?? res?.pairing?.device_id;
        if (devId) pairingDeviceIdRef.current = devId;
        setDiagnostics((d) => ({
          ...d,
          backendReachable: 'connected',
          protectedAuth: 'valid',
          micPermission: micStatus,
          qrPairing: method === 'qr' ? 'success' : d.qrPairing,
          manualPairing: method === 'manual' ? 'success' : d.manualPairing,
          lastError: '',
        }));
        setBanner('Phone paired with Website 3D Safety Band.');
      }
      return true;
    } catch (e: any) {
      const msg = e?.message || 'Could not pair with website.';
      if (mountedRef.current) {
        setDiagnostics((d) => ({
          ...d,
          qrPairing: method === 'qr' ? 'failed' : d.qrPairing,
          manualPairing: method === 'manual' ? 'failed' : d.manualPairing,
          lastError: msg,
        }));
        setBanner(msg);
      }
      Alert.alert('Pairing Failed', msg);
      return false;
    }
  };

  const handleIncomingRemoteCommand = async (cmd: {
    command: string;
    command_id?: string;
    session_id?: string;
    payload?: Record<string, any>;
  }) => {
    const cmdId = cmd.command_id || `${cmd.command}:${cmd.session_id || Date.now()}`;
    if (processedCommandIdsRef.current.has(cmdId)) {
      return;
    }
    processedCommandIdsRef.current.add(cmdId);
    if (processedCommandIdsRef.current.size > 100) {
      const first = processedCommandIdsRef.current.values().next().value;
      if (first) processedCommandIdsRef.current.delete(first);
    }

    if (cmd.command === 'START_PHONE_RECORDING') {
      const sessionId = cmd.session_id;
      if (!sessionId) return;

      if (!remoteRecordingEnabledRef.current) {
        await apiFetch(`/api/iot/remote-recording/${sessionId}/ack`, {
          method: 'POST',
          body: JSON.stringify({
            status: 'rejected',
            error_message: 'Remote recording is disabled on the paired phone. Enable it in Band -> Remote Control.',
          }),
        }).catch(() => {});
        return;
      }

      if (isRecordingRef.current || isStoppingRef.current || isTranscribingRef.current) {
        await apiFetch(`/api/iot/remote-recording/${sessionId}/ack`, {
          method: 'POST',
          body: JSON.stringify({
            status: 'rejected',
            error_message: 'Phone already has an active recording or upload in progress.',
          }),
        }).catch(() => {});
        return;
      }

      const started = await startRecording({ useBackground: true, silentAlerts: true });
      const micStatus = await syncMicPermissionStatus();
      apiFetch('/api/iot/pairing/preferences', {
        method: 'POST',
        body: JSON.stringify({ mic_permission_status: micStatus }),
      }).catch(() => {});

      if (!started) {
        await apiFetch(`/api/iot/remote-recording/${sessionId}/ack`, {
          method: 'POST',
          body: JSON.stringify({
            status: 'rejected',
            error_message: lastRecordErrorRef.current || 'Microphone permission denied or unavailable on phone.',
          }),
        }).catch(() => {});
        return;
      }

      activeRemoteSessionIdRef.current = sessionId;
      if (mountedRef.current) {
        setBanner('Remote recording started via Website 3D Safety Band (phone mic active).');
      }
      await apiFetch(`/api/iot/remote-recording/${sessionId}/ack`, {
        method: 'POST',
        body: JSON.stringify({ status: 'recording', duration_seconds: 0 }),
      }).catch(() => {});
      return;
    }

    if (cmd.command === 'STOP_PHONE_RECORDING') {
      const sessionId = cmd.session_id || activeRemoteSessionIdRef.current;
      if (!isRecordingRef.current) {
        if (sessionId) {
          await apiFetch(`/api/iot/remote-recording/${sessionId}/ack`, {
            method: 'POST',
            body: JSON.stringify({
              status: 'failed',
              error_message: 'Phone is not currently recording.',
            }),
          }).catch(() => {});
        }
        return;
      }

      if (sessionId) {
        await apiFetch(`/api/iot/remote-recording/${sessionId}/ack`, {
          method: 'POST',
          body: JSON.stringify({
            status: 'uploading',
            duration_seconds: recordSecondsRef.current,
          }),
        }).catch(() => {});
      }

      activeRemoteSessionIdRef.current = null;
      const transcript = await stopRecording({ skipAnalyze: false });
      const upload = lastUploadResultRef.current;

      if (sessionId) {
        if (upload) {
          await apiFetch(`/api/iot/remote-recording/${sessionId}/ack`, {
            method: 'POST',
            body: JSON.stringify({
              status: 'completed',
              duration_seconds: upload.durationSeconds,
              recording_id: upload.recordingId,
              transcript: upload.transcript || transcript || '',
              ai_analysis: upload.aiAnalysis || null,
            }),
          }).catch(() => {});
        } else {
          await apiFetch(`/api/iot/remote-recording/${sessionId}/ack`, {
            method: 'POST',
            body: JSON.stringify({
              status: 'failed',
              duration_seconds: recordSecondsRef.current,
              error_message: lastRecordErrorRef.current || 'Audio capture or upload failed.',
            }),
          }).catch(() => {});
        }
      }
      return;
    }

    // Other remote simulator events (SOS_HOLD_3S, FALL_SIMULATE, BLE_DISCONNECT_SIM, LOW_BATTERY_SIM, RECORD_TOGGLE)
    // Never silently start microphone recording for non-recording events.
    if (mountedRef.current) {
      setRemoteBandSignal({
        id: cmdId,
        command: cmd.command,
        payload: cmd.payload || {},
      });
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    pickDailyMessage();
    loadAll();

    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let fallbackPollTimer: ReturnType<typeof setInterval> | null = null;
    let reconnectAttempt = 0;

    const initRemoteController = async () => {
      const savedPref = await getRemoteRecordingEnabled();
      if (!cancelled && mountedRef.current) {
        setRemoteRecordingEnabled(savedPref);
        remoteRecordingEnabledRef.current = savedPref;
      }
      const micStatus = await syncMicPermissionStatus();
      await apiFetch('/api/iot/pairing/preferences', {
        method: 'POST',
        body: JSON.stringify({ remote_recording_enabled: savedPref, mic_permission_status: micStatus }),
      }).catch(() => {});
      await refreshPairingStatus();
    };
    initRemoteController();

    const connectWebSocket = async () => {
      if (cancelled) return;
      const token = await getToken();
      if (!token || cancelled) return;

      try {
        const wsUrl = getIoTWebSocketUrl('mobile');
        const ws: WebSocket =
          Platform.OS === 'web'
            ? new WebSocket(wsUrl)
            : new (WebSocket as any)(wsUrl, undefined, { headers: { Origin: API_BASE } });
        wsRef.current = ws;

        ws.onopen = () => {
          reconnectAttempt = 0;
          ws.send(JSON.stringify({ type: 'auth', token }));
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === 'auth_ok') {
              if (mountedRef.current) {
                setWsConnected(true);
                setDiagnostics((d) => ({ ...d, wsAuth: 'authenticated', backendReachable: 'connected', protectedAuth: 'valid' }));
                if (msg.pairing) {
                  setPairingInfo(msg.pairing);
                  const devId = msg.pairing.device_id ?? msg.pairing.pairing?.device_id;
                  if (devId) pairingDeviceIdRef.current = devId;
                }
              }
              if (pingTimer) clearInterval(pingTimer);
              pingTimer = setInterval(() => {
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ type: 'ping' }));
                }
              }, 10000);
            } else if (msg.type === 'auth_error') {
              if (mountedRef.current) {
                setDiagnostics((d) => ({
                  ...d,
                  wsAuth: 'failed',
                  protectedAuth: 'invalid',
                  lastError: msg.detail || 'WebSocket authentication failed.',
                }));
              }
            } else if (msg.type === 'remote_command') {
              handleIncomingRemoteCommand(msg);
            } else if (msg.type === 'pairing_revoked') {
              if (mountedRef.current) {
                setBanner('Website pairing was revoked.');
                refreshPairingStatus();
              }
            }
          } catch {
            // ignore malformed WS frames
          }
        };

        ws.onerror = (err: any) => {
          if (mountedRef.current) {
            setDiagnostics((d) => ({
              ...d,
              wsAuth: d.wsAuth === 'authenticated' ? d.wsAuth : 'failed',
              lastError: err?.message || `WebSocket handshake failed (${getIoTWebSocketUrl('mobile')}).`,
            }));
          }
        };

        ws.onclose = () => {
          if (pingTimer) {
            clearInterval(pingTimer);
            pingTimer = null;
          }
          if (mountedRef.current) setWsConnected(false);
          if (!cancelled) {
            const delayMs = Math.min(15000, 2000 * Math.pow(2, reconnectAttempt));
            reconnectAttempt += 1;
            reconnectTimer = setTimeout(connectWebSocket, delayMs);
          }
        };
      } catch {
        if (!cancelled) {
          reconnectTimer = setTimeout(connectWebSocket, 5000);
        }
      }
    };

    connectWebSocket();

    // Lightweight fallback poll only when WS is down and a device is paired
    fallbackPollTimer = setInterval(async () => {
      if (wsRef.current?.readyState === WebSocket.OPEN) return;
      const did = pairingDeviceIdRef.current;
      if (!did) return;
      try {
        const res = await apiFetch<{ commands: Array<any> }>(`/api/iot/devices/${did}/commands`);
        for (const cmd of res.commands || []) {
          await handleIncomingRemoteCommand(cmd);
        }
      } catch {
        // ignore transient offline
      }
    }, 4000);

    // Handle deep links from QR scan (novelist://pair?code=XXXXXX)
    const handlePairUrl = (url: string | null | undefined) => {
      if (!url || !url.includes('pair')) return;
      const match = url.match(/code=([A-Za-z0-9]+)/i);
      if (!match?.[1]) return;
      const code = match[1].toUpperCase();
      Alert.alert(
        'Approve Website Pairing?',
        `Pair this phone with your Novelist website session (Code: ${code})?`,
        [
          { text: 'Decline', style: 'cancel' },
          { text: 'Approve Pairing', onPress: () => { handleApprovePairingCode(code, 'qr'); } },
        ]
      );
    };
    Linking.getInitialURL().then(handlePairUrl).catch(() => {});
    const linkSub = Linking.addEventListener('url', (ev) => handlePairUrl(ev.url));

    return () => {
      cancelled = true;
      mountedRef.current = false;
      linkSub.remove();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (fallbackPollTimer) clearInterval(fallbackPollTimer);
      if (wsRef.current) {
        try { wsRef.current.close(); } catch {}
        wsRef.current = null;
      }
      if (isRecordingRef.current) {
        isRecordingRef.current = false;
        const activeRemoteId = activeRemoteSessionIdRef.current;
        activeRemoteSessionIdRef.current = null;
        if (activeRemoteId) {
          apiFetch(`/api/iot/remote-recording/${activeRemoteId}/ack`, {
            method: 'POST',
            body: JSON.stringify({ status: 'failed', error_message: 'Mobile app exited Protected Space.' }),
          }).catch(() => {});
        }
        audioRecorder.stop().catch(() => {});
        setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => {
      recordSecondsRef.current += 1;
      setRecordSeconds(recordSecondsRef.current);
    }, 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  const releaseMicrophoneSession = async () => {
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    } catch (e: any) {
      console.warn('[VoiceSTT] Failed to release audio session:', e?.message || e);
    }
  };

  useEffect(() => {
    if (playerStatus.didJustFinish) {
      setPlayingRecordingId(null);
    }
  }, [playerStatus.didJustFinish]);

  const handleTogglePlayRecording = async (recordingId: number) => {
    if (playingRecordingId === recordingId) {
      try {
        audioPlayer.pause();
      } catch {}
      setPlayingRecordingId(null);
      return;
    }
    try {
      const token = await getToken();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      audioPlayer.replace({
        uri: `${API_BASE}/api/recordings/${recordingId}/audio`,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      audioPlayer.play();
      setPlayingRecordingId(recordingId);
    } catch (e: any) {
      setPlayingRecordingId(null);
      setBanner(e?.message || 'Could not play audio recording.');
    }
  };

  const handleQuickExitPress = async () => {
    try { audioPlayer.pause(); } catch {}
    setPlayingRecordingId(null);
    if (wsRef.current) {
      try { wsRef.current.close(); } catch {}
      wsRef.current = null;
    }
    if (isRecordingRef.current) {
      isRecordingRef.current = false;
      setIsRecording(false);
      const activeRemoteId = activeRemoteSessionIdRef.current;
      activeRemoteSessionIdRef.current = null;
      if (activeRemoteId) {
        await apiFetch(`/api/iot/remote-recording/${activeRemoteId}/ack`, {
          method: 'POST',
          body: JSON.stringify({ status: 'failed', error_message: 'Recording stopped by Quick Exit on phone.' }),
        }).catch(() => {});
      }
      await audioRecorder.stop().catch(() => {});
      await releaseMicrophoneSession();
    }
    onQuickExit();
  };

  const startRecording = async (opts?: { useBackground?: boolean; silentAlerts?: boolean }): Promise<boolean> => {
    lastRecordErrorRef.current = null;
    if (isRecordingRef.current || isStoppingRef.current || isTranscribingRef.current) {
      console.log('[VoiceSTT] Ignoring startRecording while busy');
      lastRecordErrorRef.current = 'Microphone is already recording or uploading.';
      return false;
    }
    setBanner('');
    try {
      let perm = await AudioModule.getRecordingPermissionsAsync();
      if (!perm.granted) {
        perm = await AudioModule.requestRecordingPermissionsAsync();
      }
      if (!perm.granted) {
        if (perm.canAskAgain === false) {
          const msg = 'Microphone permission is permanently denied. Enable it in device Settings to use voice-to-text.';
          lastRecordErrorRef.current = msg;
          setBanner(msg);
          if (!opts?.silentAlerts) {
            Alert.alert('Microphone Permission Required', msg, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open Settings', onPress: () => Linking.openSettings().catch(() => {}) },
            ]);
          }
        } else {
          const msg = 'Microphone permission was denied. Allow microphone access to detect speech.';
          lastRecordErrorRef.current = msg;
          setBanner(msg);
          if (!opts?.silentAlerts) {
            Alert.alert('Microphone Permission', msg);
          }
        }
        return false;
      }

      if (opts?.useBackground) {
        try {
          await setAudioModeAsync({
            allowsRecording: true,
            playsInSilentMode: true,
            allowsBackgroundRecording: true,
          });
          await audioRecorder.prepareToRecordAsync(VOICE_RECORDING_OPTIONS);
        } catch (bgErr: any) {
          const bgMsg = bgErr?.message || '';
          if (/recording service|enableBackgroundRecording|background/i.test(bgMsg)) {
            console.warn('[VoiceSTT] Background recording service unavailable (Expo Go); falling back to foreground recording.');
            await setAudioModeAsync({
              allowsRecording: true,
              playsInSilentMode: true,
              allowsBackgroundRecording: false,
            });
            await audioRecorder.prepareToRecordAsync(VOICE_RECORDING_OPTIONS);
          } else {
            throw bgErr;
          }
        }
      } else {
        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
          allowsBackgroundRecording: false,
        });
        await audioRecorder.prepareToRecordAsync(VOICE_RECORDING_OPTIONS);
      }
      audioRecorder.record();
      recordSecondsRef.current = 0;
      isRecordingRef.current = true;
      setRecordSeconds(0);
      setIsRecording(true);
      console.log('[VoiceSTT] Recording started (lang=%s)', sttLanguage);
      return true;
    } catch (err: any) {
      isRecordingRef.current = false;
      setIsRecording(false);
      await releaseMicrophoneSession();
      const rawMsg = err?.message || 'Could not initialize microphone.';
      const msg = /busy|in use|occupied|focus/i.test(rawMsg)
        ? 'Microphone is currently unavailable or in use by another app.'
        : `Could not start recording: ${rawMsg}`;
      lastRecordErrorRef.current = msg;
      console.error('[VoiceSTT] startRecording failed:', err);
      setBanner(msg);
      if (!opts?.silentAlerts) {
        Alert.alert('Recording Error', msg);
      }
      return false;
    }
  };

  const stopRecording = async (opts?: { skipAnalyze?: boolean }): Promise<string | null> => {
    if (!isRecordingRef.current || isStoppingRef.current) return null;
    lastUploadResultRef.current = null;
    lastRecordErrorRef.current = null;
    isStoppingRef.current = true;
    isRecordingRef.current = false;
    setIsRecording(false);
    setIsTranscribing(true);

    // If user stops locally during a remote session, inform the backend too
    const localStopRemoteId = activeRemoteSessionIdRef.current;
    if (localStopRemoteId) {
      activeRemoteSessionIdRef.current = null;
      apiFetch(`/api/iot/remote-recording/${localStopRemoteId}/ack`, {
        method: 'POST',
        body: JSON.stringify({ status: 'uploading', duration_seconds: recordSecondsRef.current }),
      }).catch(() => {});
    }

    const preStopStatus = (audioRecorder as any).getStatus?.();
    let stopError: string | null = null;
    try {
      await audioRecorder.stop();
    } catch (e: any) {
      stopError = e?.message || 'Failed to finalize recording.';
      console.error('[VoiceSTT] audioRecorder.stop() error:', e);
    } finally {
      await releaseMicrophoneSession();
    }

    const postStopStatus = (audioRecorder as any).getStatus?.();
    const uri = audioRecorder.uri || postStopStatus?.url || preStopStatus?.url || null;
    const durationMillis = Math.max(
      Number(postStopStatus?.durationMillis || 0),
      Number(preStopStatus?.durationMillis || 0),
      recordSecondsRef.current * 1000
    );
    const fileSize = Number(postStopStatus?.fileSize ?? preStopStatus?.fileSize ?? -1);
    const durationSecs = Math.max(recordSecondsRef.current, Math.round(durationMillis / 1000));
    const durationLabel = formatDuration(durationSecs);
    const typedContext = voiceNoteText.trim();

    console.log('[VoiceSTT] Recording stopped:', { uri, durationMillis, fileSize, stopError });

    if (stopError && !uri) {
      if (mountedRef.current) {
        setBanner(`Recording stopped with an error: ${stopError}`);
        setIsTranscribing(false);
      }
      isStoppingRef.current = false;
      return null;
    }

    if (!uri) {
      if (mountedRef.current) {
        setBanner('No audio file was captured. Please check microphone access and try again.');
        setIsTranscribing(false);
      }
      isStoppingRef.current = false;
      return null;
    }

    if (durationMillis < 350 || fileSize === 0) {
      if (mountedRef.current) {
        setBanner('Recording was too short or empty. Hold/speak for at least 1 second and try again.');
        setIsTranscribing(false);
      }
      isStoppingRef.current = false;
      return null;
    }

    try {
      const uploadMeta = inferAudioUploadMeta(uri);
      const formData = new FormData();
      formData.append('title', `${safetyMode === 'silent' ? 'Silent' : 'Siren'} Mobile Voice Note (${durationLabel})`);
      formData.append('duration', durationLabel);
      formData.append('notes', `Recorded in ${safetyMode} mode`);
      formData.append('manual_transcript', typedContext);
      formData.append('language', sttLanguage);
      if (Platform.OS === 'web') {
        const localFileRes = await fetch(uri);
        if (!localFileRes.ok) {
          throw new Error('Could not read recorded audio data in browser.');
        }
        const blob = await localFileRes.blob();
        if (blob.size === 0) {
          if (mountedRef.current) {
            setBanner('Recorded audio file was empty (0 bytes). Please try speaking again.');
          }
          return null;
        }
        formData.append('file', blob, uploadMeta.name);
      } else {
        formData.append('file', {
          uri,
          name: uploadMeta.name,
          type: uploadMeta.type,
        } as any);
      }

      const recRes = await apiUpload<TranscriptionResponse>('/api/recordings', formData, 60000);

      const stt = recRes?.transcription;
      const recognizedText = stt?.text?.trim() || '';
      const speechDetected = stt?.speech_detected ?? Boolean(recognizedText);
      const detectedLang = stt?.language || sttLanguage;
      console.log('[VoiceSTT] Server transcription:', stt);

      if (!mountedRef.current) return recognizedText || null;

      if (stt?.status === 'error') {
        lastRecordErrorRef.current = stt.error || 'Speech recognition service failed.';
        setBanner(stt.error || 'Speech recognition service failed. Please try again.');
        return null;
      }

      const finalText = recognizedText || typedContext;
      let analysisResult: any = null;

      if (!speechDetected && !recognizedText) {
        lastUploadResultRef.current = {
          recordingId: recRes.recording_id,
          transcript: '',
          aiAnalysis: null,
          durationSeconds: durationSecs,
        };
        if (localStopRemoteId) {
          await apiFetch(`/api/iot/remote-recording/${localStopRemoteId}/ack`, {
            method: 'POST',
            body: JSON.stringify({
              status: 'completed',
              duration_seconds: durationSecs,
              recording_id: recRes.recording_id,
              transcript: '',
            }),
          }).catch(() => {});
        }
        setBanner('No speech detected in the recording. Please speak clearly into the microphone and try again.');
        await loadAll();
        return null;
      }

      if (speechDetected && recognizedText) {
        setLastTranscript({ text: recognizedText, language: detectedLang });
        setVoiceNoteText((prev) => {
          const existing = prev.trim();
          if (!existing || existing === recognizedText) return recognizedText;
          return `${existing}\n${recognizedText}`;
        });
      }

      if (!opts?.skipAnalyze && finalText) {
        analysisResult = await apiFetch<any>('/api/detection/analyze', {
          method: 'POST',
          body: JSON.stringify({
            title: `${safetyMode === 'silent' ? 'Silent' : 'Siren'} Mobile Voice Note (${durationLabel})`,
            transcript: finalText,
            recording_id: recRes.recording_id,
            mode: safetyMode,
            use_local_ai: true,
          }),
          timeoutMs: 45000,
        }).catch((err) => {
          console.warn('[VoiceSTT] Analysis request failed:', err?.message || err);
          return null;
        });
        if (analysisResult && mountedRef.current) setVoiceResult(analysisResult);
      }

      lastUploadResultRef.current = {
        recordingId: recRes.recording_id,
        transcript: finalText,
        aiAnalysis: analysisResult,
        durationSeconds: durationSecs,
      };
      if (localStopRemoteId) {
        await apiFetch(`/api/iot/remote-recording/${localStopRemoteId}/ack`, {
          method: 'POST',
          body: JSON.stringify({
            status: 'completed',
            duration_seconds: durationSecs,
            recording_id: recRes.recording_id,
            transcript: finalText,
            ai_analysis: analysisResult,
          }),
        }).catch(() => {});
      }

      if (mountedRef.current) {
        setBanner(
          speechDetected
            ? `Speech transcribed (${detectedLang.toUpperCase()}) and saved.`
            : 'Recording saved with your written context (no speech detected in audio).'
        );
        await loadAll();
      }
      return finalText || null;
    } catch (e: any) {
      console.error('[VoiceSTT] Upload/transcription error:', e);
      lastRecordErrorRef.current = e?.message || 'Unable to transcribe audio.';
      if (localStopRemoteId) {
        await apiFetch(`/api/iot/remote-recording/${localStopRemoteId}/ack`, {
          method: 'POST',
          body: JSON.stringify({
            status: 'failed',
            duration_seconds: durationSecs,
            error_message: lastRecordErrorRef.current,
          }),
        }).catch(() => {});
      }
      if (mountedRef.current) {
        setBanner(e?.message || 'Unable to transcribe audio. Check your connection and try again.');
      }
      return null;
    } finally {
      isStoppingRef.current = false;
      if (mountedRef.current) {
        setIsTranscribing(false);
      }
    }
  };

  const activateSiren = () => {
    Alert.alert(
      'Confirm Siren Mode',
      'Siren Mode plays a loud alert and is never triggered automatically. Activate now?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Activate', style: 'destructive', onPress: () => { setSafetyMode('siren'); setSirenActive(true); } },
      ]
    );
  };

  const askCoach = async (q: string) => {
    if (!q.trim()) return;
    setCoachBusy(true);
    try {
      const res = await apiFetch<any>('/api/wellbeing/ai-coach', {
        method: 'POST',
        body: JSON.stringify({ question: q, timeframe: 'daily' }),
      });
      setCoachReply(res);
      setCoachQuestion('');
    } catch (e: any) {
      setBanner(e.message || 'Unable to reach Malaysia Support Guide.');
    } finally {
      setCoachBusy(false);
    }
  };

  // --- 1. HOME SCREEN ---
  const renderHomeScreen = ({ navigation }: any) => (
    <ScrollView contentContainerStyle={styles.scroll}>
      {/* Primary Private Dispatch Card */}
      <View style={styles.card}>
        <Text style={styles.heroTitleDark}>You are in a safe space, {user.name}. Log what happened when ready.</Text>
        <Text style={styles.meta}>Everything recorded here stays isolated to your private account.</Text>
        <View style={styles.modeRow}>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => {
              setSafetyTab('monitor');
              setLogMode('journal');
              navigation.navigate('Safety');
            }}
          >
            <Plus size={15} color="#fff" />
            <Text style={styles.btnTxtWhite}>Log Incident</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.tintBtn}
            onPress={() => {
              setSafetyTab('monitor');
              setLogMode('voice');
              navigation.navigate('Safety');
            }}
          >
            <Mic size={15} color="#1e3a8a" />
            <Text style={styles.btnTxtBlue}>Voice Note</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity style={styles.bandLaunchBtn} onPress={() => navigation.navigate('Band')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Watch size={16} color="#38bdf8" />
            <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>Novelist Safety Band (IoT &amp; Wearable)</Text>
          </View>
          <Text style={{ color: '#93c5fd', fontSize: 12, fontWeight: '700' }}>Open →</Text>
        </TouchableOpacity>
      </View>

      {/* Talian Kasih 15999 Strip */}
      <View style={styles.talianStrip}>
        <View style={{ flex: 1 }}>
          <Text style={styles.talianTitle}>Talian Kasih · 24/7</Text>
          <Text style={styles.talianSub}>Free, confidential Malaysia support</Text>
        </View>
        <TouchableOpacity
          style={{ paddingHorizontal: 8, paddingVertical: 6 }}
          onPress={() => {
            setSupportTab('helplines');
            navigation.navigate('Support');
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: '700', color: '#0f766e' }}>All Helplines</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.talianBtn} onPress={() => Linking.openURL('tel:15999')}>
          <Phone size={14} color="#fff" />
          <Text style={styles.btnTxtWhite}>15999</Text>
        </TouchableOpacity>
      </View>

      {/* Supportive Daily Message */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Heart size={15} color="#0f766e" fill="#99f6e4" />
            <Text style={{ fontSize: 12, fontWeight: '700', color: '#0f766e' }}>A Gentle Reminder</Text>
          </View>
          <TouchableOpacity onPress={pickDailyMessage} hitSlop={8}>
            <RefreshCw size={15} color="#475569" />
          </TouchableOpacity>
        </View>
        <Text style={{ fontSize: 16, fontWeight: '500', color: '#0f172a', lineHeight: 23 }}>"{dailyMessage}"</Text>
      </View>

      {/* 5-Heart Wellbeing Shield */}
      {wellbeing && (
        <>
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>Safety &amp; Wellbeing Shield</Text>
              <Text style={styles.badge}>
                {wellbeing.hearts_remaining} / {wellbeing.hearts_max} Hearts
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {Array.from({ length: wellbeing.hearts_max }).map((_, idx) => {
                const intact = idx < wellbeing.hearts_remaining;
                return (
                  <View
                    key={idx}
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 18,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: intact ? '#f0fdfa' : wellbeing.hearts_remaining === 0 ? '#fff1f2' : '#f3f6fa',
                    }}
                  >
                    <Heart
                      size={18}
                      color={intact ? '#0f766e' : wellbeing.hearts_remaining === 0 ? '#be123c' : '#64748b'}
                      fill={intact ? '#0f766e' : 'none'}
                    />
                  </View>
                );
              })}
            </View>
            <Text style={styles.meta}>
              Emotional (-0.5), physical (-1.5), and high stress step hearts down; calmer check-ins restore them.
            </Text>
            <View style={styles.rowBetween}>
              <Text style={styles.meta}>
                Auto-alert at 0 hearts: <Text style={{ fontWeight: '700', color: '#0f172a' }}>{wellbeing.auto_alert_on_zero_hearts ? 'Enabled' : 'Off'}</Text>
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setSafetyTab('contacts');
                  navigation.navigate('Safety');
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#1d4ed8' }}>Manage</Text>
              </TouchableOpacity>
            </View>
          </View>

          <AbuseFrequencyChartMobile wellbeing={wellbeing} />

          {/* Daily Stress & Mood Check-In */}
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>Daily Stress &amp; Mood Check-In</Text>
              <TouchableOpacity style={styles.chipBtn} onPress={() => setCheckinOpen((v) => !v)}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#1e3a8a' }}>
                  {checkinOpen ? 'Hide' : 'Check In Today'}
                </Text>
              </TouchableOpacity>
            </View>
            {checkinOpen && (
              <View style={{ gap: 10 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {(['calm', 'hopeful', 'anxious', 'overwhelmed', 'hurt'] as const).map((m) => (
                    <TouchableOpacity
                      key={m}
                      onPress={() => setCheckinMood(m)}
                      style={[styles.chipBtn, checkinMood === m && { backgroundColor: '#1d4ed8', borderColor: '#1d4ed8' }]}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '600', color: checkinMood === m ? '#fff' : '#334155', textTransform: 'capitalize' }}>
                        {m}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={styles.rowBetween}>
                  <Text style={styles.meta}>Stress Level: {checkinStress}%</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {[20, 40, 60, 80, 100].map((val) => (
                      <TouchableOpacity
                        key={val}
                        onPress={() => setCheckinStress(val)}
                        style={[styles.chipBtn, checkinStress === val && { backgroundColor: '#0f766e', borderColor: '#0f766e' }]}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: checkinStress === val ? '#fff' : '#334155' }}>
                          {val}%
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
                <TextInput
                  style={styles.input}
                  placeholder="How was your day? (Optional)"
                  value={checkinNote}
                  onChangeText={setCheckinNote}
                />
                <TouchableOpacity
                  style={styles.smallBtn}
                  onPress={async () => {
                    try {
                      const res = await apiFetch<any>('/api/wellbeing/checkin', {
                        method: 'POST',
                        body: JSON.stringify({ mood: checkinMood, stress_level: checkinStress, reflection_note: checkinNote }),
                      });
                      setWellbeing(res);
                      setCheckinNote('');
                      setCheckinOpen(false);
                      setBanner(res.heart_alert_message || 'Daily check-in saved.');
                    } catch (e: any) {
                      setBanner(e.message || 'Could not save check-in.');
                    }
                  }}
                >
                  <Text style={styles.btnTxtWhite}>Save Daily Check-In</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* Malaysia Support Guide Card */}
          <View style={styles.card}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: '#0f766e' }}>
              Malaysia Support Guide · {wellbeing.ai_guidance?.headline}
            </Text>
            <Text style={styles.meta}>{wellbeing.ai_guidance?.summary}</Text>
            <TouchableOpacity
              style={styles.talianBtn}
              onPress={() => {
                setSupportTab('ai_guide');
                navigation.navigate('Support');
              }}
            >
              <Bot size={14} color="#fff" />
              <Text style={styles.btnTxtWhite}>Open AI Guide</Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      {/* Recent Entries (Top 3) */}
      {summary && (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Recent Entries</Text>
            <TouchableOpacity
              onPress={() => {
                setRecordsTab('history');
                navigation.navigate('Records');
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#1d4ed8' }}>
                View all ({summary.total_incidents})
              </Text>
            </TouchableOpacity>
          </View>
          {(summary.recent_incidents || []).slice(0, 3).map((inc: any) => (
            <View key={inc.incident_id} style={styles.subCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.badge}>{inc.incident_type.toUpperCase()}</Text>
                <Text style={styles.meta}>{inc.incident_date} • {inc.incident_time}</Text>
              </View>
              <Text style={styles.cardBody}>{inc.description}</Text>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );

  // --- 2. RECORDS SCREEN (History / Trends / Audio / Reports) ---
  const renderRecordsScreen = () => {
    const q = recordSearch.trim().toLowerCase();
    const filtered = incidents.filter(
      (i) =>
        (recordFilter === 'all' || i.incident_type === recordFilter) &&
        (!q || i.description.toLowerCase().includes(q) || (i.detected_phrases && i.detected_phrases.toLowerCase().includes(q)))
    );

    return (
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.pageTitle}>Records &amp; Evidence</Text>
        <View style={styles.segRow}>
          {(
            [
              { id: 'history', label: 'History' },
              { id: 'trends', label: 'Trends' },
              { id: 'audio', label: 'Audio' },
              { id: 'reports', label: 'Reports' },
            ] as const
          ).map((sub) => (
            <TouchableOpacity
              key={sub.id}
              onPress={() => setRecordsTab(sub.id)}
              style={[styles.segBtn, recordsTab === sub.id && styles.segBtnActiveBlue]}
            >
              <Text style={[styles.segTxt, recordsTab === sub.id && { color: '#fff' }]}>{sub.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {recordsTab === 'trends' && wellbeing && <AbuseFrequencyChartMobile wellbeing={wellbeing} />}

        {recordsTab === 'history' && (
          <View style={{ gap: 10 }}>
            <TextInput
              style={[styles.input, { backgroundColor: '#fff' }]}
              placeholder="Search entries or phrases..."
              value={recordSearch}
              onChangeText={setRecordSearch}
            />
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'psychological', label: 'Emotional' },
                  { id: 'physical', label: 'Physical' },
                ] as const
              ).map((f) => (
                <TouchableOpacity
                  key={f.id}
                  onPress={() => setRecordFilter(f.id)}
                  style={[styles.chipBtn, recordFilter === f.id && { backgroundColor: '#1d4ed8', borderColor: '#1d4ed8' }]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '600', color: recordFilter === f.id ? '#fff' : '#334155' }}>
                    {f.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {filtered.map((inc) => (
              <View key={inc.incident_id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.badge}>{inc.incident_type.toUpperCase()}</Text>
                  <TouchableOpacity
                    onPress={() =>
                      Alert.alert('Delete Entry?', 'Remove this incident from your private records?', [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Delete',
                          style: 'destructive',
                          onPress: async () => {
                            await apiFetch(`/api/incidents/${inc.incident_id}`, { method: 'DELETE' });
                            loadAll();
                          },
                        },
                      ])
                    }
                  >
                    <Trash2 size={16} color="#64748b" />
                  </TouchableOpacity>
                </View>
                <Text style={styles.meta}>{inc.incident_date} • {inc.incident_time} • {inc.reporting_status}</Text>
                <Text style={styles.cardBody}>{inc.description}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {inc.reporting_status === 'private' && (
                    <TouchableOpacity
                      style={styles.smallBtn}
                      onPress={async () => {
                        const r = await apiFetch<any>(`/api/reports/${inc.incident_id}/submit`, { method: 'POST' });
                        setBanner(`${r.submission_reference}: ${r.notice}`);
                        loadAll();
                      }}
                    >
                      <Text style={styles.btnTxtWhite}>Submit Official Report (Demo)</Text>
                    </TouchableOpacity>
                  )}
                  {inc.incident_type === 'physical' && (
                    <TouchableOpacity
                      style={[styles.smallBtn, { backgroundColor: '#be123c' }]}
                      onPress={async () => {
                        const r = await apiFetch<any>(`/api/contacts/notify-emergency?incident_id=${inc.incident_id}`, { method: 'POST' });
                        setBanner(`${r.note} (${r.notified.length} contact(s) queued)`);
                      }}
                    >
                      <Text style={styles.btnTxtWhite}>Notify Contacts (Simulated)</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ))}
          </View>
        )}

        {recordsTab === 'audio' && (
          <View style={{ gap: 10 }}>
            {recordings.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.meta}>No audio recordings saved yet.</Text>
              </View>
            ) : (
              recordings.map((rec) => (
                <View key={rec.recording_id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{rec.title}</Text>
                    <TouchableOpacity
                      onPress={async () => {
                        await apiFetch(`/api/recordings/${rec.recording_id}`, { method: 'DELETE' });
                        loadAll();
                      }}
                    >
                      <Trash2 size={16} color="#64748b" />
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.meta}>{rec.recording_date} • {rec.recording_time} • {rec.duration}</Text>
                  <Text style={styles.transcript}>{rec.transcription || 'No transcript available.'}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <TouchableOpacity
                      style={[
                        styles.chipBtn,
                        playingRecordingId === rec.recording_id && { backgroundColor: '#1d4ed8', borderColor: '#1d4ed8' },
                      ]}
                      onPress={() => handleTogglePlayRecording(rec.recording_id)}
                    >
                      {playingRecordingId === rec.recording_id ? (
                        <Square size={13} color="#fff" />
                      ) : (
                        <Play size={13} color="#1d4ed8" />
                      )}
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '600',
                          color: playingRecordingId === rec.recording_id ? '#fff' : '#1d4ed8',
                        }}
                      >
                        {playingRecordingId === rec.recording_id ? 'Stop' : 'Play Audio'}
                      </Text>
                    </TouchableOpacity>
                    <Text style={styles.meta}>
                      {playingRecordingId === rec.recording_id ? 'Playing…' : `Status: ${rec.recording_status}`}
                    </Text>
                  </View>
                  {rec.local_ai_report && <LocalAiReportCardMobile report={rec.local_ai_report} />}
                </View>
              ))
            )}
          </View>
        )}

        {recordsTab === 'reports' && (
          <View style={{ gap: 10 }}>
            {reports.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.meta}>No reports prepared or submitted yet.</Text>
              </View>
            ) : (
              reports.map((rep) => (
                <View key={rep.report_id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{rep.submission_reference}</Text>
                    <Text style={styles.badge}>{rep.submission_status}</Text>
                  </View>
                  <Text style={styles.meta}>
                    Victim: {rep.victim_name} • {rep.incident_date} {rep.incident_time} • {rep.incident_type}
                  </Text>
                  <Text style={styles.cardBody}>{rep.description}</Text>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>
    );
  };

  // --- 3. SUPPORT SCREEN (Helplines / AI Guide / Messages / Learn) ---
  const renderSupportScreen = () => {
    const activeGuidance = coachReply || wellbeing?.ai_guidance;
    return (
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.pageTitle}>Support &amp; Helplines</Text>
        <View style={styles.segRow}>
          {(
            [
              { id: 'helplines', label: 'Helplines' },
              { id: 'ai_guide', label: 'AI Guide' },
              { id: 'messages', label: 'Messages' },
              { id: 'learn', label: 'Learn' },
            ] as const
          ).map((sub) => (
            <TouchableOpacity
              key={sub.id}
              onPress={() => setSupportTab(sub.id)}
              style={[styles.segBtn, supportTab === sub.id && styles.segBtnActiveTeal]}
            >
              <Text style={[styles.segTxt, supportTab === sub.id && { color: '#fff' }]}>{sub.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {supportTab === 'helplines' && (
          <View style={{ gap: 10 }}>
            <View style={styles.dangerBox}>
              <AlertTriangle size={16} color="#be123c" />
              <Text style={{ flex: 1, fontSize: 12, color: '#be123c', lineHeight: 17 }}>
                Immediate Danger in Malaysia: Call 999 (PDRM) or 15999 (Talian Kasih 24/7). All lines support victims of any gender.
              </Text>
            </View>
            {MALAYSIA_HELPLINES.map((h) => (
              <View key={h.name} style={styles.card}>
                <Text style={styles.badge}>{h.category}</Text>
                <Text style={styles.cardTitle}>{h.name}</Text>
                <Text style={styles.meta}>{h.note}</Text>
                <TouchableOpacity style={styles.talianBtn} onPress={() => Linking.openURL(`tel:${h.phone.replace(/\s+/g, '')}`)}>
                  <Phone size={14} color="#fff" />
                  <Text style={styles.btnTxtWhite}>Call {h.phone}</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        {supportTab === 'ai_guide' && (
          <View style={{ gap: 10 }}>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{activeGuidance?.headline || 'Malaysia Support Guide'}</Text>
              <Text style={styles.cardBody}>{activeGuidance?.summary}</Text>
              {activeGuidance?.custom_reply ? (
                <View style={styles.aiReplyBox}>
                  <Text style={{ fontSize: 13, color: '#0f766e', lineHeight: 20 }}>{activeGuidance.custom_reply}</Text>
                  {activeGuidance.ai_available && (
                    <Text style={{ fontSize: 10, color: '#0f766e', marginTop: 6 }}>
                      Local Agent ({activeGuidance.model_used || 'qwen3.5:4b'})
                      {Array.isArray(activeGuidance.agent_tools_used) && activeGuidance.agent_tools_used.length > 0
                        ? ` • Tools: ${activeGuidance.agent_tools_used.join(', ')}`
                        : ''}
                    </Text>
                  )}
                </View>
              ) : null}
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#0f766e', marginTop: 4 }}>Recommended Steps in Malaysia</Text>
              {(activeGuidance?.action_steps || []).map((st: string, i: number) => (
                <View key={i} style={styles.subCard}>
                  <Text style={styles.cardBody}>{st}</Text>
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Ask Your Private Malaysia Guide</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {[
                  'My partner says I am overreacting',
                  'I am not ready to report to police',
                  'What are my rights under Malaysian law?',
                ].map((qp) => (
                  <TouchableOpacity key={qp} style={styles.chipBtn} disabled={coachBusy} onPress={() => askCoach(qp)}>
                    <Text style={{ fontSize: 11, fontWeight: '600', color: '#1e3a8a' }}>{qp}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Type your question..."
                  value={coachQuestion}
                  onChangeText={setCoachQuestion}
                />
                <TouchableOpacity style={styles.talianBtn} disabled={coachBusy} onPress={() => askCoach(coachQuestion)}>
                  <Text style={styles.btnTxtWhite}>{coachBusy ? '…' : 'Ask'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {supportTab === 'messages' && (
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(['all', 'saved'] as const).map((f) => (
                <TouchableOpacity
                  key={f}
                  onPress={() => setMsgFilter(f)}
                  style={[styles.chipBtn, msgFilter === f && { backgroundColor: '#0f766e', borderColor: '#0f766e' }]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '600', color: msgFilter === f ? '#fff' : '#334155', textTransform: 'capitalize' }}>
                    {f}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {messages
              .filter((m) => msgFilter === 'all' || m.is_saved)
              .map((m) => (
                <View key={m.message_id} style={[styles.card, styles.rowBetween]}>
                  <Text style={[styles.cardBody, { flex: 1 }]}>"{m.message_content}"</Text>
                  <TouchableOpacity
                    onPress={async () => {
                      await apiFetch(`/api/supportive-messages/${m.message_id}/toggle-save`, { method: 'POST' });
                      loadAll();
                    }}
                  >
                    <Bookmark size={18} color={m.is_saved ? '#1d4ed8' : '#94a3b8'} />
                  </TouchableOpacity>
                </View>
              ))}
          </View>
        )}

        {supportTab === 'learn' && (
          <View style={{ gap: 10 }}>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Understanding Abuse: It Can Happen to Anyone</Text>
              <Text style={styles.cardBody}>
                Abuse is not always visible. Physical injuries may be easier to recognize, but psychological and emotional abuse can remain hidden for a long time. Victims of any gender—women and men—deserve support without judgment.
              </Text>
            </View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Malaysia Domestic Violence Statistics</Text>
              <Text style={styles.meta}>Official reported police cases (PDRM / DOSM / KPWKM, 2023–Aug 2026*).</Text>
              <MalaysiaTrendChartMobile />
            </View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Global IPV (WHO) &amp; Male Victimization</Text>
              <Text style={styles.cardBody}>
                31.6% lifetime IPV or non-partner sexual violence (Women 15+, WHO). Reliable disaggregated data for male victims is limited due to underreporting and stigma—Novelist treats every user equally.
              </Text>
            </View>
          </View>
        )}
      </ScrollView>
    );
  };

  // --- 4. SAFETY SCREEN (Monitor & Log / Trusted Contacts) ---
  const renderSafetyScreen = () => (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.pageTitle}>Safety &amp; Logging</Text>
      <View style={styles.segRow}>
        {(
          [
            { id: 'monitor', label: 'Monitor & Log' },
            { id: 'contacts', label: 'Trusted Contacts' },
          ] as const
        ).map((sub) => (
          <TouchableOpacity
            key={sub.id}
            onPress={() => setSafetyTab(sub.id)}
            style={[styles.segBtn, safetyTab === sub.id && styles.segBtnActiveBlue]}
          >
            <Text style={[styles.segTxt, safetyTab === sub.id && { color: '#fff' }]}>{sub.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {safetyTab === 'monitor' ? (
        <View style={{ gap: 12 }}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>AI Engine &amp; Speech</Text>
            <Text style={styles.meta}>
              Active:{' '}
              {aiProviderState
                ? aiProviderState.effective_ai_provider === 'ilmu'
                  ? `ILMU API (${aiProviderState.effective_ai_model})`
                  : aiProviderState.effective_ai_provider === 'heuristic'
                  ? 'Rule-Based Only (0 API credits)'
                  : `Local AI (${aiProviderState.effective_ai_model})`
                : 'Auto (Local in Testing / ILMU in Cloud)'}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'local', label: 'Local AI (Free)' },
                  { id: 'ilmu', label: 'ILMU API' },
                  { id: 'heuristic', label: 'Rule-Based' },
                ] as const
              ).map((opt) => {
                const disabled =
                  aiProviderBusy ||
                  (opt.id === 'ilmu' && aiProviderState ? !aiProviderState.ilmu_configured : false);
                const active = (aiProviderState?.mode ?? 'auto') === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    disabled={disabled}
                    onPress={async () => {
                      setAiProviderBusy(true);
                      try {
                        const updated = await apiFetch<any>('/api/ai/provider', {
                          method: 'POST',
                          body: JSON.stringify({ mode: opt.id }),
                        });
                        setAiProviderState(updated);
                      } catch (err: any) {
                        setBanner(err?.message || 'Could not switch AI engine.');
                      } finally {
                        setAiProviderBusy(false);
                      }
                    }}
                    style={[
                      styles.chipBtn,
                      active && { backgroundColor: '#1d4ed8', borderColor: '#1d4ed8' },
                      disabled && !active && { opacity: 0.45 },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '600', color: active ? '#fff' : '#334155' }}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.segRow}>
            <TouchableOpacity
              onPress={() => setLogMode('journal')}
              style={[styles.segBtn, logMode === 'journal' && styles.segBtnActiveBlue]}
            >
              <Text style={[styles.segTxt, logMode === 'journal' && { color: '#fff' }]}>Written Incident Log</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setLogMode('voice')}
              style={[styles.segBtn, logMode === 'voice' && styles.segBtnActiveBlue]}
            >
              <Text style={[styles.segTxt, logMode === 'voice' && { color: '#fff' }]}>Voice Note &amp; Mode</Text>
            </TouchableOpacity>
          </View>

          {logMode === 'journal' ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Log an Incident Privately</Text>
              <Text style={styles.meta}>Write what happened in your own words. Evaluated locally by Qwen 3.5 4B.</Text>
              <TextInput
                style={[styles.input, { minHeight: 90, textAlignVertical: 'top' }]}
                multiline
                placeholder="Describe what happened, what was said, or anything you want to remember..."
                value={journalText}
                onChangeText={setJournalText}
              />
              <TouchableOpacity
                style={styles.smallBtn}
                disabled={journalBusy}
                onPress={async () => {
                  if (!journalText.trim()) return;
                  setJournalBusy(true);
                  try {
                    const res = await apiFetch<any>('/api/detection/analyze', {
                      method: 'POST',
                      body: JSON.stringify({
                        title: `${safetyMode === 'silent' ? 'Silent' : 'Siren'} Mobile Session`,
                        transcript: journalText,
                        mode: safetyMode,
                      }),
                    });
                    setJournalResult(res);
                    setJournalText('');
                    setBanner(res.heart_alert_message || 'Entry saved privately to your records.');
                    await loadAll();
                  } catch (e: any) {
                    setBanner(e.message || 'Could not save incident.');
                  } finally {
                    setJournalBusy(false);
                  }
                }}
              >
                <Text style={styles.btnTxtWhite}>{journalBusy ? 'Saving…' : 'Save Private Entry'}</Text>
              </TouchableOpacity>
              {journalResult?.local_ai_report && <LocalAiReportCardMobile report={journalResult.local_ai_report} />}
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Voice Capture &amp; Safety Mode</Text>
              <View style={styles.modeRow}>
                <TouchableOpacity
                  style={[styles.modeBtn, safetyMode === 'silent' && styles.modeBtnActive]}
                  onPress={() => { setSafetyMode('silent'); setSirenActive(false); }}
                >
                  <VolumeX size={15} color={safetyMode === 'silent' ? '#fff' : '#334155'} />
                  <Text style={{ fontSize: 12, fontWeight: '700', color: safetyMode === 'silent' ? '#fff' : '#334155' }}>
                    Silent Mode
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modeBtn, safetyMode === 'siren' && { backgroundColor: '#be123c', borderColor: '#be123c' }]}
                  onPress={activateSiren}
                >
                  <Volume2 size={15} color={safetyMode === 'siren' ? '#fff' : '#be123c'} />
                  <Text style={{ fontSize: 12, fontWeight: '700', color: safetyMode === 'siren' ? '#fff' : '#be123c' }}>
                    Siren Mode
                  </Text>
                </TouchableOpacity>
              </View>
              {sirenActive && (
                <View style={styles.sirenBanner}>
                  <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>SIREN ACTIVE (Simulated)</Text>
                  <TouchableOpacity onPress={() => { setSirenActive(false); setSafetyMode('silent'); }}>
                    <Text style={{ color: '#fff', textDecorationLine: 'underline', fontSize: 12 }}>Stop</Text>
                  </TouchableOpacity>
                </View>
              )}
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                {(
                  [
                    { id: 'auto', label: 'Auto (EN / BM)' },
                    { id: 'en', label: 'English' },
                    { id: 'ms', label: 'Bahasa Melayu' },
                  ] as const
                ).map((lang) => (
                  <TouchableOpacity
                    key={lang.id}
                    disabled={isRecording || isTranscribing}
                    onPress={() => setSttLanguage(lang.id)}
                    style={[
                      styles.chipBtn,
                      sttLanguage === lang.id && { backgroundColor: '#1d4ed8', borderColor: '#1d4ed8' },
                    ]}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '600', color: sttLanguage === lang.id ? '#fff' : '#334155' }}>
                      {lang.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TextInput
                style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
                multiline
                placeholder="Spoken transcript will appear here (or add optional written context)..."
                value={voiceNoteText}
                onChangeText={setVoiceNoteText}
              />
              {isRecording && (
                <Text style={styles.meta}>
                  Listening… {formatDuration(recordSeconds)}
                  {typeof recorderState.metering === 'number'
                    ? ` • Mic level: ${Math.max(0, Math.min(100, Math.round(((recorderState.metering + 60) / 60) * 100)))}%`
                    : ''}
                </Text>
              )}
              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  isRecording && { backgroundColor: '#be123c' },
                  isTranscribing && { opacity: 0.7 },
                ]}
                disabled={isTranscribing}
                onPress={() => (isRecording ? stopRecording() : startRecording())}
              >
                {isTranscribing ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : isRecording ? (
                  <Square size={16} color="#fff" />
                ) : (
                  <Mic size={16} color="#fff" />
                )}
                <Text style={styles.btnTxtWhite}>
                  {isTranscribing
                    ? 'Transcribing speech…'
                    : isRecording
                      ? `Stop & Save (${formatDuration(recordSeconds)})`
                      : 'Start Voice Note'}
                </Text>
              </TouchableOpacity>
              {lastTranscript && (
                <View style={{ gap: 4 }}>
                  <Text style={styles.badge}>TRANSCRIPT • {lastTranscript.language.toUpperCase()}</Text>
                  <Text style={styles.transcript}>{lastTranscript.text}</Text>
                </View>
              )}
              {voiceResult?.local_ai_report && <LocalAiReportCardMobile report={voiceResult.local_ai_report} />}
            </View>
          )}
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Add Trusted Contact</Text>
            <TextInput style={styles.input} placeholder="Name (e.g. Aisyah)" value={contactName} onChangeText={setContactName} />
            <TextInput style={styles.input} placeholder="Phone (+6012...)" value={contactPhone} onChangeText={setContactPhone} keyboardType="phone-pad" />
            <TextInput style={styles.input} placeholder="Relationship (Friend, Sibling...)" value={contactRel} onChangeText={setContactRel} />
            <TouchableOpacity style={styles.chipBtn} onPress={() => setContactExclude((v) => !v)}>
              <Text style={{ fontSize: 11, fontWeight: '600', color: contactExclude ? '#be123c' : '#334155' }}>
                {contactExclude ? '☑ Excluded from alerts (abuser-linked)' : '☐ Exclude from automatic emergency alerts'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.smallBtn}
              onPress={async () => {
                if (!contactName || !contactPhone) return;
                await apiFetch('/api/contacts', {
                  method: 'POST',
                  body: JSON.stringify({
                    contact_name: contactName,
                    phone_number: contactPhone,
                    relationship: contactRel || 'Friend',
                    exclude_abuser_linked: contactExclude,
                  }),
                });
                setContactName('');
                setContactPhone('');
                setContactExclude(false);
                loadAll();
              }}
            >
              <Text style={styles.btnTxtWhite}>Add Contact</Text>
            </TouchableOpacity>
          </View>

          {wellbeing && (
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>
                  Auto-Alert at 0 Hearts: {wellbeing.auto_alert_on_zero_hearts ? 'Enabled' : 'Off'}
                </Text>
                <TouchableOpacity
                  style={styles.chipBtn}
                  onPress={async () => {
                    const res = await apiFetch<any>('/api/wellbeing/settings', {
                      method: 'PATCH',
                      body: JSON.stringify({ auto_alert_on_zero_hearts: !wellbeing.auto_alert_on_zero_hearts }),
                    });
                    setWellbeing(res);
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#1d4ed8' }}>
                    {wellbeing.auto_alert_on_zero_hearts ? 'Turn Off' : 'Enable'}
                  </Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.meta}>
                When enabled, reaching 0/5 hearts queues simulated alerts to non-excluded trusted contacts.
              </Text>
            </View>
          )}

          {contacts.map((c) => (
            <View key={c.contact_id} style={styles.card}>
              <View style={styles.rowBetween}>
                <View>
                  <Text style={styles.cardTitle}>{c.contact_name}</Text>
                  <Text style={styles.meta}>{c.relationship} • {c.phone_number}</Text>
                  {c.exclude_abuser_linked === 1 && (
                    <Text style={{ fontSize: 11, color: '#be123c', fontWeight: '600', marginTop: 2 }}>
                      Excluded from alerts
                    </Text>
                  )}
                </View>
                <TouchableOpacity
                  onPress={async () => {
                    await apiFetch(`/api/contacts/${c.contact_id}`, { method: 'DELETE' });
                    loadAll();
                  }}
                >
                  <Trash2 size={16} color="#64748b" />
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                style={styles.chipBtn}
                onPress={async () => {
                  await apiFetch(`/api/contacts/${c.contact_id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ exclude_abuser_linked: c.exclude_abuser_linked !== 1 }),
                  });
                  loadAll();
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '600', color: '#334155' }}>
                  {c.exclude_abuser_linked === 1 ? 'Include in emergency alerts' : 'Exclude from emergency alerts'}
                </Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#f3f6fa' }} edges={['top']}>
      {/* Sticky Topbar matching Web Mobile Header */}
      <View style={styles.topHeader}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Shield size={18} color="#1d4ed8" />
          <Text style={{ fontSize: 16, fontWeight: '700', color: '#1e3a8a' }}>Novelist · Protected</Text>
        </View>
        <TouchableOpacity style={styles.quickExitPill} onPress={handleQuickExitPress}>
          <LogOut size={14} color="#be123c" />
          <Text style={{ color: '#be123c', fontSize: 12, fontWeight: '700' }}>Quick Exit</Text>
        </TouchableOpacity>
      </View>

      {banner ? (
        <View style={[styles.bannerBox, { marginHorizontal: 14, marginTop: 8 }]}>
          <Text style={styles.bannerTxt}>{banner}</Text>
          <TouchableOpacity onPress={() => setBanner('')}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#1e3a8a', textDecorationLine: 'underline' }}>Dismiss</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: '#1d4ed8',
          tabBarInactiveTintColor: '#475569',
          tabBarStyle: { backgroundColor: '#ffffff', borderTopColor: '#dbe4f0' },
        }}
      >
        <Tab.Screen name="Home" options={{ tabBarIcon: ({ color }) => <Home size={20} color={color} /> }}>
          {(props) => renderHomeScreen(props)}
        </Tab.Screen>
        <Tab.Screen name="Records" options={{ tabBarIcon: ({ color }) => <FileText size={20} color={color} /> }}>
          {() => renderRecordsScreen()}
        </Tab.Screen>
        <Tab.Screen name="Support" options={{ tabBarIcon: ({ color }) => <Heart size={20} color={color} /> }}>
          {() => renderSupportScreen()}
        </Tab.Screen>
        <Tab.Screen name="Safety" options={{ tabBarIcon: ({ color }) => <Shield size={20} color={color} /> }}>
          {() => renderSafetyScreen()}
        </Tab.Screen>
        <Tab.Screen name="Band" options={{ tabBarIcon: ({ color }) => <Watch size={20} color={color} /> }}>
          {() => (
            <SafetyBandTab
              contacts={contacts}
              isRecording={isRecording}
              recordSeconds={recordSeconds}
              onStartNativeRecording={startRecording}
              onStopNativeRecording={() => stopRecording({ skipAnalyze: true })}
              onDataChanged={loadAll}
              onBanner={setBanner}
              wsConnected={wsConnected}
              pairingInfo={pairingInfo}
              remoteRecordingEnabled={remoteRecordingEnabled}
              onToggleRemoteRecording={handleToggleRemoteRecording}
              onApprovePairingCode={(code) => handleApprovePairingCode(code, 'manual')}
              onRevokePairing={async () => {
                await apiFetch('/api/iot/pairing/revoke', { method: 'POST' }).catch(() => {});
                await refreshPairingStatus();
              }}
              remoteBandSignal={remoteBandSignal}
              diagnostics={diagnostics}
              onRunDiagnostics={runDiagnostics}
              apiBase={API_BASE}
              username={user.username}
            />
          )}
        </Tab.Screen>
      </Tab.Navigator>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#dbe4f0',
  },
  quickExitPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#fff1f2',
    borderWidth: 1,
    borderColor: '#fecdd3',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  scroll: { padding: 14, gap: 12 },
  bannerBox: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  bannerTxt: { flex: 1, fontSize: 12, color: '#1e3a8a' },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 15, borderWidth: 1, borderColor: '#dbe4f0', gap: 10 },
  subCard: { backgroundColor: '#f8fafc', borderRadius: 12, padding: 10, borderWidth: 1, borderColor: '#dbe4f0', gap: 4 },
  heroTitleDark: { fontSize: 18, fontWeight: '700', color: '#0f172a', lineHeight: 24 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  cardBody: { fontSize: 13, color: '#334155', lineHeight: 19 },
  pageTitle: { fontSize: 18, fontWeight: '700', color: '#0f172a' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  badge: { alignSelf: 'flex-start', backgroundColor: '#eff6ff', color: '#1d4ed8', fontSize: 10, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  meta: { fontSize: 12, color: '#475569', lineHeight: 17 },
  modeRow: { flexDirection: 'row', gap: 10 },
  primaryBtn: { flex: 1, backgroundColor: '#1d4ed8', borderRadius: 12, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  tintBtn: { flex: 1, backgroundColor: '#eff6ff', borderWidth: 1, borderColor: '#bfdbfe', borderRadius: 12, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  bandLaunchBtn: { backgroundColor: '#0f172a', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  btnTxtWhite: { color: '#fff', fontSize: 12, fontWeight: '700' },
  btnTxtBlue: { color: '#1e3a8a', fontSize: 12, fontWeight: '700' },
  talianStrip: { backgroundColor: '#f0fdfa', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: '#99f6e4', flexDirection: 'row', alignItems: 'center', gap: 8 },
  talianTitle: { fontSize: 13, fontWeight: '700', color: '#0f766e' },
  talianSub: { fontSize: 11, color: '#115e59' },
  talianBtn: { backgroundColor: '#0f766e', borderRadius: 20, paddingVertical: 9, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  segRow: { flexDirection: 'row', backgroundColor: '#fff', borderRadius: 12, padding: 3, borderWidth: 1, borderColor: '#dbe4f0' },
  segBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 9 },
  segBtnActiveBlue: { backgroundColor: '#1d4ed8' },
  segBtnActiveTeal: { backgroundColor: '#0f766e' },
  segTxt: { fontSize: 11, fontWeight: '700', color: '#475569' },
  chipBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc', alignSelf: 'flex-start' },
  smallBtn: { backgroundColor: '#1d4ed8', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center', alignSelf: 'flex-start' },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, backgroundColor: '#fff' },
  transcript: { backgroundColor: '#f3f6fa', padding: 10, borderRadius: 10, fontSize: 12, color: '#334155', lineHeight: 18 },
  dangerBox: { backgroundColor: '#fff1f2', borderWidth: 1, borderColor: '#fecdd3', borderRadius: 14, padding: 12, flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  aiReplyBox: { backgroundColor: '#f0fdfa', borderWidth: 1, borderColor: '#99f6e4', borderRadius: 12, padding: 12 },
  modeBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: '#cbd5e1' },
  modeBtnActive: { backgroundColor: '#1d4ed8', borderColor: '#1d4ed8' },
  sirenBanner: { backgroundColor: '#be123c', padding: 10, borderRadius: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },

});
