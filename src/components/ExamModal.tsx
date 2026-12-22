import { useEffect, useRef, useState } from 'react';
import { Clock, Save, WifiOff, X } from 'lucide-react';
import { apiFetch } from '../api';

interface Question {
  id: string;
  prompt: string;
  options: string[];
  marks: number;
}

interface ExamPayload {
  schedule: {
    id: string;
    title: string;
    programme_code: string;
    duration_minutes: number;
    total_marks: number;
    pass_percent: number;
  };
  exam_type: 'entrance' | 'final';
  questions: Question[];
  attempt: {
    id: string;
    answers: Record<string, number>;
    started_at: string;
    last_saved_at: string;
    remaining_seconds: number;
    submitted: boolean;
    score_percent: number | null;
    raw_score: number | null;
    total_marks: number | null;
  };
}

export function ExamModal({
  scheduleId,
  examType,
  onClose,
  onSubmitted,
}: {
  scheduleId: string;
  examType: 'entrance' | 'final';
  onClose: () => void;
  onSubmitted: (msg: string) => void;
}) {
  const [data, setData] = useState<ExamPayload | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [remaining, setRemaining] = useState(0);
  const [savingLabel, setSavingLabel] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const [result, setResult] = useState<{ score_percent: number; correct: number; total_questions: number } | null>(null);
  const latestRef = useRef({ answers: {} as Record<string, number>, remaining: 0 });

  useEffect(() => {
    latestRef.current = { answers, remaining };
  }, [answers, remaining]);

  useEffect(() => {
    let mounted = true;
    apiFetch<ExamPayload>(`/api/exams/${scheduleId}/${examType}`)
      .then((res) => {
        if (!mounted) return;
        setData(res);
        setAnswers(res.attempt.answers || {});
        setRemaining(res.attempt.remaining_seconds);
        if (res.attempt.submitted && res.attempt.score_percent !== null) {
          setResult({
            score_percent: res.attempt.score_percent,
            correct: Math.round((res.attempt.score_percent / 100) * res.questions.length),
            total_questions: res.questions.length,
          });
        }
      })
      .catch((err) => {
        if (mounted) setError(err instanceof Error ? err.message : 'Unable to start exam.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [scheduleId, examType]);

  // Countdown timer
  useEffect(() => {
    if (!data || data.attempt.submitted || result || simulatedOffline) return;
    const timer = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void handleSubmit(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, result, simulatedOffline]);

  // Fault-tolerant periodic server-side autosave (every 10 seconds in demo)
  useEffect(() => {
    if (!data || data.attempt.submitted || result || simulatedOffline) return;
    const saver = window.setInterval(() => {
      void saveDraft(latestRef.current.answers, latestRef.current.remaining);
    }, 10000);
    return () => window.clearInterval(saver);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, result, simulatedOffline]);

  async function saveDraft(ans: Record<string, number>, rem: number) {
    if (simulatedOffline) return;
    try {
      setSavingLabel('Saving...');
      await apiFetch(`/api/exams/${scheduleId}/${examType}/draft`, {
        method: 'PUT',
        body: { answers: ans, remaining_seconds: rem },
      });
      setSavingLabel(`Saved ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`);
    } catch {
      setSavingLabel('Save queued');
    }
  }

  function handleSelect(qid: string, idx: number) {
    if (result || data?.attempt.submitted) return;
    const next = { ...answers, [qid]: idx };
    setAnswers(next);
    if (!simulatedOffline) {
      void saveDraft(next, remaining);
    }
  }

  async function handleSubmit(auto = false) {
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch<{
        score_percent: number;
        correct: number;
        total_questions: number;
      }>(`/api/exams/${scheduleId}/${examType}/submit`, {
        method: 'POST',
        body: { answers: latestRef.current.answers, auto_submitted: auto },
      });
      setResult(res);
      onSubmitted(`${examType === 'entrance' ? 'Entrance' : 'Final'} assessment submitted: ${res.score_percent}%`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  }

  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
              {examType === 'entrance' ? 'Mandatory Entrance Examination' : 'Post-Training Final Assessment'}
            </h2>
            {data && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {data.schedule.title} · {data.questions.length} MCQs · No negative marking · Single attempt
              </p>
            )}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {data && !result && (
              <div className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                <Clock className="w-4 h-4" />
                <span>{mm}:{ss}</span>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              aria-label="Close exam"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading && <div className="py-12 text-center text-sm text-slate-500">Loading exam session...</div>}
          {error && (
            <div className="p-4 border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 rounded-md text-sm text-rose-800 dark:text-rose-200">
              {error}
            </div>
          )}

          {result && data && (
            <div className="py-8 text-center space-y-3">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Single-Attempt Record Locked
              </div>
              <div className="font-mono text-5xl font-bold text-slate-900 dark:text-white tabular-nums">
                {result.score_percent}%
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {result.correct} of {result.total_questions} correct ·{' '}
                {examType === 'final'
                  ? result.score_percent >= data.schedule.pass_percent
                    ? `Passed (>= ${data.schedule.pass_percent}%) — Eligible for Certificate of Completion`
                    : `Below ${data.schedule.pass_percent}% — Eligible for Certificate of Participation`
                  : 'Recorded in the 4-stage automated selection probability list.'}
              </p>
              <div className="pt-4">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {!loading && data && !result && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800 text-xs">
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                  <Save className="w-3.5 h-3.5" />
                  <span className="font-mono">{savingLabel || 'Autosave active'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (simulatedOffline) {
                      setSimulatedOffline(false);
                      void saveDraft(answers, remaining);
                    } else {
                      setSimulatedOffline(true);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>{simulatedOffline ? 'Reconnect & Resume' : 'Test Disconnect / Pause'}</span>
                </button>
              </div>

              {simulatedOffline && (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-md text-xs text-amber-900 dark:text-amber-200">
                  Network disconnect simulated. Timer paused and last saved state preserved on the Python server. Click <strong>Reconnect &amp; Resume</strong> to restore.
                </div>
              )}

              <div className="space-y-6">
                {data.questions.map((q, qIdx) => (
                  <div key={q.id} className="space-y-2.5">
                    <div className="text-sm font-medium text-slate-900 dark:text-white leading-relaxed">
                      <span className="font-mono text-slate-400 mr-2">{qIdx + 1}.</span>
                      {q.prompt}
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2 pl-5">
                      {q.options.map((opt, optIdx) => {
                        const selected = answers[q.id] === optIdx;
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() => handleSelect(q.id, optIdx)}
                            className={`text-left px-3.5 py-2.5 text-xs rounded-md border transition-colors cursor-pointer ${
                              selected
                                ? 'border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200 font-semibold'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                            }`}
                          >
                            <span className="font-mono mr-2 opacity-60">{String.fromCharCode(65 + optIdx)}.</span>
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {!loading && data && !result && (
          <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Answered {Object.keys(answers).length} / {data.questions.length}
            </span>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit(false)}
              className="px-5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Assessment'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
