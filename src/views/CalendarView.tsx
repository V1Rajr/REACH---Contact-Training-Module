import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { apiFetch } from '../api';
import type { Language, Schedule } from '../types';
import { StatusText, formatDateShort } from '../components/StatusText';

export function CalendarView({
  lang,
  onOpenSchedule,
}: {
  lang: Language;
  onOpenSchedule: (id: string) => void;
}) {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  useEffect(() => {
    apiFetch<{ schedules: Schedule[] }>('/api/schedules').then((res) => setSchedules(res.schedules));
  }, []);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: Array<number | null> = [];
  for (let i = 0; i < firstDay; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);

  function eventsOnDay(day: number): Schedule[] {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return schedules.filter((s) => s.start_date <= dateStr && dateStr <= s.end_date);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Official Training Calendar
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Published residential and decentralised contact training batches updated automatically upon Executive Director approval.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month - 1, 1))}
            className="p-2 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="min-w-[140px] text-center text-sm font-semibold text-slate-900 dark:text-white">
            {cursor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
          </span>
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month + 1, 1))}
            className="p-2 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <div key={d} className="py-2.5">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 auto-rows-fr divide-x divide-y divide-slate-100 dark:divide-slate-800">
          {cells.map((day, idx) => {
            const evs = day ? eventsOnDay(day) : [];
            return (
              <div
                key={idx}
                className={`min-h-[104px] p-2 ${
                  day ? 'bg-white dark:bg-slate-900' : 'bg-slate-50/70 dark:bg-slate-950/50'
                }`}
              >
                {day && (
                  <>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums mb-1">
                      {day}
                    </div>
                    <div className="space-y-1">
                      {evs.map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => onOpenSchedule(ev.id)}
                          className={`w-full text-left px-1.5 py-1 rounded text-[11px] font-medium truncate cursor-pointer transition-colors ${
                            ev.status === 'ongoing'
                              ? 'bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                              : ev.status === 'completed'
                              ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                          title={`${ev.title} (${formatDateShort(ev.start_date)} – ${formatDateShort(ev.end_date)})`}
                        >
                          {ev.title}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-white">
          All Scheduled Batches
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {schedules.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onOpenSchedule(s.id)}
              className="w-full px-5 py-3 text-left flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
            >
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-white">{s.title}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono">{s.programme_code}</span> · {s.venue} · {formatDateShort(s.start_date)} – {formatDateShort(s.end_date)}
                </div>
              </div>
              <StatusText status={s.status} lang={lang} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
