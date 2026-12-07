import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { LocalAiReportCard } from './LocalAiReportCard';
import {
  AlertTriangle,
  Bookmark,
  Bot,
  ExternalLink,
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
  ShieldCheck,
  Trash2,
  Volume2,
  VolumeX,
  Watch,
} from 'lucide-react';
import { apiFetch, getToken } from '../api';
import { MALAYSIA_RESOURCES } from '../data/supportResources';
import { UnderstandingAbuseView } from './UnderstandingAbuseView';
import {
  AbuseFrequencyChartCard,
  AutoAlertPreferenceCard,
  DailyCheckinCard,
  HeartWellbeingCard,
  MalaysiaAICoachView,
  type WellbeingStatus,
} from './WellbeingWidgets';

type PrimaryTab = 'home' | 'records' | 'support' | 'safety' | 'band';
type RecordsSubTab = 'history' | 'trends' | 'recordings' | 'reports';
type SupportSubTab = 'helplines' | 'ai_guide' | 'messages' | 'learn';
type SafetySubTab = 'monitor' | 'contacts';

const SafetyBandView = lazy(() =>
  import('./safety-band/SafetyBandView').then((m) => ({ default: m.SafetyBandView }))
);

interface ProtectedAppProps {
  user: { user_id: number; name: string; username: string };
  onQuickExit: () => void;
}

const DAILY_SUPPORTIVE_MESSAGES = [
  'You are not alone. There are people who care about you.',
  'You deserve to feel safe, respected, and loved.',
  'Your feelings are valid. Never let anyone make you believe otherwise.',
  'Abuse is never your fault.',
  'You are stronger than you think, even on difficult days.',
  'You deserve relationships built on kindness and respect.',
  'Taking small steps towards safety is still progress.',
  'You have the right to speak up and be heard.',
  'Your past does not define your future.',
  'It is okay to ask for help. You do not have to face everything alone.',
  'You deserve peace, not fear.',
  'Being treated with respect is not too much to ask.',
];

