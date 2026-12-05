import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import {
  Bookmark,
  Heart,
  History,
  Home,
  LogOut,
  Mic,
  Phone,
  Play,
  RefreshCw,
  Shield,
  Square,
  Trash2,
  User,
  Volume2,
  VolumeX,
  Watch,
  Bluetooth,
} from 'lucide-react-native';
import { apiFetch, getLastDailyMessageIndex, setLastDailyMessageIndex, syncOfflineIncidents, type UserSession } from '../api';
import { SafetyBandBleGateway, type BandBleEvent, type ScannedBandDevice } from '../ble/safetyBandBle';
import { DAILY_SUPPORTIVE_MESSAGES, MALAYSIA_HELPLINES } from '../data';

const Tab = createBottomTabNavigator();

interface ProtectedTabsProps {
  user: UserSession;
  onQuickExit: () => void;
}

export const ProtectedTabs: React.FC<ProtectedTabsProps> = ({ user, onQuickExit }) => {
  const [summary, setSummary] = useState<any>(null);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [recordings, setRecordings] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [wellbeing, setWellbeing] = useState<any>(null);
  const [banner, setBanner] = useState('');
  const [dailyMessage, setDailyMessage] = useState<string>(DAILY_SUPPORTIVE_MESSAGES[0]);

  // Daily Check-in state
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [checkinMood, setCheckinMood] = useState<'calm' | 'hopeful' | 'anxious' | 'overwhelmed' | 'hurt'>('calm');
  const [checkinStress, setCheckinStress] = useState(40);
  const [checkinNote, setCheckinNote] = useState('');

  // Malaysia AI Support Guide state
  const [coachQuestion, setCoachQuestion] = useState('');
  const [coachReply, setCoachReply] = useState<any>(null);
  const [coachBusy, setCoachBusy] = useState(false);

  // Written Incident Log + Local AI Report state
  const [journalText, setJournalText] = useState('');
  const [journalResult, setJournalResult] = useState<any>(null);
  const [journalBusy, setJournalBusy] = useState(false);
  const [reports, setReports] = useState<any[]>([]);
  const [recordFilter, setRecordFilter] = useState<'all' | 'psychological' | 'physical'>('all');
  const [recordSearch, setRecordSearch] = useState('');
  const [msgFilter, setMsgFilter] = useState<'all' | 'saved'>('all');
  const [trendScale, setTrendScale] = useState<'daily' | 'monthly'>('daily');
  const [showTrendTable, setShowTrendTable] = useState(false);

  const pickDailyMessage = async () => {
    const lastIdx = await getLastDailyMessageIndex();
    const candidates = DAILY_SUPPORTIVE_MESSAGES.map((_, i) => i).filter((i) => i !== lastIdx);
    const nextIdx = candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
    await setLastDailyMessageIndex(nextIdx);
    setDailyMessage(DAILY_SUPPORTIVE_MESSAGES[nextIdx]);
  };

  // Audio Recording State (expo-audio)
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [safetyMode, setSafetyMode] = useState<'silent' | 'siren'>('silent');
  const [sirenActive, setSirenActive] = useState(false);

  // New Contact
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  // Safety Band BLE Gateway State
  const bleGatewayRef = useRef<SafetyBandBleGateway | null>(null);
  if (!bleGatewayRef.current) {
    bleGatewayRef.current = new SafetyBandBleGateway();
  }
  const [bandDeviceId, setBandDeviceId] = useState<number | null>(null);
  const [bandMode, setBandMode] = useState<'simulation' | 'real'>('simulation');
  const [bandConnected, setBandConnected] = useState(false);
  const [bandBattery, setBandBattery] = useState(88);
  const [bandScanning, setBandScanning] = useState(false);
  const [scannedBands, setScannedBands] = useState<ScannedBandDevice[]>([]);
  const [bandLog, setBandLog] = useState<string[]>([]);
  const isRecordingRef = useRef(false);
  isRecordingRef.current = isRecording;

  const loadAll = async () => {
    try {
      await syncOfflineIncidents();
      const [sum, inc, rec, rep, con, msg, wb] = await Promise.all([
        apiFetch('/api/dashboard/summary'),
        apiFetch<any[]>('/api/incidents'),
        apiFetch<any[]>('/api/recordings'),
        apiFetch<any[]>('/api/reports').catch(() => []),
        apiFetch<any[]>('/api/contacts'),
        apiFetch<any[]>('/api/supportive-messages'),
        apiFetch<any>('/api/wellbeing/status').catch(() => null),
      ]);
      setSummary(sum);
      setIncidents(inc);
      setRecordings(rec);
      setReports(rep);
      setContacts(con);
      setMessages(msg);
      if (wb) setWellbeing(wb);
      // Sync registered Safety Band device from backend
      try {
        const iotDevices = await apiFetch<any[]>('/api/iot/devices');
        if (iotDevices.length > 0) {
          setBandDeviceId(iotDevices[0].device_id);
          setBandBattery(iotDevices[0].battery_percent ?? 88);
        }
      } catch {
        // Non-blocking if offline
      }
    } catch (e: any) {
      setBanner(e.message || 'Offline or server unreachable');
    }
  };

  useEffect(() => {
    pickDailyMessage();
    loadAll();
  }, []);

  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  const startRecording = async () => {
    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Microphone Permission', 'Microphone access is required only when you start a safety session.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setRecordSeconds(0);
      setIsRecording(true);
    } catch (err: any) {
      Alert.alert('Recording Error', err.message || 'Could not start recording.');
    }
  };

  const stopRecording = async () => {
    if (!isRecording) return;
    setIsRecording(false);
    await audioRecorder.stop();
    const uri = audioRecorder.uri;

    if (uri) {
      try {
        const formData = new FormData();
        formData.append('title', `${safetyMode === 'silent' ? 'Silent' : 'Siren'} Mobile Session`);
        formData.append('duration', `00:${String(recordSeconds).padStart(2, '0')}`);
        formData.append('notes', `Recorded in ${safetyMode} mode`);
        formData.append('file', { uri, name: 'session.m4a', type: 'audio/m4a' } as any);
        await apiFetch('/api/recordings', { method: 'POST', body: formData });
        setBanner('Recording saved and transcribed.');
        await loadAll();
      } catch (e: any) {
        setBanner(e.message || 'Saved locally; upload failed.');
      }
    }
  };

  const appendBandLog = (entry: string) => {
    const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setBandLog((prev) => [`[${ts}] ${entry}`, ...prev].slice(0, 20));
  };

  const handleBandEvent = async (evt: BandBleEvent, sourceMode: 'simulation' | 'real') => {
    appendBandLog(`Event: ${evt.evt} (${sourceMode})`);

    if (evt.evt === 'RECORD_TOGGLE') {
      if (isRecordingRef.current) {
        await stopRecording();
        await bleGatewayRef.current?.sendCommand('LED_RECORD_OFF');
        if (bandDeviceId) {
          await apiFetch('/api/iot/events', {
            method: 'POST',
            body: JSON.stringify({
              device_id: bandDeviceId,
              event_type: 'recording_stopped',
              source_mode: sourceMode,
              summary: 'Mobile recording stopped via Safety Band button.',
            }),
          }).catch(() => {});
        }
      } else {
        await startRecording();
        await bleGatewayRef.current?.sendCommand('LED_RECORD_ON');
        if (bandDeviceId) {
          await apiFetch('/api/iot/events', {
            method: 'POST',
            body: JSON.stringify({
              device_id: bandDeviceId,
              event_type: 'recording_started',
              source_mode: sourceMode,
              summary: 'Mobile recording started via Safety Band button.',
            }),
          }).catch(() => {});
        }
      }
      return;
    }

    if (evt.evt === 'SOS_HOLD_3S' || evt.evt === 'FALL_POSSIBLE') {
      const isFall = evt.evt === 'FALL_POSSIBLE';
      let createdEventId: number | null = null;
      if (bandDeviceId) {
        try {
          const res = await apiFetch<any>('/api/iot/events', {
            method: 'POST',
            body: JSON.stringify({
              device_id: bandDeviceId,
              event_type: isFall ? 'fall_detected' : 'sos_triggered',
              source_mode: sourceMode,
              summary: isFall
                ? 'Possible fall detected by ESP32 IMU (prototype heuristic).'
                : 'SOS held for 3s on Novelist Safety Band.',
              payload: evt,
            }),
          });
          if (res.duplicate_suppressed) {
            appendBandLog('Duplicate SOS suppressed.');
            return;
          }
          createdEventId = res.event_id;
        } catch {
          setBanner('Network unavailable: could not sync band emergency event to server.');
        }
      }

      Alert.alert(
        isFall ? 'Possible Fall Detected' : 'Emergency SOS Activated',
        isFall
          ? 'The Novelist Safety Band detected a sudden impact and orientation change (prototype only — not medically validated). Are you OK?'
          : 'An emergency SOS was triggered by the Novelist Safety Band. Confirm to notify vetted trusted contacts or cancel now.',
        [
          {
            text: isFall ? "I'm OK (Cancel)" : 'Cancel SOS',
            style: 'cancel',
            onPress: async () => {
              await bleGatewayRef.current?.sendCommand('HAPTIC_CANCEL');
              if (createdEventId) {
                await apiFetch(`/api/iot/events/${createdEventId}/cancel`, {
                  method: 'POST',
                  body: JSON.stringify({ reason: isFall ? "User tapped I'm OK" : 'User cancelled SOS' }),
                }).catch(() => {});
              }
              appendBandLog(isFall ? 'Fall alert cancelled by user.' : 'SOS cancelled by user.');
            },
          },
          {
            text: isFall ? 'Request Help' : 'Send Alert',
            style: 'destructive',
            onPress: async () => {
              await bleGatewayRef.current?.sendCommand('HAPTIC_SOS');
              if (createdEventId) {
                try {
                  const confirmRes = await apiFetch<any>(`/api/iot/events/${createdEventId}/confirm`, {
                    method: 'POST',
                    body: JSON.stringify({}),
                  });
                  setBanner(`${confirmRes.delivery_status.toUpperCase()}: ${confirmRes.notice}`);
                  appendBandLog(`Alert delivery status: ${confirmRes.delivery_status}`);
                } catch (e: any) {
                  setBanner(`Alert failed: ${e.message || 'Network error'}`);
                }
              }
            },
          },
        ]
      );
    }
  };

  const scanForHardwareBands = async () => {
    const gw = bleGatewayRef.current;
    if (!gw?.isNativeBleAvailable()) {
      Alert.alert(
        'Expo Development Build Required',
        'Native BLE (react-native-ble-plx) is not available in Expo Go. Build an Expo Development Build (eas build --profile development) to pair a physical ESP32 band, or continue testing in Simulation Mode.'
      );
      return;
    }
    setBandScanning(true);
    setScannedBands([]);
    try {
      await gw.scanForBands((d) => {
        setScannedBands((prev) => (prev.some((x) => x.id === d.id) ? prev : [...prev, d]));
      });
    } catch (e: any) {
      setBanner(e.message || 'BLE scan failed.');
    } finally {
      setBandScanning(false);
    }
  };

  const connectHardwareBand = async (scanned: ScannedBandDevice) => {
    const gw = bleGatewayRef.current;
    if (!gw) return;
    try {
      const info = await gw.connect(scanned.id, {
        onEvent: (evt) => handleBandEvent(evt, 'real'),
        onBattery: (pct) => setBandBattery(pct),
        onDisconnected: (reason) => {
          setBandConnected(false);
          appendBandLog(reason);
          setBanner('Safety Band BLE disconnected.');
        },
      });
      setBandMode('real');
      setBandConnected(true);
      appendBandLog(`Connected via BLE: ${info.deviceIdentifier} (v${info.firmware})`);
      const reg = await apiFetch<any>('/api/iot/devices/register', {
        method: 'POST',
        body: JSON.stringify({
          device_identifier: info.deviceIdentifier,
          device_name: scanned.name,
          firmware_version: info.firmware,
          mode: 'real',
        }),
      });
      setBandDeviceId(reg.device_id);
    } catch (e: any) {
      setBanner(e.message || 'Could not connect to Safety Band.');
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

  const HomeScreen = () => (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.hero}>
        <View style={styles.rowBetween}>
          <Text style={styles.heroTitle}>Welcome, {user.name.split(' ')[0]}</Text>
          <TouchableOpacity style={styles.quickExit} onPress={onQuickExit}>
            <LogOut size={14} color="#be123c" />
            <Text style={styles.quickExitText}>Quick Exit</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.heroSub}>Private, calming space. Quick Exit returns to the reader.</Text>
      </View>

      {banner ? <Text style={styles.banner}>{banner}</Text> : null}

      {/* Daily Supportive Message Card */}
      <View style={styles.dailyCard}>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Heart size={16} color="#0f766e" fill="#99f6e4" />
            <Text style={styles.dailyLabel}>A Gentle Reminder</Text>
          </View>
          <TouchableOpacity onPress={pickDailyMessage} hitSlop={8} accessibilityLabel="Refresh supportive message">
            <RefreshCw size={15} color="#0f766e" />
          </TouchableOpacity>
        </View>
        <Text style={styles.dailyText}>"{dailyMessage}"</Text>
      </View>

      {/* Talian Kasih 15999 Quick-Call Strip */}
      <View style={styles.talianStrip}>
        <View style={{ flex: 1 }}>
          <Text style={styles.talianTitle}>Talian Kasih · 24/7</Text>
          <Text style={styles.talianSub}>Free, confidential Malaysia support</Text>
        </View>
        <TouchableOpacity style={styles.talianBtn} onPress={() => Linking.openURL('tel:15999')}>
          <Phone size={14} color="#fff" />
          <Text style={styles.smallBtnText}>15999</Text>
        </TouchableOpacity>
      </View>

      {/* 5-Heart Wellbeing Shield */}
      {wellbeing && (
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
                    width: 34,
                    height: 34,
                    borderRadius: 17,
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
            Emotional: {wellbeing.breakdown?.emotional_count ?? 0} • Physical: {wellbeing.breakdown?.physical_count ?? 0} • Latest stress: {wellbeing.breakdown?.latest_stress ?? 0}%
          </Text>
        </View>
      )}

      {/* Daily Stress & Mood Check-In */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Daily Stress &amp; Mood Check-In</Text>
          <TouchableOpacity onPress={() => setCheckinOpen((v) => !v)}>
            <Text style={{ color: '#1d4ed8', fontSize: 12, fontWeight: '700' }}>
              {checkinOpen ? 'Hide' : 'Check In'}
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
                  style={[
                    styles.catPillSmall,
                    checkinMood === m && { backgroundColor: '#1d4ed8', borderColor: '#1d4ed8' },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '600', color: checkinMood === m ? '#fff' : '#334155', textTransform: 'capitalize' }}>
                    {m}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={styles.meta}>Stress Level: {checkinStress}%</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {[20, 40, 60, 80].map((val) => (
                  <TouchableOpacity
                    key={val}
                    onPress={() => setCheckinStress(val)}
                    style={[
                      styles.catPillSmall,
                      checkinStress === val && { backgroundColor: '#0f766e', borderColor: '#0f766e' },
                    ]}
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
                    body: JSON.stringify({
                      mood: checkinMood,
                      stress_level: checkinStress,
                      reflection_note: checkinNote,
                    }),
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
              <Text style={styles.smallBtnText}>Save Daily Check-In</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <View style={styles.statsGrid}>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Incidents</Text>
          <Text style={styles.statVal}>{summary?.total_incidents ?? 0}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Recordings</Text>
          <Text style={styles.statVal}>{summary?.audio_recordings ?? 0}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Contacts</Text>
          <Text style={[styles.statVal, { color: '#059669' }]}>{summary?.trusted_contacts ?? 0}</Text>
        </View>
      </View>

      {/* Written Incident Log (with Local AI Analysis) */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Log an Incident Privately</Text>
        <Text style={styles.meta}>
          Write what happened in your own words. Analyzed locally by Qwen 3.5 4B when online.
        </Text>
        <TextInput
          style={[styles.input, { minHeight: 76, textAlignVertical: 'top' }]}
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
          <Text style={styles.smallBtnText}>{journalBusy ? 'Saving…' : 'Save Private Entry'}</Text>
        </TouchableOpacity>
        {journalResult?.local_ai_report && (
          <View style={styles.transcript}>
            <Text style={{ fontWeight: '700', color: '#0f172a', fontSize: 12 }}>
              Local AI Report ({journalResult.local_ai_report.ai_available ? 'Online' : 'Offline'})
            </Text>
            <Text style={{ fontSize: 12, color: '#334155', marginTop: 4 }}>
              {journalResult.local_ai_report.overall_summary}
            </Text>
          </View>
        )}
      </View>

      {/* Abuse Frequency & Stress Pattern (Full Chart + Table + Summary) */}
      {wellbeing && (() => {
        const series: any[] = trendScale === 'daily' ? (wellbeing.daily_series || []) : (wellbeing.monthly_series || []);
        const maxAbuse = Math.max(4, ...series.map((s) => (s.emotional || 0) + (s.physical || 0)));
        const chartW = 300;
        const chartH = 150;
        const padL = 24;
        const padR = 26;
        const padT = 12;
        const padB = 24;
        const plotW = chartW - padL - padR;
        const plotH = chartH - padT - padB;
        const stepX = series.length > 1 ? plotW / (series.length - 1) : 0;

        const stressPoints = series
          .map((s, idx) => {
            const x = series.length === 1 ? padL + plotW / 2 : padL + idx * stepX;
            const y = padT + plotH - ((s.stress_level || 0) / 100) * plotH;
            return `${x},${y}`;
          })
          .join(' ');

        return (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Abuse Frequency &amp; Stress Pattern</Text>
                <Text style={styles.meta}>
                  Tracks emotional &amp; physical incidents alongside stress—even when kept private.
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flexDirection: 'row', backgroundColor: '#f3f6fa', borderRadius: 10, padding: 3 }}>
                {(['daily', 'monthly'] as const).map((sc) => (
                  <TouchableOpacity
                    key={sc}
                    onPress={() => setTrendScale(sc)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 8,
                      backgroundColor: trendScale === sc ? '#ffffff' : 'transparent',
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: trendScale === sc ? '#0f172a' : '#475569', textTransform: 'capitalize' }}>
                      {sc}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {series.length > 0 && (
                <TouchableOpacity
                  onPress={() => setShowTrendTable((v) => !v)}
                  style={styles.catPillSmall}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#1e3a8a' }}>
                    {showTrendTable ? 'Hide table' : 'Data table'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Legend */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: '#1d4ed8' }} />
                <Text style={{ fontSize: 11, color: '#334155' }}>Emotional</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: '#be123c' }} />
                <Text style={{ fontSize: 11, color: '#334155' }}>Physical</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <View style={{ width: 12, height: 2, backgroundColor: '#0f766e' }} />
                <Text style={{ fontSize: 11, color: '#334155' }}>Stress %</Text>
              </View>
            </View>

            {series.length === 0 ? (
              <Text style={styles.meta}>Record a daily check-in or incident to view frequency trends.</Text>
            ) : (
              <View style={{ alignItems: 'center' }}>
                <Svg width="100%" height={chartH} viewBox={`0 0 ${chartW} ${chartH}`}>
                  {[0, 0.25, 0.5, 0.75, 1].map((frac, idx) => {
                    const y = padT + plotH * (1 - frac);
                    return (
                      <React.Fragment key={idx}>
                        <Line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke="#dbe4f0" strokeDasharray="3,3" strokeWidth="1" />
                        <SvgText x={padL - 4} y={y + 3} fontSize="8" fill="#475569" textAnchor="end">
                          {Math.round(maxAbuse * frac)}
                        </SvgText>
                        <SvgText x={chartW - padR + 4} y={y + 3} fontSize="8" fill="#0f766e" textAnchor="start">
                          {Math.round(100 * frac)}
                        </SvgText>
                      </React.Fragment>
                    );
                  })}

                  {series.map((s, idx) => {
                    const x = series.length === 1 ? padL + plotW / 2 : padL + idx * stepX;
                    const barW = Math.min(18, Math.max(8, plotW / Math.max(series.length * 2, 4)));
                    const emotH = ((s.emotional || 0) / maxAbuse) * plotH;
                    const physH = ((s.physical || 0) / maxAbuse) * plotH;
                    const emotY = padT + plotH - emotH;
                    const physY = emotY - physH;
                    return (
                      <React.Fragment key={s.period}>
                        {emotH > 0 && (
                          <Rect x={x - barW / 2} y={emotY} width={barW} height={emotH} fill="#1d4ed8" rx={2} />
                        )}
                        {physH > 0 && (
                          <Rect x={x - barW / 2} y={physY} width={barW} height={physH} fill="#be123c" rx={2} />
                        )}
                        {(idx === 0 || idx === series.length - 1 || series.length <= 5) && (
                          <SvgText x={x} y={chartH - 6} fontSize="8" fill="#475569" textAnchor="middle">
                            {s.period.slice(-5)}
                          </SvgText>
                        )}
                      </React.Fragment>
                    );
                  })}

                  {series.length > 1 && (
                    <Polyline fill="none" stroke="#0f766e" strokeWidth="2" points={stressPoints} />
                  )}
                  {series.map((s, idx) => {
                    const x = series.length === 1 ? padL + plotW / 2 : padL + idx * stepX;
                    const y = padT + plotH - ((s.stress_level || 0) / 100) * plotH;
                    return <Circle key={`dot-${s.period}`} cx={x} cy={y} r={3.5} fill="#ffffff" stroke="#0f766e" strokeWidth="2" />;
                  })}
                </Svg>
              </View>
            )}

            {showTrendTable && series.length > 0 && (
              <View style={{ borderWidth: 1, borderColor: '#dbe4f0', borderRadius: 10, overflow: 'hidden' }}>
                <View style={{ flexDirection: 'row', backgroundColor: '#f3f6fa', padding: 8 }}>
                  <Text style={{ flex: 1.4, fontSize: 11, fontWeight: '700', color: '#0f172a' }}>Period</Text>
                  <Text style={{ flex: 1, fontSize: 11, fontWeight: '700', color: '#0f172a' }}>Emot.</Text>
                  <Text style={{ flex: 1, fontSize: 11, fontWeight: '700', color: '#0f172a' }}>Phys.</Text>
                  <Text style={{ flex: 1, fontSize: 11, fontWeight: '700', color: '#0f172a' }}>Stress</Text>
                </View>
                {series.map((row) => (
                  <View key={row.period} style={{ flexDirection: 'row', padding: 8, borderTopWidth: 1, borderTopColor: '#e2e8f0' }}>
                    <Text style={{ flex: 1.4, fontSize: 11, color: '#334155' }}>{row.period}</Text>
                    <Text style={{ flex: 1, fontSize: 11, color: '#1d4ed8', fontWeight: '600' }}>{row.emotional}</Text>
                    <Text style={{ flex: 1, fontSize: 11, color: '#be123c', fontWeight: '600' }}>{row.physical}</Text>
                    <Text style={{ flex: 1, fontSize: 11, color: '#0f766e', fontWeight: '600' }}>{row.stress_level}%</Text>
                  </View>
                ))}
              </View>
            )}

            <View style={styles.statsGrid}>
              <View style={styles.statCard}>
                <Text style={styles.statLabel}>Emotional</Text>
                <Text style={[styles.statVal, { color: '#1d4ed8' }]}>{wellbeing.breakdown?.emotional_count ?? 0}</Text>
              </View>
              <View style={styles.statCard}>
                <Text style={styles.statLabel}>Physical</Text>
                <Text style={[styles.statVal, { color: '#be123c' }]}>{wellbeing.breakdown?.physical_count ?? 0}</Text>
              </View>
              <View style={styles.statCard}>
                <Text style={styles.statLabel}>Private</Text>
                <Text style={[styles.statVal, { color: '#0f172a' }]}>{wellbeing.breakdown?.private_unreported_count ?? 0}</Text>
              </View>
              <View style={styles.statCard}>
                <Text style={styles.statLabel}>Avg Stress</Text>
                <Text style={[styles.statVal, { color: '#0f766e' }]}>{wellbeing.breakdown?.avg_stress ?? 0}%</Text>
              </View>
            </View>
            {wellbeing.pattern_warning ? (
              <Text style={{ fontSize: 12, color: '#1e3a8a', backgroundColor: '#eff6ff', padding: 10, borderRadius: 10 }}>
                {wellbeing.pattern_warning}
              </Text>
            ) : null}
          </View>
        );
      })()}

      {/* Safety Session Controls */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Safety Monitoring Session</Text>
        <View style={styles.modeRow}>
          <TouchableOpacity
            style={[styles.modeBtn, safetyMode === 'silent' && styles.modeBtnActive]}
            onPress={() => { setSafetyMode('silent'); setSirenActive(false); }}
          >
            <VolumeX size={16} color={safetyMode === 'silent' ? '#fff' : '#581c87'} />
            <Text style={[styles.modeText, safetyMode === 'silent' && { color: '#fff' }]}>Silent Mode</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.modeBtn, safetyMode === 'siren' && { backgroundColor: '#e11d48', borderColor: '#e11d48' }]}
            onPress={activateSiren}
          >
            <Volume2 size={16} color={safetyMode === 'siren' ? '#fff' : '#e11d48'} />
            <Text style={[styles.modeText, safetyMode === 'siren' && { color: '#fff' }]}>Siren Mode</Text>
          </TouchableOpacity>
        </View>

        {sirenActive && (
          <View style={styles.sirenBanner}>
            <Text style={styles.sirenText}>SIREN ACTIVE (Simulated)</Text>
            <TouchableOpacity onPress={() => setSirenActive(false)}>
              <Text style={styles.sirenStop}>Stop</Text>
            </TouchableOpacity>
          </View>
        )}

        <TouchableOpacity
          style={[styles.recordBtn, isRecording && { backgroundColor: '#e11d48' }]}
          onPress={isRecording ? stopRecording : startRecording}
        >
          {isRecording ? <Square size={18} color="#fff" /> : <Mic size={18} color="#fff" />}
          <Text style={styles.recordBtnText}>
            {isRecording ? `Stop Recording (00:${String(recordSeconds).padStart(2, '0')})` : 'Start Authorized Recording'}
          </Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );

  const HistoryScreen = () => {
    const q = recordSearch.trim().toLowerCase();
    const filteredIncidents = incidents.filter(
      (i) =>
        (recordFilter === 'all' || i.incident_type === recordFilter) &&
        (!q ||
          i.description.toLowerCase().includes(q) ||
          (i.detected_phrases && i.detected_phrases.toLowerCase().includes(q)))
    );
    return (
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.pageTitle}>Records &amp; Evidence</Text>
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
              style={[
                styles.catPillSmall,
                recordFilter === f.id && { backgroundColor: '#1d4ed8', borderColor: '#1d4ed8' },
              ]}
            >
              <Text style={{ fontSize: 12, fontWeight: '600', color: recordFilter === f.id ? '#fff' : '#334155' }}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {filteredIncidents.map((inc) => (
          <View key={inc.incident_id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.badge}>{inc.incident_type.toUpperCase()}</Text>
              <TouchableOpacity onPress={async () => { await apiFetch(`/api/incidents/${inc.incident_id}`, { method: 'DELETE' }); loadAll(); }}>
                <Trash2 size={16} color="#94a3b8" />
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
                  <Text style={styles.smallBtnText}>Submit Official Report (Demo)</Text>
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
                  <Text style={styles.smallBtnText}>Notify Contacts (Simulated)</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        ))}

        {reports.length > 0 && (
          <>
            <Text style={[styles.pageTitle, { marginTop: 8 }]}>Prepared &amp; Submitted Reports</Text>
            {reports.map((rep) => (
              <View key={rep.report_id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>{rep.submission_reference}</Text>
                  <Text style={styles.badge}>{rep.submission_status}</Text>
                </View>
                <Text style={styles.meta}>{rep.incident_date} {rep.incident_time} • {rep.incident_type}</Text>
                <Text style={styles.cardBody}>{rep.description}</Text>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    );
  };

  const RecordingsScreen = () => (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.pageTitle}>Audio Recordings</Text>
      {recordings.map((rec) => (
        <View key={rec.recording_id} style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>{rec.title}</Text>
            <TouchableOpacity onPress={async () => { await apiFetch(`/api/recordings/${rec.recording_id}`, { method: 'DELETE' }); loadAll(); }}>
              <Trash2 size={16} color="#94a3b8" />
            </TouchableOpacity>
          </View>
          <Text style={styles.meta}>{rec.recording_date} • {rec.recording_time} • {rec.duration}</Text>
          <Text style={styles.transcript}>{rec.transcription || 'No transcript.'}</Text>
          <TouchableOpacity style={styles.playBtn} onPress={() => setBanner(`Playing ${rec.title}`)}>
            <Play size={14} color="#7e22ce" />
            <Text style={styles.playText}>Play Audio</Text>
          </TouchableOpacity>
        </View>
      ))}
    </ScrollView>
  );

  const askMobileCoach = async (q: string) => {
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
      setBanner(e.message || 'Unable to reach Malaysia AI Guide.');
    } finally {
      setCoachBusy(false);
    }
  };

  const SupportScreen = () => (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.pageTitle}>Malaysia AI Support Guide</Text>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>
          {(coachReply || wellbeing?.ai_guidance)?.headline || 'Private Malaysia Support Guide'}
        </Text>
        <Text style={styles.cardBody}>
          {(coachReply || wellbeing?.ai_guidance)?.custom_reply ||
            (coachReply || wellbeing?.ai_guidance)?.summary ||
            'Ask a question below for confidential, Malaysia-grounded guidance.'}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {['My partner says I am overreacting', 'I am not ready to report to police'].map((qp) => (
            <TouchableOpacity
              key={qp}
              style={styles.catPillSmall}
              disabled={coachBusy}
              onPress={() => askMobileCoach(qp)}
            >
              <Text style={{ fontSize: 11, fontWeight: '600', color: '#1e3a8a' }}>{qp}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            placeholder="Ask your private Malaysia guide..."
            value={coachQuestion}
            onChangeText={setCoachQuestion}
          />
          <TouchableOpacity
            style={styles.talianBtn}
            disabled={coachBusy}
            onPress={() => askMobileCoach(coachQuestion)}
          >
            <Text style={styles.smallBtnText}>{coachBusy ? '...' : 'Ask'}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Text style={[styles.pageTitle, { marginTop: 8 }]}>Malaysian Support &amp; Helplines</Text>
      {MALAYSIA_HELPLINES.map((h) => (
        <View key={h.name} style={styles.card}>
          <Text style={styles.badge}>{h.category}</Text>
          <Text style={styles.cardTitle}>{h.name}</Text>
          <Text style={styles.meta}>{h.note}</Text>
          <TouchableOpacity style={styles.callBtn} onPress={() => Linking.openURL(`tel:${h.phone.replace(/\s+/g, '')}`)}>
            <Phone size={14} color="#fff" />
            <Text style={styles.smallBtnText}>Call {h.phone}</Text>
          </TouchableOpacity>
        </View>
      ))}
      <Text style={[styles.pageTitle, { marginTop: 12 }]}>Supportive Messages</Text>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {(['all', 'saved'] as const).map((f) => (
          <TouchableOpacity
            key={f}
            onPress={() => setMsgFilter(f)}
            style={[styles.catPillSmall, msgFilter === f && { backgroundColor: '#0f766e', borderColor: '#0f766e' }]}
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
            <TouchableOpacity onPress={async () => { await apiFetch(`/api/supportive-messages/${m.message_id}/toggle-save`, { method: 'POST' }); loadAll(); }}>
              <Bookmark size={18} color={m.is_saved ? '#1d4ed8' : '#94a3b8'} />
            </TouchableOpacity>
          </View>
        ))}

      <Text style={[styles.pageTitle, { marginTop: 12 }]}>Understanding Abuse (Malaysia &amp; Global)</Text>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>It Can Happen to Anyone</Text>
        <Text style={styles.cardBody}>
          Abuse is not always physical—psychological and emotional abuse can remain hidden for a long time. Novelist treats victims of all genders equally.
        </Text>
        <Text style={styles.meta}>
          PDRM/DOSM Malaysia Reported Cases: 2023 (5,507) · 2024 (7,116) · 2025 (7,391) · 2026 Jan–Aug (5,278). WHO Global Lifetime IPV: 31.6%.
        </Text>
      </View>
    </ScrollView>
  );

  const BandScreen = () => (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.pageTitle}>Novelist Safety Band (BLE)</Text>
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>
            {bandMode === 'real' ? 'Real Device Mode (BLE)' : 'Simulation Mode'}
          </Text>
          <Text style={styles.badge}>
            {bandConnected ? 'CONNECTED' : bandMode === 'simulation' ? 'VIRTUAL READY' : 'DISCONNECTED'}
          </Text>
        </View>
        <Text style={styles.meta}>
          Battery: {bandBattery}% • Foreground BLE &amp; Microphone Gateway
        </Text>
        <Text style={styles.cardBody}>
          Native BLE requires an Expo Development Build with react-native-ble-plx. Simulation controls below trigger the exact same mobile recording (expo-av) and backend IoT workflows.
        </Text>
        <View style={styles.modeRow}>
          <TouchableOpacity style={styles.smallBtn} onPress={scanForHardwareBands} disabled={bandScanning}>
            <Text style={styles.smallBtnText}>{bandScanning ? 'Scanning BLE…' : 'Scan ESP32 Band'}</Text>
          </TouchableOpacity>
          {bandConnected && (
            <TouchableOpacity
              style={[styles.smallBtn, { backgroundColor: '#be123c' }]}
              onPress={async () => {
                await bleGatewayRef.current?.disconnect();
                setBandConnected(false);
                appendBandLog('Disconnected manually.');
              }}
            >
              <Text style={styles.smallBtnText}>Disconnect</Text>
            </TouchableOpacity>
          )}
        </View>
        {scannedBands.map((b) => (
          <TouchableOpacity key={b.id} style={styles.playBtn} onPress={() => connectHardwareBand(b)}>
            <Bluetooth size={14} color="#7e22ce" />
            <Text style={styles.playText}>Pair {b.name} ({b.rssi ?? '--'} dBm)</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Simulate Band Events on Phone</Text>
        <View style={{ gap: 8 }}>
          <TouchableOpacity
            style={styles.recordBtn}
            onPress={() => handleBandEvent({ evt: 'RECORD_TOGGLE' }, 'simulation')}
          >
            <Mic size={16} color="#fff" />
            <Text style={styles.recordBtnText}>
              {isRecording ? 'Band Button: Stop & Upload Recording' : 'Band Button: Start Native Recording'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.recordBtn, { backgroundColor: '#be123c' }]}
            onPress={() => handleBandEvent({ evt: 'SOS_HOLD_3S' }, 'simulation')}
          >
            <Text style={styles.recordBtnText}>Band Button: Hold SOS (3s)</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.recordBtn, { backgroundColor: '#ea580c' }]}
            onPress={() => handleBandEvent({ evt: 'FALL_POSSIBLE', peak_g: 3.4, tilt_deg: 76 }, 'simulation')}
          >
            <Text style={styles.recordBtnText}>Band IMU: Simulate Possible Fall</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Recent Band Activity</Text>
        {bandLog.length === 0 ? (
          <Text style={styles.meta}>No band events yet.</Text>
        ) : (
          bandLog.map((line, i) => (
            <Text key={i} style={styles.meta}>{line}</Text>
          ))
        )}
      </View>
    </ScrollView>
  );

  const ProfileScreen = () => (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.pageTitle}>Trusted Contacts</Text>
      <View style={styles.card}>
        <TextInput style={styles.input} placeholder="Contact Name" value={contactName} onChangeText={setContactName} />
        <TextInput style={styles.input} placeholder="Phone (+60...)" value={contactPhone} onChangeText={setContactPhone} keyboardType="phone-pad" />
        <TouchableOpacity
          style={styles.smallBtn}
          onPress={async () => {
            if (!contactName || !contactPhone) return;
            await apiFetch('/api/contacts', {
              method: 'POST',
              body: JSON.stringify({ contact_name: contactName, phone_number: contactPhone, relationship: 'Friend' }),
            });
            setContactName('');
            setContactPhone('');
            loadAll();
          }}
        >
          <Text style={styles.smallBtnText}>Add Trusted Contact</Text>
        </TouchableOpacity>
      </View>
      {wellbeing && (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>
              Auto-Alert at 0 Hearts: {wellbeing.auto_alert_on_zero_hearts ? 'Enabled' : 'Off'}
            </Text>
            <TouchableOpacity
              style={styles.catPillSmall}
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
                  Excluded from emergency alerts
                </Text>
              )}
            </View>
            <TouchableOpacity onPress={async () => { await apiFetch(`/api/contacts/${c.contact_id}`, { method: 'DELETE' }); loadAll(); }}>
              <Trash2 size={16} color="#94a3b8" />
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            style={styles.catPillSmall}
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
    </ScrollView>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#f3f6fa' }} edges={['top']}>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: '#1d4ed8',
          tabBarInactiveTintColor: '#475569',
          tabBarStyle: { backgroundColor: '#ffffff', borderTopColor: '#dbe4f0' },
        }}
      >
        <Tab.Screen name="Home" component={HomeScreen} options={{ tabBarIcon: ({ color }) => <Home size={20} color={color} /> }} />
        <Tab.Screen name="Band" component={BandScreen} options={{ tabBarIcon: ({ color }) => <Watch size={20} color={color} /> }} />
        <Tab.Screen name="History" component={HistoryScreen} options={{ tabBarIcon: ({ color }) => <History size={20} color={color} /> }} />
        <Tab.Screen name="Recordings" component={RecordingsScreen} options={{ tabBarIcon: ({ color }) => <Mic size={20} color={color} /> }} />
        <Tab.Screen name="Support" component={SupportScreen} options={{ tabBarIcon: ({ color }) => <Heart size={20} color={color} /> }} />
        <Tab.Screen name="Profile" component={ProfileScreen} options={{ tabBarIcon: ({ color }) => <User size={20} color={color} /> }} />
      </Tab.Navigator>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  scroll: { padding: 16, gap: 12 },
  hero: { backgroundColor: '#1e3a8a', borderRadius: 20, padding: 20, gap: 6 },
  heroTitle: { fontSize: 20, fontWeight: '700', color: '#fff' },
  heroSub: { fontSize: 12, color: '#dbeafe' },
  quickExit: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#fff1f2', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  quickExitText: { color: '#be123c', fontSize: 12, fontWeight: '700' },
  banner: { backgroundColor: '#eff6ff', color: '#1e3a8a', padding: 12, borderRadius: 12, fontSize: 12 },
  dailyCard: { backgroundColor: '#ffffff', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#dbe4f0', gap: 8 },
  dailyLabel: { fontSize: 12, fontWeight: '700', color: '#0f766e' },
  dailyText: { fontSize: 15, fontWeight: '500', color: '#0f172a', lineHeight: 22 },
  talianStrip: { backgroundColor: '#f0fdfa', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#99f6e4', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  talianTitle: { fontSize: 13, fontWeight: '700', color: '#0f766e' },
  talianSub: { fontSize: 11, color: '#115e59' },
  talianBtn: { backgroundColor: '#0f766e', borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
  catPillSmall: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: '#cbd5e1', backgroundColor: '#f8fafc' },
  statsGrid: { flexDirection: 'row', gap: 10 },
  statCard: { flex: 1, backgroundColor: '#fff', padding: 14, borderRadius: 16, borderWidth: 1, borderColor: '#dbe4f0' },
  statLabel: { fontSize: 11, color: '#475569' },
  statVal: { fontSize: 22, fontWeight: '700', color: '#1e3a8a', marginTop: 2 },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#dbe4f0', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  cardBody: { fontSize: 13, color: '#334155', lineHeight: 19 },
  pageTitle: { fontSize: 18, fontWeight: '700', color: '#0f172a', marginBottom: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: { alignSelf: 'flex-start', backgroundColor: '#eff6ff', color: '#1d4ed8', fontSize: 10, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  meta: { fontSize: 12, color: '#475569' },
  modeRow: { flexDirection: 'row', gap: 10 },
  modeBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: '#cbd5e1' },
  modeBtnActive: { backgroundColor: '#1d4ed8', borderColor: '#1d4ed8' },
  modeText: { fontSize: 13, fontWeight: '600', color: '#334155' },
  sirenBanner: { backgroundColor: '#be123c', padding: 10, borderRadius: 10, flexDirection: 'row', justifyContent: 'space-between' },
  sirenText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  sirenStop: { color: '#fff', textDecorationLine: 'underline', fontSize: 12 },
  recordBtn: { backgroundColor: '#1d4ed8', borderRadius: 12, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  recordBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  smallBtn: { backgroundColor: '#1d4ed8', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center', alignSelf: 'flex-start' },
  smallBtnText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  transcript: { backgroundColor: '#f3f6fa', padding: 10, borderRadius: 10, fontSize: 12, color: '#334155' },
  playBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#eff6ff', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, alignSelf: 'flex-start' },
  playText: { color: '#1d4ed8', fontSize: 12, fontWeight: '600' },
  callBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#0f766e', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, alignSelf: 'flex-start' },
  input: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
});
