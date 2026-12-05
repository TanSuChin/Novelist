import React, { useEffect, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Bot,
  CloudRain,
  Heart,
  HeartCrack,
  Send,
  ShieldAlert,
  Sparkles,
  Sun,
  Wind,
} from 'lucide-react';
import { apiFetch } from '../api';

export interface WellbeingStatus {
  hearts_remaining: number;
  hearts_max: number;
  hearts_lost: number;
  auto_alert_on_zero_hearts: boolean;
  breakdown: {
    emotional_count: number;
    physical_count: number;
    private_unreported_count: number;
    latest_stress: number;
    avg_stress: number;
  };
  pattern_warning: string | null;
  daily_series: Array<{
    period: string;
    emotional: number;
    physical: number;
    total_abuse: number;
    private_unreported: number;
    reported: number;
    stress_level: number;
  }>;
  monthly_series: Array<{
    period: string;
    emotional: number;
    physical: number;
    total_abuse: number;
    private_unreported: number;
    reported: number;
    stress_level: number;
  }>;
  recent_checkins: Array<{
    checkin_id: number;
    checkin_date: string;
    mood: MoodOption;
    stress_level: number;
    reflection_note: string;
  }>;
  ai_guidance: {
    headline: string;
    risk_level: 'steady' | 'elevated' | 'high';
    summary: string;
    custom_reply: string | null;
    action_steps: string[];
  };
}

export type MoodOption = 'calm' | 'hopeful' | 'anxious' | 'overwhelmed' | 'hurt';

const MOOD_CHOICES: { id: MoodOption; label: string; icon: React.ReactNode }[] = [
  { id: 'calm', label: 'Calm', icon: <Sun className="w-4 h-4" aria-hidden="true" /> },
  { id: 'hopeful', label: 'Hopeful', icon: <Sparkles className="w-4 h-4" aria-hidden="true" /> },
  { id: 'anxious', label: 'Anxious', icon: <Wind className="w-4 h-4" aria-hidden="true" /> },
  { id: 'overwhelmed', label: 'Overwhelmed', icon: <CloudRain className="w-4 h-4" aria-hidden="true" /> },
  { id: 'hurt', label: 'Hurt', icon: <HeartCrack className="w-4 h-4" aria-hidden="true" /> },
];

interface HeartWellbeingCardProps {
  wellbeing: WellbeingStatus;
  onOpenSafetySettings: () => void;
  onOpenFrequencyGraph: () => void;
}

