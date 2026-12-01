import React from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { GLOBAL_IPV_STATS, MALAYSIA_DOMESTIC_VIOLENCE_TREND } from '../data/supportResources';

export const UnderstandingAbuseView: React.FC = () => {
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl p-6 border border-purple-100 shadow-sm space-y-3">
        <h2 className="text-xl font-bold text-purple-950">Understanding Abuse: It Can Happen to Anyone</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          Abuse can happen anywhere—including behind closed doors and within relationships that appear loving and
          healthy to outsiders. In many situations, the abuser is someone the victim knows and trusts, such as a
          spouse, romantic partner, parent, sibling, or other family member.
        </p>
        <p className="text-sm text-slate-600 leading-relaxed">
          Abuse is not always visible. Physical injuries may be easier to recognize, but psychological and emotional
          abuse can remain hidden for a long time. Victims of any gender—women and men—may struggle to report abuse
          due to fear of retaliation, financial dependence, emotional attachment, family pressure, or social stigma.
        </p>
      </div>

      {/* Malaysia Statistics */}
      <div className="bg-white rounded-2xl p-6 border border-purple-100 shadow-sm space-y-4">
        <div>
          <h3 className="text-lg font-bold text-purple-950">Malaysia Domestic Violence Statistics</h3>
          <p className="text-xs text-slate-500">
            Official reported police cases (PDRM / DOSM / KPWKM, 2023–Aug 2026). Note: Police reports represent only
            reported incidents; advocacy groups (WAO) emphasize significant underreporting.
          </p>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={MALAYSIA_DOMESTIC_VIOLENCE_TREND}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f3e8ff" />
              <XAxis dataKey="year" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="cases" fill="#9333ea" radius={[6, 6, 0, 0]} name="Reported Cases" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Global Statistics & Data Limitations */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl p-6 border border-purple-100 shadow-sm space-y-3">
          <h3 className="text-base font-bold text-purple-950">Global Intimate Partner Violence (WHO)</h3>
          {GLOBAL_IPV_STATS.map((stat) => (
            <div key={stat.label} className="p-3 rounded-xl bg-purple-50/70 border border-purple-100">
              <div className="flex justify-between items-baseline">
                <span className="text-2xl font-bold text-purple-700">{stat.percentage}%</span>
                <span className="text-[11px] text-slate-500">{stat.source}</span>
              </div>
              <p className="text-xs text-slate-700 mt-1">{stat.label}</p>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-2xl p-6 border border-purple-100 shadow-sm space-y-3">
          <h3 className="text-base font-bold text-purple-950">Data Definitions & Male Victimization</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            <strong>Distinction:</strong> Lifetime prevalence measures whether someone has ever experienced abuse,
            whereas annual prevalence measures incidents within a 12-month window. Domestic violence encompasses family
            and household members, while intimate partner violence (IPV) specifically refers to current or former
            partners.
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            <strong>Male Victims:</strong> Reliable, disaggregated global and Malaysian prevalence data for male
            victims is limited due to underreporting, social stigma, and fewer standardized surveys. Novelist treats
            every user equally without gender-based assumptions.
          </p>
        </div>
      </div>
    </div>
  );
};
