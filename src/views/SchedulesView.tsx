import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  FileSignature,
  Play,
  Plus,
  Search,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { apiFetch, ApiClientError } from '../api';
import { outcomeLabel, t } from '../i18n';
import type {
  ApplicationRow,
  Faculty,
  Language,
  Programme,
  Role,
  Schedule,
  SelectionCandidate,
  SelectionResult,
  SystemConfig,
  User,
} from '../types';
import { StatusText, formatDateShort, formatTimestamp } from '../components/StatusText';

interface ScheduleDetailResponse {
  schedule: Schedule;
  applications: ApplicationRow[];
  latest_selection: {
    id: string;
    executed_at: string;
    executed_by_pen: string;
    config_snapshot: Record<string, unknown>;
    result: SelectionResult;
  } | null;
  my_feedback_submitted: boolean;
}

const SELECTED_OUTCOMES = new Set([
  'main_selected',
  'backfill_quota',
  'backfill_cooling_off',
  'override_added',
]);

export function SchedulesView({
  user,
  lang,
  effectiveRole,
  selectedScheduleId,
  onSelectSchedule,
  onToast,
  onOpenExam,
}: {
  user: User;
  lang: Language;
  effectiveRole: Role;
  selectedScheduleId: string | null;
  onSelectSchedule: (id: string | null) => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
  onOpenExam: (scheduleId: string, type: 'entrance' | 'final') => void;
}) {
  const copy = t(lang);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [sysConfig, setSysConfig] = useState<SystemConfig>({
    cooling_off_months: 3,
    district_quota: 3,
    entrance_duration_minutes: 45,
    final_pass_percent: 40,
  });
  const [detail, setDetail] = useState<ScheduleDetailResponse | null>(null);
  const [listFilter, setListFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  // Schedule Builder Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newForm, setNewForm] = useState({
    programme_code: 'ILDMCTPS01',
    batch_label: 'Batch 2027-B',
    venue: 'ILDM Main Auditorium, PTP Nagar',
    start_date: '2027-02-02',
    end_date: '2027-02-04',
    application_deadline: '2027-01-20',
    seats: 45,
    notes: '',
    assigned_faculty_ids: [] as string[],
    submit_for_approval: false,
  });
  const [facConflicts, setFacConflicts] = useState<Array<{ faculty_id: string; faculty_name: string; reason: string }>>([]);

  // Selection Stage Tabs
  const [selTab, setSelTab] = useState<'prob' | 'cool' | 'main' | 'backfill' | 'equity'>('prob');

  // Modals for Override, Signature, and Substitution
  const [overrideTarget, setOverrideTarget] = useState<{ app: ApplicationRow; type: 'add' | 'remove' } | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [signModal, setSignModal] = useState<{
    action: 'approve-schedule' | 'approve-final-list' | 'approve-attendance';
    title: string;
    note: string;
  } | null>(null);
  const [subTarget, setSubTarget] = useState<ApplicationRow | null>(null);
  const [subPenQuery, setSubPenQuery] = useState('');
  const [subUserFound, setSubUserFound] = useState<User | null>(null);
  const [subError, setSubError] = useState('');

  const isDirector = effectiveRole === 'director_academics' || effectiveRole === 'super_admin';
  const isED = effectiveRole === 'executive_director' || effectiveRole === 'super_admin';

  async function loadSchedules() {
    setLoading(true);
    try {
      const [sRes, pRes, cRes] = await Promise.all([
        apiFetch<{ schedules: Schedule[] }>('/api/schedules'),
        apiFetch<{ programmes: Programme[] }>('/api/programmes'),
        apiFetch<{ config: SystemConfig }>('/api/config'),
      ]);
      setSchedules(sRes.schedules);
      setProgrammes(pRes.programmes);
      setSysConfig(cRes.config);
      if (isDirector || isED) {
        const fRes = await apiFetch<{ faculty: Faculty[] }>('/api/faculty');
        setFaculty(fRes.faculty);
      }
    } finally {
      setLoading(false);
    }
  }

  async function loadDetail(id: string) {
    const res = await apiFetch<ScheduleDetailResponse>(`/api/schedules/${id}`);
    setDetail(res);
  }

  useEffect(() => {
    void loadSchedules();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveRole]);

  useEffect(() => {
    if (selectedScheduleId) {
      void loadDetail(selectedScheduleId);
    } else {
      setDetail(null);
    }
  }, [selectedScheduleId, effectiveRole]);

  // Live faculty conflict checker inside builder
  useEffect(() => {
    if (!createOpen || newForm.assigned_faculty_ids.length === 0 || !newForm.start_date || !newForm.end_date) {
      setFacConflicts([]);
      return;
    }
    apiFetch<{ conflicts: typeof facConflicts }>('/api/faculty/check-conflicts', {
      method: 'POST',
      body: {
        faculty_ids: newForm.assigned_faculty_ids,
        start_date: newForm.start_date,
        end_date: newForm.end_date,
      },
    })
      .then((res) => setFacConflicts(res.conflicts))
      .catch(() => setFacConflicts([]));
  }, [createOpen, newForm.assigned_faculty_ids, newForm.start_date, newForm.end_date]);

  async function handleCreateSchedule(e: FormEvent, allowConflict = false) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ schedule: Schedule }>('/api/schedules', {
        method: 'POST',
        body: {
          ...newForm,
          seats: Number(newForm.seats),
          entrance_duration_minutes: sysConfig.entrance_duration_minutes,
          final_pass_percent: sysConfig.final_pass_percent,
          allow_conflict_override: allowConflict,
        },
      });
      onToast(
        newForm.submit_for_approval
          ? 'Schedule created and forwarded to Executive Director for digital signature.'
          : 'Draft training schedule created.',
      );
      setCreateOpen(false);
      await loadSchedules();
      onSelectSchedule(res.schedule.id);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        onToast('Faculty conflict detected. Adjust dates or choose available experts.', 'err');
      } else {
        onToast(err instanceof Error ? err.message : 'Unable to create schedule', 'err');
      }
    }
  }

  async function runAction(action: string, body: Record<string, unknown> = {}, successMsg?: string) {
    if (!detail) return;
    try {
      await apiFetch(`/api/schedules/${detail.schedule.id}/${action}`, {
        method: 'POST',
        body,
      });
      if (successMsg) onToast(successMsg);
      await Promise.all([loadDetail(detail.schedule.id), loadSchedules()]);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Operation failed', 'err');
    }
  }

  async function handleOverrideSubmit(e: FormEvent) {
    e.preventDefault();
    if (!overrideTarget || overrideReason.trim().length < 8) {
      onToast('Enter a justification of at least 8 characters.', 'err');
      return;
    }
    await runAction(
      'override-candidate',
      {
        employee_pen: overrideTarget.app.employee_pen,
        override_type: overrideTarget.type,
        reason: overrideReason.trim(),
      },
      `Manual override (${overrideTarget.type}) logged to immutable Audit Trail.`,
    );
    setOverrideTarget(null);
    setOverrideReason('');
  }

  async function handleLookupSubstitute() {
    setSubError('');
    setSubUserFound(null);
    if (!subPenQuery.trim()) return;
    try {
      const res = await apiFetch<{ user: User }>(`/api/users/lookup?pen=${encodeURIComponent(subPenQuery.trim())}`);
      setSubUserFound(res.user);
    } catch (err) {
      setSubError(err instanceof Error ? err.message : 'PEN not found.');
    }
  }

  async function handleConfirmSubstitute() {
    if (!subTarget || !subUserFound) return;
    await runAction(
      'attendance',
      {
        employee_pen: subTarget.employee_pen,
        attendance_status: 'substituted',
        substituted_by_pen: subUserFound.pen,
        note: `On-the-spot substitution verified via HRMS (${subUserFound.name})`,
      },
      `Substituted ${subTarget.name} with ${subUserFound.name} (${subUserFound.pen}).`,
    );
    setSubTarget(null);
    setSubPenQuery('');
    setSubUserFound(null);
  }

  const selectedProgramme = programmes.find((p) => p.code === newForm.programme_code);

  // ── Detail Workspace View ──────────────────────────────────────────
  if (selectedScheduleId && detail) {
    const sch = detail.schedule;
    const sel = detail.latest_selection?.result || null;
    const myApp = detail.applications.find((a) => a.employee_pen === user.pen);

    const rowsForSelTab: SelectionCandidate[] = sel
      ? selTab === 'prob'
        ? sel.stages.probability_list
        : selTab === 'cool'
        ? sel.stages.supplementary_list
        : selTab === 'main'
        ? sel.stages.main_selected
        : sel.stages.final_selected
      : [];

    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => onSelectSchedule(null)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to all schedules</span>
        </button>

        {/* Header summary */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">{sch.programme_code}</span>
                <span aria-hidden="true">·</span>
                <span>{sch.batch_label}</span>
                <span aria-hidden="true">·</span>
                <StatusText status={sch.status} lang={lang} />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {sch.title}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {sch.venue} · {formatDateShort(sch.start_date)} – {formatDateShort(sch.end_date)} · Deadline {formatDateShort(sch.application_deadline)} · <span className="font-mono tabular-nums">{sch.seats}</span> seats
              </p>
            </div>

            {/* Contextual primary lifecycle action buttons */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isDirector && sch.status === 'draft' && (
                <button
                  type="button"
                  onClick={() => void runAction('forward-schedule', {}, 'Forwarded to Executive Director for digital signature.')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Forward for ED Approval
                </button>
              )}
              {isED && sch.status === 'pending_ed_approval' && (
                <button
                  type="button"
                  onClick={() =>
                    setSignModal({
                      action: 'approve-schedule',
                      title: 'Digitally Sign & Publish Schedule',
                      note: `Authorizes ${sch.title} (${formatDateShort(sch.start_date)} – ${formatDateShort(sch.end_date)}) on the official calendar and notifies eligible employees.`,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <FileSignature className="w-3.5 h-3.5" />
                  <span>Sign &amp; Publish Schedule</span>
                </button>
              )}
              {isDirector && (sch.status === 'published' || sch.status === 'selection_generated') && (
                <>
                  <button
                    type="button"
                    onClick={() => void runAction('simulate-scores', { exam_type: 'entrance' }, 'Simulated missing entrance test scores for testing.')}
                    className="px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    Simulate Scores
                  </button>
                  <button
                    type="button"
                    onClick={() => void runAction('auto-submit-missed', {}, 'Auto-submitted missed entrance tests with score 0.')}
                    className="px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    Auto-Submit Missed (0)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void runAction(
                        'run-selection',
                        {
                          cooling_off_months: sysConfig.cooling_off_months,
                          district_quota: sysConfig.district_quota,
                        },
                        '4-stage automated selection algorithm completed.',
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{copy.selection.runBtn}</span>
                  </button>
                </>
              )}
              {isDirector && sch.status === 'selection_generated' && (
                <button
                  type="button"
                  onClick={() => void runAction('forward-final-list', {}, 'Scrutinized selection list forwarded to Executive Director.')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Forward Final List to ED
                </button>
              )}
              {isED && sch.status === 'pending_final_list_approval' && (
                <button
                  type="button"
                  onClick={() =>
                    setSignModal({
                      action: 'approve-final-list',
                      title: 'Digitally Sign Final Participant List',
                      note: `Locks the scrutinized selection list for ${sch.title} and dispatches selection notifications to employees and Office Heads.`,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <FileSignature className="w-3.5 h-3.5" />
                  <span>Sign Final Participant List</span>
                </button>
              )}
              {isDirector && sch.status === 'list_approved' && (
                <button
                  type="button"
                  onClick={() => void runAction('start-ongoing', {}, 'Training moved to Ongoing live attendance mode.')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Begin Live Attendance
                </button>
              )}
              {isDirector && sch.status === 'ongoing' && (
                <button
                  type="button"
                  onClick={() => void runAction('forward-attendance', {}, 'Attendance list forwarded to Executive Director for lock.')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Forward Attendance to ED
                </button>
              )}
              {isED && sch.status === 'attendance_pending_ed' && (
                <button
                  type="button"
                  onClick={() =>
                    setSignModal({
                      action: 'approve-attendance',
                      title: 'Digitally Sign & Lock Attendance',
                      note: `Locks confirmed attendees for ${sch.title} and unlocks the post-training final assessment.`,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer whitespace-nowrap"
                >
                  <FileSignature className="w-3.5 h-3.5" />
                  <span>Sign &amp; Lock Attendance</span>
                </button>
              )}
              {(isDirector || isED) && sch.status === 'attendance_locked' && (
                <>
                  <button
                    type="button"
                    onClick={() => void runAction('simulate-scores', { exam_type: 'final' }, 'Simulated final assessment scores.')}
                    className="px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    Simulate Final Scores
                  </button>
                  <button
                    type="button"
                    onClick={() => void runAction('issue-certificates', {}, 'QR-verifiable Completion & Participation certificates issued.')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer whitespace-nowrap"
                  >
                    <Award className="w-3.5 h-3.5" />
                    <span>Issue QR Certificates</span>
                  </button>
                </>
              )}
              {myApp && myApp.status === 'approved' && sch.status === 'published' && !myApp.entrance_submitted && (
                <button
                  type="button"
                  onClick={() => onOpenExam(sch.id, 'entrance')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Take Entrance Test
                </button>
              )}
              {myApp && sch.status === 'attendance_locked' && (myApp.attendance_status === 'present' || myApp.attendance_status === 'substituted') && !myApp.final_submitted && (
                <button
                  type="button"
                  onClick={() => onOpenExam(sch.id, 'final')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Take Final Assessment
                </button>
              )}
            </div>
          </div>

          {/* Signatures strip */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid sm:grid-cols-3 gap-4 text-xs">
            {[
              ['Schedule Approval', sch.schedule_signature],
              ['Final Participant List', sch.final_list_signature],
              ['Attendance Lock', sch.attendance_signature],
            ].map(([label, sig]) => {
              const sObj = sig as Schedule['schedule_signature'];
              return (
                <div key={label as string}>
                  <div className="text-slate-500 dark:text-slate-400">{label as string}</div>
                  {sObj ? (
                    <div className="mt-1 space-y-0.5">
                      <div className="font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Signed by {sObj.signed_by_name}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {sObj.hash} · {formatTimestamp(sObj.signed_at)}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1 text-slate-400 dark:text-slate-500">Not yet signed</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 4-Stage Automated Selection Engine Visualizer */}
        {sel && (isDirector || isED) && (
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  {copy.selection.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  Cooling-off: {sel.parameters.cooling_off_months} months (cutoff {sel.parameters.cooling_cutoff_date}) · District quota: max {sel.parameters.district_quota} · Seats: {sel.parameters.seats}
                </p>
              </div>
              <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {([
                  ['prob', `${copy.selection.probability} (${sel.counts.total_candidates})`],
                  ['cool', `${copy.selection.coolingOff} (${sel.counts.supplementary_cooling_off})`],
                  ['main', `${copy.selection.mainList} (${sel.counts.main_pass_selected})`],
                  ['backfill', `${copy.selection.backfill} (${sel.counts.final_selected})`],
                  ['equity', copy.selection.equity],
                ] as const).map(([key, lbl]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelTab(key)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      selTab === key
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {selTab === 'equity' ? (
              <div className="p-6 space-y-6">
                <div className="grid sm:grid-cols-4 gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Pure Merit Top-{sel.parameters.seats} Avg</div>
                    <div className="font-mono text-2xl font-semibold tabular-nums mt-1">{sel.equity_analytics.pure_merit_avg_score}%</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Final Selected Avg</div>
                    <div className="font-mono text-2xl font-semibold tabular-nums mt-1">{sel.equity_analytics.selected_avg_score}%</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Districts Represented</div>
                    <div className="font-mono text-2xl font-semibold tabular-nums mt-1">{sel.equity_analytics.districts_represented}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">High Scorers Displaced</div>
                    <div className="font-mono text-2xl font-semibold tabular-nums mt-1 text-amber-700 dark:text-amber-400">
                      {sel.equity_analytics.high_scorers_displaced_count}
                    </div>
                  </div>
                </div>
                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-white mb-3">District Allocation (Final Selected)</h3>
                    <div className="space-y-2">
                      {Object.entries(sel.district_distribution).map(([dist, cnt]) => (
                        <div key={dist} className="flex items-center justify-between gap-3 text-xs">
                          <span className="text-slate-700 dark:text-slate-300 truncate">{dist}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            <div className="w-28 h-2 bg-slate-100 dark:bg-slate-800 rounded overflow-hidden">
                              <div
                                className="h-full bg-blue-600 dark:bg-blue-500"
                                style={{ width: `${Math.min(100, (cnt / Math.max(1, sel.parameters.district_quota)) * 100)}%` }}
                              />
                            </div>
                            <span className="font-mono tabular-nums w-6 text-right">{cnt}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-white mb-3">Displaced by Equity / Cooling-Off Rules</h3>
                    {sel.equity_analytics.displaced_candidates.length === 0 ? (
                      <p className="text-xs text-slate-500">No high scorers were displaced under current parameters.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {sel.equity_analytics.displaced_candidates.map((dc) => (
                          <div key={dc.employee_pen} className="py-2 flex items-center justify-between gap-3 text-xs">
                            <div>
                              <div className="font-medium text-slate-900 dark:text-white">
                                #{dc.rank} {dc.name} <span className="font-mono text-slate-400">({dc.employee_pen})</span>
                              </div>
                              <div className="text-slate-500 dark:text-slate-400">
                                {dc.district} · Cause: {dc.cause === 'cooling_off' ? '3-Month Cooling-Off' : 'District Quota'}
                              </div>
                            </div>
                            <span className="font-mono font-semibold tabular-nums">{dc.entrance_score}%</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                      <th className="px-5 py-2.5 font-medium">Rank</th>
                      <th className="px-4 py-2.5 font-medium">Candidate</th>
                      <th className="px-4 py-2.5 font-medium">District</th>
                      <th className="px-4 py-2.5 font-medium text-right">Service (Yrs)</th>
                      <th className="px-4 py-2.5 font-medium text-right">Entrance Score</th>
                      <th className="px-5 py-2.5 font-medium">Stage Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rowsForSelTab.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-8 text-center text-xs text-slate-500">
                          No candidates in this stage.
                        </td>
                      </tr>
                    ) : (
                      rowsForSelTab.map((c) => (
                        <tr key={c.employee_pen} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-5 py-2.5 font-mono text-xs tabular-nums">#{c.rank}</td>
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-900 dark:text-white">{c.name}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              <span className="font-mono">{c.employee_pen}</span> · {c.designation}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-700 dark:text-slate-300">{c.district}</td>
                          <td className="px-4 py-2.5 text-xs font-mono text-right tabular-nums">{c.service_years.toFixed(1)}</td>
                          <td className="px-4 py-2.5 text-xs font-mono font-semibold text-right tabular-nums">
                            {c.entrance_score}%{c.missed_test ? ' (Auto 0)' : ''}
                          </td>
                          <td className="px-5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                            {c.selection_reason || c.stage_note || (c.outcome ? outcomeLabel(c.outcome) : 'Ranked')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Participants / Scrutiny / Live Attendance Table */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {sch.status === 'ongoing' ? 'Live Attendance & Substitution Roll Call' : 'Applicants & Participant Roster'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {detail.applications.length} records · Pass threshold for Certificate of Completion: {sch.final_pass_percent}%
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-2.5 font-medium">Employee</th>
                  <th className="px-4 py-2.5 font-medium">District</th>
                  <th className="px-4 py-2.5 font-medium text-right">Entrance</th>
                  <th className="px-4 py-2.5 font-medium">Selection Outcome</th>
                  <th className="px-4 py-2.5 font-medium">Attendance</th>
                  <th className="px-4 py-2.5 font-medium text-right">Final</th>
                  <th className="px-5 py-2.5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {detail.applications.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-xs text-slate-500">
                      No applications recorded for this schedule yet.
                    </td>
                  </tr>
                ) : (
                  detail.applications.map((app) => {
                    const isSel = app.selection_outcome ? SELECTED_OUTCOMES.has(app.selection_outcome) : false;
                    return (
                      <tr key={app.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-3">
                          <div className="font-medium text-slate-900 dark:text-white">{app.name}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-mono">{app.employee_pen}</span> · {app.designation}
                            {app.override_reason && (
                              <span className="block text-amber-700 dark:text-amber-400 mt-0.5">
                                Override reason: {app.override_reason}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{app.district}</td>
                        <td className="px-4 py-3 text-xs font-mono text-right tabular-nums">
                          {app.entrance_submitted && app.entrance_score !== null
                            ? `${app.entrance_score}%${app.entrance_auto ? ' (0)' : ''}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span
                            className={
                              isSel
                                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                : app.selection_outcome === 'override_removed'
                                ? 'text-rose-700 dark:text-rose-400 font-medium'
                                : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {app.selection_outcome ? outcomeLabel(app.selection_outcome) : app.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span
                            className={
                              app.attendance_status === 'present'
                                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                : app.attendance_status === 'absent'
                                ? 'text-rose-700 dark:text-rose-400 font-medium'
                                : app.attendance_status === 'substituted'
                                ? 'text-blue-700 dark:text-blue-400 font-medium'
                                : 'text-slate-400'
                            }
                          >
                            {app.attendance_status === 'substituted' && app.substitute_name
                              ? `Substituted by ${app.substitute_name} (${app.substituted_by_pen})`
                              : app.attendance_status.charAt(0).toUpperCase() + app.attendance_status.slice(1)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs font-mono text-right tabular-nums">
                          {app.final_submitted && app.final_score !== null ? `${app.final_score}%` : '—'}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap space-x-1.5">
                          {/* Director Scrutiny Override Controls */}
                          {isDirector && sch.status === 'selection_generated' && (
                            <button
                              type="button"
                              onClick={() => {
                                setOverrideReason('');
                                setOverrideTarget({ app, type: isSel ? 'remove' : 'add' });
                              }}
                              className={`px-2.5 py-1 text-xs font-medium rounded border cursor-pointer ${
                                isSel
                                  ? 'border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                                  : 'border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40'
                              }`}
                            >
                              {isSel ? 'Override Remove' : 'Override Add'}
                            </button>
                          )}

                          {/* Live Attendance Controls */}
                          {isDirector && sch.status === 'ongoing' && isSel && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  void runAction('attendance', {
                                    employee_pen: app.employee_pen,
                                    attendance_status: 'present',
                                  })
                                }
                                title="Mark Present"
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 rounded hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                              >
                                <UserCheck className="w-3 h-3" />
                                <span>Present</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void runAction('attendance', {
                                    employee_pen: app.employee_pen,
                                    attendance_status: 'absent',
                                    note: 'Removed as absentee during Day 1 roll call',
                                  })
                                }
                                title="Mark Absent"
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              >
                                <UserX className="w-3 h-3" />
                                <span>Absent</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSubTarget(app);
                                  setSubPenQuery('');
                                  setSubUserFound(null);
                                  setSubError('');
                                }}
                                title="Substitute via PEN"
                                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-400 rounded hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                              >
                                <UserPlus className="w-3 h-3" />
                                <span>Substitute</span>
                              </button>
                            </>
                          )}

                          {app.cert_number && (
                            <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                              {app.cert_number}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Manual Override Reason Modal */}
        {overrideTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-md w-full p-6 space-y-4">
              <div className="flex items-start justify-between">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Mandatory Reason-Logged Override ({overrideTarget.type === 'add' ? 'Add' : 'Remove'})
                </h3>
                <button type="button" onClick={() => setOverrideTarget(null)} className="p-1 text-slate-500 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Candidate: <strong>{overrideTarget.app.name}</strong> (<span className="font-mono">{overrideTarget.app.employee_pen}</span>). This manual change and your justification are permanently recorded in the Audit Trail.
              </p>
              <form onSubmit={handleOverrideSubmit} className="space-y-4">
                <textarea
                  rows={3}
                  required
                  minLength={8}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Enter official justification (min 8 characters)..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setOverrideTarget(null)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer">
                    Cancel
                  </button>
                  <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer">
                    Confirm Logged Override
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Executive Director Digital Signature Modal */}
        {signModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-md w-full p-6 space-y-4">
              <div className="flex items-center gap-2 text-slate-900 dark:text-white">
                <FileSignature className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                <h3 className="text-base font-semibold">{signModal.title}</h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{signModal.note}</p>
              <div className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-xs space-y-1">
                <div className="text-slate-500 dark:text-slate-400">Signing Authority</div>
                <div className="font-semibold text-slate-900 dark:text-white">{user.name} (PEN {user.pen})</div>
                <div className="text-slate-500 dark:text-slate-400">Generates SHA-256 verification digest on the Python server.</div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSignModal(null)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const act = signModal.action;
                    setSignModal(null);
                    await runAction(act, { decision: 'approve' }, 'Digital signature applied and recorded.');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
                >
                  Apply Digital Signature
                </button>
              </div>
            </div>
          </div>
        )}

        {/* On-the-spot PEN Substitution Modal */}
        {subTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-md w-full p-6 space-y-4">
              <div className="flex items-start justify-between">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  On-the-Spot HRMS Substitution
                </h3>
                <button type="button" onClick={() => setSubTarget(null)} className="p-1 text-slate-500 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Replacing <strong>{subTarget.name}</strong> (<span className="font-mono">{subTarget.employee_pen}</span>). Enter the substitute&apos;s PEN to verify against HRMS (e.g. <span className="font-mono">300116</span>, <span className="font-mono">300119</span>).
              </p>
              <div className="flex gap-2">
                <input
                  value={subPenQuery}
                  onChange={(e) => setSubPenQuery(e.target.value)}
                  placeholder="Enter substitute PEN"
                  className="flex-1 px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
                />
                <button
                  type="button"
                  onClick={() => void handleLookupSubstitute()}
                  className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Lookup</span>
                </button>
              </div>
              {subError && <p className="text-xs text-rose-700 dark:text-rose-400">{subError}</p>}
              {subUserFound && (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-md text-xs space-y-0.5">
                  <div className="font-semibold text-emerald-900 dark:text-emerald-200">{subUserFound.name}</div>
                  <div className="text-emerald-800 dark:text-emerald-300">
                    {subUserFound.designation} · {subUserFound.district} · PEN <span className="font-mono">{subUserFound.pen}</span>
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setSubTarget(null)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer">
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!subUserFound}
                  onClick={() => void handleConfirmSubstitute()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer disabled:opacity-50"
                >
                  Confirm Substitution
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Schedule List View ──────────────────────────────────────────────
  const visibleSchedules = schedules.filter((s) => listFilter === 'all' || s.status === listFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Training Schedules &amp; Lifecycle
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Create batches with faculty conflict detection, execute the 4-stage selection engine, run live attendance, and issue QR certificates.
          </p>
        </div>
        {isDirector && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Training Schedule</span>
          </button>
        )}
      </div>

      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
        {([
          ['all', `All (${schedules.length})`],
          ['published', 'Published'],
          ['selection_generated', 'Under Scrutiny'],
          ['ongoing', 'Ongoing'],
          ['pending_ed_approval', 'Pending ED'],
          ['completed', 'Completed'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setListFilter(key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              listFilter === key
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
                <th className="px-5 py-3 font-medium">Programme &amp; Batch</th>
                <th className="px-4 py-3 font-medium">Dates</th>
                <th className="px-4 py-3 font-medium">Faculty</th>
                <th className="px-4 py-3 font-medium text-right">Approved / Seats</th>
                <th className="px-5 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-xs text-slate-500">
                    Loading schedules...
                  </td>
                </tr>
              ) : visibleSchedules.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-xs text-slate-500">
                    No schedules found in this state.
                  </td>
                </tr>
              ) : (
                visibleSchedules.map((sch) => (
                  <tr
                    key={sch.id}
                    onClick={() => onSelectSchedule(sch.id)}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900 dark:text-white">{sch.title}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <span className="font-mono">{sch.programme_code}</span> · {sch.batch_label} · {sch.venue}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                      {formatDateShort(sch.start_date)} – {formatDateShort(sch.end_date)}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                      {sch.assigned_faculty.map((f) => f.name).join(', ') || 'Unassigned'}
                    </td>
                    <td className="px-4 py-3.5 text-xs font-mono text-right tabular-nums whitespace-nowrap">
                      {sch.metrics.approved_applications} / {sch.seats}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusText status={sch.status} lang={lang} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Schedule Modal with Real-Time Faculty Conflict Checker */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-2xl w-full p-6 space-y-4 my-6">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Create Training Schedule</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Automatically cross-references faculty calendars and highlights double-bookings.
                </p>
              </div>
              <button type="button" onClick={() => setCreateOpen(false)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateSchedule(e, false)} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium mb-1">Programme (Tables 4.1 &amp; 4.2)</label>
                  <select
                    value={newForm.programme_code}
                    onChange={(e) => setNewForm({ ...newForm, programme_code: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
                  >
                    {programmes.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.code} — {p.name} ({p.duration_label})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Batch Label</label>
                  <input required value={newForm.batch_label} onChange={(e) => setNewForm({ ...newForm, batch_label: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Seats</label>
                  <input type="number" min={1} max={200} required value={newForm.seats} onChange={(e) => setNewForm({ ...newForm, seats: Number(e.target.value) })} className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Start Date</label>
                  <input type="date" required value={newForm.start_date} onChange={(e) => setNewForm({ ...newForm, start_date: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">End Date</label>
                  <input type="date" required value={newForm.end_date} onChange={(e) => setNewForm({ ...newForm, end_date: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Application Deadline</label>
                  <input type="date" required value={newForm.application_deadline} onChange={(e) => setNewForm({ ...newForm, application_deadline: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Venue</label>
                  <input required value={newForm.venue} onChange={(e) => setNewForm({ ...newForm, venue: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1.5">
                  Assign Faculty {selectedProgramme ? `(Matching tags: ${selectedProgramme.expertise_tags.join(', ')})` : ''}
                </label>
                <div className="max-h-40 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-md divide-y divide-slate-100 dark:divide-slate-800">
                  {faculty.map((f) => {
                    const checked = newForm.assigned_faculty_ids.includes(f.id);
                    const matched = selectedProgramme?.expertise_tags.some((tg) => f.expertise_tags.includes(tg));
                    return (
                      <label
                        key={f.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...newForm.assigned_faculty_ids, f.id]
                                : newForm.assigned_faculty_ids.filter((id) => id !== f.id);
                              setNewForm({ ...newForm, assigned_faculty_ids: next });
                            }}
                          />
                          <div className="truncate">
                            <span className="font-medium text-slate-900 dark:text-white">{f.name}</span>
                            <span className="text-slate-500 dark:text-slate-400"> · {f.expertise_tags.join(', ')}</span>
                          </div>
                        </div>
                        {matched && (
                          <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                            Match
                          </span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>

              {facConflicts.length > 0 && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-md text-xs text-rose-800 dark:text-rose-200 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Faculty Availability Conflict Detected</span>
                  </div>
                  {facConflicts.map((c, i) => (
                    <div key={i}>
                      <strong>{c.faculty_name}</strong>: {c.reason}
                    </div>
                  ))}
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newForm.submit_for_approval}
                  onChange={(e) => setNewForm({ ...newForm, submit_for_approval: e.target.checked })}
                />
                <span>Submit immediately to Executive Director for digital signature</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer">
                  Save Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
