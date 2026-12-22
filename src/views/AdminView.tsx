import { useEffect, useState, type FormEvent } from 'react';
import { Plus, RotateCcw, Save, Settings, ShieldCheck, Users } from 'lucide-react';
import { apiFetch } from '../api';
import { roleLabel } from '../i18n';
import type { Language, Role, SystemConfig, User } from '../types';

const DISTRICTS = [
  'Land Revenue Commissionerate',
  'Thiruvananthapuram',
  'Kollam',
  'Pathanamthitta',
  'Alappuzha',
  'Kottayam',
  'Idukki',
  'Ernakulam',
  'Thrissur',
  'Palakkad',
  'Malappuram',
  'Kozhikode',
  'Wayanad',
  'Kannur',
  'Kasaragod',
];

const ALL_ROLES: Role[] = [
  'super_admin',
  'executive_director',
  'director_academics',
  'office_head',
  'employee',
];

export function AdminView({
  lang,
  effectiveRole,
  onToast,
}: {
  lang: Language;
  effectiveRole: Role;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}) {
  const isSuperAdmin = effectiveRole === 'super_admin';
  const [tab, setTab] = useState<'config' | 'users' | 'reset'>(isSuperAdmin ? 'users' : 'config');
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [newUser, setNewUser] = useState({
    pen: '',
    name: '',
    designation: 'Revenue Clerk',
    role: 'employee' as Role,
    district: 'Thiruvananthapuram',
    office: 'District Collectorate, Thiruvananthapuram',
    service_years: '4',
    email: '',
    password: '',
  });
  const [passwordTarget, setPasswordTarget] = useState<User | null>(null);
  const [resetPwValue, setResetPwValue] = useState('');
  const [confirmDemoReset, setConfirmDemoReset] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);

  async function loadAll() {
    setLoading(true);
    try {
      const cfgRes = await apiFetch<{ config: SystemConfig }>('/api/config');
      setConfig(cfgRes.config);
      if (isSuperAdmin || effectiveRole === 'director_academics') {
        const usersRes = await apiFetch<{ users: User[] }>('/api/users');
        setUsers(usersRes.users);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load administration data.', 'err');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveRole]);

  async function handleSaveConfig(e: FormEvent) {
    e.preventDefault();
    if (!config) return;
    setSavingConfig(true);
    try {
      const res = await apiFetch<{ config: SystemConfig }>('/api/config', {
        method: 'PUT',
        body: config,
      });
      setConfig(res.config);
      onToast('Table 5.3 system parameters saved and audited.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save configuration.', 'err');
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        body: {
          ...newUser,
          service_years: Number(newUser.service_years) || 0,
        },
      });
      setAddOpen(false);
      setNewUser({
        pen: '',
        name: '',
        designation: 'Revenue Clerk',
        role: 'employee',
        district: 'Thiruvananthapuram',
        office: 'District Collectorate, Thiruvananthapuram',
        service_years: '4',
        email: '',
        password: '',
      });
      onToast('HRMS user created and audited.');
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to add user.', 'err');
    }
  }

  async function handleUpdateUser(target: User, patch: { role?: Role; active?: boolean; password?: string }) {
    try {
      await apiFetch(`/api/users/${target.pen}`, {
        method: 'PATCH',
        body: patch,
      });
      onToast(`Updated account ${target.pen}.`);
      setPasswordTarget(null);
      setResetPwValue('');
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'err');
    }
  }

  async function handleResetDemo() {
    setResettingDemo(true);
    try {
      await apiFetch('/api/admin/reset-demo', { method: 'POST' });
      setConfirmDemoReset(false);
      onToast('Demo database reset to clean DPR baseline (Super Admin password preserved).');
      void loadAll();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Demo reset failed.', 'err');
    } finally {
      setResettingDemo(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Platform Administration
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Configure Table 5.3 selection rules, manage HRMS users and role assignments, or reset the sample dataset.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-6 border-b border-slate-200 dark:border-slate-800 text-sm">
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`inline-flex items-center gap-2 pb-3 border-b-2 transition-colors cursor-pointer ${
            tab === 'users'
              ? 'border-blue-700 text-blue-700 dark:text-blue-400 dark:border-blue-400 font-semibold'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Users &amp; Roles</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('config')}
          className={`inline-flex items-center gap-2 pb-3 border-b-2 transition-colors cursor-pointer ${
            tab === 'config'
              ? 'border-blue-700 text-blue-700 dark:text-blue-400 dark:border-blue-400 font-semibold'
              : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Settings className="w-4 h-4" />
          <span>Table 5.3 Parameters</span>
        </button>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setTab('reset')}
            className={`inline-flex items-center gap-2 pb-3 border-b-2 transition-colors cursor-pointer ${
              tab === 'reset'
                ? 'border-blue-700 text-blue-700 dark:text-blue-400 dark:border-blue-400 font-semibold'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <RotateCcw className="w-4 h-4" />
            <span>Demo Baseline Reset</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="py-10 text-sm text-slate-500">Loading administration panel...</div>
      ) : tab === 'config' && config ? (
        <form
          onSubmit={handleSaveConfig}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 max-w-2xl space-y-5"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <span>Configurable Selection &amp; Assessment Parameters (DPR Table 5.3)</span>
          </div>

          <div className="grid sm:grid-cols-2 gap-5">
            <div>
              <label htmlFor="cfg-cool" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Cooling-Off Period (Months)
              </label>
              <input
                id="cfg-cool"
                type="number"
                min={0}
                max={24}
                value={config.cooling_off_months}
                onChange={(e) => setConfig({ ...config, cooling_off_months: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white"
              />
              <p className="text-[11px] text-slate-500 mt-1">Default: 3 months. Moves recent attendees to supplementary list.</p>
            </div>
            <div>
              <label htmlFor="cfg-quota" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                District / Commissionerate Quota
              </label>
              <input
                id="cfg-quota"
                type="number"
                min={1}
                max={50}
                value={config.district_quota}
                onChange={(e) => setConfig({ ...config, district_quota: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white"
              />
              <p className="text-[11px] text-slate-500 mt-1">Default: 3 persons per district in Stage 3 main pass.</p>
            </div>
            <div>
              <label htmlFor="cfg-dur" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Entrance Test Duration (Minutes)
              </label>
              <input
                id="cfg-dur"
                type="number"
                min={5}
                max={180}
                value={config.entrance_duration_minutes}
                onChange={(e) => setConfig({ ...config, entrance_duration_minutes: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white"
              />
              <p className="text-[11px] text-slate-500 mt-1">Default: 45 minutes. Applied to newly scheduled programmes.</p>
            </div>
            <div>
              <label htmlFor="cfg-pass" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Final Assessment Pass Mark (%)
              </label>
              <input
                id="cfg-pass"
                type="number"
                min={1}
                max={100}
                value={config.final_pass_percent}
                onChange={(e) => setConfig({ ...config, final_pass_percent: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white"
              />
              <p className="text-[11px] text-slate-500 mt-1">Default: 40%. ≥ threshold earns Completion; below earns Participation.</p>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={savingConfig}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingConfig ? 'Saving...' : 'Save Parameters'}</span>
            </button>
          </div>
        </form>
      ) : tab === 'users' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {users.length} HRMS accounts · Super Admin <span className="font-mono">943837</span> (Vishnu Raj R) is permanently protected.
            </div>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setAddOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add User</span>
              </button>
            )}
          </div>

          {addOpen && isSuperAdmin && (
            <form
              onSubmit={handleCreateUser}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 grid sm:grid-cols-2 lg:grid-cols-3 gap-4"
            >
              <input
                type="text"
                required
                placeholder="PEN (e.g. 300250)"
                value={newUser.pen}
                onChange={(e) => setNewUser({ ...newUser, pen: e.target.value })}
                className="px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
              />
              <input
                type="text"
                required
                placeholder="Full Name"
                value={newUser.name}
                onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
              />
              <input
                type="text"
                required
                placeholder="Designation"
                value={newUser.designation}
                onChange={(e) => setNewUser({ ...newUser, designation: e.target.value })}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
              />
              <select
                value={newUser.role}
                onChange={(e) => setNewUser({ ...newUser, role: e.target.value as Role })}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {roleLabel(r, lang)}
                  </option>
                ))}
              </select>
              <select
                value={newUser.district}
                onChange={(e) => setNewUser({ ...newUser, district: e.target.value })}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
              >
                {DISTRICTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Office Name"
                value={newUser.office}
                onChange={(e) => setNewUser({ ...newUser, office: e.target.value })}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
              />
              <input
                type="number"
                step="0.5"
                min="0"
                max="45"
                placeholder="Service Years"
                value={newUser.service_years}
                onChange={(e) => setNewUser({ ...newUser, service_years: e.target.value })}
                className="px-3 py-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
              />
              <input
                type="email"
                placeholder="Official Email (optional)"
                value={newUser.email}
                onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
              />
              <input
                type="password"
                placeholder="Initial Password (min 6, optional)"
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                className="px-3 py-2 text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md"
              />
              <div className="sm:col-span-2 lg:col-span-3 flex items-center gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
                >
                  Create Account
                </button>
              </div>
            </form>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">PEN</th>
                    <th className="px-4 py-3 font-medium">Official</th>
                    <th className="px-4 py-3 font-medium">District</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium text-right">Service</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    {isSuperAdmin && <th className="px-4 py-3 font-medium text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {users.map((u) => {
                    const isProtected = u.pen === '943837';
                    return (
                      <tr key={u.pen} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-900 dark:text-white font-semibold">
                          {u.pen}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900 dark:text-white">{u.name}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{u.designation}</div>
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{u.district}</td>
                        <td className="px-4 py-3">
                          {isSuperAdmin && !isProtected ? (
                            <select
                              value={u.role}
                              onChange={(e) => void handleUpdateUser(u, { role: e.target.value as Role })}
                              aria-label={`Role for ${u.name}`}
                              className="px-2 py-1 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded"
                            >
                              {ALL_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {roleLabel(r, lang)}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="font-medium text-slate-700 dark:text-slate-200">
                              {roleLabel(u.role, lang)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {u.service_years}y
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`font-medium ${
                              u.active ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {u.active ? 'Active' : 'Inactive'}
                          </span>
                          <span className="text-slate-400 ml-1">
                            · {u.has_password ? 'PW set' : 'No PW'}
                          </span>
                        </td>
                        {isSuperAdmin && (
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                            <button
                              type="button"
                              onClick={() => {
                                setPasswordTarget(u);
                                setResetPwValue('');
                              }}
                              className="text-blue-700 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                            >
                              Set Password
                            </button>
                            {!isProtected && (
                              <button
                                type="button"
                                onClick={() => void handleUpdateUser(u, { active: !u.active })}
                                className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer"
                              >
                                {u.active ? 'Deactivate' : 'Activate'}
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 max-w-xl space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Reset Demo Baseline</h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Restores the 31 DPR training programmes, 32 HRMS records, 12 faculty profiles, and 6 lifecycle schedules (SCH-001 to SCH-006) in SQLite. Your Super Admin account password for <span className="font-mono font-semibold">943837</span> and current login session remain intact.
          </p>
          {!confirmDemoReset ? (
            <button
              type="button"
              onClick={() => setConfirmDemoReset(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-md cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Demo Data</span>
            </button>
          ) : (
            <div className="p-4 border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 rounded-md space-y-3">
              <div className="text-xs font-medium text-rose-900 dark:text-rose-200">
                Confirm resetting all schedules, applications, certificates, feedback, and audit entries?
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={resettingDemo}
                  onClick={() => void handleResetDemo()}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-md cursor-pointer disabled:opacity-60"
                >
                  {resettingDemo ? 'Resetting...' : 'Yes, Reset Database'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDemoReset(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Set Password Modal */}
      {passwordTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleUpdateUser(passwordTarget, { password: resetPwValue });
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Set Password · {passwordTarget.name} ({passwordTarget.pen})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Password is hashed on the Python server using scrypt before storage.
            </p>
            <input
              type="password"
              required
              minLength={6}
              value={resetPwValue}
              onChange={(e) => setResetPwValue(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasswordTarget(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
              >
                Update Password
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
