import type { ScheduleStatus } from '../types';
import type { Language } from '../types';
import { statusLabel } from '../i18n';

export function scheduleStatusTone(status: ScheduleStatus): string {
  switch (status) {
    case 'completed':
    case 'list_approved':
    case 'published':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'ongoing':
    case 'attendance_locked':
      return 'text-blue-700 dark:text-blue-400';
    case 'pending_ed_approval':
    case 'pending_final_list_approval':
    case 'attendance_pending_ed':
    case 'selection_generated':
      return 'text-amber-700 dark:text-amber-400';
    default:
      return 'text-slate-600 dark:text-slate-400';
  }
}

export function StatusText({ status, lang }: { status: ScheduleStatus; lang: Language }) {
  return (
    <span className={`text-xs font-medium whitespace-nowrap ${scheduleStatusTone(status)}`}>
      {statusLabel(status, lang)}
    </span>
  );
}

export function appStatusTone(status: string): string {
  if (status === 'approved') return 'text-emerald-700 dark:text-emerald-400';
  if (status === 'pending_office_head') return 'text-amber-700 dark:text-amber-400';
  if (status === 'rejected') return 'text-rose-700 dark:text-rose-400';
  return 'text-slate-600 dark:text-slate-400';
}

export function formatAppStatus(status: string): string {
  if (status === 'approved') return 'Approved';
  if (status === 'pending_office_head') return 'Pending Office Head';
  if (status === 'rejected') return 'Rejected';
  if (status === 'withdrawn') return 'Withdrawn';
  return status;
}

export function formatDateShort(iso?: string | null): string {
  if (!iso) return '—';
  const clean = iso.slice(0, 10);
  const d = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(d.getTime())) return clean;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
