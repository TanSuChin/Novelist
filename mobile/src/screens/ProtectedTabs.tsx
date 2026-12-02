import React, { useEffect, useState } from 'react';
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
import { Audio } from 'expo-av';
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
} from 'lucide-react-native';
import { apiFetch, getLastDailyMessageIndex, setLastDailyMessageIndex, syncOfflineIncidents, type UserSession } from '../api';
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
  const [banner, setBanner] = useState('');
  const [dailyMessage, setDailyMessage] = useState<string>(DAILY_SUPPORTIVE_MESSAGES[0]);

  const pickDailyMessage = async () => {
    const lastIdx = await getLastDailyMessageIndex();
    const candidates = DAILY_SUPPORTIVE_MESSAGES.map((_, i) => i).filter((i) => i !== lastIdx);
    const nextIdx = candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
    await setLastDailyMessageIndex(nextIdx);
    setDailyMessage(DAILY_SUPPORTIVE_MESSAGES[nextIdx]);
  };

  // Audio Recording State (expo-av)
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [safetyMode, setSafetyMode] = useState<'silent' | 'siren'>('silent');
  const [sirenActive, setSirenActive] = useState(false);

  // New Contact
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  const loadAll = async () => {
    try {
      await syncOfflineIncidents();
      const [sum, inc, rec, con, msg] = await Promise.all([
        apiFetch('/api/dashboard/summary'),
        apiFetch<any[]>('/api/incidents'),
        apiFetch<any[]>('/api/recordings'),
        apiFetch<any[]>('/api/contacts'),
        apiFetch<any[]>('/api/supportive-messages'),
      ]);
      setSummary(sum);
      setIncidents(inc);
      setRecordings(rec);
      setContacts(con);
      setMessages(msg);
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
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Microphone Permission', 'Microphone access is required only when you start a safety session.');
        return;
      }
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const { recording: newRec } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      setRecording(newRec);
      setRecordSeconds(0);
      setIsRecording(true);
    } catch (err: any) {
      Alert.alert('Recording Error', err.message || 'Could not start recording.');
    }
  };

  const stopRecording = async () => {
    if (!recording) return;
    setIsRecording(false);
    await recording.stopAndUnloadAsync();
    const uri = recording.getURI();
    setRecording(null);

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
            <Heart size={16} color="#db2777" fill="#fbcfe8" />
            <Text style={styles.dailyLabel}>A Gentle Reminder</Text>
          </View>
          <TouchableOpacity onPress={pickDailyMessage} hitSlop={8} accessibilityLabel="Refresh supportive message">
            <RefreshCw size={15} color="#9333ea" />
          </TouchableOpacity>
        </View>
        <Text style={styles.dailyText}>"{dailyMessage}"</Text>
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

  const HistoryScreen = () => (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.pageTitle}>Abuse History</Text>
      {incidents.map((inc) => (
        <View key={inc.incident_id} style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.badge}>{inc.incident_type.toUpperCase()}</Text>
            <TouchableOpacity onPress={async () => { await apiFetch(`/api/incidents/${inc.incident_id}`, { method: 'DELETE' }); loadAll(); }}>
              <Trash2 size={16} color="#94a3b8" />
            </TouchableOpacity>
          </View>
          <Text style={styles.meta}>{inc.incident_date} • {inc.incident_time}</Text>
          <Text style={styles.cardBody}>{inc.description}</Text>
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
        </View>
      ))}
    </ScrollView>
  );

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

  const SupportScreen = () => (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Text style={styles.pageTitle}>Malaysian Support & Helplines</Text>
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
      {messages.map((m) => (
        <View key={m.message_id} style={[styles.card, styles.rowBetween]}>
          <Text style={[styles.cardBody, { flex: 1 }]}>"{m.message_content}"</Text>
          <TouchableOpacity onPress={async () => { await apiFetch(`/api/supportive-messages/${m.message_id}/toggle-save`, { method: 'POST' }); loadAll(); }}>
            <Bookmark size={18} color={m.is_saved ? '#9333ea' : '#94a3b8'} />
          </TouchableOpacity>
        </View>
      ))}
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
      {contacts.map((c) => (
        <View key={c.contact_id} style={[styles.card, styles.rowBetween]}>
          <View>
            <Text style={styles.cardTitle}>{c.contact_name}</Text>
            <Text style={styles.meta}>{c.relationship} • {c.phone_number}</Text>
          </View>
          <TouchableOpacity onPress={async () => { await apiFetch(`/api/contacts/${c.contact_id}`, { method: 'DELETE' }); loadAll(); }}>
            <Trash2 size={16} color="#94a3b8" />
          </TouchableOpacity>
        </View>
      ))}
    </ScrollView>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#f8f5fc' }} edges={['top']}>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: '#9333ea',
          tabBarInactiveTintColor: '#78716c',
          tabBarStyle: { backgroundColor: '#ffffff', borderTopColor: '#f3e8ff' },
        }}
      >
        <Tab.Screen name="Home" component={HomeScreen} options={{ tabBarIcon: ({ color }) => <Home size={20} color={color} /> }} />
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
  hero: { backgroundColor: '#7e22ce', borderRadius: 20, padding: 20, gap: 6 },
  heroTitle: { fontSize: 20, fontWeight: '700', color: '#fff' },
  heroSub: { fontSize: 12, color: '#f3e8ff' },
  quickExit: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#fff1f2', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  quickExitText: { color: '#be123c', fontSize: 12, fontWeight: '700' },
  banner: { backgroundColor: '#f3e8ff', color: '#581c87', padding: 12, borderRadius: 12, fontSize: 12 },
  dailyCard: { backgroundColor: '#fdf2f8', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#fbcfe8', gap: 8 },
  dailyLabel: { fontSize: 12, fontWeight: '700', color: '#9d174d' },
  dailyText: { fontSize: 15, fontWeight: '500', color: '#3b0764', lineHeight: 22 },
  statsGrid: { flexDirection: 'row', gap: 10 },
  statCard: { flex: 1, backgroundColor: '#fff', padding: 14, borderRadius: 16, borderWidth: 1, borderColor: '#f3e8ff' },
  statLabel: { fontSize: 11, color: '#64748b' },
  statVal: { fontSize: 22, fontWeight: '700', color: '#581c87', marginTop: 2 },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#f3e8ff', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#3b0764' },
  cardBody: { fontSize: 13, color: '#334155', lineHeight: 19 },
  pageTitle: { fontSize: 18, fontWeight: '700', color: '#3b0764', marginBottom: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: { alignSelf: 'flex-start', backgroundColor: '#f3e8ff', color: '#6b21a8', fontSize: 10, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  meta: { fontSize: 12, color: '#64748b' },
  modeRow: { flexDirection: 'row', gap: 10 },
  modeBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: '#e9d5ff' },
  modeBtnActive: { backgroundColor: '#9333ea', borderColor: '#9333ea' },
  modeText: { fontSize: 13, fontWeight: '600', color: '#581c87' },
  sirenBanner: { backgroundColor: '#e11d48', padding: 10, borderRadius: 10, flexDirection: 'row', justifyContent: 'space-between' },
  sirenText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  sirenStop: { color: '#fff', textDecorationLine: 'underline', fontSize: 12 },
  recordBtn: { backgroundColor: '#9333ea', borderRadius: 12, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  recordBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  smallBtn: { backgroundColor: '#9333ea', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center', alignSelf: 'flex-start' },
  smallBtnText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  transcript: { backgroundColor: '#faf5ff', padding: 10, borderRadius: 10, fontSize: 12, color: '#334155' },
  playBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#f3e8ff', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, alignSelf: 'flex-start' },
  playText: { color: '#7e22ce', fontSize: 12, fontWeight: '600' },
  callBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#9333ea', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, alignSelf: 'flex-start' },
  input: { borderWidth: 1, borderColor: '#e9d5ff', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
});
