import { useEffect, useState, type FormEvent } from 'react';
import { Award, CheckCircle2, Eye, ShieldAlert, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { Certificate, Role } from '../types';
import { CertificateModal } from '../components/CertificateCard';
import { formatDateShort } from '../components/StatusText';

export function CertificatesView({
  effectiveRole,
  onToast,
  onOpenVerify,
}: {
  effectiveRole: Role;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
  onOpenVerify: (certNo?: string) => void;
}) {
  const [certs, setCerts] = useState<Certificate[]>([]);
  const [activeCert, setActiveCert] = useState<Certificate | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<Certificate | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [loading, setLoading] = useState(true);

  const canRevoke = effectiveRole === 'super_admin' || effectiveRole === 'executive_director';

  async function load() {
    setLoading(true);
    try {
      const res = await apiFetch<{ certificates: Certificate[] }>('/api/certificates');
      setCerts(res.certificates);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [effectiveRole]);

  async function handleRevoke(e: FormEvent) {
    e.preventDefault();
    if (!revokeTarget || !revokeReason.trim()) return;
    try {
      await apiFetch(`/api/certificates/${revokeTarget.cert_number}/revoke`, {
        method: 'POST',
        body: { reason: revokeReason.trim() },
      });
      onToast(`Certificate ${revokeTarget.cert_number} revoked and logged.`);
      setRevokeTarget(null);
      setRevokeReason('');
      await load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Revocation failed', 'err');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Digital Certificate Repository
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            QR-verifiable Completion and Participation certificates generated automatically after final assessments.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenVerify()}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Public Verification Lookup</span>
        </button>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                <th className="px-5 py-3 font-medium">Certificate No</th>
                <th className="px-4 py-3 font-medium">Holder</th>
                <th className="px-4 py-3 font-medium">Programme</th>
                <th className="px-4 py-3 font-medium">Type &amp; Score</th>
                <th className="px-4 py-3 font-medium">Issued</th>
                <th className="px-5 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-xs text-slate-500">Loading certificates...</td>
                </tr>
              ) : certs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-xs text-slate-500">
                    No certificates have been issued yet.
                  </td>
                </tr>
              ) : (
                certs.map((c) => {
                  const isRevoked = Boolean(c.revoked);
                  return (
                    <tr key={c.cert_number} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                        {c.cert_number}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">{c.employee_name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono">{c.employee_pen}</span> · {c.district}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">{c.programme_title}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{c.schedule_dates}</div>
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <span
                          className={
                            isRevoked
                              ? 'text-rose-700 dark:text-rose-400 font-semibold'
                              : c.cert_type === 'completion'
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : 'text-slate-700 dark:text-slate-300 font-medium'
                          }
                        >
                          {isRevoked ? 'Revoked' : c.cert_type === 'completion' ? 'Completion' : 'Participation'}
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400 ml-2 tabular-nums">
                          {c.final_score_percent}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap tabular-nums">
                        {formatDateShort(c.issued_at)}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => setActiveCert(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>View QR</span>
                        </button>
                        {canRevoke && !isRevoked && (
                          <button
                            type="button"
                            onClick={() => {
                              setRevokeTarget(c);
                              setRevokeReason('');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <ShieldAlert className="w-3 h-3" />
                            <span>Revoke</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {activeCert && (
        <CertificateModal
          certificate={activeCert}
          onClose={() => setActiveCert(null)}
          onOpenVerify={(no) => {
            setActiveCert(null);
            onOpenVerify(no);
          }}
        />
      )}

      {revokeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400">
                <Award className="w-5 h-5" />
                <h3 className="text-base font-semibold">Revoke Certificate</h3>
              </div>
              <button type="button" onClick={() => setRevokeTarget(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Revoking <span className="font-mono font-semibold">{revokeTarget.cert_number}</span> immediately updates its public QR verification status to <strong>Revoked</strong>.
            </p>
            <form onSubmit={handleRevoke} className="space-y-4">
              <textarea
                rows={3}
                required
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="Reason for revocation..."
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRevokeTarget(null)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-md cursor-pointer">
                  Confirm Revocation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
