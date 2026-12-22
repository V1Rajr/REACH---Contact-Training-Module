import { Fragment, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, RefreshCw, Search } from 'lucide-react';
import { apiFetch } from '../api';
import type { AuditLog } from '../types';
import { formatTimestamp } from '../components/StatusText';

export function AuditView() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [actionFilter, setActionFilter] = useState('');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadLogs(action = actionFilter, query = search) {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (action) qs.set('action', action);
      if (query.trim()) qs.set('search', query.trim());
      const res = await apiFetch<{ logs: AuditLog[]; available_actions: string[] }>(
        `/api/audit-logs${qs.toString() ? `?${qs.toString()}` : ''}`,
      );
      setLogs(res.logs);
      setActions(res.available_actions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load audit trail.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadLogs('', '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Immutable Audit Trail
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Append-only history of every schedule approval, selection run, manual override, attendance edit, certificate action, and configuration update.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadLogs(actionFilter, search)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filters */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void loadLogs(actionFilter, search);
        }}
        className="flex flex-wrap items-center gap-3"
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actor, PEN, entity ID, or summary..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => {
            const val = e.target.value;
            setActionFilter(val);
            void loadLogs(val, search);
          }}
          aria-label="Filter by action"
          className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          <option value="">All Actions</option>
          {actions.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
        >
          Filter
        </button>
        {(actionFilter || search) && (
          <button
            type="button"
            onClick={() => {
              setActionFilter('');
              setSearch('');
              void loadLogs('', '');
            }}
            className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            Reset
          </button>
        )}
      </form>

      {error && (
        <div className="p-4 border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 rounded-md text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="w-8 px-3 py-3" />
                <th className="px-3 py-3 font-medium">Timestamp</th>
                <th className="px-3 py-3 font-medium">Actor</th>
                <th className="px-3 py-3 font-medium">Action</th>
                <th className="px-3 py-3 font-medium">Entity</th>
                <th className="px-3 py-3 font-medium">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    Loading audit entries...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    No matching audit records.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => {
                  const hasDiff = Boolean(entry.before || entry.after);
                  const isOpen = expandedId === entry.id;
                  return (
                    <Fragment key={entry.id}>
                      <tr
                        onClick={() => hasDiff && setExpandedId(isOpen ? null : entry.id)}
                        className={`${hasDiff ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50' : ''}`}
                      >
                        <td className="px-3 py-3 text-slate-400">
                          {hasDiff ? (
                            isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />
                          ) : null}
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {formatTimestamp(entry.timestamp)}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="font-medium text-slate-900 dark:text-white">{entry.actor_name}</div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {entry.actor_pen} · {entry.actor_role}
                            {entry.preview_role ? (
                              <span className="text-amber-700 dark:text-amber-400 font-sans"> · preview: {entry.preview_role}</span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px] font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                          {entry.action}
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {entry.entity_type} · {entry.entity_id}
                        </td>
                        <td className="px-3 py-3 text-slate-700 dark:text-slate-200 max-w-md">
                          {entry.summary}
                        </td>
                      </tr>
                      {isOpen && hasDiff && (
                        <tr className="bg-slate-50/80 dark:bg-slate-950/60">
                          <td colSpan={6} className="px-6 py-4">
                            <div className="grid md:grid-cols-2 gap-4 text-[11px]">
                              <div>
                                <div className="font-semibold text-slate-500 dark:text-slate-400 mb-1.5">Before State</div>
                                <pre className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-48">
                                  {entry.before ? JSON.stringify(entry.before, null, 2) : 'null'}
                                </pre>
                              </div>
                              <div>
                                <div className="font-semibold text-slate-500 dark:text-slate-400 mb-1.5">After State</div>
                                <pre className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-48">
                                  {entry.after ? JSON.stringify(entry.after, null, 2) : 'null'}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
