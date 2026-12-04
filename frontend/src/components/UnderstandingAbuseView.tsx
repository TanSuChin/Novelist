import React from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { GLOBAL_IPV_STATS, MALAYSIA_DOMESTIC_VIOLENCE_TREND } from '../data/supportResources';

export const UnderstandingAbuseView: React.FC = () => {
  return (
    <div className="space-y-6">
      <section className="bg-white rounded-2xl p-6 border border-[#dbe4f0] space-y-3">
        <h2 className="text-xl font-bold text-[#0f172a]">Understanding Abuse: It Can Happen to Anyone</h2>
        <p className="text-sm text-[#334155] leading-relaxed">
          Abuse can happen anywhere—including behind closed doors and within relationships that appear loving and
          healthy to outsiders. In many situations, the abuser is someone the victim knows and trusts, such as a
          spouse, romantic partner, parent, sibling, or other family member.
        </p>
        <p className="text-sm text-[#334155] leading-relaxed">
          Abuse is not always visible. Physical injuries may be easier to recognize, but psychological and emotional
          abuse can remain hidden for a long time. Victims of any gender—women and men—may struggle to report abuse
          due to fear of retaliation, financial dependence, emotional attachment, family pressure, or social stigma.
        </p>
      </section>

      {/* Malaysia Statistics */}
      <section className="bg-white rounded-2xl p-6 border border-[#dbe4f0] space-y-4">
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-[#0f172a]">Malaysia Domestic Violence Statistics</h3>
          <p className="text-xs text-[#475569] leading-relaxed">
            Official reported police cases (PDRM / DOSM / KPWKM, 2023–Aug 2026; 2026 covers Jan–Aug only). Police reports represent only
            reported incidents; advocacy groups (WAO) emphasize significant underreporting.
          </p>
        </div>

        <div className="h-64 w-full" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={MALAYSIA_DOMESTIC_VIOLENCE_TREND}>
              <CartesianGrid strokeDasharray="3 3" stroke="#dbe4f0" />
              <XAxis dataKey="year" tick={{ fontSize: 12, fill: '#475569' }} />
              <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
              <Tooltip />
              <Bar dataKey="cases" fill="#1d4ed8" radius={[6, 6, 0, 0]} name="Reported Cases" isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="sr-only">
          <table>
            <caption>Official reported police domestic violence cases in Malaysia</caption>
            <thead>
              <tr>
                <th>Period</th>
                <th>Reported Cases</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {MALAYSIA_DOMESTIC_VIOLENCE_TREND.map((row) => (
                <tr key={row.year}>
                  <td>{row.year}</td>
                  <td>{row.cases.toLocaleString()}</td>
                  <td>{row.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-[#e2e8f0]" aria-label="Malaysia reported domestic violence cases by year">
          {MALAYSIA_DOMESTIC_VIOLENCE_TREND.map((row) => (
            <div key={row.year} className="p-2.5 rounded-xl bg-[#f3f6fa] border border-[#dbe4f0]">
              <p className="text-xs font-medium text-[#475569]">
                {row.year.includes('2026') ? '2026 (Jan–Aug, partial)' : row.year}
              </p>
              <p className="text-base font-bold text-[#1e3a8a] tabular-nums">{row.cases.toLocaleString()}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Global Statistics & Data Limitations */}
      <div className="grid md:grid-cols-2 gap-4">
        <section className="bg-white rounded-2xl p-6 border border-[#dbe4f0] space-y-3">
          <h3 className="text-base font-bold text-[#0f172a]">Global Intimate Partner Violence (WHO)</h3>
          <p className="text-xs text-[#475569] leading-relaxed">
            WHO global surveys focus primarily on women; men and people of all genders also experience domestic abuse (see Male Victimization note).
          </p>
          {GLOBAL_IPV_STATS.map((stat) => (
            <div key={stat.label} className="p-3.5 rounded-xl bg-[#f3f6fa] border border-[#dbe4f0]">
              <div className="flex justify-between items-baseline">
                <span className="text-2xl font-bold text-[#1e3a8a] tabular-nums">{stat.percentage}%</span>
                <span className="text-xs font-medium text-[#475569]">{stat.source}</span>
              </div>
              <p className="text-xs text-[#334155] mt-1 leading-relaxed">{stat.label}</p>
            </div>
          ))}
        </section>

        <section className="bg-white rounded-2xl p-6 border border-[#dbe4f0] space-y-3">
          <h3 className="text-base font-bold text-[#0f172a]">Data Definitions & Male Victimization</h3>
          <p className="text-xs text-[#334155] leading-relaxed">
            <strong>Distinction:</strong> Lifetime prevalence measures whether someone has ever experienced abuse,
            whereas annual prevalence measures incidents within a 12-month window. Domestic violence encompasses family
            and household members, while intimate partner violence (IPV) specifically refers to current or former
            partners.
          </p>
          <p className="text-xs text-[#334155] leading-relaxed">
            <strong>Male Victims:</strong> Reliable, disaggregated global and Malaysian prevalence data for male
            victims is limited due to underreporting, social stigma, and fewer standardized surveys. Novelist treats
            every user equally without gender-based assumptions.
          </p>
        </section>
      </div>
    </div>
  );
};
