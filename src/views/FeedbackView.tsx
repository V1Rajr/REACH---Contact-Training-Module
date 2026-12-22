import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../api';
import type { Role } from '../types';
import { formatTimestamp } from '../components/StatusText';

interface FeedbackData {
  submitted_schedule_ids: string[];
  completed_schedules: Array<{
    id: string;
    title: string;
    programme_code: string;
    start_date: string;
    end_date: string;
  }>;
  aggregates: Array<{
    schedule_id: string;
    title: string;
    programme_code: string;
    responses: number;
    avg_content: number | null;
    avg_faculty: number | null;
    avg_logistics: number | null;
    avg_overall: number | null;
  }>;
  anonymous_comments: Array<{
    schedule_id: string;
    title: string;
    overall_rating: number;
    comments: string;
    submitted_at: string;
  }>;
}

export function FeedbackView({
  effectiveRole,
  onToast,
}: {
  effectiveRole: Role;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const [data, setData] = useState<FeedbackData | null>(null);
  const [scheduleId, setScheduleId] = useState('');
  const [content, setContent] = useState(5);
  const [faculty, setFaculty] = useState(5);
  const [logistics, setLogistics] = useState(4);
  const [overall, setOverall] = useState(5);
  const [comments, setComments] = useState('');

  async function load() {
    const res = await apiFetch<FeedbackData>('/api/feedback');
    setData(res);
    const available = res.completed_schedules.find((s) => !res.submitted_schedule_ids.includes(s.id));
    if (available && !scheduleId) setScheduleId(available.id);
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveRole]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!scheduleId) return;
    try {
      await apiFetch('/api/feedback', {
        method: 'POST',
        body: {
          schedule_id: scheduleId,
          content_rating: content,
          faculty_rating: faculty,
          logistics_rating: logistics,
          overall_rating: overall,
          comments,
        },
      });
      onToast('Anonymous feedback recorded. Your identity is never linked to the rating.');
      setComments('');
      await load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Submission failed', 'err');
    }
  }

  const eligibleToSubmit = (data?.completed_schedules || []).filter(
    (s) => !(data?.submitted_schedule_ids || []).includes(s.id),
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Continuous Improvement Feedback Loop
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Responses are strictly anonymized in a separate identity-free table to encourage candid evaluations of content, faculty, and logistics.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Submit Anonymous Evaluation
          </h2>
          {eligibleToSubmit.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              You have already submitted feedback for all completed programmes.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium mb-1">Programme</label>
                <select
                  value={scheduleId}
                  onChange={(e) => setScheduleId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
                >
                  {eligibleToSubmit.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.programme_code})
                    </option>
                  ))}
                </select>
              </div>
              {[
                ['Training Content Relevance', content, setContent],
                ['Faculty Effectiveness', faculty, setFaculty],
                ['Logistical Arrangements', logistics, setLogistics],
                ['Overall Value & Impact', overall, setOverall],
              ].map(([label, val, setter]) => (
                <div key={label as string} className="flex items-center justify-between gap-4">
                  <span className="text-xs text-slate-700 dark:text-slate-300">{label as string}</span>
                  <div className="inline-flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => (setter as (v: number) => void)(n)}
                        className={`w-7 h-7 text-xs font-mono rounded border cursor-pointer ${
                          val === n
                            ? 'bg-blue-700 text-white border-blue-700'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div>
                <label className="block text-xs font-medium mb-1">Qualitative Comments (optional)</label>
                <textarea
                  rows={3}
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  placeholder="Share suggestions for curriculum or delivery..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
              >
                Submit Anonymously
              </button>
            </form>
          )}
        </section>

        <section className="lg:col-span-7 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-white">
              Aggregated Quality Scores
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                    <th className="px-5 py-2.5 font-medium">Programme</th>
                    <th className="px-3 py-2.5 font-medium text-right">Resp.</th>
                    <th className="px-3 py-2.5 font-medium text-right">Content</th>
                    <th className="px-3 py-2.5 font-medium text-right">Faculty</th>
                    <th className="px-3 py-2.5 font-medium text-right">Logistics</th>
                    <th className="px-5 py-2.5 font-medium text-right">Overall</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(data?.aggregates || []).map((a) => (
                    <tr key={a.schedule_id}>
                      <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">{a.title}</td>
                      <td className="px-3 py-3 text-xs font-mono text-right tabular-nums">{a.responses}</td>
                      <td className="px-3 py-3 text-xs font-mono text-right tabular-nums">{a.avg_content ?? '—'}</td>
                      <td className="px-3 py-3 text-xs font-mono text-right tabular-nums">{a.avg_faculty ?? '—'}</td>
                      <td className="px-3 py-3 text-xs font-mono text-right tabular-nums">{a.avg_logistics ?? '—'}</td>
                      <td className="px-5 py-3 text-xs font-mono font-semibold text-right text-blue-700 dark:text-blue-400 tabular-nums">
                        {a.avg_overall ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {(data?.anonymous_comments?.length || 0) > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-white">
                Anonymous Participant Comments
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {data?.anonymous_comments.map((cm, idx) => (
                  <div key={idx} className="px-5 py-3.5 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-900 dark:text-white">{cm.title}</span>
                      <span className="font-mono text-slate-500 tabular-nums">{cm.overall_rating}/5 · {formatTimestamp(cm.submitted_at)}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{cm.comments}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
