import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { Faculty, Role } from '../types';
import { formatDateShort } from '../components/StatusText';

export function FacultyView({
  effectiveRole,
  onToast,
}: {
  effectiveRole: Role;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [tagFilter, setTagFilter] = useState('all');
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    type: 'internal' as 'internal' | 'external',
    institution: 'ILDM Thiruvananthapuram',
    designation: '',
    email: '',
    phone: '',
    expertise_tags: '',
    blocked_start: '',
    blocked_end: '',
  });

  const canEdit = effectiveRole === 'director_academics' || effectiveRole === 'super_admin';

  async function load() {
    const res = await apiFetch<{ faculty: Faculty[] }>('/api/faculty');
    setFaculty(res.faculty);
  }

  useEffect(() => {
    void load();
  }, []);

  const allTags = Array.from(new Set(faculty.flatMap((f) => f.expertise_tags))).sort();
  const visible = faculty.filter((f) => tagFilter === 'all' || f.expertise_tags.includes(tagFilter));

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/faculty', {
        method: 'POST',
        body: {
          name: form.name,
          type: form.type,
          institution: form.institution,
          designation: form.designation,
          email: form.email,
          phone: form.phone,
          expertise_tags: form.expertise_tags.split(',').map((s) => s.trim()).filter(Boolean),
          blocked_dates:
            form.blocked_start && form.blocked_end
              ? [{ start: form.blocked_start, end: form.blocked_end, reason: 'Blocked engagement' }]
              : [],
        },
      });
      onToast('Faculty member added to the integrated database.');
      setAddOpen(false);
      setForm({
        name: '',
        type: 'internal',
        institution: 'ILDM Thiruvananthapuram',
        designation: '',
        email: '',
        phone: '',
        expertise_tags: '',
        blocked_start: '',
        blocked_end: '',
      });
      await load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to add faculty', 'err');
    }
  }

  async function handleDelete(id: string) {
    try {
      await apiFetch(`/api/faculty/${id}`, { method: 'DELETE' });
      onToast('Faculty profile removed.');
      await load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed', 'err');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Faculty Directory
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Internal and external experts tagged by domain with availability calendars checked automatically during scheduling.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Faculty</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-3">
        <label htmlFor="tag-filter" className="text-xs font-medium text-slate-600 dark:text-slate-400">
          Filter by expertise:
        </label>
        <select
          id="tag-filter"
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value)}
          className="px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-white"
        >
          <option value="all">All domains ({faculty.length})</option>
          {allTags.map((tag) => (
            <option key={tag} value={tag}>{tag}</option>
          ))}
        </select>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                <th className="px-5 py-3 font-medium">Expert</th>
                <th className="px-4 py-3 font-medium">Type &amp; Institution</th>
                <th className="px-4 py-3 font-medium">Expertise Tags</th>
                <th className="px-4 py-3 font-medium">Blocked Dates</th>
                {canEdit && <th className="px-5 py-3 font-medium text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visible.map((f) => (
                <tr key={f.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3">
                    <div className="font-medium text-slate-900 dark:text-white">{f.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {f.designation} · {f.email}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                    <span className="capitalize font-medium">{f.type}</span> · {f.institution}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                    {f.expertise_tags.join(' · ')}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {f.blocked_dates.length === 0
                      ? 'Available'
                      : f.blocked_dates
                          .map((b) => `${formatDateShort(b.start)} – ${formatDateShort(b.end)}`)
                          .join(', ')}
                  </td>
                  {canEdit && (
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDelete(f.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                        aria-label={`Remove ${f.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Add Faculty Member</h2>
              <button type="button" onClick={() => setAddOpen(false)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAdd} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium mb-1">Full Name</label>
                  <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Type</label>
                  <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as 'internal' | 'external' })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md">
                    <option value="internal">Internal</option>
                    <option value="external">External</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Designation</label>
                  <input required value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md" />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium mb-1">Institution</label>
                  <input required value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Email</label>
                  <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Phone</label>
                  <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md" />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium mb-1">Expertise Tags (comma-separated)</label>
                  <input placeholder="Legal, KLC Act, Survey" value={form.expertise_tags} onChange={(e) => setForm({ ...form, expertise_tags: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Blocked From (optional)</label>
                  <input type="date" value={form.blocked_start} onChange={(e) => setForm({ ...form, blocked_start: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md" />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Blocked To (optional)</label>
                  <input type="date" value={form.blocked_end} onChange={(e) => setForm({ ...form, blocked_end: e.target.value })} className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAddOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer">Save Faculty</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
