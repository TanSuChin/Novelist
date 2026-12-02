import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bookmark,
  ExternalLink,
  FileText,
  Heart,
  History,
  LayoutDashboard,
  LogOut,
  Mic,
  Phone,
  Play,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { apiFetch } from '../api';
import { MALAYSIA_RESOURCES } from '../data/supportResources';
import { UnderstandingAbuseView } from './UnderstandingAbuseView';

type Tab =
  | 'dashboard'
  | 'history'
  | 'recordings'
  | 'reports'
  | 'contacts'
  | 'mental_health'
  | 'messages'
  | 'understanding'
  | 'settings';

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
  const [tab, setTab] = useState<Tab>('dashboard');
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
  const [summary, setSummary] = useState<any>(null);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [recordings, setRecordings] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [statusBanner, setStatusBanner] = useState('');

  // Safety Mode & AI Detection Simulator State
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
      setStatusBanner(e.message || 'Failed to load data');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusBanner('');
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
      await loadAll();
    } catch (err: any) {
      setStatusBanner(err.message);
    }
  };

  const handleSubmitReport = async (incidentId: number) => {
    const res = await apiFetch<any>(`/api/reports/${incidentId}/submit`, { method: 'POST' });
    setStatusBanner(`${res.submission_reference}: ${res.notice}`);
    await loadAll();
  };

  const handleDeleteIncident = async (id: number) => {
    await apiFetch(`/api/incidents/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const handleDeleteRecording = async (id: number) => {
    await apiFetch(`/api/recordings/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/contacts', { method: 'POST', body: JSON.stringify(newContact) });
    setNewContact({
      contact_name: '',
      phone_number: '',
      relationship: 'Friend',
      notification_preference: 'sms',
      priority: 'primary',
      exclude_abuser_linked: false,
    });
    await loadAll();
  };

  const handleDeleteContact = async (id: number) => {
    await apiFetch(`/api/contacts/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const handleNotifyEmergency = async (incidentId: number) => {
    const res = await apiFetch<any>(`/api/contacts/notify-emergency?incident_id=${incidentId}`, {
      method: 'POST',
    });
    setStatusBanner(`${res.note} (${res.notified.length} contact(s) queued)`);
  };

  const handleToggleSaveMessage = async (id: number) => {
    await apiFetch(`/api/supportive-messages/${id}/toggle-save`, { method: 'POST' });
    await loadAll();
  };

  const navItems: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'history', label: 'Abuse History', icon: <History className="w-4 h-4" /> },
    { id: 'recordings', label: 'Audio Recordings', icon: <Mic className="w-4 h-4" /> },
    { id: 'reports', label: 'Incident Reports', icon: <FileText className="w-4 h-4" /> },
    { id: 'contacts', label: 'Trusted Contacts', icon: <Users className="w-4 h-4" /> },
    { id: 'mental_health', label: 'Mental Health Care', icon: <Phone className="w-4 h-4" /> },
    { id: 'messages', label: 'Supportive Messages', icon: <Heart className="w-4 h-4" /> },
    { id: 'understanding', label: 'Understanding Abuse', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'settings', label: 'Detection & Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[#f8f5fc] text-slate-800 flex flex-col md:flex-row">
      {/* Sidebar */}
      <aside className="w-full md:w-64 bg-white border-b md:border-b-0 md:border-r border-purple-100 p-4 flex flex-col justify-between shrink-0">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-purple-800 font-bold text-lg">
              <Shield className="w-5 h-5 text-purple-600" />
              <span>Novelist Safe</span>
            </div>
            <button
              onClick={onQuickExit}
              className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center gap-1"
              title="Return to reading view (Note: browser history is not erased)"
            >
              <LogOut className="w-3.5 h-3.5" /> Quick Exit
            </button>
          </div>

          <nav className="flex md:flex-col gap-1 overflow-x-auto pb-1 md:pb-0">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs md:text-sm font-medium whitespace-nowrap transition ${
                  tab === item.id
                    ? 'bg-purple-100 text-purple-900'
                    : 'text-slate-600 hover:bg-purple-50/70'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="hidden md:block pt-4 border-t border-purple-100 text-[11px] text-slate-400">
          Signed in as <strong className="text-slate-600">{user.name}</strong>
          <p className="mt-1">Quick Exit returns to the decoy reader; it cannot erase browser history.</p>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 md:p-8 max-w-5xl w-full mx-auto space-y-6">
        {statusBanner && (
          <div className="p-3 rounded-xl bg-purple-100 border border-purple-200 text-purple-900 text-sm flex justify-between items-center">
            <span>{statusBanner}</span>
            <button onClick={() => setStatusBanner('')} className="text-xs font-semibold underline">
              Dismiss
            </button>
          </div>
        )}

        {/* 1. DASHBOARD */}
        {tab === 'dashboard' && summary && (
          <div className="space-y-6">
            <div className="bg-purple-700 text-white rounded-2xl p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h1 className="text-2xl font-bold">Welcome back, {user.name}</h1>
                <p className="text-sm text-purple-100 mt-1">
                  You are in your private, calming space. Everything here is isolated to your account.
                </p>
              </div>
              <button
                onClick={() => setTab('settings')}
                className="px-4 py-2 rounded-xl bg-white text-purple-800 text-sm font-semibold hover:bg-purple-50 transition shrink-0"
              >
                Open Safety Monitor
              </button>
            </div>

            {/* Supportive Daily Message */}
            <div className="bg-[#fdf2f8] border border-pink-200 rounded-2xl p-5 flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-pink-800 text-xs font-semibold">
                  <Heart className="w-4 h-4 text-pink-600 fill-pink-200" />
                  <span>A Gentle Reminder</span>
                </div>
                <p className="text-sm md:text-base font-medium text-purple-950">"{dailyMessage}"</p>
              </div>
              <button
                onClick={refreshDailyMessage}
                className="p-2 rounded-xl text-purple-700 hover:bg-pink-100/60 transition shrink-0"
                title="Show another message"
                aria-label="Refresh supportive message"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-purple-100 shadow-sm">
                <p className="text-xs text-slate-500">Total Incidents</p>
                <p className="text-2xl font-bold text-purple-900 mt-1">{summary.total_incidents}</p>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-purple-100 shadow-sm">
                <p className="text-xs text-slate-500">Audio Recordings</p>
                <p className="text-2xl font-bold text-purple-900 mt-1">{summary.audio_recordings}</p>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-purple-100 shadow-sm">
                <p className="text-xs text-slate-500">Pending Reports</p>
                <p className="text-2xl font-bold text-amber-600 mt-1">{summary.pending_reports}</p>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-purple-100 shadow-sm">
                <p className="text-xs text-slate-500">Trusted Contacts</p>
                <p className="text-2xl font-bold text-emerald-600 mt-1">{summary.trusted_contacts}</p>
              </div>
            </div>

            <div className="bg-white rounded-2xl p-6 border border-purple-100 shadow-sm space-y-3">
              <h2 className="text-base font-bold text-purple-950">Recent Activity Timeline</h2>
              {summary.recent_incidents.length === 0 ? (
                <p className="text-sm text-slate-500">No incidents recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {summary.recent_incidents.map((inc: any) => (
                    <div
                      key={inc.incident_id}
                      className="p-3 rounded-xl bg-purple-50/50 border border-purple-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold mr-2 ${
                            inc.incident_type === 'physical'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-purple-100 text-purple-700'
                          }`}
                        >
                          {inc.incident_type}
                        </span>
                        <span className="text-xs text-slate-500">
                          {inc.incident_date} • {inc.incident_time}
                        </span>
                        <p className="text-sm text-slate-800 mt-1">{inc.description}</p>
                      </div>
                      <span className="text-xs font-medium text-slate-500 capitalize shrink-0">
                        {inc.reporting_status.replace('_', ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 2. ABUSE HISTORY */}
        {tab === 'history' && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-purple-950">Abuse History</h2>
            <p className="text-xs text-slate-500">
              Psychological abuse records remain private unless you explicitly choose to submit a report.
            </p>
            {(['psychological', 'physical'] as const).map((type) => {
              const filtered = incidents.filter((i) => i.incident_type === type);
              return (
                <div key={type} className="bg-white rounded-2xl p-5 border border-purple-100 shadow-sm space-y-3">
                  <h3 className="text-base font-bold capitalize text-purple-900">
                    {type === 'psychological' ? 'Psychological & Emotional Abuse' : 'Physical Abuse Indicators'} (
                    {filtered.length})
                  </h3>
                  {filtered.length === 0 ? (
                    <p className="text-sm text-slate-400">No {type} incidents recorded.</p>
                  ) : (
                    filtered.map((inc) => (
                      <div key={inc.incident_id} className="p-4 rounded-xl bg-[#faf8f5] border border-purple-100 space-y-2">
                        <div className="flex justify-between items-start gap-2">
                          <div>
                            <span className="text-xs font-semibold text-purple-700">
                              {inc.incident_date} at {inc.incident_time}
                            </span>
                            <span className="ml-2 text-xs text-slate-500">
                              Confidence: {Math.round(inc.detection_confidence * 100)}%
                            </span>
                            <p className="text-sm text-slate-800 mt-1">{inc.description}</p>
                            {inc.detected_phrases && (
                              <p className="text-xs text-rose-700 mt-1">
                                <strong>Detected phrases:</strong> {inc.detected_phrases}
                              </p>
                            )}
                          </div>
                          <button
                            onClick={() => handleDeleteIncident(inc.incident_id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600"
                            title="Delete record"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {inc.reporting_status === 'private' && (
                            <button
                              onClick={() => handleSubmitReport(inc.incident_id)}
                              className="px-3 py-1 rounded-lg bg-purple-600 text-white text-xs font-medium hover:bg-purple-700"
                            >
                              Submit Official Report (Demo)
                            </button>
                          )}
                          {inc.incident_type === 'physical' && (
                            <button
                              onClick={() => handleNotifyEmergency(inc.incident_id)}
                              className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-medium hover:bg-rose-700"
                            >
                              Notify Trusted Contacts (Simulated)
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* 3. AUDIO RECORDINGS */}
        {tab === 'recordings' && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-purple-950">Audio Recordings</h2>
            <p className="text-xs text-slate-500">
              Recordings are only captured during explicitly activated safety-monitoring sessions.
            </p>
            <div className="grid gap-4">
              {recordings.map((rec) => (
                <div
                  key={rec.recording_id}
                  className="bg-white rounded-2xl p-5 border border-purple-100 shadow-sm space-y-2"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <h3 className="font-bold text-purple-950">{rec.title}</h3>
                      <p className="text-xs text-slate-500">
                        {rec.recording_date} • {rec.recording_time} • Duration: {rec.duration}
                      </p>
                    </div>
                    <button
                      onClick={() => handleDeleteRecording(rec.recording_id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="p-3 rounded-xl bg-purple-50/60 text-xs text-slate-700">
                    <strong>Transcript:</strong> {rec.transcription || 'No transcript available.'}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={() => setStatusBanner(`Playing ${rec.title} (demo audio player)`)}
                      className="px-3 py-1.5 rounded-lg bg-purple-100 text-purple-800 text-xs font-medium flex items-center gap-1"
                    >
                      <Play className="w-3.5 h-3.5" /> Play
                    </button>
                    <span className="text-[11px] text-slate-400">Status: {rec.recording_status}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 4. INCIDENT REPORTS */}
        {tab === 'reports' && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-purple-950">Incident Reports</h2>
            <div className="grid gap-4">
              {reports.length === 0 ? (
                <p className="text-sm text-slate-500">No reports prepared or submitted yet.</p>
              ) : (
                reports.map((rep) => (
                  <div key={rep.report_id} className="bg-white rounded-2xl p-5 border border-purple-100 shadow-sm space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-purple-900">{rep.submission_reference}</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 text-xs font-medium capitalize">
                        {rep.submission_status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Victim: {rep.victim_name} • {rep.incident_date} {rep.incident_time} • Category: {rep.incident_type}
                    </p>
                    <p className="text-sm text-slate-700">{rep.description}</p>
                    {rep.submission_status === 'prepared' && (
                      <button
                        onClick={() => handleSubmitReport(rep.incident_id)}
                        className="px-3 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-medium"
                      >
                        Confirm & Submit (Demo)
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 5. TRUSTED CONTACTS */}
        {tab === 'contacts' && (
          <div className="space-y-6">
            <h2 className="text-xl font-bold text-purple-950">Trusted Contacts</h2>
            <form onSubmit={handleAddContact} className="bg-white rounded-2xl p-5 border border-purple-100 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-purple-900">Add Trusted Contact</h3>
              <div className="grid sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Name"
                  value={newContact.contact_name}
                  onChange={(e) => setNewContact({ ...newContact, contact_name: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-purple-100 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Phone (+60...)"
                  value={newContact.phone_number}
                  onChange={(e) => setNewContact({ ...newContact, phone_number: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-purple-100 text-sm"
                />
                <select
                  value={newContact.relationship}
                  onChange={(e) => setNewContact({ ...newContact, relationship: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-purple-100 text-sm"
                >
                  <option>Friend</option>
                  <option>Parent</option>
                  <option>Sibling</option>
                  <option>Relative</option>
                  <option>Partner</option>
                  <option>Other</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={newContact.exclude_abuser_linked}
                  onChange={(e) => setNewContact({ ...newContact, exclude_abuser_linked: e.target.checked })}
                />
                Exclude from automatic emergency alerts (potentially connected to abuser)
              </label>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-purple-600 text-white text-sm font-medium flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Add Contact
              </button>
            </form>

            <div className="grid sm:grid-cols-2 gap-4">
              {contacts.map((c) => (
                <div key={c.contact_id} className="bg-white rounded-2xl p-4 border border-purple-100 shadow-sm flex justify-between items-start">
                  <div>
                    <p className="font-bold text-purple-950">{c.contact_name}</p>
                    <p className="text-xs text-slate-500">
                      {c.relationship} • {c.phone_number}
                    </p>
                    {c.exclude_abuser_linked === 1 && (
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px]">
                        Excluded from alerts
                      </span>
                    )}
                  </div>
                  <button onClick={() => handleDeleteContact(c.contact_id)} className="text-slate-400 hover:text-rose-600">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 6. MENTAL HEALTH CARE */}
        {tab === 'mental_health' && (
          <div className="space-y-5">
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <p className="text-xs text-rose-900">
                <strong>Immediate Danger:</strong> If you are in immediate physical danger in Malaysia, call{' '}
                <strong>999</strong> (PDRM Emergency) or <strong>15999</strong> (Talian Kasih 24/7).
              </p>
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              {MALAYSIA_RESOURCES.map((res) => (
                <div key={res.name} className="bg-white rounded-2xl p-5 border border-purple-100 shadow-sm space-y-2">
                  <span className="text-[10px] uppercase tracking-wider font-semibold text-purple-600">
                    {res.category.replace('_', ' ')}
                  </span>
                  <h3 className="font-bold text-purple-950">{res.name}</h3>
                  <p className="text-xs text-slate-600">{res.purpose}</p>
                  <p className="text-xs text-slate-700">
                    <strong>Phone:</strong> {res.phone} {res.whatsapp ? `| WhatsApp: ${res.whatsapp}` : ''}
                  </p>
                  <p className="text-xs text-slate-500">
                    <strong>Hours:</strong> {res.hours}
                  </p>
                  <div className="flex gap-2 pt-2">
                    <a
                      href={`tel:${res.phone.replace(/\s+/g, '')}`}
                      className="px-3 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-medium flex items-center gap-1"
                    >
                      <Phone className="w-3.5 h-3.5" /> Call
                    </a>
                    <a
                      href={res.website}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-lg border border-purple-200 text-purple-800 text-xs font-medium flex items-center gap-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Website
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 7. SUPPORTIVE MESSAGES */}
        {tab === 'messages' && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-purple-950">Supportive Messages</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              {messages.map((m) => (
                <div
                  key={m.message_id}
                  className="bg-white rounded-2xl p-5 border border-purple-100 shadow-sm flex justify-between items-start gap-3"
                >
                  <div>
                    <span className="text-[10px] uppercase tracking-wider text-purple-500 font-semibold">
                      {m.category}
                    </span>
                    <p className="text-sm font-medium text-slate-800 mt-1">"{m.message_content}"</p>
                  </div>
                  <button
                    onClick={() => handleToggleSaveMessage(m.message_id)}
                    className={`p-2 rounded-xl transition ${
                      m.is_saved ? 'bg-purple-100 text-purple-700' : 'text-slate-400 hover:bg-purple-50'
                    }`}
                    title="Save message"
                  >
                    <Bookmark className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 8. UNDERSTANDING ABUSE */}
        {tab === 'understanding' && <UnderstandingAbuseView />}

        {/* 9. DETECTION & SETTINGS */}
        {tab === 'settings' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl p-6 border border-purple-100 shadow-sm space-y-4">
              <h2 className="text-lg font-bold text-purple-950">Safety Monitoring Mode</h2>
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => { setSafetyMode('silent'); setSirenActive(false); setSirenConfirm(false); }}
                  className={`px-4 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2 border ${
                    safetyMode === 'silent'
                      ? 'bg-purple-600 text-white border-purple-600'
                      : 'bg-white text-slate-700 border-purple-200'
                  }`}
                >
                  <VolumeX className="w-4 h-4" /> Silent Mode (Discreet)
                </button>
                <button
                  onClick={() => { setSafetyMode('siren'); setSirenConfirm(true); }}
                  className={`px-4 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2 border ${
                    safetyMode === 'siren'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-700 border-purple-200'
                  }`}
                >
                  <Volume2 className="w-4 h-4" /> Siren Mode (Deterrent)
                </button>
              </div>
              {sirenConfirm && !sirenActive && (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                  <p className="text-xs text-rose-900 font-medium">
                    Confirm Siren Activation: Siren Mode plays a loud alert and is never triggered automatically.
                  </p>
                  <button
                    onClick={() => setSirenActive(true)}
                    className="px-4 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                  >
                    Confirm & Activate Siren (Demo)
                  </button>
                </div>
              )}
              {sirenActive && (
                <div className="p-3 rounded-xl bg-rose-600 text-white text-sm font-semibold flex justify-between items-center">
                  <span>SIREN ACTIVE (Simulated) — Emergency Recording in Progress</span>
                  <button onClick={() => setSirenActive(false)} className="underline text-xs">
                    Stop
                  </button>
                </div>
              )}
            </div>

            {/* AI Three-Indicator Detection Simulator */}
            <form onSubmit={handleAnalyze} className="bg-white rounded-2xl p-6 border border-purple-100 shadow-sm space-y-4">
              <div>
                <h2 className="text-lg font-bold text-purple-950">AI Abuse Detection Simulator (Three-Indicator Rule)</h2>
                <p className="text-xs text-slate-500">
                  Uses IlmuCode ilmu-asr-v4.2 (mocked when ILMU_API_KEY is unset). Prototype heuristic only.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSimTranscript('You are so useless and worthless. Nobody wants you, you cannot do anything without me.');
                    setSimImpact(false);
                    setSimIntensity(false);
                  }}
                  className="px-3 py-1 rounded-lg bg-purple-50 text-purple-800 text-xs font-medium"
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
                  className="px-3 py-1 rounded-lg bg-rose-50 text-rose-800 text-xs font-medium"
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
                  className="px-3 py-1 rounded-lg bg-stone-100 text-stone-700 text-xs font-medium"
                >
                  Scenario C: False Positive
                </button>
              </div>
              <textarea
                rows={3}
                required
                value={simTranscript}
                onChange={(e) => setSimTranscript(e.target.value)}
                placeholder="Enter or select a sample transcript..."
                className="w-full p-3 rounded-xl border border-purple-200 text-sm"
              />
              <div className="flex flex-wrap gap-4 text-xs text-slate-700">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={simImpact} onChange={(e) => setSimImpact(e.target.checked)} />
                  Sudden Impact-Like Noise
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={simIntensity} onChange={(e) => setSimIntensity(e.target.checked)} />
                  Vocal Intensity / Screaming Spike
                </label>
                <label className="flex items-center gap-1.5">
                  Threshold:
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={simThreshold}
                    onChange={(e) => setSimThreshold(Number(e.target.value))}
                    className="w-12 px-2 py-0.5 border border-purple-200 rounded"
                  />
                </label>
              </div>
              <button type="submit" className="px-5 py-2.5 rounded-xl bg-purple-600 text-white text-sm font-medium">
                Analyze Session
              </button>

              {simResult && (
                <div className="p-4 rounded-xl bg-purple-50 border border-purple-200 text-xs space-y-1.5">
                  <p className="font-bold text-purple-950">
                    Classification: {simResult.classification} (Confidence: {Math.round(simResult.confidence_score * 100)}%)
                  </p>
                  <p className="text-slate-600">{simResult.note}</p>
                  <ul className="list-disc list-inside text-slate-700">
                    {simResult.indicators.map((ind: any, idx: number) => (
                      <li key={idx}>{ind.indicator_description}</li>
                    ))}
                  </ul>
                </div>
              )}
            </form>
          </div>
        )}
      </main>
    </div>
  );
};
