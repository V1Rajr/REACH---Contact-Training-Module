import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Printer, Search, ShieldAlert, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { apiFetch } from '../api';
import type { Certificate } from '../types';
import { formatDateShort, formatTimestamp } from './StatusText';

export function CertificateModal({
  certificate,
  onClose,
  onOpenVerify,
}: {
  certificate: Certificate;
  onClose: () => void;
  onOpenVerify: (certNo: string) => void;
}) {
  const isCompletion = certificate.cert_type === 'completion';
  const verifyUrl = `${window.location.origin}/#verify/${certificate.cert_number}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg max-w-3xl w-full overflow-hidden">
        <div className="no-print px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            {isCompletion ? 'Certificate of Completion' : 'Certificate of Participation'} ·{' '}
            <span className="font-mono">{certificate.cert_number}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenVerify(certificate.cert_number)}
              className="px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Test QR Verify
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable DPR Fig 5.18 / 5.19 Certificate */}
        <div className="certificate-print-area p-6 sm:p-10 bg-white text-slate-900">
          <div
            className={`relative border-2 p-8 sm:p-12 text-center ${
              isCompletion
                ? 'border-amber-600/80 bg-gradient-to-b from-amber-50/50 via-white to-amber-50/40'
                : 'border-sky-700/60 bg-gradient-to-b from-sky-50/40 via-white to-slate-50/60'
            }`}
          >
            <div className="text-xs font-semibold tracking-wider uppercase text-sky-800">
              Institute of Land and Disaster Management (ILDM)
            </div>
            <div className="text-[11px] font-medium text-slate-600 mt-0.5">
              Government of Kerala · Department of Land Revenue
            </div>

            <div className="my-6">
              <div
                className={`font-display text-3xl sm:text-4xl font-bold tracking-tight ${
                  isCompletion ? 'text-amber-800' : 'text-slate-800'
                }`}
              >
                {isCompletion ? 'CERTIFICATE OF COMPLETION' : 'CERTIFICATE OF PARTICIPATION'}
              </div>
              <div className="text-xs tracking-widest uppercase text-slate-500 mt-2">
                This is to certify that
              </div>
            </div>

            <div className="max-w-xl mx-auto border-b border-amber-600/50 pb-2">
              <div className="font-display text-2xl font-bold text-slate-900">
                {certificate.employee_name}
              </div>
              <div className="text-sm text-slate-700 mt-0.5">
                {certificate.designation} · PEN{' '}
                <span className="font-mono">{certificate.employee_pen}</span> · {certificate.district}
              </div>
            </div>

            <p className="mt-5 text-sm text-slate-700 max-w-lg mx-auto leading-relaxed">
              has {isCompletion ? 'successfully completed' : 'participated in'} the{' '}
              <strong className="text-slate-900">{certificate.programme_title}</strong> ({certificate.programme_code}) contact training programme conducted by ILDM during{' '}
              <span className="font-medium">{certificate.schedule_dates}</span>.
            </p>

            <div className="mt-3 text-xs text-slate-600 tabular-nums">
              Final Assessment Score: <strong>{certificate.final_score_percent}%</strong>
              {certificate.revoked ? (
                <span className="ml-3 text-rose-700 font-bold uppercase">· REVOKED</span>
              ) : null}
            </div>

            <div className="mt-8 pt-6 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-6">
              <div className="text-left text-xs text-slate-600 space-y-1">
                <div>Issued on: {formatDateShort(certificate.issued_at)}</div>
                <div className="font-mono text-[11px] text-slate-500">
                  Certificate No: <span className="text-slate-900 font-semibold">{certificate.cert_number}</span>
                </div>
              </div>

              <div className="flex flex-col items-center">
                <div className="p-2 bg-white border border-slate-200 rounded">
                  <QRCodeSVG value={verifyUrl} size={84} level="M" />
                </div>
                <span className="text-[10px] text-slate-500 mt-1">Scan to verify authenticity</span>
              </div>

              <div className="text-right text-xs text-slate-600 space-y-1">
                <div className="font-semibold text-slate-900">Executive Director</div>
                <div>ILDM, Thiruvananthapuram</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function VerifyCertificateModal({
  initialCertNo,
  onClose,
}: {
  initialCertNo?: string;
  onClose: () => void;
}) {
  const [certNo, setCertNo] = useState(initialCertNo || '');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    valid: boolean;
    status: 'valid' | 'revoked' | 'not_found';
    cert_number?: string;
    certificate?: Certificate;
  } | null>(null);

  async function runLookup(target: string) {
    const clean = target.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    try {
      const res = await apiFetch<{
        valid: boolean;
        status: 'valid' | 'revoked' | 'not_found';
        cert_number?: string;
        certificate?: Certificate;
      }>(`/api/certificates/verify/${encodeURIComponent(clean)}`, { skipAuth: true });
      setResult(res);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialCertNo) {
      runLookup(initialCertNo);
    }
  }, [initialCertNo]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-lg w-full p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Public Certificate Verification
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Verify an ILDM REACH digital certificate directly against the Python registry.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runLookup(certNo);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={certNo}
            onChange={(e) => setCertNo(e.target.value)}
            placeholder="e.g. ILDM-2026-RR8K-2P1"
            className="flex-1 px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <Search className="w-3.5 h-3.5" />
            <span>{loading ? 'Checking...' : 'Verify'}</span>
          </button>
        </form>

        {result && result.status === 'not_found' && (
          <div className="p-4 border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 rounded-md text-sm text-rose-800 dark:text-rose-200 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Certificate Not Found</div>
              <div className="text-xs mt-1">
                No official record matches <span className="font-mono">{result.cert_number}</span>.
              </div>
            </div>
          </div>
        )}

        {result && result.certificate && (
          <div
            className={`p-4 border rounded-md space-y-3 ${
              result.valid
                ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30'
                : 'border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              {result.valid ? (
                <>
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                  <span className="text-emerald-800 dark:text-emerald-300">Authentic &amp; Valid Certificate</span>
                </>
              ) : (
                <>
                  <Award className="w-5 h-5 text-rose-700 dark:text-rose-400" />
                  <span className="text-rose-800 dark:text-rose-300">Revoked Certificate</span>
                </>
              )}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Certificate No</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white">{result.certificate.cert_number}</dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Type</dt>
                <dd className="font-semibold text-slate-900 dark:text-white capitalize">{result.certificate.cert_type}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500 dark:text-slate-400">Holder</dt>
                <dd className="font-semibold text-slate-900 dark:text-white">
                  {result.certificate.employee_name} · {result.certificate.designation} · PEN{' '}
                  <span className="font-mono">{result.certificate.employee_pen}</span>
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500 dark:text-slate-400">Programme</dt>
                <dd className="font-medium text-slate-900 dark:text-white">
                  {result.certificate.programme_title} ({result.certificate.programme_code})
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Dates</dt>
                <dd className="text-slate-900 dark:text-white">{result.certificate.schedule_dates}</dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Issued</dt>
                <dd className="text-slate-900 dark:text-white">{formatTimestamp(result.certificate.issued_at)}</dd>
              </div>
              {result.certificate.revoked_reason && (
                <div className="col-span-2 pt-2 border-t border-rose-200 dark:border-rose-900">
                  <dt className="text-rose-700 dark:text-rose-400 font-medium">Revocation Reason</dt>
                  <dd className="text-rose-800 dark:text-rose-200">{result.certificate.revoked_reason}</dd>
                </div>
              )}
            </dl>
          </div>
        )}
      </div>
    </div>
  );
}
