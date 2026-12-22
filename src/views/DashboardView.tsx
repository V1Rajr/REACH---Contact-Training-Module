import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { apiFetch } from '../api';
import { t } from '../i18n';
import type { Language, Role, Schedule, ViewKey } from '../types';
import { StatusText, formatDateShort, formatTimestamp } from '../components/StatusText';

interface DashboardData {
  stats: {
    total_programmes: number;
    published_schedules: number;
    pending_ed_approvals: number;
    pending_oh_approvals: number;
    total_certificates: number;
    ongoing_batches: number;
    total_employees: number;
    total_faculty: number;
    my_applications: number;
    my_exams_pending: number;
  };
  upcoming_schedules: Schedule[];
  recent_activity: Array<{
    id: string;
    timestamp: string;
    actor_name: string;
    action: string;
    summary: string;
  }>;
}

export function DashboardView({
  lang,
  effectiveRole,
  onNavigate,
  onOpenSchedule,
}: {
  lang: Language;
  effectiveRole: Role;
  onNavigate: (view: ViewKey) => void;
  onOpenSchedule: (id: string) => void;
}) {
  const copy = t(lang);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<DashboardData>('/api/dashboard')
      .then(setData)
      .finally(() => setLoading(false));
  }, [effectiveRole]);

  const s = data?.stats;

  const kpis =
    effectiveRole === 'employee'
      ? [
          { label: 'Published Programmes', value: s?.published_schedules ?? 0, sub: 'Open on official calendar' },
          { label: 'My Applications', value: s?.my_applications ?? 0, sub: 'Active and historical' },
          { label: 'Pending Entrance Tests', value: s?.my_exams_pending ?? 0, sub: 'Single-attempt MCQ' },
          { label: 'My Certificates', value: s?.total_certificates ?? 0, sub: 'QR-verifiable records' },
        ]
      : [
          { label: 'Active Schedules', value: s?.published_schedules ?? 0, sub: `${s?.ongoing_batches ?? 0} ongoing live batch` },
          { label: 'Pending ED Signatures', value: s?.pending_ed_approvals ?? 0, sub: 'Schedules, lists & attendance' },
          { label: 'Pending Office Head', value: s?.pending_oh_approvals ?? 0, sub: 'Awaiting first-level review' },
          { label: 'Issued Certificates', value: s?.total_certificates ?? 0, sub: `${s?.total_programmes ?? 31} DPR courses` },
        ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            {copy.dashboard.welcome}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            {copy.dashboard.subtitle}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {effectiveRole === 'employee' ? (
            <button
              type="button"
              onClick={() => onNavigate('applications')}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md cursor-pointer whitespace-nowrap"
            >
              {copy.dashboard.applyNow}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('schedules')}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md cursor-pointer whitespace-nowrap"
            >
              {copy.dashboard.openSchedules}
            </button>
          )}
        </div>
      </div>

      {/* KPI Row — flat single-elevation hairline grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
        {kpis.map((item) => (
          <div key={item.label} className="p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{item.label}</div>
            <div className="font-mono text-3xl font-semibold text-slate-900 dark:text-white mt-2 tabular-nums">
              {loading ? '—' : item.value}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">{item.sub}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {copy.dashboard.upcoming}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('schedules')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-2.5 font-medium">Programme</th>
                  <th className="px-4 py-2.5 font-medium">Dates</th>
                  <th className="px-4 py-2.5 font-medium text-right">Applicants / Seats</th>
                  <th className="px-5 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data?.upcoming_schedules || []).map((sch) => (
                  <tr
                    key={sch.id}
                    onClick={() => onOpenSchedule(sch.id)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                  >
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">{sch.title}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <span className="font-mono">{sch.programme_code}</span> · {sch.batch_label}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {formatDateShort(sch.start_date)} – {formatDateShort(sch.end_date)}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-right text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                      {sch.metrics.approved_applications} / {sch.seats}
                    </td>
                    <td className="px-5 py-3">
                      <StatusText status={sch.status} lang={lang} />
                    </td>
                  </tr>
                ))}
                {!loading && (data?.upcoming_schedules?.length || 0) === 0 && (
                  <tr>
                    <td colSpan={4} className="px-5 py-8 text-center text-xs text-slate-500">
                      No upcoming training schedules found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {copy.dashboard.recentActivity}
            </h2>
            {effectiveRole !== 'employee' && effectiveRole !== 'office_head' && (
              <button
                type="button"
                onClick={() => onNavigate('audit')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Audit Log
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data?.recent_activity || []).map((act) => (
              <div key={act.id} className="px-5 py-3.5 space-y-1">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">{act.actor_name}</div>
                <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{act.summary}</div>
                <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {formatTimestamp(act.timestamp)}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
