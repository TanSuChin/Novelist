import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Line, Polyline, Rect, Text as SvgText } from 'react-native-svg';

export interface SeriesPoint {
  period: string;
  emotional: number;
  physical: number;
  total_abuse: number;
  private_unreported: number;
  reported: number;
  stress_level: number;
}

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

export const AbuseFrequencyChartMobile: React.FC<{ wellbeing: any }> = ({ wellbeing }) => {
  const [scale, setScale] = useState<'daily' | 'monthly'>('daily');
  const data: SeriesPoint[] =
    scale === 'daily' ? wellbeing.daily_series || [] : wellbeing.monthly_series || [];
  const breakdown = wellbeing.breakdown || {};

  const chartW = 310;
  const chartH = 140;
  const padL = 24;
  const padR = 24;
  const padT = 12;
  const padB = 24;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const maxAbuse = Math.max(2, ...data.map((d) => d.emotional + d.physical));
  const stepX = data.length > 0 ? plotW / data.length : plotW;
  const barW = Math.min(22, Math.max(8, stepX * 0.55));

  const stressPoints = data
    .map((d, idx) => {
      const cx = padL + idx * stepX + stepX / 2;
      const cy = padT + plotH - (Math.min(100, d.stress_level) / 100) * plotH;
      return `${cx},${cy}`;
    })
    .join(' ');

  return (
    <View style={styles.card}>
      <View style={styles.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Abuse Frequency &amp; Stress Pattern</Text>
          <Text style={styles.sub}>
            Tracks emotional &amp; physical incidents alongside stress—even when kept private.
          </Text>
        </View>
      </View>

      <View style={styles.segRow}>
        {(['daily', 'monthly'] as const).map((s) => (
          <TouchableOpacity
            key={s}
            onPress={() => setScale(s)}
            style={[styles.segBtn, scale === s && styles.segBtnActive]}
          >
            <Text style={[styles.segText, scale === s && styles.segTextActive]}>
              {s === 'daily' ? 'Daily' : 'Monthly'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Legend */}
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: '#1d4ed8' }]} />
          <Text style={styles.legendTxt}>Emotional</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: '#be123c' }]} />
          <Text style={styles.legendTxt}>Physical</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.lineDot, { backgroundColor: '#0f766e' }]} />
          <Text style={styles.legendTxt}>Stress %</Text>
        </View>
      </View>

      {data.length === 0 ? (
        <Text style={styles.sub}>Record a daily check-in or incident to view frequency trends.</Text>
      ) : (
        <View style={{ alignItems: 'center' }}>
          <Svg width={chartW} height={chartH}>
            {[0, 0.5, 1].map((f, i) => {
              const y = padT + plotH * (1 - f);
              return (
                <Line
                  key={i}
                  x1={padL}
                  y1={y}
                  x2={chartW - padR}
                  y2={y}
                  stroke="#dbe4f0"
                  strokeDasharray="3 3"
                  strokeWidth={1}
                />
              );
            })}
            {data.map((d, idx) => {
              const x = padL + idx * stepX + (stepX - barW) / 2;
              const emoH = (d.emotional / maxAbuse) * plotH;
              const physH = (d.physical / maxAbuse) * plotH;
              const emoY = padT + plotH - emoH;
              const physY = emoY - physH;
              const shortLabel = d.period.length > 7 ? d.period.slice(5) : d.period;
              return (
                <React.Fragment key={d.period}>
                  {emoH > 0 && <Rect x={x} y={emoY} width={barW} height={emoH} fill="#1d4ed8" rx={2} />}
                  {physH > 0 && <Rect x={x} y={physY} width={barW} height={physH} fill="#be123c" rx={2} />}
                  {(data.length <= 6 || idx % 2 === 0) && (
                    <SvgText
                      x={x + barW / 2}
                      y={chartH - 6}
                      fontSize="9"
                      fill="#475569"
                      textAnchor="middle"
                    >
                      {shortLabel}
                    </SvgText>
                  )}
                </React.Fragment>
              );
            })}
            {data.length > 1 && (
              <Polyline points={stressPoints} fill="none" stroke="#0f766e" strokeWidth={2} />
            )}
          </Svg>
        </View>
      )}

      <View style={styles.grid4}>
        <View style={styles.statBox}>
          <Text style={styles.statLbl}>Emotional</Text>
          <Text style={[styles.statNum, { color: '#1d4ed8' }]}>{breakdown.emotional_count ?? 0}</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLbl}>Physical</Text>
          <Text style={[styles.statNum, { color: '#be123c' }]}>{breakdown.physical_count ?? 0}</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLbl}>Private</Text>
          <Text style={[styles.statNum, { color: '#0f172a' }]}>{breakdown.private_unreported_count ?? 0}</Text>
        </View>
        <View style={styles.statBox}>
          <Text style={styles.statLbl}>Avg Stress</Text>
          <Text style={[styles.statNum, { color: '#0f766e' }]}>{breakdown.avg_stress ?? 0}%</Text>
        </View>
      </View>

      {wellbeing.pattern_warning ? (
        <View style={styles.warnBox}>
          <Text style={styles.warnTxt}>{wellbeing.pattern_warning}</Text>
        </View>
      ) : null}
    </View>
  );
};