export const HeartWellbeingCard: React.FC<HeartWellbeingCardProps> = ({
  wellbeing,
  onOpenSafetySettings,
  onOpenFrequencyGraph,
}) => {
  const { hearts_remaining, hearts_max, breakdown, auto_alert_on_zero_hearts } = wellbeing;

  const statusLabel =
    hearts_remaining === 0
      ? 'Support Recommended'
      : hearts_remaining <= 2
      ? 'High Strain'
      : hearts_remaining <= 4
      ? 'Mild Strain'
      : 'Steady';

  return (
    <section className="bg-white rounded-2xl border border-[#dbe4f0] p-5 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0f172a]">Safety &amp; Wellbeing Shield</h2>
          <p className="text-xs text-[#475569] mt-0.5">
            Tracks your wellbeing across stress check-ins and recorded incidents so support steps in early.
          </p>
        </div>
        <div
          aria-live="polite"
          className={`px-3 py-1.5 rounded-full text-xs font-bold tabular-nums border ${
            hearts_remaining === 0
              ? 'bg-[#fff1f2] border-[#fecdd3] text-[#be123c]'
              : hearts_remaining <= 2
              ? 'bg-[#eff6ff] border-[#bfdbfe] text-[#1e3a8a]'
              : 'bg-[#f0fdfa] border-[#99f6e4] text-[#0f766e]'
          }`}
        >
          {hearts_remaining} / {hearts_max} Hearts · {statusLabel}
        </div>
      </div>

      {/* 5 Hearts Row — non-interactive indicator strip; #be123c reserved strictly for 0-heart alert */}
      <div className="flex items-center gap-2" aria-label={`${hearts_remaining} of ${hearts_max} wellbeing hearts intact`}>
        {Array.from({ length: hearts_max }).map((_, idx) => {
          const intact = idx < hearts_remaining;
          return (
            <div
              key={idx}
              className={`w-9 h-9 rounded-full flex items-center justify-center ${
                intact
                  ? 'bg-[#f0fdfa] text-[#0f766e]'
                  : hearts_remaining === 0
                  ? 'bg-[#fff1f2] text-[#be123c]'
                  : 'bg-[#f3f6fa] text-[#64748b]'
              }`}
            >
              {intact ? (
                <Heart className="w-5 h-5 fill-[#0f766e]" aria-hidden="true" />
              ) : (
                <HeartCrack className="w-5 h-5" aria-hidden="true" />
              )}
            </div>
          );
        })}
      </div>

      {hearts_remaining < hearts_max && (
        <div
          aria-live="polite"
          className={`p-3 rounded-xl border text-xs leading-relaxed ${
            hearts_remaining === 0
              ? 'bg-[#fff1f2] border-[#fecdd3] text-[#be123c]'
              : 'bg-[#f3f6fa] border-[#dbe4f0] text-[#334155]'
          }`}
        >
          {hearts_remaining === 0 ? (
            <strong>Support alert threshold reached (0/{hearts_max}).</strong>
          ) : (
            <strong>
              Elevated strain noted ({hearts_remaining}/{hearts_max} intact).
            </strong>
          )}{' '}
          You do not have to carry this alone. Based on {breakdown.emotional_count} emotional,{' '}
          {breakdown.physical_count} physical record(s), and{' '}
          <span className="tabular-nums">{breakdown.latest_stress}%</span> latest stress.
        </div>
      )}

      <p className="text-xs text-[#475569] leading-relaxed">
        Emotional records (-0.5), physical indicators (-1.5), and high stress step hearts down; calmer check-ins help restore them.
      </p>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
        <span className="text-[#475569]">
          Auto-alert at 0 hearts:{' '}
          <strong className={auto_alert_on_zero_hearts ? 'text-[#0f766e]' : 'text-[#0f172a]'}>
            {auto_alert_on_zero_hearts ? 'Enabled' : 'Off'}
          </strong>
        </span>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={onOpenFrequencyGraph}
            className="min-h-[44px] px-3 py-1.5 rounded-lg text-[#1e3a8a] font-semibold hover:bg-[#f3f6fa] transition"
          >
            Frequency Graph
          </button>
          <button
            type="button"
            onClick={onOpenSafetySettings}
            className="min-h-[44px] px-3 py-1.5 rounded-lg text-[#1d4ed8] font-semibold hover:bg-[#eff6ff] transition"
          >
            Manage Auto-Alert
          </button>
        </div>
      </div>
    </section>
  );
};

interface AutoAlertPreferenceCardProps {
  enabled: boolean;
  trustedContactsCount: number;
  busy: boolean;
  onToggleAutoAlert: (enabled: boolean) => void;
}

