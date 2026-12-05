import React from 'react';

export interface LocalAiFinding {
  detection_category: string;
  flagged_statement: string;
  timestamp: string | null;
  explanation: string;
  confidence_level: number;
  recommended_review_status: string;
}

export interface LocalAiReport {
  ai_available: boolean;
  model_used: string;
  overall_summary: string;
  potential_verbal_abuse: LocalAiFinding[];
  potential_threats_and_intimidation: LocalAiFinding[];
  findings: LocalAiFinding[];
  error?: string | null;
}

interface LocalAiReportCardProps {
  report: LocalAiReport | null | undefined;
}

const CATEGORY_LABELS: Record<string, string> = {
  verbal_abuse: 'Potential Verbal Abuse',
  threats_and_intimidation: 'Potential Threat / Intimidation',
  controlling_language: 'Potential Controlling Language',
  non_abusive_context: 'Non-Abusive Context',
};

const REVIEW_LABELS: Record<string, string> = {
  requires_human_review: 'Recommended: User Review',
  low_priority_review: 'Low Priority Review',
  no_action_needed: 'No Action Needed',
};

export const LocalAiReportCard: React.FC<LocalAiReportCardProps> = ({ report }) => {
  if (!report) return null;

  const verbalCount = report.potential_verbal_abuse?.length ?? 0;
  const threatCount = report.potential_threats_and_intimidation?.length ?? 0;

  return (
    <div className="mt-4 rounded-2xl border border-stone-200 bg-white/95 p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
        <div>
          <h4 className="text-sm font-semibold text-stone-900">
            Local AI Abuse Analysis Report
          </h4>
          <p className="text-xs text-stone-500">
            Private on-device analysis ({report.model_used}) — findings are potential indicators for your review.
          </p>
        </div>
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
            report.ai_available
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              : 'bg-amber-50 text-amber-800 border border-amber-200'
          }`}
        >
          {report.ai_available ? 'Local AI Online' : 'Local AI Offline'}
        </span>
      </div>

      <div className="mt-3 space-y-3">
        <div className="rounded-xl bg-stone-50 p-3">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
            Overall Analysis Summary
          </p>
          <p className="mt-1 text-sm text-stone-800">{report.overall_summary}</p>
          {report.error && (
            <p className="mt-1.5 text-xs text-amber-700">{report.error}</p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
            <p className="text-xs font-medium text-stone-500">Potential Verbal Abuse Detected</p>
            <p className="mt-0.5 text-lg font-semibold text-stone-900">{verbalCount}</p>
          </div>
          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
            <p className="text-xs font-medium text-stone-500">Potential Threats &amp; Intimidation</p>
            <p className="mt-0.5 text-lg font-semibold text-stone-900">{threatCount}</p>
          </div>
        </div>

        {report.findings && report.findings.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
              Highlighted Transcript Segments
            </p>
            {report.findings.map((item, idx) => {
              const isThreat = item.detection_category === 'threats_and_intimidation';
              const isNonAbusive = item.detection_category === 'non_abusive_context';
              const badgeClass = isThreat
                ? 'bg-rose-50 text-rose-800 border-rose-200'
                : isNonAbusive
                  ? 'bg-stone-100 text-stone-700 border-stone-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200';

              return (
                <div
                  key={`${idx}-${item.flagged_statement.slice(0, 16)}`}
                  className="rounded-xl border border-stone-200 bg-white p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${badgeClass}`}>
                      {CATEGORY_LABELS[item.detection_category] || item.detection_category}
                    </span>
                    <div className="flex items-center gap-2 text-xs text-stone-500">
                      {item.timestamp && (
                        <span className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-stone-700">
                          {item.timestamp}
                        </span>
                      )}
                      <span>Confidence: {Math.round((item.confidence_level || 0) * 100)}%</span>
                    </div>
                  </div>
                  <blockquote className="mt-2 border-l-2 border-stone-300 pl-3 text-sm italic text-stone-900">
                    &ldquo;{item.flagged_statement}&rdquo;
                  </blockquote>
                  <p className="mt-1.5 text-xs text-stone-600">{item.explanation}</p>
                  <p className="mt-1 text-[11px] font-medium text-stone-500">
                    {REVIEW_LABELS[item.recommended_review_status] || item.recommended_review_status}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
