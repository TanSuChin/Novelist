import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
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
} from 'lucide-react';
import { apiFetch } from '../api';
import { MALAYSIA_RESOURCES } from '../data/supportResources';
import { UnderstandingAbuseView } from './UnderstandingAbuseView';

type PrimaryTab = 'home' | 'records' | 'support' | 'safety';
type RecordsSubTab = 'history' | 'recordings' | 'reports';
type SupportSubTab = 'helplines' | 'messages' | 'learn';
type SafetySubTab = 'monitor' | 'contacts';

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
  const [busyAction, setBusyAction] = useState(false);
  const [summary, setSummary] = useState<any>(null);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [recordings, setRecordings] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [statusBanner, setStatusBanner] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  // Two-step confirmation for destructive deletions & high-stakes actions
  const [confirmDelete, setConfirmDelete] = useState<{ type: 'incident' | 'recording' | 'contact'; id: number } | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ type: 'report' | 'notify'; id: number } | null>(null);

  // Safety Mode, Voice Capture & AI Detection Simulator State
  const [logMode, setLogMode] = useState<'journal' | 'voice'>('journal');
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [safetyMode, setSafetyMode] = useState<'silent' | 'siren'>('silent');
  const [sirenConfirm, setSirenConfirm] = useState(false);
  const [sirenActive, setSirenActive] = useState(false);
  const [simTranscript, setSimTranscript] = useState('');
  const [simImpact, setSimImpact] = useState(false);
  const [simIntensity, setSimIntensity] = useState(false);
  const [simThreshold, setSimThreshold] = useState(3);
  const [simResult, setSimResult] = useState<any>(null);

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
    try {
      const [sum, inc, rec, rep, con, msg] = await Promise.all([
        apiFetch('/api/dashboard/summary'),
        apiFetch<any[]>('/api/incidents'),
        apiFetch<any[]>('/api/recordings'),
        apiFetch<any[]>('/api/reports'),
        apiFetch<any[]>('/api/contacts'),
        apiFetch<any[]>('/api/supportive-messages'),
      ]);
      setSummary(sum);
      setIncidents(inc);
      setRecordings(rec);
      setReports(rep);
      setContacts(con);
      setMessages(msg);
    } catch (e: any) {
      setStatusBanner({ text: e.message || 'Unable to refresh your records right now.', tone: 'error' });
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
        }),
      });
      setSimResult(res);
      setStatusBanner({ text: 'Session analyzed and saved privately to your records.', tone: 'info' });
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

  const handleToggleSaveMessage = async (id: number) => {
    try {
      await apiFetch(`/api/supportive-messages/${id}/toggle-save`, { method: 'POST' });
      await loadAll();
    } catch (err: any) {
      setStatusBanner({ text: err.message || 'Could not update saved message.', tone: 'error' });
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
    setSafetyMode('silent');
    setSafetyTab('monitor');
    setTab('safety');
  };

  const openVoiceCapture = () => {
    setLogMode('voice');
    setSafetyMode('silent');
    setSafetyTab('monitor');
    setTab('safety');
  };

  const handleStopAndSaveVoice = async () => {
    setVoiceRecording(false);
    setBusyAction(true);
    setStatusBanner(null);
    const durationLabel = `${String(Math.floor(voiceSeconds / 60)).padStart(2, '0')}:${String(voiceSeconds % 60).padStart(2, '0')}`;
    const noteText =
      simTranscript.trim() ||
      `Voice note captured in ${safetyMode === 'silent' ? 'Silent' : 'Siren'} Mode (${durationLabel}).`;
    try {
      const res = await apiFetch<any>('/api/detection/analyze', {
        method: 'POST',
        body: JSON.stringify({
          title: `${safetyMode === 'silent' ? 'Silent' : 'Siren'} Voice Note (${durationLabel})`,
          transcript: noteText,
          has_impact_sound: simImpact,
          has_vocal_intensity_spike: simIntensity,
          threshold: simThreshold,
          mode: safetyMode,
        }),
      });
      setSimResult(res);
      setVoiceSeconds(0);
      setSimTranscript('');
      setStatusBanner({ text: 'Voice note saved privately to your records.', tone: 'info' });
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
                aria-current={tab === item.id ? 'page' : undefined}
                onClick={() => setTab(item.id)}
                className={`min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                  tab === item.id
                    ? 'bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe]'
                    : 'text-[#475569] hover:bg-[#f3f6fa] border border-transparent'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="pt-4 border-t border-[#dbe4f0] text-xs text-[#475569] space-y-1.5">
          <p>
            Signed in as <strong className="text-[#0f172a]">{user.name}</strong>
          </p>
          <p className="leading-relaxed">
            Quick Exit (<kbd className="font-mono text-[11px]">Shift+Esc</kbd>) returns immediately to the decoy reader; it cannot erase browser history.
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
      <main className="flex-1 p-4 md:p-8 max-w-4xl w-full mx-auto space-y-5">
        {statusBanner && (
          <div
            role="status"
            className={`p-3.5 rounded-xl border text-sm flex justify-between items-center gap-3 ${
              statusBanner.tone === 'error'
                ? 'bg-[#fff1f2] border-[#fecdd3] text-[#be123c]'
                : 'bg-[#eff6ff] border-[#bfdbfe] text-[#1e3a8a]'
            }`}
          >
            <span>{statusBanner.text}</span>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="min-h-[36px] px-2.5 text-xs font-semibold underline shrink-0"
            >
              Dismiss
            </button>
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
                    setTab('support');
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

            {/* Compact Overview Counts */}
            {loading ? (
              <div className="bg-white rounded-2xl border border-[#dbe4f0] p-6 text-sm text-[#475569]">
                Loading your private summary…
              </div>
            ) : (
              summary && (
                <>
                  <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <button
                      type="button"
                      onClick={() => { setRecordsTab('history'); setTab('records'); }}
                      className="text-left bg-white p-4 rounded-xl border border-[#dbe4f0] hover:border-[#1d4ed8] transition"
                    >
                      <p className="text-xs font-medium text-[#475569]">Incidents</p>
                      <p className="text-2xl font-bold text-[#0f172a] mt-1 tabular-nums">{summary.total_incidents}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setRecordsTab('recordings'); setTab('records'); }}
                      className="text-left bg-white p-4 rounded-xl border border-[#dbe4f0] hover:border-[#1d4ed8] transition"
                    >
                      <p className="text-xs font-medium text-[#475569]">Audio Clips</p>
                      <p className="text-2xl font-bold text-[#0f172a] mt-1 tabular-nums">{summary.audio_recordings}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setRecordsTab('reports'); setTab('records'); }}
                      className="text-left bg-white p-4 rounded-xl border border-[#dbe4f0] hover:border-[#1d4ed8] transition"
                    >
                      <p className="text-xs font-medium text-[#475569]">Pending Reports</p>
                      <p className="text-2xl font-bold text-[#1d4ed8] mt-1 tabular-nums">{summary.pending_reports}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => { setSafetyTab('contacts'); setTab('safety'); }}
                      className="text-left bg-white p-4 rounded-xl border border-[#dbe4f0] hover:border-[#1d4ed8] transition"
                    >
                      <p className="text-xs font-medium text-[#475569]">Trusted Contacts</p>
                      <p className="text-2xl font-bold text-[#0f766e] mt-1 tabular-nums">{summary.trusted_contacts}</p>
                    </button>
                  </section>

                  {/* Recent Entries Timeline */}
                  <section className="bg-white rounded-2xl p-5 border border-[#dbe4f0] space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-bold text-[#0f172a]">Recent Entries</h2>
                      <button
                        type="button"
                        onClick={() => { setRecordsTab('history'); setTab('records'); }}
                        className="text-xs font-semibold text-[#1d4ed8] hover:underline min-h-[36px] px-2"
                      >
                        View all
                      </button>
                    </div>
                    {summary.recent_incidents.length === 0 ? (
                      <p className="text-sm text-[#475569]">
                        No incidents recorded yet. Tap "Log Incident" above whenever you are ready.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {summary.recent_incidents.map((inc: any) => (
                          <article
                            key={inc.incident_id}
                            className="p-3.5 rounded-xl bg-[#f8fafc] border border-[#dbe4f0] space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold capitalize ${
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
                              <span className="text-xs font-semibold text-[#475569] capitalize">
                                {inc.reporting_status.replace('_', ' ')}
                              </span>
                            </div>
                            <p className="text-sm text-[#0f172a] leading-relaxed">{inc.description}</p>
                          </article>
                        ))}
                      </div>
                    )}
                  </section>
                </>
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
              <div className="grid grid-cols-3 rounded-xl bg-white border border-[#dbe4f0] p-1" role="tablist">
                {(
                  [
                    { id: 'history', label: 'History' },
                    { id: 'recordings', label: 'Audio' },
                    { id: 'reports', label: 'Reports' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    role="tab"
                    aria-selected={recordsTab === sub.id}
                    onClick={() => setRecordsTab(sub.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      recordsTab === sub.id ? 'bg-[#1d4ed8] text-white' : 'text-[#475569] hover:text-[#0f172a]'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            {recordsTab === 'history' && (
              <div className="space-y-4">
                <p className="text-xs text-[#475569]">
                  Psychological abuse records remain private unless you explicitly choose to submit a report.
                </p>
                {(['psychological', 'physical'] as const).map((type) => {
                  const filtered = incidents.filter((i) => i.incident_type === type);
                  return (
                    <section key={type} className="bg-white rounded-2xl p-5 border border-[#dbe4f0] space-y-3">
                      <h2 className="text-base font-bold text-[#0f172a] tabular-nums">
                        {type === 'psychological' ? 'Psychological & Emotional Abuse' : 'Physical Abuse Indicators'} (
                        {filtered.length})
                      </h2>
                      {filtered.length === 0 ? (
                        <p className="text-sm text-[#475569]">No {type} incidents recorded.</p>
                      ) : (
                        filtered.map((inc) => (
                          <div key={inc.incident_id} className="p-4 rounded-xl bg-[#f8fafc] border border-[#dbe4f0] space-y-2.5">
                            <div className="flex justify-between items-start gap-2">
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs font-semibold text-[#1e3a8a] tabular-nums">
                                    {inc.incident_date} at {inc.incident_time}
                                  </span>
                                  <span className="text-xs text-[#475569] tabular-nums">
                                    Confidence: {Math.round(inc.detection_confidence * 100)}%
                                  </span>
                                </div>
                                <p className="text-sm text-[#0f172a] mt-1 leading-relaxed">{inc.description}</p>
                                {inc.detected_phrases && (
                                  <p className="text-xs text-[#be123c] mt-1">
                                    <strong>Detected phrases:</strong> {inc.detected_phrases}
                                  </p>
                                )}
                              </div>
                              {confirmDelete?.type === 'incident' && confirmDelete.id === inc.incident_id ? (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={handleDeleteConfirmed}
                                    className="min-h-[36px] px-2.5 rounded-lg bg-[#be123c] text-white text-xs font-semibold"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDelete(null)}
                                    className="min-h-[36px] px-2.5 rounded-lg border border-[#cbd5e1] text-xs font-medium text-[#475569]"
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
                                      className="min-h-[36px] px-3 rounded-lg bg-[#1d4ed8] text-white text-xs font-semibold"
                                    >
                                      Confirm Submit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmAction(null)}
                                      className="min-h-[36px] px-2.5 rounded-lg border border-[#cbd5e1] bg-white text-xs font-medium text-[#475569]"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() => setConfirmAction({ type: 'report', id: inc.incident_id })}
                                    className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-xs font-semibold transition disabled:opacity-60"
                                  >
                                    Submit Official Report (Demo)
                                  </button>
                                )
                              )}
                              {inc.incident_type === 'physical' && (
                                confirmAction?.type === 'notify' && confirmAction.id === inc.incident_id ? (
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
                                      className="min-h-[36px] px-3 rounded-lg bg-[#be123c] text-white text-xs font-semibold"
                                    >
                                      Confirm Notify
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmAction(null)}
                                      className="min-h-[36px] px-2.5 rounded-lg border border-[#fecdd3] bg-white text-xs font-medium text-[#be123c]"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() => setConfirmAction({ type: 'notify', id: inc.incident_id })}
                                    className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#be123c] hover:bg-[#9f1239] text-white text-xs font-semibold transition disabled:opacity-60"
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
                  <div className="bg-white rounded-2xl p-6 border border-[#dbe4f0] text-sm text-[#475569]">
                    No audio recordings saved yet.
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
                                className="min-h-[36px] px-2.5 rounded-lg bg-[#be123c] text-white text-xs font-semibold"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(null)}
                                className="min-h-[36px] px-2.5 rounded-lg border border-[#cbd5e1] text-xs font-medium text-[#475569]"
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
                            onClick={() =>
                              setStatusBanner({ text: `Playing ${rec.title} (demo audio player)`, tone: 'info' })
                            }
                            className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#eff6ff] border border-[#bfdbfe] text-[#1e3a8a] text-xs font-semibold flex items-center gap-1.5"
                          >
                            <Play className="w-3.5 h-3.5" /> Play
                          </button>
                          <span className="text-xs text-[#475569]">Status: {rec.recording_status}</span>
                        </div>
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
                  <div className="bg-white rounded-2xl p-6 border border-[#dbe4f0] text-sm text-[#475569]">
                    No reports prepared or submitted yet.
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
                              className="min-h-[36px] px-3 rounded-lg bg-[#1d4ed8] text-white text-xs font-semibold"
                            >
                              Confirm Submit
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmAction(null)}
                              className="min-h-[36px] px-2.5 rounded-lg border border-[#cbd5e1] bg-white text-xs font-medium text-[#475569]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => setConfirmAction({ type: 'report', id: rep.incident_id })}
                            className="min-h-[40px] px-4 py-1.5 rounded-lg bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-xs font-semibold transition"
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
        )}

        {/* 3. SUPPORT (Helplines, Messages, Understanding Abuse) */}
        {tab === 'support' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h1 className="text-xl font-bold text-[#0f172a]">Support &amp; Helplines</h1>
              <div className="grid grid-cols-3 rounded-xl bg-white border border-[#dbe4f0] p-1" role="tablist">
                {(
                  [
                    { id: 'helplines', label: 'Helplines' },
                    { id: 'messages', label: 'Messages' },
                    { id: 'learn', label: 'Learn' },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    role="tab"
                    aria-selected={supportTab === sub.id}
                    onClick={() => setSupportTab(sub.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      supportTab === sub.id ? 'bg-[#0f766e] text-white' : 'text-[#475569] hover:text-[#0f172a]'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            {supportTab === 'helplines' && (
              <div className="space-y-5">
                <div className="bg-[#fff1f2] border border-[#fecdd3] rounded-2xl p-4 flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-[#be123c] shrink-0 mt-0.5" />
                  <p className="text-xs text-[#881337] leading-relaxed">
                    <strong>Immediate Danger:</strong> If you are in immediate physical danger in Malaysia, call{' '}
                    <strong>999</strong> (PDRM Emergency) or <strong>15999</strong> (Talian Kasih 24/7).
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
                        {items.map((res) => (
                          <article key={res.name} className="bg-white rounded-2xl p-5 border border-[#dbe4f0] space-y-2.5">
                            <h3 className="font-bold text-[#0f172a]">{res.name}</h3>
                            <p className="text-xs text-[#334155] leading-relaxed">{res.purpose}</p>
                            <p className="text-xs text-[#0f172a] tabular-nums">
                              <strong>Phone:</strong> {res.phone} {res.whatsapp ? `| WhatsApp: ${res.whatsapp}` : ''}
                            </p>
                            <p className="text-xs text-[#475569]">
                              <strong>Hours:</strong> {res.hours}
                            </p>
                            <div className="flex gap-2 pt-1">
                              <a
                                href={`tel:${res.phone.replace(/\s+/g, '')}`}
                                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0f766e] hover:bg-[#115e59] text-white text-xs font-semibold flex items-center gap-1.5 transition"
                              >
                                <Phone className="w-3.5 h-3.5" /> Call
                              </a>
                              <a
                                href={res.website}
                                target="_blank"
                                rel="noreferrer"
                                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#cbd5e1] hover:bg-[#f3f6fa] text-[#1e3a8a] text-xs font-semibold flex items-center gap-1.5 transition"
                              >
                                <ExternalLink className="w-3.5 h-3.5" /> Website
                              </a>
                            </div>
                          </article>
                        ))}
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
                <div className="grid sm:grid-cols-2 gap-4">
                  {messages.map((m) => (
                    <article
                      key={m.message_id}
                      className="bg-white rounded-2xl p-5 border border-[#dbe4f0] flex justify-between items-start gap-3"
                    >
                      <div>
                        <span className="text-[11px] uppercase tracking-wider text-[#0f766e] font-semibold">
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
                        <Bookmark className="w-4 h-4" />
                      </button>
                    </article>
                  ))}
                </div>
              )
            )}

            {supportTab === 'learn' && <UnderstandingAbuseView />}
          </div>
        )}

        {/* 4. SAFETY (Monitoring Mode, Log/Analyzer, Trusted Contacts) */}
        {tab === 'safety' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h1 className="text-xl font-bold text-[#0f172a]">Safety &amp; Logging</h1>
              <div className="grid grid-cols-2 rounded-xl bg-white border border-[#dbe4f0] p-1" role="tablist">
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
                    aria-selected={safetyTab === sub.id}
                    onClick={() => setSafetyTab(sub.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      safetyTab === sub.id ? 'bg-[#1d4ed8] text-white' : 'text-[#475569] hover:text-[#0f172a]'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            {safetyTab === 'monitor' && (
              <div className="space-y-5">
                {/* Mode Toggle: Private Incident Journal vs Voice Note Capture */}
                <div className="grid grid-cols-2 rounded-xl bg-white border border-[#dbe4f0] p-1">
                  <button
                    type="button"
                    onClick={() => setLogMode('journal')}
                    className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold transition ${
                      logMode === 'journal' ? 'bg-[#1d4ed8] text-white' : 'text-[#475569] hover:text-[#0f172a]'
                    }`}
                  >
                    Written Incident Log
                  </button>
                  <button
                    type="button"
                    onClick={() => setLogMode('voice')}
                    className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold transition ${
                      logMode === 'voice' ? 'bg-[#1d4ed8] text-white' : 'text-[#475569] hover:text-[#0f172a]'
                    }`}
                  >
                    Voice Note &amp; Safety Mode
                  </button>
                </div>

                {logMode === 'voice' && (
                  <section className="bg-white rounded-2xl p-5 md:p-6 border border-[#dbe4f0] space-y-4">
                    <div className="space-y-1">
                      <h2 className="text-lg font-bold text-[#0f172a]">Voice Capture &amp; Safety Mode</h2>
                      <p className="text-xs text-[#475569]">
                        Recording runs only while you explicitly start a session—never in the background.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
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
                            onClick={() => { setSafetyMode('siren'); setSirenActive(true); }}
                            className="min-h-[40px] px-4 py-1.5 rounded-lg bg-[#be123c] text-white text-xs font-semibold"
                          >
                            Confirm &amp; Activate Siren (Demo)
                          </button>
                          <button
                            type="button"
                            onClick={() => { setSafetyMode('silent'); setSirenConfirm(false); }}
                            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#fecdd3] text-[#be123c] text-xs font-semibold"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                    {sirenActive && (
                      <div className="p-3.5 rounded-xl bg-[#be123c] text-white text-sm font-semibold flex justify-between items-center">
                        <span>SIREN ACTIVE (Simulated) — Emergency Recording in Progress</span>
                        <button
                          type="button"
                          onClick={() => setSirenActive(false)}
                          className="min-h-[36px] px-2 underline text-xs"
                        >
                          Stop
                        </button>
                      </div>
                    )}

                    <div className="p-4 rounded-xl bg-[#f3f6fa] border border-[#dbe4f0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-[#0f172a]">
                          {voiceRecording ? 'Recording active (simulated)' : 'Ready to capture voice note'}
                        </p>
                        <p className="text-xs text-[#475569] tabular-nums">
                          {voiceRecording
                            ? `Elapsed: ${String(Math.floor(voiceSeconds / 60)).padStart(2, '0')}:${String(voiceSeconds % 60).padStart(2, '0')} • ${safetyMode === 'silent' ? 'Silent Mode' : 'Siren Mode'}`
                            : 'Tap Start when safe; stops and saves privately on your command.'}
                        </p>
                      </div>
                      {!voiceRecording ? (
                        <button
                          type="button"
                          onClick={() => { setVoiceSeconds(0); setVoiceRecording(true); }}
                          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-sm font-semibold flex items-center justify-center gap-2 shrink-0"
                        >
                          <Mic className="w-4 h-4" /> Start Voice Note
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={handleStopAndSaveVoice}
                          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#be123c] hover:bg-[#9f1239] text-white text-sm font-semibold shrink-0"
                        >
                          {busyAction ? 'Saving…' : 'Stop & Save Voice Note'}
                        </button>
                      )}
                    </div>
                  </section>
                )}

                {/* Calm Incident Journal Form */}
                <form onSubmit={handleAnalyze} className="bg-white rounded-2xl p-5 md:p-6 border border-[#dbe4f0] space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-lg font-bold text-[#0f172a]">
                      {logMode === 'journal' ? 'Log an Incident Privately' : 'Optional Written Context'}
                    </h2>
                    <p className="text-xs text-[#475569]">
                      Write what happened in your own words. Saved entries stay private to your account.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="incident-transcript" className="sr-only">
                      Incident description or transcript
                    </label>
                    <textarea
                      id="incident-transcript"
                      rows={logMode === 'journal' ? 4 : 3}
                      required={logMode === 'journal'}
                      value={simTranscript}
                      onChange={(e) => setSimTranscript(e.target.value)}
                      placeholder={
                        logMode === 'journal'
                          ? 'Describe what happened, what was said, or anything you want to remember...'
                          : 'Optional note to attach when you tap "Stop & Save Voice Note" above...'
                      }
                      className="w-full p-3.5 rounded-xl border border-[#cbd5e1] text-sm text-[#0f172a]"
                    />
                  </div>
                  {logMode === 'journal' && (
                    <button
                      type="submit"
                      disabled={busyAction}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-sm font-semibold transition disabled:opacity-60"
                    >
                      {busyAction ? 'Saving…' : 'Save Private Entry'}
                    </button>
                  )}

                  {simResult && (
                    <div className="p-4 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] text-xs space-y-1.5">
                      <p className="font-bold text-[#1e3a8a]">
                        Your entry has been saved privately to your records.
                      </p>
                      <p className="text-[#334155]">{simResult.note}</p>
                      <p className="text-[11px] text-[#475569] tabular-nums">
                        Automated classification: {simResult.classification} (Heuristic confidence: {Math.round(simResult.confidence_score * 100)}%)
                      </p>
                      {simResult.indicators.length > 0 && (
                        <ul className="list-disc list-inside text-[#334155]">
                          {simResult.indicators.map((ind: any, idx: number) => (
                            <li key={idx}>{ind.indicator_description}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {/* Progressive-disclosure Prototype & Evaluator Simulator */}
                  <details className="pt-3 border-t border-[#e2e8f0]">
                    <summary className="cursor-pointer text-xs font-semibold text-[#475569] hover:text-[#1e3a8a] py-1">
                      Demo Scenarios &amp; Detection Simulator (Prototype Controls)
                    </summary>
                    <div className="mt-3 space-y-3 p-3.5 rounded-xl bg-[#f3f6fa] border border-[#dbe4f0]">
                      <p className="text-[11px] text-[#475569]">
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
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-[#bfdbfe] text-[#1e3a8a] text-xs font-semibold"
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
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-[#fecdd3] text-[#be123c] text-xs font-semibold"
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
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white border border-[#cbd5e1] text-[#334155] text-xs font-semibold"
                        >
                          Scenario C: False Positive
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-4 text-xs text-[#334155]">
                        <label className="flex items-center gap-2 min-h-[36px]">
                          <input type="checkbox" checked={simImpact} onChange={(e) => setSimImpact(e.target.checked)} />
                          Sudden Impact-Like Noise
                        </label>
                        <label className="flex items-center gap-2 min-h-[36px]">
                          <input type="checkbox" checked={simIntensity} onChange={(e) => setSimIntensity(e.target.checked)} />
                          Vocal Intensity / Screaming Spike
                        </label>
                        <label className="flex items-center gap-2 min-h-[36px]">
                          Threshold:
                          <input
                            type="number"
                            min={1}
                            max={5}
                            value={simThreshold}
                            onChange={(e) => setSimThreshold(Number(e.target.value))}
                            className="w-14 px-2 py-1 border border-[#cbd5e1] bg-white rounded-lg tabular-nums"
                          />
                        </label>
                      </div>
                    </div>
                  </details>
                </form>

                {/* Secret Unlock Reminder */}
                <section className="bg-white rounded-2xl p-5 border border-[#dbe4f0] flex items-start gap-3">
                  <ShieldCheck className="w-5 h-5 text-[#1d4ed8] shrink-0 mt-0.5" />
                  <div className="text-xs text-[#334155] space-y-1 leading-relaxed">
                    <p className="font-bold text-[#0f172a]">Disguised Entry Reminder</p>
                    <p>
                      From the decoy novel reader, open <strong>Account Settings → Change Reading Password</strong> and enter
                      your Secret Access Password into the <strong>Current Password</strong> field to return here.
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
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#cbd5e1] text-sm"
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
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#cbd5e1] text-sm"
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
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#cbd5e1] text-sm bg-white"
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
                  <label className="flex items-center gap-2 text-xs text-[#334155] min-h-[36px]">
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

                {contacts.length === 0 ? (
                  <div className="bg-white rounded-2xl p-6 border border-[#dbe4f0] text-sm text-[#475569]">
                    No trusted contacts added yet. Add someone you trust above to enable simulated alerts.
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-4">
                    {contacts.map((c) => (
                      <article key={c.contact_id} className="bg-white rounded-2xl p-4 border border-[#dbe4f0] flex justify-between items-start gap-2">
                        <div>
                          <p className="font-bold text-[#0f172a]">{c.contact_name}</p>
                          <p className="text-xs text-[#475569] tabular-nums">
                            {c.relationship} • {c.phone_number}
                          </p>
                          {c.exclude_abuser_linked === 1 && (
                            <span className="inline-block mt-1.5 px-2 py-0.5 rounded-full bg-[#fff1f2] border border-[#fecdd3] text-[#be123c] text-[11px] font-medium">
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
                              className="min-h-[36px] px-2.5 rounded-lg bg-[#be123c] text-white text-xs font-semibold"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(null)}
                              className="min-h-[36px] px-2.5 rounded-lg border border-[#cbd5e1] text-xs font-medium text-[#475569]"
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
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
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
            onClick={() => setTab(item.id)}
            className={`min-h-[56px] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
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
          className="min-h-[56px] flex flex-col items-center justify-center gap-1 text-[11px] font-bold text-[#be123c] bg-[#fff1f2] border-l border-[#fecdd3]"
        >
          <LogOut className="w-5 h-5" />
          <span>Exit</span>
        </button>
      </nav>
    </div>
  );
};