export const AutoAlertPreferenceCard: React.FC<AutoAlertPreferenceCardProps> = ({
  enabled,
  trustedContactsCount,
  busy,
  onToggleAutoAlert,
}) => {
  const [confirmEnable, setConfirmEnable] = useState(false);

  return (
    <section className="bg-white rounded-2xl border border-[#dbe4f0] p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-[#334155] leading-relaxed">
          <h2 className="text-base font-bold text-[#0f172a]">
            Auto-Alert at 0 Hearts:{' '}
            <span className={enabled ? 'text-[#0f766e]' : 'text-[#475569]'}>
              {enabled ? 'Enabled' : 'Off'}
            </span>
          </h2>
          <p className="mt-1">
            When enabled, reaching 0/5 wellbeing hearts prepares a private report and queues simulated alerts to
            non-excluded trusted contacts.
          </p>
        </div>
        {enabled ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onToggleAutoAlert(false)}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-[#cbd5e1] bg-white text-[#334155] text-xs font-semibold shrink-0 hover:bg-[#f3f6fa] transition"
          >
            Turn Off
          </button>
        ) : (
          !confirmEnable && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmEnable(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] text-[#1e3a8a] text-xs font-semibold shrink-0 hover:bg-[#dbeafe] transition"
            >
              Enable Auto-Alert
            </button>
          )
        )}
      </div>

      {confirmEnable && !enabled && (
        <div className="p-3.5 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] space-y-2.5 text-xs text-[#1e3a8a]">
          <p className="font-medium leading-relaxed">
            {trustedContactsCount === 0
              ? 'You have 0 trusted contacts saved yet. Add a trusted contact under Trusted Contacts first, or enable anyway to save your preference.'
              : `Confirm enabling auto-alert? If hearts reach 0/5, Novelist will queue a simulated alert to ${trustedContactsCount} trusted contact(s).`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setConfirmEnable(false);
                onToggleAutoAlert(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-[#1d4ed8] text-white text-xs font-semibold"
            >
              Confirm Enable
            </button>
            <button
              type="button"
              onClick={() => setConfirmEnable(false)}
              className="min-h-[44px] px-3.5 py-2 rounded-lg border border-[#cbd5e1] bg-white text-[#475569] text-xs font-medium"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

interface DailyCheckinCardProps {
  recentCheckins: WellbeingStatus['recent_checkins'];
  onSubmitted: (updated: any) => void;
  onError: (msg: string) => void;
}

export const DailyCheckinCard: React.FC<DailyCheckinCardProps> = ({
  recentCheckins,
  onSubmitted,
  onError,
}) => {
  const latest = recentCheckins[0];
  const todayLocal = new Date().toLocaleDateString('en-CA');
  const checkedInToday = latest?.checkin_date === todayLocal;

  const [expanded, setExpanded] = useState(false);
  const [mood, setMood] = useState<MoodOption>(latest?.mood ?? 'calm');
  const [stress, setStress] = useState<number>(latest?.stress_level ?? 40);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (latest) {
      setMood(latest.mood);
      setStress(latest.stress_level);
    }
  }, [latest?.checkin_id, latest?.mood, latest?.stress_level]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch<any>('/api/wellbeing/checkin', {
        method: 'POST',
        body: JSON.stringify({
          mood,
          stress_level: stress,
          reflection_note: note,
          checkin_date: todayLocal,
        }),
      });
      setNote('');
      setExpanded(false);
      onSubmitted(res);
    } catch (err: any) {
      onError(err.message || 'Could not save your check-in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="bg-white rounded-2xl border border-[#dbe4f0] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0f172a]">Daily Stress &amp; Mood Check-In</h2>
          {latest ? (
            <p className="text-xs text-[#475569] mt-0.5 tabular-nums">
              {checkedInToday ? 'Checked in today' : `Last check-in: ${latest.checkin_date}`} · Mood:{' '}
              <span className="capitalize font-medium text-[#0f172a]">{latest.mood}</span> · Stress:{' '}
              <span className="font-medium text-[#0f172a]">{latest.stress_level}%</span>
            </p>
          ) : (
            <p className="text-xs text-[#475569] mt-0.5">
              Track how your day feels so your wellbeing shield and Malaysia guide stay accurate.
            </p>
          )}
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] text-[#1e3a8a] text-xs font-semibold hover:bg-[#dbeafe] transition"
        >
          {expanded ? 'Hide Check-In' : checkedInToday ? 'Update Check-In' : 'Check In Today'}
        </button>
      </div>

      {expanded && (
        <form onSubmit={handleSubmit} className="space-y-4 pt-3 border-t border-[#e2e8f0]">
          {/* 5 Mood Choices */}
          <fieldset className="space-y-1.5 border-0 p-0 m-0">
            <legend className="block text-xs font-semibold text-[#334155]">How are you feeling today?</legend>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {MOOD_CHOICES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={mood === m.id}
                  onClick={() => setMood(m.id)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    mood === m.id
                      ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]'
                      : 'bg-[#f3f6fa] text-[#334155] border-[#dbe4f0] hover:border-[#1d4ed8]'
                  }`}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {/* Stress Percentage Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="daily-stress-range" className="text-xs font-semibold text-[#334155]">
                Stress Level
              </label>
              <span
                className={`text-xs font-bold tabular-nums px-2 py-0.5 rounded-md ${
                  stress >= 75
                    ? 'bg-[#fff1f2] text-[#be123c]'
                    : stress >= 45
                    ? 'bg-[#eff6ff] text-[#1d4ed8]'
                    : 'bg-[#f0fdfa] text-[#0f766e]'
                }`}
              >
                {stress}%
              </span>
            </div>
            <div className="min-h-[44px] flex items-center">
              <input
                id="daily-stress-range"
                type="range"
                min={0}
                max={100}
                step={5}
                value={stress}
                aria-valuetext={`${stress}%`}
                onChange={(e) => setStress(Number(e.target.value))}
                className="w-full accent-[#1d4ed8] h-3 rounded-lg cursor-pointer"
              />
            </div>
          </div>

          {/* Reflection prompt */}
          <div className="space-y-1.5">
            <label htmlFor="daily-reflection" className="block text-xs font-semibold text-[#334155]">
              How was your day? (Optional)
            </label>
            <textarea
              id="daily-reflection"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g., Partner checked my phone again, felt tense at home..."
              className="w-full p-3 rounded-xl border border-[#cbd5e1] bg-white text-sm text-[#0f172a]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e3a8a] text-white text-sm font-semibold transition disabled:opacity-60"
          >
            {submitting ? 'Saving Check-In…' : 'Save Daily Check-In'}
          </button>
        </form>
      )}
    </section>
  );
};

interface AbuseFrequencyChartCardProps {
  wellbeing: WellbeingStatus;
}

export const AbuseFrequencyChartCard: React.FC<AbuseFrequencyChartCardProps> = ({ wellbeing }) => {
  const [scale, setScale] = useState<'daily' | 'monthly'>('daily');
  const [showTable, setShowTable] = useState(false);
  const data = scale === 'daily' ? wellbeing.daily_series : wellbeing.monthly_series;
  const { breakdown, pattern_warning } = wellbeing;

  return (
    <section className="bg-white rounded-2xl border border-[#dbe4f0] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0f172a]">Abuse Frequency &amp; Stress Pattern</h2>
          <p className="text-xs text-[#475569] mt-0.5">
            Tracks emotional &amp; physical incidents alongside stress—even when kept private without an official report.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="grid grid-cols-2 rounded-xl bg-[#f3f6fa] p-1"
            role="tablist"
            aria-label="Chart timeframe"
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault();
                const next = scale === 'daily' ? 'monthly' : 'daily';
                setScale(next);
                requestAnimationFrame(() => document.getElementById(`chart-tab-${next}`)?.focus());
              }
            }}
          >
            <button
              id="chart-tab-daily"
              type="button"
              role="tab"
              aria-selected={scale === 'daily'}
              aria-controls="chart-panel-series"
              tabIndex={scale === 'daily' ? 0 : -1}
              onClick={() => setScale('daily')}
              className={`min-h-[44px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                scale === 'daily' ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#475569]'
              }`}
            >
              Daily
            </button>
            <button
              id="chart-tab-monthly"
              type="button"
              role="tab"
              aria-selected={scale === 'monthly'}
              aria-controls="chart-panel-series"
              tabIndex={scale === 'monthly' ? 0 : -1}
              onClick={() => setScale('monthly')}
              className={`min-h-[44px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                scale === 'monthly' ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#475569]'
              }`}
            >
              Monthly
            </button>
          </div>
          {data.length > 0 && (
            <button
              type="button"
              aria-expanded={showTable}
              onClick={() => setShowTable((prev) => !prev)}
              className="min-h-[44px] px-3 py-1.5 rounded-xl border border-[#dbe4f0] text-xs font-semibold text-[#1e3a8a] hover:bg-[#f3f6fa]"
            >
              {showTable ? 'Hide table' : 'Data table'}
            </button>
          )}
        </div>
      </div>

      {/* Explicit Visible Color Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-[#334155]" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-xs bg-[#1d4ed8]" /> Emotional incidents
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-xs bg-[#be123c]" /> Physical incidents
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-[#0f766e]" /> Stress %
        </span>
      </div>

      <div id="chart-panel-series" role="tabpanel" aria-labelledby={`chart-tab-${scale}`}>
      {data.length === 0 ? (
        <p className="text-sm text-[#475569] py-4">
          Record a daily check-in or incident to view frequency trends over time.
        </p>
      ) : (
        <>
          <div className="h-60 w-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 8, right: 18, left: 6, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#dbe4f0" />
                <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis
                  yAxisId="left"
                  width={36}
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#475569' }}
                />
                <YAxis
                  yAxisId="right"
                  width={36}
                  orientation="right"
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: '#0f766e' }}
                />
                <Tooltip />
                <Bar
                  yAxisId="left"
                  dataKey="emotional"
                  stackId="abuse"
                  fill="#1d4ed8"
                  radius={[0, 0, 0, 0]}
                  name="Emotional Abuse"
                  isAnimationActive={false}
                />
                <Bar
                  yAxisId="left"
                  dataKey="physical"
                  stackId="abuse"
                  fill="#be123c"
                  radius={[4, 4, 0, 0]}
                  name="Physical Abuse"
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="stress_level"
                  stroke="#0f766e"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  name="Stress %"
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className={showTable ? 'overflow-x-auto border border-[#dbe4f0] rounded-xl' : 'sr-only'}>
            <table className="w-full text-left text-xs text-[#334155]">
              <caption className="sr-only">Abuse frequency and stress percentage by {scale} period</caption>
              <thead className="bg-[#f3f6fa] text-[#0f172a] font-semibold">
                <tr>
                  <th className="px-3 py-2">Period</th>
                  <th className="px-3 py-2">Emotional</th>
                  <th className="px-3 py-2">Physical</th>
                  <th className="px-3 py-2">Private</th>
                  <th className="px-3 py-2">Stress %</th>
                </tr>
              </thead>
              <tbody>
                {data.map((row) => (
                  <tr key={row.period} className="border-t border-[#e2e8f0] tabular-nums">
                    <td className="px-3 py-2 font-medium">{row.period}</td>
                    <td className="px-3 py-2">{row.emotional}</td>
                    <td className="px-3 py-2">{row.physical}</td>
                    <td className="px-3 py-2">{row.private_unreported}</td>
                    <td className="px-3 py-2">{row.stress_level}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      </div>

      {/* Accessible Numeric Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-[#e2e8f0]">
        <div className="p-2.5 rounded-xl bg-[#f3f6fa] border border-[#dbe4f0]">
          <p className="text-xs text-[#475569]">Emotional</p>
          <p className="text-base font-bold text-[#1d4ed8] tabular-nums">{breakdown.emotional_count}</p>
        </div>
        <div className="p-2.5 rounded-xl bg-[#f3f6fa] border border-[#dbe4f0]">
          <p className="text-xs text-[#475569]">Physical</p>
          <p className="text-base font-bold text-[#be123c] tabular-nums">{breakdown.physical_count}</p>
        </div>
        <div className="p-2.5 rounded-xl bg-[#f3f6fa] border border-[#dbe4f0]">
          <p className="text-xs text-[#475569]">Kept Private</p>
          <p className="text-base font-bold text-[#0f172a] tabular-nums">{breakdown.private_unreported_count}</p>
        </div>
        <div className="p-2.5 rounded-xl bg-[#f3f6fa] border border-[#dbe4f0]">
          <p className="text-xs text-[#475569]">Avg Stress</p>
          <p className="text-base font-bold text-[#0f766e] tabular-nums">{breakdown.avg_stress}%</p>
        </div>
      </div>

      {pattern_warning && (
        <div className="p-3.5 rounded-xl bg-[#eff6ff] border border-[#bfdbfe] flex items-start gap-2.5 text-xs text-[#1e3a8a] leading-relaxed">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#1d4ed8]" aria-hidden="true" />
          <p>{pattern_warning}</p>
        </div>
      )}
    </section>
  );
};

interface MalaysiaAICoachViewProps {
  wellbeing: WellbeingStatus;
  savedReply: WellbeingStatus['ai_guidance'] | null;
  savedLastAsked: string;
  onReplyReceived: (asked: string, guidance: WellbeingStatus['ai_guidance']) => void;
}

export const MalaysiaAICoachView: React.FC<MalaysiaAICoachViewProps> = ({
  wellbeing,
  savedReply,
  savedLastAsked,
  onReplyReceived,
}) => {
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [coachError, setCoachError] = useState('');

  const reply = savedReply ?? wellbeing.ai_guidance;

  const askCoach = async (promptText: string) => {
    setAsking(true);
    setCoachError('');
    try {
      const res = await apiFetch<WellbeingStatus['ai_guidance']>('/api/wellbeing/ai-coach', {
        method: 'POST',
        body: JSON.stringify({ question: promptText, timeframe: 'daily' }),
      });
      onReplyReceived(promptText, res);
      setQuestion('');
    } catch (err: any) {
      setCoachError(err.message || 'Unable to reach your Malaysia Support Guide right now. Please try again.');
    } finally {
      setAsking(false);
    }
  };

  const quickPrompts = [
    'My partner says I am overreacting',
    'I am not ready to report to police',
    'What are my rights under Malaysian law?',
  ];

  return (
    <div className="space-y-5">
      <section className="bg-white rounded-2xl border border-[#dbe4f0] p-5 md:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#f0fdfa] border border-[#99f6e4] text-[#0f766e] flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#0f172a]">{reply.headline}</h2>
            <p className="text-xs text-[#475569] mt-0.5">
              Guidance based on your {wellbeing.hearts_remaining}/5 hearts, stress &amp; mood check-ins, and Malaysian support pathways.
            </p>
          </div>
        </div>

        <p className="text-sm text-[#0f172a] leading-relaxed">{reply.summary}</p>

        {reply.custom_reply && (
          <div aria-live="polite" className="p-4 rounded-xl bg-[#f0fdfa] border border-[#99f6e4] space-y-1.5 text-sm text-[#0f766e] leading-relaxed">
            {savedLastAsked && (
              <p className="text-xs font-semibold text-[#0f172a]">
                Regarding: "{savedLastAsked}"
              </p>
            )}
            <p>{reply.custom_reply}</p>
            {(reply as any).ai_available && (
              <p className="mt-2 text-[11px] text-[#0f766e]/80">
                Local Agent ({(reply as any).model_used || 'qwen3.5:4b'})
                {Array.isArray((reply as any).agent_tools_used) && (reply as any).agent_tools_used.length > 0
                  ? ` • Tools used: ${(reply as any).agent_tools_used.join(', ')}`
                  : ''}
              </p>
            )}
          </div>
        )}

        <div className="space-y-2">
          <h3 className="text-sm font-bold text-[#0f766e]">Recommended Steps in Malaysia</h3>
          <ul className="space-y-2 text-sm text-[#334155]">
            {reply.action_steps.map((step, i) => (
              <li key={i} className="p-3 rounded-xl bg-[#f3f6fa] border border-[#dbe4f0] leading-relaxed">
                {step}
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-[#475569]">
          Informational support only—not legal advice or live emergency dispatch. In immediate danger in Malaysia, call 999 or 15999.
        </p>
      </section>

      <section className="bg-white rounded-2xl border border-[#dbe4f0] p-5 space-y-3.5">
        <h3 className="text-sm font-bold text-[#0f172a]">Ask Your Private Malaysia Support Guide</h3>
        <div className="flex flex-wrap gap-2">
          {quickPrompts.map((q) => (
            <button
              key={q}
              type="button"
              disabled={asking}
              onClick={() => {
                setQuestion(q);
                askCoach(q);
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-full bg-[#eff6ff] border border-[#bfdbfe] text-[#1e3a8a] text-xs font-semibold hover:bg-[#dbeafe] transition disabled:opacity-60"
            >
              {q}
            </button>
          ))}
        </div>

        {coachError && (
          <div role="alert" className="p-3 rounded-xl bg-[#fff1f2] border border-[#fecdd3] text-[#be123c] text-xs flex items-center justify-between gap-2">
            <span>{coachError}</span>
            <button
              type="button"
              onClick={() => askCoach(question || quickPrompts[0])}
              className="min-h-[44px] px-3 font-semibold underline shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (question.trim()) askCoach(question);
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <label htmlFor="ai-coach-question" className="sr-only">
            Ask a question for private Malaysia guidance
          </label>
          <input
            id="ai-coach-question"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask what to do next, or how to stay safe in Malaysia..."
            className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#cbd5e1] bg-white text-sm"
          />
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0f766e] hover:bg-[#115e59] text-white text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60 transition shrink-0"
          >
            <Send className="w-4 h-4" aria-hidden="true" /> {asking ? 'Thinking…' : 'Ask'}
          </button>
        </form>
      </section>
    </div>
  );
};