export const MalaysiaTrendChartMobile: React.FC = () => {
  const rows = [
    { year: '2023', cases: 5507 },
    { year: '2024', cases: 7116 },
    { year: '2025', cases: 7391 },
    { year: '2026*', cases: 5278 },
  ];
  const maxVal = 8000;
  const chartW = 300;
  const chartH = 130;
  const padL = 24;
  const padB = 24;
  const plotH = chartH - padB - 14;
  const stepX = (chartW - padL * 2) / rows.length;

  return (
    <View style={{ alignItems: 'center', marginVertical: 4 }}>
      <Svg width={chartW} height={chartH}>
        {rows.map((r, i) => {
          const barW = 36;
          const x = padL + i * stepX + (stepX - barW) / 2;
          const h = (r.cases / maxVal) * plotH;
          const y = 14 + plotH - h;
          return (
            <React.Fragment key={r.year}>
              <Rect x={x} y={y} width={barW} height={h} fill="#1d4ed8" rx={5} />
              <SvgText x={x + barW / 2} y={y - 4} fontSize="9" fill="#1e3a8a" fontWeight="bold" textAnchor="middle">
                {r.cases.toLocaleString()}
              </SvgText>
              <SvgText x={x + barW / 2} y={chartH - 6} fontSize="10" fill="#475569" textAnchor="middle">
                {r.year}
              </SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
};

export const LocalAiReportCardMobile: React.FC<{ report: LocalAiReport | null | undefined }> = ({ report }) => {
  if (!report) return null;
  const verbalCount = report.potential_verbal_abuse?.length ?? 0;
  const threatCount = report.potential_threats_and_intimidation?.length ?? 0;

  return (
    <View style={styles.aiCard}>
      <View style={styles.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={styles.aiTitle}>Local AI Abuse Analysis Report</Text>
          <Text style={styles.aiSub}>Private on-device ({report.model_used})</Text>
        </View>
        <View
          style={[
            styles.statusPill,
            report.ai_available
              ? { backgroundColor: '#ecfdf5', borderColor: '#a7f3d0' }
              : { backgroundColor: '#fffbeb', borderColor: '#fde68a' },
          ]}
        >
          <Text style={{ fontSize: 10, fontWeight: '700', color: report.ai_available ? '#047857' : '#92400e' }}>
            {report.ai_available ? 'Local AI Online' : 'Local AI Offline'}
          </Text>
        </View>
      </View>

      <View style={styles.aiSummaryBox}>
        <Text style={styles.aiSummaryLabel}>OVERALL ANALYSIS SUMMARY</Text>
        <Text style={styles.aiSummaryTxt}>{report.overall_summary}</Text>
        {report.error ? <Text style={{ fontSize: 11, color: '#b45309', marginTop: 4 }}>{report.error}</Text> : null}
      </View>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={[styles.statBox, { flex: 1 }]}>
          <Text style={styles.statLbl}>Potential Verbal Abuse</Text>
          <Text style={styles.statNum}>{verbalCount}</Text>
        </View>
        <View style={[styles.statBox, { flex: 1 }]}>
          <Text style={styles.statLbl}>Potential Threats</Text>
          <Text style={styles.statNum}>{threatCount}</Text>
        </View>
      </View>

      {report.findings && report.findings.length > 0 && (
        <View style={{ gap: 8 }}>
          {report.findings.map((f, idx) => (
            <View key={idx} style={styles.findingBox}>
              <View style={styles.rowBetween}>
                <Text style={styles.findingCat}>{f.detection_category.replace(/_/g, ' ')}</Text>
                <Text style={styles.aiSub}>
                  {f.timestamp ? `${f.timestamp} · ` : ''}
                  {Math.round((f.confidence_level || 0) * 100)}%
                </Text>
              </View>
              <Text style={styles.findingQuote}>"{f.flagged_statement}"</Text>
              <Text style={styles.aiSub}>{f.explanation}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#dbe4f0', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  sub: { fontSize: 11, color: '#475569', lineHeight: 16 },
  segRow: { flexDirection: 'row', backgroundColor: '#f3f6fa', borderRadius: 10, padding: 3 },
  segBtn: { flex: 1, paddingVertical: 6, alignItems: 'center', borderRadius: 8 },
  segBtnActive: { backgroundColor: '#fff' },
  segText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  segTextActive: { color: '#0f172a' },
  legendRow: { flexDirection: 'row', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 9, height: 9, borderRadius: 2 },
  lineDot: { width: 12, height: 2.5, borderRadius: 2 },
  legendTxt: { fontSize: 11, color: '#334155' },
  grid4: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statBox: { flexBasis: '47%', backgroundColor: '#f3f6fa', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#dbe4f0' },
  statLbl: { fontSize: 11, color: '#475569' },
  statNum: { fontSize: 16, fontWeight: '700', color: '#0f172a', marginTop: 2 },
  warnBox: { backgroundColor: '#eff6ff', borderWidth: 1, borderColor: '#bfdbfe', borderRadius: 10, padding: 10 },
  warnTxt: { fontSize: 11, color: '#1e3a8a', lineHeight: 16 },
  aiCard: { backgroundColor: '#fff', borderRadius: 14, padding: 12, borderWidth: 1, borderColor: '#cbd5e1', gap: 10, marginTop: 6 },
  aiTitle: { fontSize: 13, fontWeight: '700', color: '#0f172a' },
  aiSub: { fontSize: 11, color: '#64748b' },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12, borderWidth: 1 },
  aiSummaryBox: { backgroundColor: '#f8fafc', borderRadius: 10, padding: 10 },
  aiSummaryLabel: { fontSize: 10, fontWeight: '700', color: '#64748b', marginBottom: 3 },
  aiSummaryTxt: { fontSize: 12, color: '#1e293b', lineHeight: 18 },
  findingBox: { backgroundColor: '#f8fafc', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#e2e8f0', gap: 4 },
  findingCat: { fontSize: 11, fontWeight: '700', color: '#be123c', textTransform: 'capitalize' },
  findingQuote: { fontSize: 12, fontStyle: 'italic', color: '#0f172a' },
});