export const ProtectedApp: React.FC<ProtectedAppProps> = ({ user, onQuickExit }) => {
  const [tab, setTab] = useState<PrimaryTab>('home');
  const [recordsTab, setRecordsTab] = useState<RecordsSubTab>('history');
  const [supportTab, setSupportTab] = useState<SupportSubTab>('helplines');
  const [safetyTab, setSafetyTab] = useState<SafetySubTab>('monitor');

  const [dailyMessage, setDailyMessage] = useState<string>(() => {
    const lastIdx = Number(localStorage.getItem('novelist_last_daily_msg_idx') ?? -1);
    const candidates = DAILY_SUPPORTIVE_MESSAGES.map((_, i) => i).filter((i) => i !== lastIdx);
    const nextIdx = candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
    localStorage.setItem('novelist_last_daily_msg_idx', String(nextIdx));
    return DAILY_SUPPORTIVE_MESSAGES[nextIdx];
  });

  const refreshDailyMessage = () => {
    const lastIdx = Number(localStorage.getItem('novelist_last_daily_msg_idx') ?? -1);
    const candidates = DAILY_SUPPORTIVE_MESSAGES.map((_, i) => i).filter((i) => i !== lastIdx);
    const nextIdx = candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
    localStorage.setItem('novelist_last_daily_msg_idx', String(nextIdx));
    setDailyMessage(DAILY_SUPPORTIVE_MESSAGES[nextIdx]);
  };

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [summary, setSummary] = useState<any>(null);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [recordings, setRecordings] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [wellbeing, setWellbeing] = useState<WellbeingStatus | null>(null);
  const [recordSearch, setRecordSearch] = useState('');
  const [recordFilter, setRecordFilter] = useState<'all' | 'psychological' | 'physical'>('all');
  const [messageFilter, setMessageFilter] = useState<'all' | 'saved'>('all');
  const [aiReplyState, setAiReplyState] = useState<{
    lastAsked: string;
    reply: WellbeingStatus['ai_guidance'] | null;
  }>({ lastAsked: '', reply: null });
  const [aiProviderState, setAiProviderState] = useState<{
    mode: 'auto' | 'local' | 'ilmu' | 'heuristic';
    effective_ai_provider: string;
    effective_ai_model: string;
    effective_asr_mode: string;
    ilmu_configured: boolean;
    is_cloud_deployment: boolean;
  } | null>(null);
  const [aiProviderBusy, setAiProviderBusy] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);
  const isDemoMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('demo') === '1';

  // Two-step confirmation for destructive deletions & high-stakes actions
  const [confirmDelete, setConfirmDelete] = useState<{ type: 'incident' | 'recording' | 'contact'; id: number } | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ type: 'report' | 'notify'; id: number } | null>(null);

  // Safety Mode, Voice Capture & AI Detection Simulator State
  const [logMode, setLogMode] = useState<'journal' | 'voice'>('journal');
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [voiceNoteText, setVoiceNoteText] = useState('');
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<any>(null);
  const [playingRecordingId, setPlayingRecordingId] = useState<number | null>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const [safetyMode, setSafetyMode] = useState<'silent' | 'siren'>('silent');
  const [sirenConfirm, setSirenConfirm] = useState(false);
  const [sirenActive, setSirenActive] = useState(false);
  const [simTranscript, setSimTranscript] = useState('');
  const [incidentDate, setIncidentDate] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [incidentTime, setIncidentTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const [simImpact, setSimImpact] = useState(false);
  const [simIntensity, setSimIntensity] = useState(false);
  const [simThreshold, setSimThreshold] = useState(3);
  const [simResult, setSimResult] = useState<any>(null);
  const [voiceResult, setVoiceResult] = useState<any>(null);

  // New Contact Form
  const [newContact, setNewContact] = useState({
    contact_name: '',
    phone_number: '',
    relationship: 'Friend',
    notification_preference: 'sms',
    priority: 'primary',
    exclude_abuser_linked: false,
  });

  const loadAll = async () => {
    setLoadFailed(false);
    try {
      const [sum, inc, rec, rep, con, msg, wb, aiProv] = await Promise.all([
        apiFetch('/api/dashboard/summary'),
        apiFetch<any[]>('/api/incidents'),
        apiFetch<any[]>('/api/recordings'),
        apiFetch<any[]>('/api/reports'),
        apiFetch<any[]>('/api/contacts'),
        apiFetch<any[]>('/api/supportive-messages'),
        apiFetch<WellbeingStatus>('/api/wellbeing/status'),
        apiFetch<any>('/api/ai/provider').catch(() => null),
      ]);
      setSummary(sum);
      setIncidents(inc);
      setRecordings(rec);
      setReports(rep);
      setContacts(con);
      setMessages(msg);
      setWellbeing(wb);
      if (aiProv) setAiProviderState(aiProv);
      setAiReplyState({ lastAsked: '', reply: null });
    } catch {
      setLoadFailed(true);
      setStatusBanner({
        text: 'Unable to load your private records right now. Check your connection and try again.',
        tone: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey && e.key === 'Escape') {
        onQuickExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onQuickExit]);

  useEffect(() => {
    if (!voiceRecording) return;
    const id = window.setInterval(() => setVoiceSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [voiceRecording]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simTranscript.trim()) {
      setStatusBanner({ text: 'Please write a short note before saving.', tone: 'error' });
      return;
    }
    setStatusBanner(null);
    setBusyAction(true);
    try {
      const res = await apiFetch<any>('/api/detection/analyze', {
        method: 'POST',
        body: JSON.stringify({
          title: `${safetyMode === 'silent' ? 'Silent' : 'Siren'} Session`,
          transcript: simTranscript,
          has_impact_sound: simImpact,
          has_vocal_intensity_spike: simIntensity,
          threshold: simThreshold,
          mode: safetyMode,
          incident_date: incidentDate || undefined,
          incident_time: incidentTime || undefined,
        }),
      });
      setSimResult(res);
      setSimTranscript('');
      setStatusBanner({
        text: res.heart_alert_message || 'Entry saved privately to your records.',
        tone: res.auto_alert_triggered ? 'error' : 'info',
      });
      await loadAll();
    } catch (err: any) {
      setStatusBanner({ text: err.message || 'Could not analyze this session.', tone: 'error' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleSubmitReport = async (incidentId: number) => {
    setBusyAction(true);
    try {
      const res = await apiFetch<any>(`/api/reports/${incidentId}/submit`, { method: 'POST' });
      setStatusBanner({ text: `${res.submission_reference}: ${res.notice}`, tone: 'info' });
      await loadAll();
    } catch (err: any) {
      setStatusBanner({ text: err.message || 'Could not prepare report.', tone: 'error' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!confirmDelete) return;
    setBusyAction(true);
    try {
      const endpoint =
        confirmDelete.type === 'incident'
          ? `/api/incidents/${confirmDelete.id}`
          : confirmDelete.type === 'recording'
          ? `/api/recordings/${confirmDelete.id}`
          : `/api/contacts/${confirmDelete.id}`;
      await apiFetch(endpoint, { method: 'DELETE' });
      setConfirmDelete(null);
      setStatusBanner({ text: 'Entry removed.', tone: 'info' });
      await loadAll();
    } catch (err: any) {
      setStatusBanner({ text: err.message || 'Could not remove entry.', tone: 'error' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    try {
      await apiFetch('/api/contacts', { method: 'POST', body: JSON.stringify(newContact) });
      setNewContact({
        contact_name: '',
        phone_number: '',
        relationship: 'Friend',
        notification_preference: 'sms',
        priority: 'primary',
        exclude_abuser_linked: false,
      });
      setStatusBanner({ text: 'Trusted contact saved.', tone: 'info' });
      await loadAll();
    } catch (err: any) {
      setStatusBanner({ text: err.message || 'Could not save contact.', tone: 'error' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleNotifyEmergency = async (incidentId: number) => {
    setBusyAction(true);
    try {
      const res = await apiFetch<any>(`/api/contacts/notify-emergency?incident_id=${incidentId}`, {
        method: 'POST',
      });
      setStatusBanner({ text: `${res.note} (${res.notified.length} contact(s) queued)`, tone: 'info' });
    } catch (err: any) {
      setStatusBanner({ text: err.message || 'Could not notify contacts.', tone: 'error' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleAutoAlert = async (enabled: boolean) => {
    setBusyAction(true);
    try {
      const res = await apiFetch<any>('/api/wellbeing/settings', {
        method: 'PATCH',
        body: JSON.stringify({ auto_alert_on_zero_hearts: enabled }),
      });
      setWellbeing(res);
      setStatusBanner({
        text: res.heart_alert_message || (enabled ? 'Auto-alert on 0 hearts enabled.' : 'Auto-alert on 0 hearts disabled.'),
        tone: res.auto_alert_triggered ? 'error' : 'info',
      });
      await loadAll();
    } catch (err: any) {
      setStatusBanner({ text: err.message || 'Could not update auto-alert preference.', tone: 'error' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCheckinSubmitted = async (res: any) => {
    setWellbeing(res);
    setStatusBanner({
      text: res.heart_alert_message || 'Daily stress and mood check-in recorded.',
      tone: res.auto_alert_triggered ? 'error' : 'info',
    });
    await loadAll();
  };

  const handleToggleSaveMessage = async (id: number) => {
    try {
      const res = await apiFetch<{ saved: boolean }>(`/api/supportive-messages/${id}/toggle-save`, { method: 'POST' });
      setStatusBanner({
        text: res.saved ? 'Message saved to your favorites.' : 'Message removed from saved.',
        tone: 'info',
      });
      await loadAll();
    } catch (err: any) {
      setStatusBanner({ text: err.message || 'Could not update saved message.', tone: 'error' });
    }
  };

  const handleToggleContactExclude = async (contact: any) => {
    setBusyAction(true);
    try {
      const nextVal = contact.exclude_abuser_linked !== 1;
      await apiFetch(`/api/contacts/${contact.contact_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ exclude_abuser_linked: nextVal }),
      });
      setStatusBanner({
        text: nextVal
          ? `${contact.contact_name} excluded from emergency alerts.`
          : `${contact.contact_name} included in emergency alerts.`,
        tone: 'info',
      });
      await loadAll();
    } catch (err: any) {
      setStatusBanner({ text: err.message || 'Could not update contact preference.', tone: 'error' });
    } finally {
      setBusyAction(false);
    }
  };

  const switchSafetyTab = (next: 'monitor' | 'contacts') => {
    if (next !== 'monitor') {
      setVoiceRecording(false);
      setVoiceSeconds(0);
      setSirenActive(false);
      setSirenConfirm(false);
    }
    setSafetyTab(next);
  };

  const switchTab = (next: PrimaryTab) => {
    setConfirmDelete(null);
    setConfirmAction(null);
    setVoiceRecording(false);
    setVoiceSeconds(0);
    setSirenActive(false);
    setSirenConfirm(false);
    setStatusBanner((prev) => (prev?.tone === 'info' ? null : prev));
    setTab(next);
  };

  const handleSubTabKeyDown = <T extends string>(
    e: React.KeyboardEvent,
    idPrefix: string,
    order: readonly T[],
    current: T,
    onSelect: (next: T) => void
  ) => {
    const idx = order.indexOf(current);
    if (idx === -1) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = order[(idx + 1) % order.length];
      onSelect(next);
      requestAnimationFrame(() => document.getElementById(`${idPrefix}-tab-${next}`)?.focus());
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = order[(idx - 1 + order.length) % order.length];
      onSelect(next);
      requestAnimationFrame(() => document.getElementById(`${idPrefix}-tab-${next}`)?.focus());
    }
  };

  const navItems: { id: PrimaryTab; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Home', icon: <Home className="w-5 h-5 md:w-4 md:h-4" /> },
    { id: 'records', label: 'Records', icon: <FileText className="w-5 h-5 md:w-4 md:h-4" /> },
    { id: 'support', label: 'Support', icon: <Heart className="w-5 h-5 md:w-4 md:h-4" /> },
    { id: 'safety', label: 'Safety', icon: <Shield className="w-5 h-5 md:w-4 md:h-4" /> },
  ];

  const openJournalLog = () => {
    setLogMode('journal');
    setVoiceResult(null);
    setSafetyMode('silent');
    setSafetyTab('monitor');
    switchTab('safety');
  };

  const openVoiceCapture = () => {
    setLogMode('voice');
    setSimResult(null);
    setSafetyMode('silent');
    setSafetyTab('monitor');
    switchTab('safety');
  };

  const stopVoiceCapture = () => {
    try {
      speechRecRef.current?.stop();
    } catch {
      // ignore
    }
    speechRecRef.current = null;
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    } catch {
      // ignore
    }
    mediaRecorderRef.current = null;
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setMicActive(false);
  };

  const startVoiceCapture = async () => {
    setVoiceSeconds(0);
    setMicError(null);
    setVoiceRecording(true);

    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        setMicActive(true);
        if (typeof MediaRecorder !== 'undefined') {
          audioChunksRef.current = [];
          const recorder = new MediaRecorder(stream);
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
              audioChunksRef.current.push(ev.data);
            }
          };
          mediaRecorderRef.current = recorder;
          recorder.start();
        }
      } catch {
        setMicActive(false);
        setMicError('Microphone permission denied or unavailable; you can still type your note.');
      }
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = false;
        rec.lang = 'en-MY';
        rec.onresult = (event: any) => {
          let transcriptChunk = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            if (event.results[i].isFinal) {
              transcriptChunk += event.results[i][0].transcript + ' ';
            }
          }
          if (transcriptChunk.trim()) {
            setVoiceNoteText((prev) => (prev ? `${prev.trim()} ${transcriptChunk.trim()}` : transcriptChunk.trim()));
          }
        };
        rec.onerror = () => {
          // Keep timer/manual note working even if speech recognition stops
        };
        rec.start();
        speechRecRef.current = rec;
      } catch {
        // Ignore if browser blocks SpeechRecognition
      }
    }
  };

  const handleStopAndSaveVoice = async () => {
    // Wait briefly for MediaRecorder to flush final audio chunk before stopping stream
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        recorder.stop();
      });
    }
    stopVoiceCapture();
    setVoiceRecording(false);
    setBusyAction(true);
    setStatusBanner(null);
    const durationLabel = `${String(Math.floor(voiceSeconds / 60)).padStart(2, '0')}:${String(voiceSeconds % 60).padStart(2, '0')}`;
    const noteText =
      voiceNoteText.trim() ||
      `Voice note captured in ${safetyMode === 'silent' ? 'Silent' : 'Siren'} Mode (${durationLabel}).`;
    try {
      // 1. Upload raw .webm audio file to /api/recordings if captured
      let uploadedRecordingId: number | null = null;
      if (audioChunksRef.current.length > 0) {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        audioChunksRef.current = [];
        if (audioBlob.size > 0) {
          const formData = new FormData();
          formData.append('title', `${safetyMode === 'silent' ? 'Silent' : 'Siren'} Voice Note (${durationLabel})`);
          formData.append('duration', durationLabel);
          formData.append('notes', `Captured via Web (${safetyMode} mode)`);
          formData.append('manual_transcript', noteText);
          formData.append('file', audioBlob, `voice_${Date.now()}.webm`);
          const recUpload = await apiFetch<{ recording_id: number }>('/api/recordings', { method: 'POST', body: formData });
          uploadedRecordingId = recUpload?.recording_id ?? null;
        }
      }

      // 2. Run Three-Indicator Rule + Local AI analysis
      const res = await apiFetch<any>('/api/detection/analyze', {
        method: 'POST',
        body: JSON.stringify({
          title: `${safetyMode === 'silent' ? 'Silent' : 'Siren'} Voice Note (${durationLabel})`,
          transcript: noteText,
          recording_id: uploadedRecordingId,
          has_impact_sound: simImpact,
          has_vocal_intensity_spike: simIntensity,
          threshold: simThreshold,
          mode: safetyMode,
        }),
      });
      setVoiceResult(res);
      setVoiceSeconds(0);
      setVoiceNoteText('');
      setStatusBanner({
        text: res.heart_alert_message || 'Voice note saved privately to your records.',
        tone: res.auto_alert_triggered ? 'error' : 'info',
      });
      await loadAll();
    } catch (err: any) {
      setStatusBanner({ text: err.message || 'Could not save voice note.', tone: 'error' });
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f3f6fa] text-[#0f172a] flex flex-col md:flex-row">
      {/* Desktop Left Rail */}
      <aside className="hidden md:flex md:w-64 bg-white border-r border-[#dbe4f0] p-5 flex-col justify-between shrink-0 sticky top-0 h-screen">
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#1e3a8a] font-bold text-base">
              <Shield className="w-5 h-5 text-[#1d4ed8]" />
              <span>Novelist · Protected</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onQuickExit}
            title="Return to decoy reader immediately (Shortcut: Shift+Esc)"
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-full bg-[#fff1f2] hover:bg-[#ffe4e6] border border-[#fecdd3] text-[#be123c] text-sm font-semibold flex items-center justify-center gap-2 transition"
          >
            <LogOut className="w-4 h-4" /> Quick Exit
          </button>

          <nav className="flex flex-col gap-1" aria-label="Protected space navigation">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-current={tab === item.id && !(item.id === 'support' && supportTab === 'ai_guide') ? 'page' : undefined}
                onClick={() => {
                  if (item.id === 'support' && supportTab === 'ai_guide') {
                    setSupportTab('helplines');
                  }
                  switchTab(item.id);
                }}
                className={`min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                  tab === item.id && !(item.id === 'support' && supportTab === 'ai_guide')
                    ? 'bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe]'
                    : 'text-[#475569] hover:bg-[#f3f6fa] border border-transparent'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
            <button
              type="button"
              aria-current={tab === 'band' ? 'page' : undefined}
              onClick={() => switchTab('band')}
              className={`min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                tab === 'band'
                  ? 'bg-[#0f172a] text-white border border-[#0f172a]'
                  : 'text-[#475569] hover:bg-[#f3f6fa] border border-transparent'
              }`}
            >
              <Watch className="w-5 h-5 md:w-4 md:h-4" />
              <span>Safety Band</span>
            </button>
            <button
              type="button"
              aria-current={tab === 'support' && supportTab === 'ai_guide' ? 'page' : undefined}
              onClick={() => {
                setSupportTab('ai_guide');
                switchTab('support');
              }}
              className={`min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                tab === 'support' && supportTab === 'ai_guide'
                  ? 'bg-[#f0fdfa] text-[#0f766e] border border-[#99f6e4]'
                  : 'text-[#475569] hover:bg-[#f3f6fa] border border-transparent'
              }`}
            >
              <Bot className="w-5 h-5 md:w-4 md:h-4" />
              <span>AI Guide</span>
            </button>
          </nav>
        </div>

        <div className="pt-4 border-t border-[#dbe4f0] text-xs text-[#475569] space-y-1.5">
          <p>
            Signed in as <strong className="text-[#0f172a]">{user.name}</strong>
          </p>
          <p className="leading-relaxed">
            Quick Exit (<kbd className="font-mono text-xs">Shift+Esc</kbd>) returns immediately to the decoy reader; it cannot erase browser history.
          </p>
        </div>
      </aside>

      {/* Mobile Sticky Topbar */}
      <header className="md:hidden sticky top-0 z-30 bg-white border-b border-[#dbe4f0] px-4 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[#1e3a8a] font-bold text-base">
          <Shield className="w-5 h-5 text-[#1d4ed8]" />
          <span>Novelist · Protected</span>
        </div>
        <button
          type="button"
          onClick={onQuickExit}
          className="min-h-[44px] px-4 py-2 rounded-full bg-[#fff1f2] hover:bg-[#ffe4e6] border border-[#fecdd3] text-[#be123c] text-xs font-bold flex items-center gap-1.5 transition"
        >
          <LogOut className="w-4 h-4" /> Quick Exit
        </button>
      </header>

      {/* Main Content */}
      <main className={`flex-1 p-4 md:p-8 ${tab === 'band' ? 'max-w-7xl' : 'max-w-4xl'} w-full mx-auto space-y-5`}>
        {statusBanner && (
          <div
            role={statusBanner.tone === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={`sticky top-16 md:top-4 z-20 shadow-sm p-3.5 rounded-xl border text-sm flex flex-wrap justify-between items-center gap-3 ${
              statusBanner.tone === 'error'
                ? 'bg-[#fff1f2] border-[#fecdd3] text-[#be123c]'
                : 'bg-[#eff6ff] border-[#bfdbfe] text-[#1e3a8a]'
            }`}
          >
            <span>{statusBanner.text}</span>
            <div className="flex items-center gap-2 shrink-0">
              {loadFailed && (
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    loadAll();
                  }}
                  className="min-h-[44px] px-3 rounded-lg bg-white border border-[#fecdd3] text-xs font-semibold"
                >
                  Retry loading
                </button>
              )}
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                className="min-h-[44px] px-3 text-xs font-semibold underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* 1. HOME */}
        {tab === 'home' && (
          <div className="space-y-5">
            {/* Primary Private Dispatch Card */}
            <section className="bg-white rounded-2xl border border-[#cbd5e1] p-5 md:p-6 space-y-4">
              <div className="space-y-1.5">
                <h1 className="text-xl md:text-2xl font-bold text-[#0f172a] leading-snug">
                  You are in a safe space, {user.name}. Log what happened when ready.
                </h1>
                <p className="text-sm text-[#475569]">
                  Everything recorded here stays isolated to your private account.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={openJournalLog}
                  className="min-h-[48px] px-4 py-3 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-sm font-semibold flex items-center justify-center gap-2 transition"
                >
                  <Plus className="w-4 h-4" /> Log Incident
                </button>
                <button
                  type="button"
                  onClick={openVoiceCapture}
                  className="min-h-[48px] px-4 py-3 rounded-xl bg-[#eff6ff] hover:bg-[#dbeafe] border border-[#bfdbfe] text-[#1e3a8a] text-sm font-semibold flex items-center justify-center gap-2 transition"
                >
                  <Mic className="w-4 h-4" /> Voice Note
                </button>
              </div>
              <button
                type="button"
                onClick={() => switchTab('band')}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0f172a] hover:bg-[#1e293b] text-white text-xs font-semibold flex items-center justify-between gap-2 transition"
              >
                <span className="flex items-center gap-2">
                  <Watch className="w-4 h-4 text-[#38bdf8]" /> Novelist Safety Band (3D IoT Simulator &amp; Wearable Controls)
                </span>
                <span className="text-[#93c5fd]">Open →</span>
              </button>
            </section>

            {/* Talian Kasih 15999 Strip */}
            <section className="bg-[#f0fdfa] border border-[#99f6e4] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#0f766e]">Talian Kasih · 24/7</h2>
                <p className="text-xs text-[#115e59] mt-0.5">Free, confidential Malaysia support</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSupportTab('helplines');
                    switchTab('support');
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-[#0f766e] hover:bg-[#ccfbf1] transition"
                >
                  All Helplines
                </button>
                <a
                  href="tel:15999"
                  className="min-h-[44px] px-4 py-2 rounded-full bg-[#0f766e] hover:bg-[#115e59] text-white text-sm font-bold flex items-center gap-1.5 tabular-nums transition"
                >
                  <Phone className="w-4 h-4" /> 15999
                </a>
              </div>
            </section>

            {/* Supportive Daily Message */}
            <section className="bg-white border border-[#dbe4f0] rounded-2xl p-4 md:p-5 flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[#0f766e] text-xs font-semibold">
                  <Heart className="w-3.5 h-3.5" />
                  <span>A Gentle Reminder</span>
                </div>
                <p className="text-base md:text-lg font-medium text-[#0f172a] leading-relaxed font-reader-serif">
                  "{dailyMessage}"
                </p>
              </div>
              <button
                type="button"
                onClick={refreshDailyMessage}
                className="w-11 h-11 rounded-xl text-[#475569] hover:bg-[#f3f6fa] flex items-center justify-center shrink-0 transition"
                aria-label="Show another supportive message"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </section>

            {/* Wellbeing Shield, Daily Check-In & AI Guide Link */}
            {loading && !wellbeing ? (
              <div className="bg-white rounded-2xl border border-[#dbe4f0] p-6 text-sm text-[#475569]">
                Loading your wellbeing status…
              </div>
            ) : loadFailed && !wellbeing ? (
              <div className="bg-white rounded-2xl border border-[#fecdd3] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-[#881337]">Unable to load your private wellbeing records</h2>
                  <p className="text-xs text-[#475569]">
                    Check that your backend connection is active and try again.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { setLoading(true); loadAll(); }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-xs font-semibold transition shrink-0"
                >
                  Retry Loading Records
                </button>
              </div>
            ) : (
              wellbeing && (
                <>
                  <HeartWellbeingCard
                    wellbeing={wellbeing}
                    onOpenSafetySettings={() => {
                      setSafetyTab('contacts');
                      switchTab('safety');
                    }}
                    onOpenFrequencyGraph={() => {
                      setRecordsTab('trends');
                      switchTab('records');
                    }}
                  />

                  <AbuseFrequencyChartCard wellbeing={wellbeing} />

                  <DailyCheckinCard
                    recentCheckins={wellbeing.recent_checkins}
                    onSubmitted={handleCheckinSubmitted}
                    onError={(msg) => setStatusBanner({ text: msg, tone: 'error' })}
                  />

                  <section className="bg-white border border-[#dbe4f0] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <h2 className="text-sm font-bold text-[#0f766e]">
                        Malaysia Support Guide · {wellbeing.ai_guidance.headline}
                      </h2>
                      <p className="text-xs text-[#334155] leading-relaxed">
                        {wellbeing.ai_guidance.summary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSupportTab('ai_guide');
                        switchTab('support');
                      }}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0f766e] hover:bg-[#115e59] text-white text-xs font-semibold transition shrink-0"
                    >
                      Open AI Guide
                    </button>
                  </section>
                </>
              )
            )}

            {/* Recent Entries Timeline (Top 3) */}
            {loading ? (
              <div className="bg-white rounded-2xl border border-[#dbe4f0] p-6 text-sm text-[#475569]">
                Loading recent entries…
              </div>
            ) : (
              summary && (
                <section className="bg-white rounded-2xl p-5 border border-[#dbe4f0] space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold text-[#0f172a]">Recent Entries</h2>
                    <button
                      type="button"
                      onClick={() => { setRecordsTab('history'); switchTab('records'); }}
                      className="text-xs font-semibold text-[#1d4ed8] hover:underline min-h-[44px] px-2 tabular-nums"
                    >
                      View all ({summary.total_incidents})
                    </button>
                  </div>
                  {summary.recent_incidents.length === 0 ? (
                    <p className="text-sm text-[#475569]">
                      No incidents recorded yet. Tap "Log Incident" above whenever you are ready.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {summary.recent_incidents.slice(0, 3).map((inc: any) => (
                        <article
                          key={inc.incident_id}
                          className="p-3.5 rounded-xl bg-[#f8fafc] border border-[#dbe4f0] space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-md text-xs font-semibold capitalize ${
                                  inc.incident_type === 'physical'
                                    ? 'bg-[#fff1f2] text-[#be123c] border border-[#fecdd3]'
                                    : 'bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe]'
                                }`}
                              >
                                {inc.incident_type}
                              </span>
                              <span className="text-xs font-medium text-[#475569] tabular-nums">
                                {inc.incident_date} • {inc.incident_time}
                              </span>
                            </div>
                            <span className="text-xs font-semibold text-[#475569]">
                              {inc.reporting_status === 'submitted_demo'
                                ? 'Submitted (Demo)'
                                : inc.reporting_status === 'prepared'
                                ? 'Prepared'
                                : 'Private'}
                            </span>
                          </div>
                          <p className="text-sm text-[#0f172a] leading-relaxed">{inc.description}</p>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )
            )}

            {/* Mobile Safety Boundary Disclosure */}
            <p className="md:hidden text-xs text-center text-[#475569] px-2">
              Quick Exit returns immediately to the decoy reader; it cannot erase browser history.
            </p>
          </div>
        )}

        {/* 2. RECORDS (Abuse History, Audio Recordings, Incident Reports) */}
        {tab === 'records' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h1 className="text-xl font-bold text-[#0f172a]">Records &amp; Evidence</h1>
              <div className="grid grid-cols-4 rounded-xl bg-white border border-[#dbe4f0] p-1" role="tablist" aria-label="Records sections">
                {(
                  [
                    { id: 'history', label: 'History' },
                    { id: 'trends', label: 'Trends' },
                    { id: 'recordings', label: 'Audio' },
                    { id: 'reports', label: 'Reports' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    role="tab"
                    id={`records-tab-${sub.id}`}
                    aria-selected={recordsTab === sub.id}
                    aria-controls="records-panel"
                    tabIndex={recordsTab === sub.id ? 0 : -1}
                    onClick={() => setRecordsTab(sub.id)}
                    onKeyDown={(e) =>
                      handleSubTabKeyDown(e, 'records', ['history', 'trends', 'recordings', 'reports'] as const, sub.id, setRecordsTab)
                    }
                    className={`min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                      recordsTab === sub.id ? 'bg-[#1d4ed8] text-white' : 'text-[#475569] hover:text-[#0f172a]'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            <div id="records-panel" role="tabpanel" aria-labelledby={`records-tab-${recordsTab}`} className="space-y-5">

            {recordsTab === 'trends' && (
              wellbeing ? (
                <AbuseFrequencyChartCard wellbeing={wellbeing} />
              ) : (
                <div className="bg-white rounded-2xl p-6 border border-[#dbe4f0] text-sm text-[#475569] flex items-center justify-between gap-3">
                  <span>{loadFailed ? 'Unable to load trend data.' : 'Loading trend data…'}</span>
                  {loadFailed && (
                    <button
                      type="button"
                      onClick={() => { setLoading(true); loadAll(); }}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] text-[#1e3a8a] text-xs font-semibold"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )
            )}

            {recordsTab === 'history' && (
              <div className="space-y-4">
                <p className="text-xs text-[#475569]">
                  Psychological abuse records remain private unless you explicitly choose to prepare a report.
                </p>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={recordSearch}
                    onChange={(e) => setRecordSearch(e.target.value)}
                    aria-label="Search recorded incidents"
                    placeholder="Search entries or phrases..."
                    className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] bg-white text-sm"
                  />
                  <div className="grid grid-cols-3 rounded-xl bg-white border border-[#dbe4f0] p-1" role="group" aria-label="Filter incident type">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'psychological', label: 'Emotional' },
                        { id: 'physical', label: 'Physical' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        aria-pressed={recordFilter === f.id}
                        onClick={() => setRecordFilter(f.id)}
                        className={`min-h-[44px] px-3 py-1 rounded-lg text-xs font-semibold transition ${
                          recordFilter === f.id ? 'bg-[#1d4ed8] text-white' : 'text-[#475569]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
                {(['psychological', 'physical'] as const)
                  .filter((type) => recordFilter === 'all' || recordFilter === type)
                  .map((type) => {
                  const q = recordSearch.trim().toLowerCase();
                  const filtered = incidents.filter(
                    (i) =>
                      i.incident_type === type &&
                      (!q ||
                        i.description.toLowerCase().includes(q) ||
                        (i.detected_phrases && i.detected_phrases.toLowerCase().includes(q)))
                  );
                  return (
                    <section key={type} className="bg-white rounded-2xl p-5 border border-[#dbe4f0] space-y-3">
                      <h2 className="text-base font-bold text-[#0f172a] tabular-nums">
                        {type === 'psychological' ? 'Psychological & Emotional Abuse' : 'Physical Abuse Indicators'} (
                        {filtered.length})
                      </h2>
                      {filtered.length === 0 ? (
                        <div className="space-y-2.5">
                          <p className="text-sm text-[#475569]">
                            {q
                              ? `No ${type} entries match "${recordSearch}".`
                              : `No ${type} incidents recorded.`}
                          </p>
                          {(q || recordFilter !== 'all') ? (
                            <button
                              type="button"
                              onClick={() => { setRecordSearch(''); setRecordFilter('all'); }}
                              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] text-[#1e3a8a] text-xs font-semibold"
                            >
                              Clear search &amp; filters
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={openJournalLog}
                              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] text-[#1e3a8a] text-xs font-semibold"
                            >
                              Log Incident
                            </button>
                          )}
                        </div>
                      ) : (
                        filtered.map((inc) => (
                          <div key={inc.incident_id} className="p-4 rounded-xl bg-[#f8fafc] border border-[#dbe4f0] space-y-2.5">
                            <div className="flex justify-between items-start gap-2">
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-semibold text-[#1e3a8a] tabular-nums">
                                    {inc.incident_date} at {inc.incident_time}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md bg-[#eff6ff] border border-[#bfdbfe] text-[#1d4ed8] text-xs font-semibold">
                                    {inc.reporting_status === 'submitted_demo'
                                      ? 'Submitted (Demo)'
                                      : inc.reporting_status === 'prepared'
                                      ? 'Prepared'
                                      : 'Private'}
                                  </span>
                                  {isDemoMode && (
                                    <span className="text-xs text-[#475569] tabular-nums">
                                      Confidence: {Math.round(inc.detection_confidence * 100)}%
                                    </span>
                                  )}
                                </div>
                                <p className="text-sm text-[#0f172a] mt-1 leading-relaxed">{inc.description}</p>
                                {inc.detected_phrases && (
                                  <p
                                    className={`text-xs mt-1 ${
                                      inc.incident_type === 'physical' ? 'text-[#be123c]' : 'text-[#1e3a8a]'
                                    }`}
                                  >
                                    <strong>Key phrases:</strong> {inc.detected_phrases}
                                  </p>
                                )}
                              </div>
                              {confirmDelete?.type === 'incident' && confirmDelete.id === inc.incident_id ? (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={handleDeleteConfirmed}
                                    className="min-h-[44px] px-2.5 rounded-lg bg-[#be123c] text-white text-xs font-semibold"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDelete(null)}
                                    className="min-h-[44px] px-2.5 rounded-lg border border-[#cbd5e1] text-xs font-medium text-[#475569]"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDelete({ type: 'incident', id: inc.incident_id })}
                                  aria-label={`Delete incident from ${inc.incident_date}`}
                                  className="w-11 h-11 -mr-2 -mt-2 rounded-xl text-[#64748b] hover:text-[#be123c] hover:bg-[#fff1f2] flex items-center justify-center shrink-0 transition"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-2 pt-1">
                              {inc.reporting_status === 'private' && (
                                confirmAction?.type === 'report' && confirmAction.id === inc.incident_id ? (
                                  <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-[#eff6ff] border border-[#bfdbfe]">
                                    <span className="text-xs text-[#1e3a8a] font-medium">
                                      Prepare a demo official report for this incident?
                                    </span>
                                    <button
                                      type="button"
                                      disabled={busyAction}
                                      onClick={async () => {
                                        setConfirmAction(null);
                                        await handleSubmitReport(inc.incident_id);
                                      }}
                                      className="min-h-[44px] px-3 rounded-lg bg-[#1d4ed8] text-white text-xs font-semibold"
                                    >
                                      Confirm Submit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmAction(null)}
                                      className="min-h-[44px] px-2.5 rounded-lg border border-[#cbd5e1] bg-white text-xs font-medium text-[#475569]"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() => setConfirmAction({ type: 'report', id: inc.incident_id })}
                                    className="min-h-[44px] px-3.5 py-1.5 rounded-lg bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-xs font-semibold transition disabled:opacity-60"
                                  >
                                    Submit Official Report (Demo)
                                  </button>
                                )
                              )}
                              {inc.incident_type === 'physical' && (
                                confirmAction?.type === 'notify' && confirmAction.id === inc.incident_id ? (
                                  contacts.filter((c) => c.exclude_abuser_linked === 0).length === 0 ? (
                                    <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-[#fff1f2] border border-[#fecdd3]">
                                      <span className="text-xs text-[#881337] font-medium">
                                        No active non-excluded trusted contacts configured.
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setConfirmAction(null);
                                          setSafetyTab('contacts');
                                          switchTab('safety');
                                        }}
                                        className="min-h-[44px] px-3 rounded-lg bg-[#1d4ed8] text-white text-xs font-semibold"
                                      >
                                        Open Trusted Contacts
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmAction(null)}
                                        className="min-h-[44px] px-2.5 rounded-lg border border-[#fecdd3] bg-white text-xs font-medium text-[#be123c]"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-[#fff1f2] border border-[#fecdd3]">
                                      <span className="text-xs text-[#881337] font-medium">
                                        Send simulated alert to non-excluded trusted contacts?
                                      </span>
                                      <button
                                        type="button"
                                        disabled={busyAction}
                                        onClick={async () => {
                                          setConfirmAction(null);
                                          await handleNotifyEmergency(inc.incident_id);
                                        }}
                                        className="min-h-[44px] px-3 rounded-lg bg-[#be123c] text-white text-xs font-semibold"
                                      >
                                        Confirm Notify
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmAction(null)}
                                        className="min-h-[44px] px-2.5 rounded-lg border border-[#fecdd3] bg-white text-xs font-medium text-[#be123c]"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  )
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() => setConfirmAction({ type: 'notify', id: inc.incident_id })}
                                    className="min-h-[44px] px-3.5 py-1.5 rounded-lg bg-[#be123c] hover:bg-[#9f1239] text-white text-xs font-semibold transition disabled:opacity-60"
                                  >
                                    Notify Trusted Contacts (Simulated)
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </section>
                  );
                })}
              </div>
            )}

            {recordsTab === 'recordings' && (
              <div className="space-y-4">
                <p className="text-xs text-[#475569]">
                  Recordings are only captured during explicitly activated safety-monitoring sessions.
                </p>
                {recordings.length === 0 ? (
                  <div className="bg-white rounded-2xl p-6 border border-[#dbe4f0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-sm text-[#475569]">No audio recordings saved yet.</p>
                    <button
                      type="button"
                      onClick={openVoiceCapture}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-xs font-semibold shrink-0"
                    >
                      Open Voice Note
                    </button>
                  </div>
                ) : (
                  <div className="grid gap-4">
                    {recordings.map((rec) => (
                      <article key={rec.recording_id} className="bg-white rounded-2xl p-5 border border-[#dbe4f0] space-y-2.5">
                        <div className="flex justify-between items-start gap-2">
                          <div>
                            <h2 className="font-bold text-[#0f172a]">{rec.title}</h2>
                            <p className="text-xs text-[#475569] tabular-nums">
                              {rec.recording_date} • {rec.recording_time} • Duration: {rec.duration}
                            </p>
                          </div>
                          {confirmDelete?.type === 'recording' && confirmDelete.id === rec.recording_id ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={handleDeleteConfirmed}
                                className="min-h-[44px] px-2.5 rounded-lg bg-[#be123c] text-white text-xs font-semibold"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(null)}
                                className="min-h-[44px] px-2.5 rounded-lg border border-[#cbd5e1] text-xs font-medium text-[#475569]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDelete({ type: 'recording', id: rec.recording_id })}
                              aria-label={`Delete recording ${rec.title}`}
                              className="w-11 h-11 -mr-2 -mt-2 rounded-xl text-[#64748b] hover:text-[#be123c] hover:bg-[#fff1f2] flex items-center justify-center shrink-0 transition"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        <div className="p-3 rounded-xl bg-[#f3f6fa] border border-[#dbe4f0] text-xs text-[#334155] leading-relaxed">
                          <strong>Transcript:</strong> {rec.transcription || 'No transcript available.'}
                        </div>
                        <div className="flex items-center gap-3 pt-1">
                          <button
                            type="button"
                            onClick={async () => {
                              if (playingRecordingId === rec.recording_id) {
                                audioPlayerRef.current?.pause();
                                audioPlayerRef.current = null;
                                if (audioUrlRef.current) {
                                  URL.revokeObjectURL(audioUrlRef.current);
                                  audioUrlRef.current = null;
                                }
                                setPlayingRecordingId(null);
                                return;
                              }
                              audioPlayerRef.current?.pause();
                              if (audioUrlRef.current) {
                                URL.revokeObjectURL(audioUrlRef.current);
                                audioUrlRef.current = null;
                              }
                              try {
                                const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';
                                const token = getToken();
                                const res = await fetch(`${apiBase}/api/recordings/${rec.recording_id}/audio`, {
                                  headers: token ? { Authorization: `Bearer ${token}` } : {},
                                });
                                if (!res.ok) {
                                  setStatusBanner({
                                    text: 'No audio file stored for this simulated/demo entry.',
                                    tone: 'info',
                                  });
                                  return;
                                }
                                const blob = await res.blob();
                                const url = URL.createObjectURL(blob);
                                audioUrlRef.current = url;
                                const audio = new Audio(url);
                                audioPlayerRef.current = audio;
                                audio.onended = () => {
                                  setPlayingRecordingId(null);
                                  if (audioUrlRef.current) {
                                    URL.revokeObjectURL(audioUrlRef.current);
                                    audioUrlRef.current = null;
                                  }
                                };
                                setPlayingRecordingId(rec.recording_id);
                                await audio.play();
                              } catch {
                                setPlayingRecordingId(null);
                                setStatusBanner({ text: 'Could not play audio recording.', tone: 'error' });
                              }
                            }}
                            className="min-h-[44px] px-3.5 py-1.5 rounded-lg bg-[#eff6ff] border border-[#bfdbfe] text-[#1e3a8a] text-xs font-semibold flex items-center gap-1.5"
                          >
                            <Play className="w-3.5 h-3.5" aria-hidden="true" />
                            {playingRecordingId === rec.recording_id ? 'Stop' : 'Play'}
                          </button>
                          <span className="text-xs text-[#475569]">
                            {playingRecordingId === rec.recording_id ? 'Playing preview…' : `Status: ${rec.recording_status}`}
                          </span>
                        </div>
                        {rec.local_ai_report && (
                          <div className="pt-2">
                            <LocalAiReportCard report={rec.local_ai_report} />
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}

            {recordsTab === 'reports' && (
              <div className="grid gap-4">
                {loading ? (
                  <div className="bg-white rounded-2xl p-6 border border-[#dbe4f0] text-sm text-[#475569]">
                    Loading reports…
                  </div>
                ) : reports.length === 0 ? (
                  <div className="bg-white rounded-2xl p-6 border border-[#dbe4f0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-sm text-[#475569]">
                      No reports prepared or submitted yet. Prepare a report from any saved incident in History.
                    </p>
                    <button
                      type="button"
                      onClick={() => setRecordsTab('history')}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-[#cbd5e1] text-[#1e3a8a] hover:bg-[#f3f6fa] text-xs font-semibold shrink-0"
                    >
                      Review Incident History
                    </button>
                  </div>
                ) : (
                  reports.map((rep) => (
                    <article key={rep.report_id} className="bg-white rounded-2xl p-5 border border-[#dbe4f0] space-y-2.5">
                      <div className="flex justify-between items-center gap-2">
                        <span className="font-bold text-[#1e3a8a] tabular-nums">{rep.submission_reference}</span>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#eff6ff] border border-[#bfdbfe] text-[#1d4ed8] text-xs font-semibold">
                          {rep.submission_status === 'submitted_demo'
                            ? 'Submitted (Demo)'
                            : rep.submission_status === 'prepared'
                            ? 'Prepared'
                            : rep.submission_status.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-xs text-[#475569] tabular-nums">
                        Victim: {rep.victim_name} • {rep.incident_date} {rep.incident_time} • Category: {rep.incident_type}
                      </p>
                      <p className="text-sm text-[#0f172a] leading-relaxed">{rep.description}</p>
                      {rep.submission_status === 'prepared' && (
                        confirmAction?.type === 'report' && confirmAction.id === rep.incident_id ? (
                          <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-[#eff6ff] border border-[#bfdbfe]">
                            <span className="text-xs text-[#1e3a8a] font-medium">
                              Submit this demo official report now?
                            </span>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={async () => {
                                setConfirmAction(null);
                                await handleSubmitReport(rep.incident_id);
                              }}
                              className="min-h-[44px] px-3 rounded-lg bg-[#1d4ed8] text-white text-xs font-semibold"
                            >
                              Confirm Submit
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmAction(null)}
                              className="min-h-[44px] px-2.5 rounded-lg border border-[#cbd5e1] bg-white text-xs font-medium text-[#475569]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => setConfirmAction({ type: 'report', id: rep.incident_id })}
                            className="min-h-[44px] px-4 py-1.5 rounded-lg bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-xs font-semibold transition"
                          >
                            Submit Official Report (Demo)
                          </button>
                        )
                      )}
                    </article>
                  ))
                )}
              </div>
            )}
            </div>
          </div>
        )}

        {/* 3. SUPPORT (Helplines, Messages, Understanding Abuse) */}
        {tab === 'support' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h1 className="text-xl font-bold text-[#0f172a]">Support &amp; Helplines</h1>
              <div className="grid grid-cols-4 rounded-xl bg-white border border-[#dbe4f0] p-1" role="tablist" aria-label="Support sections">
                {(
                  [
                    { id: 'helplines', label: 'Helplines' },
                    { id: 'ai_guide', label: 'AI Guide' },
                    { id: 'messages', label: 'Messages' },
                    { id: 'learn', label: 'Learn' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    role="tab"
                    id={`support-tab-${sub.id}`}
                    aria-selected={supportTab === sub.id}
                    aria-controls="support-panel"
                    tabIndex={supportTab === sub.id ? 0 : -1}
                    onClick={() => setSupportTab(sub.id)}
                    onKeyDown={(e) =>
                      handleSubTabKeyDown(e, 'support', ['helplines', 'ai_guide', 'messages', 'learn'] as const, sub.id, setSupportTab)
                    }
                    className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      supportTab === sub.id ? 'bg-[#0f766e] text-white' : 'text-[#475569] hover:text-[#0f172a]'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            <div id="support-panel" role="tabpanel" aria-labelledby={`support-tab-${supportTab}`} className="space-y-5">

            {supportTab === 'helplines' && (
              <div className="space-y-5">
                <div className="bg-[#fff1f2] border border-[#fecdd3] rounded-2xl p-4 flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-[#be123c] shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-xs text-[#be123c] leading-relaxed">
                    <strong>Immediate Danger:</strong> If you are in immediate physical danger in Malaysia, call{' '}
                    <a href="tel:999" className="font-bold underline">999</a> (PDRM Emergency) or{' '}
                    <a href="tel:15999" className="font-bold underline">15999</a> (Talian Kasih 24/7). All lines below support victims of any gender.
                  </p>
                </div>
                {(
                  [
                    { key: 'abuse_victims', title: 'Immediate Crisis & Abuse Support' },
                    { key: 'crisis_suicide', title: 'Emotional & Mental Health Support' },
                    { key: 'abusive_behaviour', title: 'Help to Stop Abusive Behaviour' },
                  ] as const
                ).map((group) => {
                  const items = MALAYSIA_RESOURCES.filter((r) => r.category === group.key);
                  return (
                    <section key={group.key} className="space-y-3">
                      <h2 className="text-sm font-bold text-[#0f766e]">{group.title}</h2>
                      <div className="grid md:grid-cols-2 gap-4">
                        {items.map((res) => {
                          const waDigits = res.whatsapp ? res.whatsapp.replace(/[^0-9]/g, '') : '';
                          const waIntl = waDigits.startsWith('0') ? `6${waDigits}` : waDigits;
                          return (
                            <article key={res.name} className="bg-white rounded-2xl p-5 border border-[#dbe4f0] space-y-2.5">
                              <h3 className="font-bold text-[#0f172a]">{res.name}</h3>
                              <p className="text-xs text-[#334155] leading-relaxed">{res.purpose}</p>
                              <p className="text-xs text-[#0f172a] tabular-nums">
                                <strong>Phone:</strong> {res.phone} {res.whatsapp ? `| WhatsApp: ${res.whatsapp}` : ''}
                              </p>
                              <p className="text-xs text-[#475569]">
                                <strong>Hours:</strong> {res.hours}
                              </p>
                              <div className="flex flex-wrap gap-2 pt-1">
                                <a
                                  href={`tel:${res.phone.replace(/\s+/g, '')}`}
                                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0f766e] hover:bg-[#115e59] text-white text-xs font-semibold flex items-center gap-1.5 transition"
                                >
                                  <Phone className="w-3.5 h-3.5" aria-hidden="true" /> Call
                                </a>
                                {waIntl && (
                                  <a
                                    href={`https://wa.me/${waIntl}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#f0fdfa] border border-[#99f6e4] hover:bg-[#ccfbf1] text-[#0f766e] text-xs font-semibold flex items-center gap-1.5 transition"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /> WhatsApp
                                  </a>
                                )}
                                <a
                                  href={res.website}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#cbd5e1] hover:bg-[#f3f6fa] text-[#1e3a8a] text-xs font-semibold flex items-center gap-1.5 transition"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" /> Website
                                </a>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}

            {supportTab === 'messages' && (
              loading ? (
                <div className="bg-white rounded-2xl p-6 border border-[#dbe4f0] text-sm text-[#475569]">
                  Loading supportive messages…
                </div>
              ) : messages.length === 0 ? (
                <div className="bg-white rounded-2xl p-6 border border-[#dbe4f0] text-sm text-[#475569]">
                  No supportive messages available yet.
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex gap-2" role="group" aria-label="Filter supportive messages">
                    <button
                      type="button"
                      aria-pressed={messageFilter === 'all'}
                      onClick={() => setMessageFilter('all')}
                      className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold transition ${
                        messageFilter === 'all'
                          ? 'bg-[#0f766e] text-white'
                          : 'bg-white border border-[#dbe4f0] text-[#475569]'
                      }`}
                    >
                      All ({messages.length})
                    </button>
                    <button
                      type="button"
                      aria-pressed={messageFilter === 'saved'}
                      onClick={() => setMessageFilter('saved')}
                      className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold transition ${
                        messageFilter === 'saved'
                          ? 'bg-[#0f766e] text-white'
                          : 'bg-white border border-[#dbe4f0] text-[#475569]'
                      }`}
                    >
                      Saved ({messages.filter((m) => m.is_saved).length})
                    </button>
                  </div>
                  {messages.filter((m) => messageFilter === 'all' || m.is_saved).length === 0 ? (
                    <div className="bg-white rounded-2xl p-6 border border-[#dbe4f0] text-sm text-[#475569]">
                      No saved messages yet. Tap the bookmark icon on any affirmation to save it here.
                    </div>
                  ) : (
                    <div className="grid sm:grid-cols-2 gap-4">
                      {messages
                        .filter((m) => messageFilter === 'all' || m.is_saved)
                        .map((m) => (
                          <article
                            key={m.message_id}
                            className="bg-white rounded-2xl p-5 border border-[#dbe4f0] flex justify-between items-start gap-3"
                          >
                            <div>
                              <span className="text-xs text-[#0f766e] font-semibold">
                                {m.category}
                              </span>
                              <p className="text-sm font-medium text-[#0f172a] mt-1 leading-relaxed">"{m.message_content}"</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleToggleSaveMessage(m.message_id)}
                              aria-label={m.is_saved ? 'Remove saved message' : 'Save supportive message'}
                              aria-pressed={Boolean(m.is_saved)}
                              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition ${
                                m.is_saved
                                  ? 'bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe]'
                                  : 'text-[#64748b] hover:bg-[#f3f6fa]'
                              }`}
                            >
                              <Bookmark className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </article>
                        ))}
                    </div>
                  )}
                </div>
              )
            )}

            {supportTab === 'ai_guide' && (
              wellbeing ? (
                <MalaysiaAICoachView
                  wellbeing={wellbeing}
                  savedReply={aiReplyState.reply}
                  savedLastAsked={aiReplyState.lastAsked}
                  onReplyReceived={(asked, guidance) => setAiReplyState({ lastAsked: asked, reply: guidance })}
                />
              ) : (
                <div className="bg-white rounded-2xl p-6 border border-[#dbe4f0] text-sm text-[#475569] flex items-center justify-between gap-3">
                  <span>{loadFailed ? 'Unable to load Malaysia Support Guide.' : 'Loading Malaysia Support Guide…'}</span>
                  {loadFailed && (
                    <button
                      type="button"
                      onClick={() => { setLoading(true); loadAll(); }}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#f0fdfa] border border-[#99f6e4] text-[#0f766e] text-xs font-semibold"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )
            )}

            {supportTab === 'learn' && <UnderstandingAbuseView />}
            </div>
          </div>
        )}

        {/* 4. SAFETY (Monitoring Mode, Log/Analyzer, Trusted Contacts) */}
        {tab === 'safety' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h1 className="text-xl font-bold text-[#0f172a]">Safety &amp; Logging</h1>
              <div className="grid grid-cols-2 rounded-xl bg-white border border-[#dbe4f0] p-1" role="tablist" aria-label="Safety sections">
                {(
                  [
                    { id: 'monitor', label: 'Monitor & Log' },
                    { id: 'contacts', label: 'Trusted Contacts' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    role="tab"
                    id={`safety-tab-${sub.id}`}
                    aria-selected={safetyTab === sub.id}
                    aria-controls="safety-panel"
                    tabIndex={safetyTab === sub.id ? 0 : -1}
                    onClick={() => switchSafetyTab(sub.id)}
                    onKeyDown={(e) =>
                      handleSubTabKeyDown(e, 'safety', ['monitor', 'contacts'] as const, sub.id, switchSafetyTab)
                    }
                    className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      safetyTab === sub.id ? 'bg-[#1d4ed8] text-white' : 'text-[#475569] hover:text-[#0f172a]'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            <div id="safety-panel" role="tabpanel" aria-labelledby={`safety-tab-${safetyTab}`} className="space-y-5">
            {safetyTab === 'monitor' && (
              <div className="space-y-5">
                <div className="bg-white rounded-2xl p-4 border border-[#dbe4f0] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-[#0f172a]">AI Analysis &amp; Speech Engine</p>
                    <p className="text-[11px] text-[#64748b]">
                      Active:{' '}
                      <span className="font-semibold text-[#1d4ed8]">
                        {aiProviderState
                          ? aiProviderState.effective_ai_provider === 'ilmu'
                            ? `ILMU API (${aiProviderState.effective_ai_model} + ${aiProviderState.effective_asr_mode})`
                            : aiProviderState.effective_ai_provider === 'heuristic'
                            ? 'Rule-Based Only (0 API credits)'
                            : `Local AI (${aiProviderState.effective_ai_model} + ${aiProviderState.effective_asr_mode})`
                          : 'Auto (Local in Dev / ILMU in Cloud)'}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label htmlFor="ai-engine-select" className="text-xs font-semibold text-[#475569]">
                      Engine:
                    </label>
                    <select
                      id="ai-engine-select"
                      disabled={aiProviderBusy}
                      value={aiProviderState?.mode ?? 'auto'}
                      onChange={async (e) => {
                        const mode = e.target.value as 'auto' | 'local' | 'ilmu' | 'heuristic';
                        setAiProviderBusy(true);
                        try {
                          const updated = await apiFetch<any>('/api/ai/provider', {
                            method: 'POST',
                            body: JSON.stringify({ mode }),
                          });
                          setAiProviderState(updated);
                        } catch (err: any) {
                          setStatusBanner({ text: err.message || 'Could not switch AI engine.', tone: 'error' });
                        } finally {
                          setAiProviderBusy(false);
                        }
                      }}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#cbd5e1] bg-[#f8fafc] text-xs font-semibold text-[#0f172a]"
                    >
                      <option value="auto">Auto (Local in Testing / ILMU in Cloud)</option>
                      <option value="local">Local AI (Ollama + Whisper — Free)</option>
                      <option value="ilmu" disabled={aiProviderState ? !aiProviderState.ilmu_configured : false}>
                        ILMU AI (ilmu-mini-v3.3 + ilmu-asr-v4.2){aiProviderState && !aiProviderState.ilmu_configured ? ' — Key Not Set' : ''}
                      </option>
                      <option value="heuristic">Rule-Based Only (0 API Credits)</option>
                    </select>
                  </div>
                </div>

                {/* Mode Toggle: Private Incident Journal vs Voice Note Capture */}
                <div className="grid grid-cols-2 rounded-xl bg-white border border-[#dbe4f0] p-1" role="tablist" aria-label="Logging mode">
                  <button
                    type="button"
                    role="tab"
                    id="logmode-tab-journal"
                    aria-selected={logMode === 'journal'}
                    aria-controls="logmode-panel"
                    tabIndex={logMode === 'journal' ? 0 : -1}
                    onClick={() => {
                      setVoiceRecording(false);
                      setVoiceSeconds(0);
                      setSirenActive(false);
                      setSirenConfirm(false);
                      setVoiceResult(null);
                      setSimResult(null);
                      setLogMode('journal');
                    }}
                    onKeyDown={(e) =>
                      handleSubTabKeyDown(e, 'logmode', ['journal', 'voice'] as const, logMode, (next) => {
                        setVoiceRecording(false);
                        setVoiceSeconds(0);
                        setSirenActive(false);
                        setSirenConfirm(false);
                        setVoiceResult(null);
                        setSimResult(null);
                        setLogMode(next);
                      })
                    }
                    className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold transition ${
                      logMode === 'journal' ? 'bg-[#1d4ed8] text-white' : 'text-[#475569] hover:text-[#0f172a]'
                    }`}
                  >
                    Written Incident Log
                  </button>
                  <button
                    type="button"
                    role="tab"
                    id="logmode-tab-voice"
                    aria-selected={logMode === 'voice'}
                    aria-controls="logmode-panel"
                    tabIndex={logMode === 'voice' ? 0 : -1}
                    onClick={() => {
                      setSimResult(null);
                      setLogMode('voice');
                    }}
                    onKeyDown={(e) =>
                      handleSubTabKeyDown(e, 'logmode', ['journal', 'voice'] as const, logMode, (next) => {
                        setVoiceRecording(false);
                        setVoiceSeconds(0);
                        setSirenActive(false);
                        setSirenConfirm(false);
                        setVoiceResult(null);
                        setSimResult(null);
                        setLogMode(next);
                      })
                    }
                    className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold transition ${
                      logMode === 'voice' ? 'bg-[#1d4ed8] text-white' : 'text-[#475569] hover:text-[#0f172a]'
                    }`}
                  >
                    Voice Note &amp; Safety Mode
                  </button>
                </div>

                <div id="logmode-panel" role="tabpanel" aria-labelledby={`logmode-tab-${logMode}`} className="space-y-5">

                {logMode === 'voice' && (
                  <section className="bg-white rounded-2xl p-5 md:p-6 border border-[#dbe4f0] space-y-4">
                    <div className="space-y-1">
                      <h2 className="text-lg font-bold text-[#0f172a]">Voice Capture &amp; Safety Mode</h2>
                      <p className="text-xs text-[#475569]">
                        Recording runs only while you explicitly start a session—never in the background. Simulated in prototype: no live siren audio or external dispatch occurs.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        aria-pressed={safetyMode === 'silent'}
                        onClick={() => { setSafetyMode('silent'); setSirenActive(false); setSirenConfirm(false); }}
                        className={`min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 border transition ${
                          safetyMode === 'silent'
                            ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]'
                            : 'bg-white text-[#334155] border-[#cbd5e1]'
                        }`}
                      >
                        <VolumeX className="w-4 h-4" /> Silent Mode (Discreet)
                      </button>
                      <button
                        type="button"
                        aria-pressed={safetyMode === 'siren' && sirenActive}
                        onClick={() => setSirenConfirm(true)}
                        className={`min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 border transition ${
                          safetyMode === 'siren' && sirenActive
                            ? 'bg-[#be123c] text-white border-[#be123c]'
                            : 'bg-white text-[#334155] border-[#cbd5e1]'
                        }`}
                      >
                        <Volume2 className="w-4 h-4" /> Siren Mode (Deterrent)
                      </button>
                    </div>
                    {sirenConfirm && !sirenActive && (
                      <div className="p-4 rounded-xl bg-[#fff1f2] border border-[#fecdd3] space-y-2.5">
                        <p className="text-xs text-[#881337] font-medium leading-relaxed">
                          Confirm Siren Activation: Siren Mode plays a loud alert and is never triggered automatically.
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => { setSafetyMode('siren'); setSirenActive(true); setSirenConfirm(false); }}
                            className="min-h-[44px] px-4 py-2 rounded-lg bg-[#be123c] text-white text-xs font-semibold"
                          >
                            Confirm &amp; Activate Siren
                          </button>
                          <button
                            type="button"
                            onClick={() => { setSafetyMode('silent'); setSirenConfirm(false); }}
                            className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#fecdd3] text-[#be123c] text-xs font-semibold"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                    {sirenActive && (
                      <div role="status" className="p-3.5 rounded-xl bg-[#be123c] text-white text-sm font-semibold flex justify-between items-center">
                        <span>SIREN ACTIVE (Simulated) — Emergency Recording in Progress</span>
                        <button
                          type="button"
                          onClick={() => { setSirenActive(false); setSirenConfirm(false); setSafetyMode('silent'); }}
                          className="min-h-[44px] px-3 underline text-xs"
                        >
                          Stop
                        </button>
                      </div>
                    )}

                    <div>
                      <label htmlFor="voice-optional-note" className="block text-xs font-semibold text-[#334155] mb-1.5">
                        Optional Written Context
                      </label>
                      <textarea
                        id="voice-optional-note"
                        rows={2}
                        value={voiceNoteText}
                        onChange={(e) => setVoiceNoteText(e.target.value)}
                        placeholder="Optional note to attach when you save this voice note..."
                        className="w-full p-3 rounded-xl border border-[#cbd5e1] text-sm text-[#0f172a]"
                      />
                      <div className="flex flex-wrap items-center gap-2 pt-1.5">
                        <span className="text-[11px] font-medium text-[#64748b]">Demo voice samples:</span>
                        <button
                          type="button"
                          onClick={() =>
                            setVoiceNoteText(
                              '[00:08] You ni memang useless lah, bodoh! [00:19] Jangan cabar I, nanti aku pukul kau kalau you keluar rumah.'
                            )
                          }
                          className="rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#f8fafc]"
                        >
                          Manglish Abuse &amp; Threat
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setVoiceNoteText(
                              '[00:05] Haha janganlah marah, I was just joking about the traffic tadi. [00:14] If it rains later, we can just order food.'
                            )
                          }
                          className="rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#f8fafc]"
                        >
                          Non-Abusive / Joke
                        </button>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-[#f3f6fa] border border-[#dbe4f0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-[#0f172a]">
                          {voiceRecording
                            ? micActive
                              ? 'Recording active (microphone live)'
                              : 'Recording active (note mode)'
                            : 'Ready to capture voice note'}
                        </p>
                        <p className="text-xs text-[#475569] tabular-nums">
                          {voiceRecording
                            ? `Elapsed: ${String(Math.floor(voiceSeconds / 60)).padStart(2, '0')}:${String(voiceSeconds % 60).padStart(2, '0')} • ${safetyMode === 'silent' ? 'Silent Mode' : 'Siren Mode'}`
                            : 'Tap Start when safe; stops and saves privately on your command.'}
                        </p>
                        {micError && <p className="mt-1 text-xs text-amber-700">{micError}</p>}
                      </div>
                      {!voiceRecording ? (
                        <button
                          type="button"
                          onClick={startVoiceCapture}
                          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-sm font-semibold flex items-center justify-center gap-2 shrink-0"
                        >
                          <Mic className="w-4 h-4" /> Start Voice Note
                        </button>
                      ) : (
                        <div className="flex flex-wrap gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={handleStopAndSaveVoice}
                            className={`min-h-[44px] px-4 py-2.5 rounded-xl text-white text-sm font-semibold transition ${
                              safetyMode === 'siren'
                                ? 'bg-[#be123c] hover:bg-[#9f1239]'
                                : 'bg-[#1d4ed8] hover:bg-[#1e3a8a]'
                            }`}
                          >
                            {busyAction ? 'Saving…' : 'Stop & Save Voice Note'}
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => {
                              stopVoiceCapture();
                              setVoiceRecording(false);
                              setVoiceSeconds(0);
                              setVoiceNoteText('');
                            }}
                            className="min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#cbd5e1] bg-white text-[#475569] text-sm font-semibold"
                          >
                            Discard
                          </button>
                        </div>
                      )}
                    </div>
                    {voiceResult && (
                      <div aria-live="polite" className="p-4 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] text-xs space-y-1.5">
                        <p className="font-bold text-[#1e3a8a]">
                          Your voice note has been saved privately to your records.
                        </p>
                        <p className="text-[#334155]">
                          Tagged pattern: <span className="font-semibold capitalize">{voiceResult.incident_type}</span>. Review audio transcripts under Records → Audio.
                        </p>
                        <LocalAiReportCard report={voiceResult.local_ai_report} />
                      </div>
                    )}
                  </section>
                )}

                {/* Calm Incident Journal Form */}
                {logMode === 'journal' && (
                <form onSubmit={handleAnalyze} className="bg-white rounded-2xl p-5 md:p-6 border border-[#dbe4f0] space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-lg font-bold text-[#0f172a]">Log an Incident Privately</h2>
                    <p className="text-xs text-[#475569]">
                      Write what happened in your own words. Saved entries stay private to your account.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="incident-date" className="block text-xs font-semibold text-[#334155] mb-1">
                        Date
                      </label>
                      <input
                        id="incident-date"
                        type="date"
                        value={incidentDate}
                        onChange={(e) => setIncidentDate(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#cbd5e1] bg-white text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor="incident-time" className="block text-xs font-semibold text-[#334155] mb-1">
                        Time
                      </label>
                      <input
                        id="incident-time"
                        type="time"
                        value={incidentTime}
                        onChange={(e) => setIncidentTime(e.target.value)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#cbd5e1] bg-white text-sm tabular-nums"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="incident-transcript" className="sr-only">
                      Incident description
                    </label>
                    <textarea
                      id="incident-transcript"
                      rows={4}
                      required
                      value={simTranscript}
                      onChange={(e) => setSimTranscript(e.target.value)}
                      placeholder="Describe what happened, what was said, or anything you want to remember..."
                      className="w-full p-3.5 rounded-xl border border-[#cbd5e1] text-sm text-[#0f172a]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-sm font-semibold transition disabled:opacity-60"
                  >
                    {busyAction ? 'Saving…' : 'Save Private Entry'}
                  </button>

                  {simResult && (
                    <div aria-live="polite" className="p-4 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] text-xs space-y-1.5">
                      <p className="font-bold text-[#1e3a8a]">
                        Your entry has been saved privately to your records.
                      </p>
                      <p className="text-[#334155]">
                        Tagged pattern: <span className="font-semibold capitalize">{simResult.incident_type}</span>. You are in control of whether it remains private.
                      </p>
                      <LocalAiReportCard report={simResult.local_ai_report} />
                    </div>
                  )}

                  {isDemoMode && (
                    <details className="pt-3 border-t border-[#e2e8f0]">
                      <summary className="cursor-pointer text-xs font-semibold text-[#475569] hover:text-[#1e3a8a] py-2">
                        Demo Scenarios &amp; Detection Simulator (?demo=1)
                      </summary>
                      <div className="mt-3 space-y-3 p-3.5 rounded-xl bg-[#f3f6fa] border border-[#dbe4f0]">
                        <p className="text-xs text-[#475569]">
                          Test the Three-Indicator Rule prototype heuristic (uses IlmuCode ilmu-asr-v4.2 when configured; mocked otherwise).
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSimTranscript('You are so useless and worthless. Nobody wants you, you cannot do anything without me.');
                              setSimImpact(false);
                              setSimIntensity(false);
                            }}
                            className="min-h-[44px] px-3 py-1.5 rounded-lg bg-white border border-[#bfdbfe] text-[#1e3a8a] text-xs font-semibold"
                          >
                            Scenario A: Psychological
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSimTranscript('Stop! I will hurt you, you will regret this!');
                              setSimImpact(true);
                              setSimIntensity(true);
                            }}
                            className="min-h-[44px] px-3 py-1.5 rounded-lg bg-white border border-[#fecdd3] text-[#be123c] text-xs font-semibold"
                          >
                            Scenario B: Physical
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSimTranscript('Hey, turn down the TV! I cannot hear you over the football match!');
                              setSimImpact(false);
                              setSimIntensity(true);
                            }}
                            className="min-h-[44px] px-3 py-1.5 rounded-lg bg-white border border-[#cbd5e1] text-[#334155] text-xs font-semibold"
                          >
                            Scenario C: Benign Noise
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-4 text-xs text-[#334155]">
                          <label className="flex items-center gap-2 min-h-[44px]">
                            <input type="checkbox" checked={simImpact} onChange={(e) => setSimImpact(e.target.checked)} />
                            Sudden Impact-Like Noise
                          </label>
                          <label className="flex items-center gap-2 min-h-[44px]">
                            <input type="checkbox" checked={simIntensity} onChange={(e) => setSimIntensity(e.target.checked)} />
                            Vocal Intensity / Screaming Spike
                          </label>
                          <label className="flex items-center gap-2 min-h-[44px]">
                            Threshold:
                            <input
                              type="number"
                              min={1}
                              max={5}
                              value={simThreshold}
                              onChange={(e) => setSimThreshold(Number(e.target.value))}
                              className="w-16 min-h-[44px] px-2.5 py-2 border border-[#cbd5e1] bg-white rounded-lg tabular-nums"
                            />
                          </label>
                        </div>
                      </div>
                    </details>
                  )}
                </form>
                )}
                </div>

                {/* Secret Unlock Reminder */}
                <section className="bg-white rounded-2xl p-5 border border-[#dbe4f0] flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-[#1d4ed8] shrink-0 mt-0.5" />
                  <div className="text-xs text-[#334155] space-y-1 leading-relaxed">
                    <p className="font-bold text-[#0f172a]">Disguised Entry Reminder</p>
                    <p>
                      From the decoy novel reader, open <strong>Account Settings → Change Reading Password</strong> and enter
                      your Account PIN into the <strong>Current Password</strong> field to return here.
                    </p>
                  </div>
                </section>
              </div>
            )}

            {safetyTab === 'contacts' && (
              <div className="space-y-5">
                <form onSubmit={handleAddContact} className="bg-white rounded-2xl p-5 border border-[#dbe4f0] space-y-3.5">
                  <h2 className="text-base font-bold text-[#0f172a]">Add Trusted Contact</h2>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="contact-name" className="block text-xs font-semibold text-[#334155] mb-1">
                        Name
                      </label>
                      <input
                        id="contact-name"
                        type="text"
                        required
                        placeholder="e.g. Aisyah"
                        value={newContact.contact_name}
                        onChange={(e) => setNewContact({ ...newContact, contact_name: e.target.value })}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#cbd5e1] text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="contact-phone" className="block text-xs font-semibold text-[#334155] mb-1">
                        Phone Number
                      </label>
                      <input
                        id="contact-phone"
                        type="tel"
                        required
                        placeholder="+6012..."
                        value={newContact.phone_number}
                        onChange={(e) => setNewContact({ ...newContact, phone_number: e.target.value })}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#cbd5e1] text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="contact-rel" className="block text-xs font-semibold text-[#334155] mb-1">
                        Relationship
                      </label>
                      <select
                        id="contact-rel"
                        value={newContact.relationship}
                        onChange={(e) => setNewContact({ ...newContact, relationship: e.target.value })}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[#cbd5e1] text-sm bg-white"
                      >
                        <option>Friend</option>
                        <option>Parent</option>
                        <option>Sibling</option>
                        <option>Relative</option>
                        <option>Partner</option>
                        <option>Other</option>
                      </select>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[#334155] min-h-[44px]">
                    <input
                      type="checkbox"
                      checked={newContact.exclude_abuser_linked}
                      onChange={(e) => setNewContact({ ...newContact, exclude_abuser_linked: e.target.checked })}
                    />
                    Exclude from automatic emergency alerts (potentially connected to abuser)
                  </label>
                  <button
                    type="submit"
                    disabled={busyAction}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-sm font-semibold flex items-center gap-1.5 transition"
                  >
                    <Plus className="w-4 h-4" /> Add Contact
                  </button>
                </form>

                {wellbeing && (
                  <AutoAlertPreferenceCard
                    enabled={wellbeing.auto_alert_on_zero_hearts}
                    trustedContactsCount={contacts.filter((c) => c.exclude_abuser_linked === 0).length}
                    busy={busyAction}
                    onToggleAutoAlert={handleToggleAutoAlert}
                  />
                )}

                {contacts.length === 0 ? (
                  <div className="bg-white rounded-2xl p-6 border border-[#dbe4f0] text-sm text-[#475569]">
                    No trusted contacts added yet. Add someone you trust above to enable simulated alerts.
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-4">
                    {contacts.map((c) => (
                      <article key={c.contact_id} className="bg-white rounded-2xl p-4 border border-[#dbe4f0] space-y-2.5">
                        <div className="flex justify-between items-start gap-2">
                          <div>
                            <p className="font-bold text-[#0f172a]">{c.contact_name}</p>
                            <p className="text-xs text-[#475569] tabular-nums">
                              {c.relationship} • {c.phone_number}
                            </p>
                            {c.exclude_abuser_linked === 1 && (
                              <span className="inline-block mt-1.5 px-2 py-0.5 rounded-full bg-[#fff1f2] border border-[#fecdd3] text-[#be123c] text-xs font-medium">
                                Excluded from alerts
                              </span>
                            )}
                          </div>
                          {confirmDelete?.type === 'contact' && confirmDelete.id === c.contact_id ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={handleDeleteConfirmed}
                                className="min-h-[44px] px-2.5 rounded-lg bg-[#be123c] text-white text-xs font-semibold"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(null)}
                                className="min-h-[44px] px-2.5 rounded-lg border border-[#cbd5e1] text-xs font-medium text-[#475569]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDelete({ type: 'contact', id: c.contact_id })}
                              aria-label={`Delete contact ${c.contact_name}`}
                              className="w-11 h-11 -mr-2 -mt-2 rounded-xl text-[#64748b] hover:text-[#be123c] hover:bg-[#fff1f2] flex items-center justify-center shrink-0 transition"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleToggleContactExclude(c)}
                          className="min-h-[44px] px-3 py-1.5 rounded-lg border border-[#dbe4f0] hover:bg-[#f3f6fa] text-xs font-semibold text-[#334155] transition"
                        >
                          {c.exclude_abuser_linked === 1 ? 'Include in emergency alerts' : 'Exclude from emergency alerts'}
                        </button>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
            </div>
          </div>
        )}

        {/* 5. SAFETY BAND (Interactive 3D Wearable & IoT Simulator) */}
        {tab === 'band' && (
          <Suspense
            fallback={
              <div className="bg-white rounded-2xl border border-[#dbe4f0] p-8 text-center text-sm text-[#475569]">
                Loading 3D Novelist Safety Band workspace…
              </div>
            }
          >
            <SafetyBandView
              contacts={contacts}
              onDataChanged={loadAll}
              onStatusMessage={setStatusBanner}
            />
          </Suspense>
        )}
      </main>

      {/* Mobile Bottom Thumb Navigation (4 sections + thumb-zone Quick Exit) */}
      <nav
        aria-label="Mobile protected space navigation"
        className="md:hidden sticky bottom-0 mt-auto inset-x-0 z-30 bg-white border-t border-[#dbe4f0] grid grid-cols-5"
      >
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={tab === item.id ? 'page' : undefined}
            onClick={() => switchTab(item.id)}
            className={`min-h-[56px] flex flex-col items-center justify-center gap-1 text-xs font-semibold transition ${
              tab === item.id ? 'text-[#1d4ed8]' : 'text-[#475569]'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={onQuickExit}
          aria-label="Quick Exit to decoy reader"
          className="min-h-[56px] flex flex-col items-center justify-center gap-1 text-xs font-bold text-[#be123c] bg-[#fff1f2] border-l border-[#fecdd3]"
        >
          <LogOut className="w-5 h-5" />
          <span>Exit</span>
        </button>
      </nav>
    </div>
  );
};
