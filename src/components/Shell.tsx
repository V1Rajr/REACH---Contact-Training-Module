import { useState, type ReactNode } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  ClipboardCheck,
  FileText,
  History,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { roleLabel, t } from '../i18n';
import type { Language, NotificationItem, Role, Theme, User, ViewKey } from '../types';
import { formatTimestamp } from './StatusText';

interface ShellProps {
  user: User;
  effectiveRole: Role;
  previewRole: Role | null;
  onChangePreviewRole: (role: Role | null) => void;
  activeView: ViewKey;
  breadcrumbExtra?: string;
  onNavigate: (view: ViewKey) => void;
  lang: Language;
  theme: Theme;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onLogout: () => void;
  onOpenVerify: () => void;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => void;
  children: ReactNode;
}

const ALL_ROLES: Role[] = [
  'super_admin',
  'executive_director',
  'director_academics',
  'office_head',
  'employee',
];

export function Shell({
  user,
  effectiveRole,
  previewRole,
  onChangePreviewRole,
  activeView,
  breadcrumbExtra,
  onNavigate,
  lang,
  theme,
  onToggleLang,
  onToggleTheme,
  onLogout,
  onOpenVerify,
  notifications,
  onMarkNotificationRead,
  children,
}: ShellProps) {
  const copy = t(lang);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const allNavItems: Array<{ key: ViewKey; label: string; icon: typeof LayoutDashboard; roles: Role[] }> = [
    { key: 'dashboard', label: copy.nav.dashboard, icon: LayoutDashboard, roles: ALL_ROLES },
    { key: 'schedules', label: copy.nav.schedules, icon: ClipboardCheck, roles: ALL_ROLES },
    { key: 'calendar', label: copy.nav.calendar, icon: Calendar, roles: ALL_ROLES },
    { key: 'applications', label: copy.nav.applications, icon: FileText, roles: ALL_ROLES },
    { key: 'programmes', label: copy.nav.programmes, icon: BookOpen, roles: ALL_ROLES },
    {
      key: 'faculty',
      label: copy.nav.faculty,
      icon: Users,
      roles: ['super_admin', 'executive_director', 'director_academics'],
    },
    { key: 'certificates', label: copy.nav.certificates, icon: Award, roles: ALL_ROLES },
    { key: 'feedback', label: copy.nav.feedback, icon: MessageSquare, roles: ALL_ROLES },
    {
      key: 'analytics',
      label: copy.nav.analytics,
      icon: BarChart3,
      roles: ['super_admin', 'executive_director', 'director_academics', 'office_head'],
    },
    {
      key: 'audit',
      label: copy.nav.audit,
      icon: History,
      roles: ['super_admin', 'executive_director', 'director_academics'],
    },
    {
      key: 'admin',
      label: copy.nav.admin,
      icon: Settings,
      roles: ['super_admin', 'director_academics'],
    },
  ];
  const navItems = allNavItems.filter((item) => item.roles.includes(effectiveRole));

  const currentNavLabel = navItems.find((n) => n.key === activeView)?.label || copy.nav.dashboard;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div>
          <div className="font-display font-bold text-lg tracking-tight text-slate-900 dark:text-white leading-none">
            {copy.brand}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {copy.moduleSubtitle}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                onNavigate(item.key);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 font-semibold'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 font-medium'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        {user.role === 'super_admin' && (
          <div>
            <label htmlFor="persona-select" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              {copy.common.previewAs}
            </label>
            <select
              id="persona-select"
              value={previewRole || 'super_admin'}
              onChange={(e) => {
                const v = e.target.value as Role;
                onChangePreviewRole(v === 'super_admin' ? null : v);
              }}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
            >
              {ALL_ROLES.map((r) => (
                <option key={r} value={r}>
                  {roleLabel(r, lang)}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleLang}
            className="flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Languages className="w-3.5 h-3.5 shrink-0" />
            <span>{lang === 'en' ? 'ML' : 'EN'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex items-center justify-center gap-1.5 px-2 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5 shrink-0" /> : <Moon className="w-3.5 h-3.5 shrink-0" />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        </div>

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{user.name}</div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
              {user.pen} · {roleLabel(user.role, lang)}
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title={copy.common.signOut}
            className="p-1.5 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 max-w-[82vw] h-full">{sidebarContent}</div>
          <div className="flex-1 bg-slate-950/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, concise action controls on right */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-semibold text-slate-900 dark:text-white truncate">{currentNavLabel}</span>
              {breadcrumbExtra && (
                <>
                  <span className="text-slate-400" aria-hidden="true">/</span>
                  <span className="text-slate-500 dark:text-slate-400 truncate">{breadcrumbExtra}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenVerify}
              className="hidden sm:inline-flex items-center px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copy.common.verifyCertificate}
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                aria-label={copy.common.notifications}
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="font-mono text-[11px] font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-lg overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">{copy.common.notifications}</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      {copy.common.close}
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                        {copy.common.noNotifications}
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            onMarkNotificationRead(n.id);
                            setNotifOpen(false);
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer ${
                            n.read ? 'opacity-70' : ''
                          }`}
                        >
                          <div className="text-xs font-semibold text-slate-900 dark:text-white">{n.title}</div>
                          <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">{n.message}</div>
                          <div className="text-[11px] font-mono text-slate-400 mt-1 tabular-nums">
                            {formatTimestamp(n.created_at)}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {previewRole && previewRole !== 'super_admin' && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
            <span>
              Viewing as <strong>{roleLabel(previewRole, lang)}</strong> (Super Admin session 943837 remains logged as actual actor in the Audit Trail).
            </span>
            <button
              type="button"
              onClick={() => onChangePreviewRole(null)}
              className="font-semibold underline hover:no-underline cursor-pointer"
            >
              Return to Super Admin
            </button>
          </div>
        )}

        <main className="flex-1 w-full max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
