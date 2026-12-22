import { useEffect, useState, type FormEvent } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { apiFetch } from '../api';
import { outcomeLabel } from '../i18n';
import type { ApplicationRow, Role, Schedule, User } from '../types';
import { appStatusTone, formatAppStatus, formatDateShort } from '../components/StatusText';

export function ApplicationsView({
  user,
  effectiveRole,
  onToast,
  onOpenExam,
}: {
  user: User;
  effectiveRole: Role;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
  onOpenExam: (scheduleId: string, type: 'entrance' | 'final') => void;
}) {
  const [applications, setApplications] = useState<ApplicationRow[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [hrmsUsers, setHrmsUsers] = useState<User[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const [applyOpen, setApplyOpen] = useState(false);
  const [applyScheduleId, setApplyScheduleId] = useState('');
  const [applyMode, setApplyMode] = useState<'self' | 'direct_nomination'>('self');
  const [targetPen, setTargetPen] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState('');

  const canNominate = effectiveRole === 'office_head' || effectiveRole === 'super_admin';
  const canReview = effectiveRole === 'office_head' || effectiveRole === 'super_admin';

  async function loadAll() {
    setLoading(true);
    try {
      const [appsRes, schRes] = await Promise.all([
        apiFetch<{ applications: ApplicationRow[] }>('/api/applications'),
        apiFetch<{ schedules: Schedule[] }>('/api/schedules'),
      ]);
      setApplications(appsRes.applications);
      setSchedules(schRes.schedules);
      const open = schRes.schedules.find((s) => s.status === 'published');
      if (open && !applyScheduleId) setApplyScheduleId(open.id);
      if (canNominate) {
        const uRes = await apiFetch<{ users: User[] }>('/api/users');
        setHrmsUsers(uRes.users.filter((u) => u.active));
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveRole]);

  async function handleSubmitApplication(e: FormEvent) {
    e.preventDefault();
    setValidationError('');
    if (!applyScheduleId) {
      setValidationError('Select an open training schedule.');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/api/applications', {
        method: 'POST',
        body: {
          schedule_id: applyScheduleId,
          application_type: applyMode,
          employee_pen: applyMode === 'direct_nomination' ? targetPen : user.pen,
        },
      });
      onToast(
        applyMode === 'direct_nomination'
          ? 'Direct nomination recorded and auto-approved into the entrance test pool.'
          : 'Application submitted and routed to your Office Head for approval.',
      );
      setApplyOpen(false);
      await loadAll();
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Validation check failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDecision(appId: string, decision: 'approve' | 'reject') {
    try {
      await apiFetch(`/api/applications/${appId}/decision`, {
        method: 'POST',
        body: { decision },
      });
      onToast(`Application ${decision === 'approve' ? 'approved' : 'rejected'}.`);
      await loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Action failed', 'err');
    }
  }

  const publishedSchedules = schedules.filter((s) => s.status === 'published');
  const filtered = applications.filter((a) => statusFilter === 'all' || a.status === statusFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Applications &amp; Nominations
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            HRMS-auto-filled applications protected by server-side prior attendance and overlapping date checks.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {canNominate && (
            <button
              type="button"
              onClick={() => {
                setApplyMode('direct_nomination');
                setValidationError('');
                setApplyOpen(true);
              }}
              className="px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              Direct Nominate
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setApplyMode('self');
              setValidationError('');
              setApplyOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Apply for Training</span>
          </button>
        </div>
      </div>

      <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
        {([
          ['all', `All (${applications.length})`],
          ['pending_office_head', 'Pending Review'],
          ['approved', 'Approved'],
          ['rejected', 'Rejected'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setStatusFilter(key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              statusFilter === key
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                <th className="px-5 py-3 font-medium">Employee (HRMS)</th>
                <th className="px-4 py-3 font-medium">Programme</th>
                <th className="px-4 py-3 font-medium">Pathway</th>
                <th className="px-4 py-3 font-medium text-right">Entrance Score</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-xs text-slate-500">
                    Loading applications...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-xs text-slate-500">
                    No applications match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((app) => (
                  <tr key={app.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">{app.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono">{app.employee_pen}</span> · {app.designation} · {app.district}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">{app.schedule_title}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatDateShort(app.start_date)} – {formatDateShort(app.end_date)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {app.application_type === 'direct_nomination' ? 'Direct Nomination' : 'Self-Application'}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-right text-slate-900 dark:text-white tabular-nums">
                      {app.entrance_submitted && app.entrance_score !== null ? `${app.entrance_score}%` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className={`text-xs font-medium ${appStatusTone(app.status)}`}>
                        {formatAppStatus(app.status)}
                      </div>
                      {app.selection_outcome && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {outcomeLabel(app.selection_outcome)}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap space-x-2">
                      {canReview && app.status === 'pending_office_head' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleDecision(app.id, 'approve')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDecision(app.id, 'reject')}
                            className="px-2.5 py-1 text-xs font-medium text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {app.employee_pen === user.pen &&
                        app.status === 'approved' &&
                        app.schedule_status === 'published' &&
                        !app.entrance_submitted && (
                          <button
                            type="button"
                            onClick={() => onOpenExam(app.schedule_id, 'entrance')}
                            className="px-2.5 py-1 text-xs font-semibold text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                          >
                            Attempt Entrance Test
                          </button>
                        )}
                      {app.employee_pen === user.pen &&
                        app.schedule_status === 'attendance_locked' &&
                        (app.attendance_status === 'present' || app.attendance_status === 'substituted') &&
                        !app.final_submitted && (
                          <button
                            type="button"
                            onClick={() => onOpenExam(app.schedule_id, 'final')}
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded cursor-pointer"
                          >
                            Final Assessment
                          </button>
                        )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {applyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-lg w-full p-6 space-y-5">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  {applyMode === 'direct_nomination' ? 'Direct Subordinate Nomination' : 'Online Training Application'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {applyMode === 'direct_nomination'
                    ? 'Directly adds the employee to the approved entrance test pool.'
                    : 'Profile fields are auto-populated from the HRMS directory.'}
                </p>
              </div>
              <button type="button" onClick={() => setApplyOpen(false)} className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitApplication} className="space-y-4">
              {applyMode === 'self' ? (
                <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-xs">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Name</div>
                    <div className="font-medium text-slate-900 dark:text-white">{user.name}</div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">PEN</div>
                    <div className="font-mono font-medium text-slate-900 dark:text-white">{user.pen}</div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Designation</div>
                    <div className="text-slate-900 dark:text-white">{user.designation}</div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">District</div>
                    <div className="text-slate-900 dark:text-white">{user.district}</div>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Select Employee (HRMS)
                  </label>
                  <select
                    value={targetPen}
                    onChange={(e) => setTargetPen(e.target.value)}
                    required
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white"
                  >
                    <option value="">Choose employee...</option>
                    {hrmsUsers
                      .filter((u) => u.role === 'employee')
                      .map((u) => (
                        <option key={u.pen} value={u.pen}>
                          {u.name} · {u.pen} · {u.district}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Published Training Batch
                </label>
                <select
                  value={applyScheduleId}
                  onChange={(e) => setApplyScheduleId(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white"
                >
                  <option value="">Select batch...</option>
                  {publishedSchedules.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.programme_code}) · {formatDateShort(s.start_date)} – {formatDateShort(s.end_date)}
                    </option>
                  ))}
                </select>
              </div>

              {validationError && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-md text-xs text-rose-800 dark:text-rose-200">
                  {validationError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setApplyOpen(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Validating...' : applyMode === 'direct_nomination' ? 'Nominate & Approve' : 'Submit Application'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
