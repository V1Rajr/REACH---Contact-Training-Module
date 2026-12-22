import { useEffect, useState } from 'react';
import { BarChart3, TrendingUp, Users, Award, MapPin } from 'lucide-react';
import { apiFetch } from '../api';

interface SkillGap {
  code: string;
  name: string;
  applicants: number;
  avg_entrance_score: number;
}

interface KnowledgeLift {
  id: string;
  title: string;
  programme_code: string;
  assessed_count: number;
  avg_pre_score: number | null;
  avg_post_score: number | null;
  knowledge_lift: number | null;
}

interface TalentEntry {
  pen: string;
  name: string;
  designation: string;
  district: string;
  avg_score: number;
  times_skipped: number;
  tests_taken: number;
}

interface ManagerEngagement {
  pen: string;
  name: string;
  district: string;
  office: string;
  reviewed_count: number;
  direct_nominations: number;
}

interface DistrictParticipation {
  district: string;
  total_applications: number;
  certificates_earned: number;
}

interface AnalyticsPayload {
  skill_gaps: SkillGap[];
  knowledge_lift: KnowledgeLift[];
  talent_pool: TalentEntry[];
  manager_engagement: ManagerEngagement[];
  district_participation: DistrictParticipation[];
}

export function AnalyticsView() {
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<AnalyticsPayload>('/api/analytics')
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load HR analytics.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="py-12 text-sm text-slate-500 dark:text-slate-400">Loading HR intelligence metrics...</div>;
  }
  if (error || !data) {
    return (
      <div className="p-4 border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 rounded-md text-sm text-rose-800 dark:text-rose-200">
        {error || 'Analytics unavailable.'}
      </div>
    );
  }

  const maxApplicants = Math.max(1, ...data.skill_gaps.map((s) => s.applicants));
  const maxDistrictApps = Math.max(1, ...data.district_participation.map((d) => d.total_applications));
  const totalCerts = data.district_participation.reduce((sum, d) => sum + d.certificates_earned, 0);
  const totalApps = data.district_participation.reduce((sum, d) => sum + d.total_applications, 0);
  const avgLiftVals = data.knowledge_lift.filter((k) => k.knowledge_lift !== null).map((k) => k.knowledge_lift as number);
  const meanLift = avgLiftVals.length
    ? (avgLiftVals.reduce((a, b) => a + b, 0) / avgLiftVals.length).toFixed(1)
    : '—';

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Strategic HR Intelligence
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Demand-vs-proficiency skill gaps, pre/post knowledge lift, displaced high-scoring talent, and district participation.
        </p>
      </div>

      {/* Top KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-slate-200 dark:border-slate-800 py-5">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Tracked Applications</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
            {totalApps}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Active Certificates</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums mt-1">
            {totalCerts}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Avg. Knowledge Lift</div>
          <div className="font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
            {meanLift === '—' ? '—' : `${Number(meanLift) >= 0 ? '+' : ''}${meanLift}%`}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">High-Scorer Talent Pool</div>
          <div className="font-mono text-2xl font-semibold text-blue-700 dark:text-blue-400 tabular-nums mt-1">
            {data.talent_pool.length}
          </div>
        </div>
      </div>

      {/* Skill Gaps & Knowledge Lift */}
      <div className="grid lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Organizational Skill Gaps
            </h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.skill_gaps.length === 0 ? (
              <div className="p-5 text-xs text-slate-500">No programme demand records yet.</div>
            ) : (
              data.skill_gaps.map((s) => {
                const demandPct = Math.round((s.applicants / maxApplicants) * 100);
                const gapFlag = s.applicants > 0 && s.avg_entrance_score > 0 && s.avg_entrance_score < 60;
                return (
                  <div key={s.code} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-white truncate">{s.name}</div>
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                          {s.code} · {s.applicants} applicants
                          {gapFlag ? <span className="text-amber-700 dark:text-amber-400 font-sans ml-2">· Priority gap</span> : null}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                          {s.avg_entrance_score}%
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">avg entrance</div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                      <div>
                        <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full bg-blue-600 rounded-full" style={{ width: `${demandPct}%` }} />
                        </div>
                        <div className="mt-1">Demand</div>
                      </div>
                      <div>
                        <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${s.avg_entrance_score < 60 ? 'bg-amber-500' : 'bg-emerald-600'}`}
                            style={{ width: `${Math.min(100, Math.max(0, s.avg_entrance_score))}%` }}
                          />
                        </div>
                        <div className="mt-1">Baseline score</div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Training ROI &amp; Knowledge Lift
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Programme</th>
                  <th className="px-4 py-3 font-medium text-right">Assessed</th>
                  <th className="px-4 py-3 font-medium text-right">Pre</th>
                  <th className="px-4 py-3 font-medium text-right">Post</th>
                  <th className="px-4 py-3 font-medium text-right">Lift</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.knowledge_lift.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-slate-500">No completed post-training assessments yet.</td>
                  </tr>
                ) : (
                  data.knowledge_lift.map((row) => {
                    const lift = row.knowledge_lift ?? 0;
                    return (
                      <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900 dark:text-white">{row.title}</div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{row.programme_code}</div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {row.assessed_count}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {row.avg_pre_score !== null ? `${row.avg_pre_score}%` : '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-white font-semibold">
                          {row.avg_post_score !== null ? `${row.avg_post_score}%` : '—'}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono tabular-nums font-semibold ${
                            lift >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {row.knowledge_lift !== null ? `${lift >= 0 ? '+' : ''}${lift}%` : '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Talent Pool */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <Award className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Talent Identification (Avg. Entrance Score ≥ 75%)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Official</th>
                <th className="px-4 py-3 font-medium">PEN</th>
                <th className="px-4 py-3 font-medium">District</th>
                <th className="px-4 py-3 font-medium text-right">Tests</th>
                <th className="px-4 py-3 font-medium text-right">Times Skipped</th>
                <th className="px-4 py-3 font-medium text-right">Avg. Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.talent_pool.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-slate-500">No high-scoring candidates identified yet.</td>
                </tr>
              ) : (
                data.talent_pool.map((t) => (
                  <tr key={t.pen} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">{t.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.designation}</div>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">{t.pen}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{t.district}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">{t.tests_taken}</td>
                    <td
                      className={`px-4 py-3 text-right font-mono tabular-nums ${
                        t.times_skipped > 0 ? 'text-amber-700 dark:text-amber-400 font-semibold' : 'text-slate-500'
                      }`}
                    >
                      {t.times_skipped}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                      {t.avg_score}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Managerial Engagement & District Participation */}
      <div className="grid lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Managerial Engagement (Office Heads)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Office Head</th>
                  <th className="px-4 py-3 font-medium">District</th>
                  <th className="px-4 py-3 font-medium text-right">Reviewed</th>
                  <th className="px-4 py-3 font-medium text-right">Nominated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.manager_engagement.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-slate-500">No Office Head activity recorded yet.</td>
                  </tr>
                ) : (
                  data.manager_engagement.map((m) => (
                    <tr key={m.pen} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">{m.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[220px]">{m.office}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{m.district}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {m.reviewed_count}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400">
                        {m.direct_nominations}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-sky-700 dark:text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              District &amp; Commissionerate Participation
            </h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
            {data.district_participation.map((d) => {
              const pct = Math.round((d.total_applications / maxDistrictApps) * 100);
              return (
                <div key={d.district} className="px-4 py-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-900 dark:text-white">{d.district}</span>
                    <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      {d.total_applications} apps · {d.certificates_earned} certs
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div className="h-full bg-sky-600 dark:bg-sky-500 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
