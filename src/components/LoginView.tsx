import { useEffect, useState, type FormEvent } from 'react';
import { Moon, ShieldCheck, Sun, CheckCircle2, Languages } from 'lucide-react';
import { apiFetch, setAuthToken } from '../api';
import { roleLabel, t } from '../i18n';
import type { Language, Role, Theme, User } from '../types';

interface AuthStatus {
  setup_required: boolean;
  env_passcode_active: boolean;
  super_admin_pen: string;
  super_admin_name: string;
  sample_accounts: Array<{
    pen: string;
    name: string;
    designation: string;
    role: Role;
    district: string;
  }>;
}

interface LoginViewProps {
  lang: Language;
  theme: Theme;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onAuthenticated: (user: User) => void;
  onOpenVerify: () => void;
}

export function LoginView({
  lang,
  theme,
  onToggleLang,
  onToggleTheme,
  onAuthenticated,
  onOpenVerify,
}: LoginViewProps) {
  const copy = t(lang);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [pen, setPen] = useState('943837');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<AuthStatus>('/api/auth/status', { skipAuth: true })
      .then((res) => {
        setAuthStatus(res);
        setPen(res.super_admin_pen);
      })
      .catch(() => {
        setError('Unable to reach the Python backend. Please wait a moment and retry.');
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSetup(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/setup-admin', {
        method: 'POST',
        body: { password },
        skipAuth: true,
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!pen.trim() || !password) {
      setError('Please enter both your Login ID (PEN) and password.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: { pen: pen.trim(), password },
        skipAuth: true,
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  }

  const isFirstRun = Boolean(authStatus?.setup_required);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-4 flex items-center justify-between gap-6">
        <div className="font-display font-bold text-lg tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          REACH
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5" />
            <span>{lang === 'en' ? 'മലയാളം' : 'English'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="Toggle color theme"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{theme === 'dark' ? copy.common.lightMode : copy.common.darkMode}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 grid lg:grid-cols-12 gap-12 items-center">
        <section className="lg:col-span-7 space-y-6">
          <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
            {copy.login.dept}
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
            {copy.login.title}
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
            Automated contact training lifecycle for ILDM: faculty-checked scheduling, HRMS-backed applications, fault-tolerant entrance tests, deterministic 4-stage merit-and-equity selection, digital signatures, live attendance, and QR-verifiable certificates.
          </p>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid sm:grid-cols-3 gap-6">
            <div>
              <div className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">31</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">21 Centralised · 10 Decentralised</div>
            </div>
            <div>
              <div className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">4-Stage</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Merit, Cooling-Off &amp; District Quota</div>
            </div>
            <div>
              <div className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">Python 3.11</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">SQLite · Audited RBAC Engine</div>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenVerify}
              className="inline-flex items-center gap-2 text-sm font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{copy.login.verifyLink}</span>
            </button>
          </div>
        </section>

        <section className="lg:col-span-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-7">
            <div className="flex items-center gap-2.5 mb-1">
              <ShieldCheck className="w-5 h-5 text-blue-700 dark:text-blue-400" />
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {isFirstRun ? copy.login.setupHeading : copy.login.signInBtn}
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-6 leading-relaxed">
              {isFirstRun ? copy.login.setupCopy : copy.login.quickNote}
            </p>

            {loading ? (
              <div className="py-10 text-sm text-slate-500 dark:text-slate-400 text-center">
                {copy.common.loading}
              </div>
            ) : isFirstRun ? (
              <form onSubmit={handleSetup} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {copy.login.penLabel}
                  </label>
                  <div className="px-3 py-2.5 text-sm font-mono bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-white">
                    943837 · Vishnu Raj R (Super Admin)
                  </div>
                </div>
                <div>
                  <label htmlFor="setup-pw" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {copy.login.passwordLabel}
                  </label>
                  <input
                    id="setup-pw"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="setup-pw-confirm" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {copy.login.confirmPasswordLabel}
                  </label>
                  <input
                    id="setup-pw-confirm"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    required
                  />
                </div>
                {error && (
                  <p className="text-xs text-rose-700 dark:text-rose-400">{error}</p>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? copy.common.loading : copy.login.claimBtn}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label htmlFor="login-pen" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {copy.login.penLabel}
                  </label>
                  <input
                    id="login-pen"
                    type="text"
                    value={pen}
                    onChange={(e) => setPen(e.target.value)}
                    placeholder="e.g. 943837"
                    className="w-full px-3 py-2.5 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="login-pw" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {copy.login.passwordLabel}
                  </label>
                  <input
                    id="login-pw"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full px-3 py-2.5 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    required
                  />
                </div>
                {error && (
                  <p className="text-xs text-rose-700 dark:text-rose-400">{error}</p>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? copy.common.loading : copy.login.signInBtn}
                </button>
              </form>
            )}

            <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                Seeded Super Admin &amp; Roles
              </div>
              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex items-center justify-between gap-3">
                  <span>Vishnu Raj R · {roleLabel('super_admin', lang)}</span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-white">943837</span>
                </div>
                <div className="flex items-center justify-between gap-3 text-slate-500 dark:text-slate-400">
                  <span>Dr. Meera Nair IAS · Executive Director</span>
                  <span className="font-mono tabular-nums">100101</span>
                </div>
                <div className="flex items-center justify-between gap-3 text-slate-500 dark:text-slate-400">
                  <span>Suresh Kumar K · Director (Academics)</span>
                  <span className="font-mono tabular-nums">100102</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
