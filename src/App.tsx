import { useEffect, useState } from 'react';
import { apiFetch, setAuthToken, setPreviewRoleHeader } from './api';
import { VerifyCertificateModal } from './components/CertificateCard';
import { ExamModal } from './components/ExamModal';
import { LoginView } from './components/LoginView';
import { Shell } from './components/Shell';
import type { Language, NotificationItem, Role, Theme, User, ViewKey } from './types';
import { AdminView } from './views/AdminView';
import { AnalyticsView } from './views/AnalyticsView';
import { ApplicationsView } from './views/ApplicationsView';
import { AuditView } from './views/AuditView';
import { CalendarView } from './views/CalendarView';
import { CertificatesView } from './views/CertificatesView';
import { DashboardView } from './views/DashboardView';
import { FacultyView } from './views/FacultyView';
import { FeedbackView } from './views/FeedbackView';
import { ProgrammesView } from './views/ProgrammesView';
import { SchedulesView } from './views/SchedulesView';

const ROLE_ALLOWED_VIEWS: Record<ViewKey, Role[]> = {
  dashboard: ['super_admin', 'executive_director', 'director_academics', 'office_head', 'employee'],
  schedules: ['super_admin', 'executive_director', 'director_academics', 'office_head', 'employee'],
  calendar: ['super_admin', 'executive_director', 'director_academics', 'office_head', 'employee'],
  programmes: ['super_admin', 'executive_director', 'director_academics', 'office_head', 'employee'],
  applications: ['super_admin', 'executive_director', 'director_academics', 'office_head', 'employee'],
  faculty: ['super_admin', 'executive_director', 'director_academics'],
  certificates: ['super_admin', 'executive_director', 'director_academics', 'office_head', 'employee'],
  feedback: ['super_admin', 'executive_director', 'director_academics', 'office_head', 'employee'],
  analytics: ['super_admin', 'executive_director', 'director_academics', 'office_head'],
  audit: ['super_admin', 'executive_director', 'director_academics'],
  admin: ['super_admin', 'director_academics'],
};

function parseVerifyHash(): string | null {
  const hash = window.location.hash || '';
  const match = hash.match(/^#verify\/([A-Za-z0-9\-]+)$/i);
  return match ? match[1].toUpperCase() : null;
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = window.localStorage.getItem('reach_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [lang, setLang] = useState<Language>(() => {
    const saved = window.localStorage.getItem('reach_lang');
    return saved === 'ml' ? 'ml' : 'en';
  });

  const [user, setUser] = useState<User | null>(null);
  const [previewRole, setPreviewRole] = useState<Role | null>(null);
  const [activeView, setActiveView] = useState<ViewKey>('dashboard');
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [verifyModalCertNo, setVerifyModalCertNo] = useState<string | undefined>(undefined);
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [examTarget, setExamTarget] = useState<{ scheduleId: string; type: 'entrance' | 'final' } | null>(null);
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'err' } | null>(null);

  const effectiveRole: Role =
    user?.role === 'super_admin' && previewRole ? previewRole : user?.role || 'employee';

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem('reach_theme', theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    window.localStorage.setItem('reach_lang', lang);
  }, [lang]);

  // Listen for QR code public verification hash (#verify/<CERT_NO>)
  useEffect(() => {
    const checkHash = () => {
      const certNo = parseVerifyHash();
      if (certNo) {
        setVerifyModalCertNo(certNo);
        setVerifyModalOpen(true);
      }
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  function showToast(msg: string, tone: 'ok' | 'err' = 'ok') {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4000);
  }

  async function refreshNotifications() {
    if (!user) return;
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(res.notifications);
    } catch {
      // silent refresh
    }
  }

  useEffect(() => {
    if (user) {
      void refreshNotifications();
    } else {
      setNotifications([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, previewRole, activeView]);

  function handleChangePreviewRole(next: Role | null) {
    setPreviewRole(next);
    setPreviewRoleHeader(next);
    const targetRole: Role = user?.role === 'super_admin' && next ? next : user?.role || 'employee';
    if (!ROLE_ALLOWED_VIEWS[activeView].includes(targetRole)) {
      setActiveView('dashboard');
      setSelectedScheduleId(null);
    }
  }

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore session cleanup error
    }
    setAuthToken(null);
    setPreviewRoleHeader(null);
    setPreviewRole(null);
    setUser(null);
    setActiveView('dashboard');
    setSelectedScheduleId(null);
  }

  async function handleMarkNotificationRead(id: string) {
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch {
      // ignore
    }
  }

  function handleOpenVerify(certNo?: string) {
    setVerifyModalCertNo(certNo);
    setVerifyModalOpen(true);
  }

  function handleOpenSchedule(scheduleId: string) {
    setSelectedScheduleId(scheduleId);
    setActiveView('schedules');
  }

  const toggleLang = () => setLang((l) => (l === 'en' ? 'ml' : 'en'));
  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));

  const renderMain = () => {
    if (!user) return null;
    switch (activeView) {
      case 'dashboard':
        return (
          <DashboardView
            lang={lang}
            effectiveRole={effectiveRole}
            onNavigate={(v) => {
              setSelectedScheduleId(null);
              setActiveView(v);
            }}
            onOpenSchedule={handleOpenSchedule}
          />
        );
      case 'schedules':
        return (
          <SchedulesView
            user={user}
            lang={lang}
            effectiveRole={effectiveRole}
            selectedScheduleId={selectedScheduleId}
            onSelectSchedule={setSelectedScheduleId}
            onToast={showToast}
            onOpenExam={(scheduleId, type) => setExamTarget({ scheduleId, type })}
          />
        );
      case 'calendar':
        return <CalendarView lang={lang} onOpenSchedule={handleOpenSchedule} />;
      case 'programmes':
        return <ProgrammesView />;
      case 'applications':
        return (
          <ApplicationsView
            user={user}
            effectiveRole={effectiveRole}
            onToast={showToast}
            onOpenExam={(scheduleId, type) => setExamTarget({ scheduleId, type })}
          />
        );
      case 'faculty':
        return <FacultyView effectiveRole={effectiveRole} onToast={showToast} />;
      case 'certificates':
        return (
          <CertificatesView
            effectiveRole={effectiveRole}
            onToast={showToast}
            onOpenVerify={handleOpenVerify}
          />
        );
      case 'feedback':
        return <FeedbackView effectiveRole={effectiveRole} onToast={showToast} />;
      case 'analytics':
        return <AnalyticsView />;
      case 'audit':
        return <AuditView />;
      case 'admin':
        return <AdminView lang={lang} effectiveRole={effectiveRole} onToast={showToast} />;
      default:
        return null;
    }
  };

  return (
    <>
      {!user ? (
        <LoginView
          lang={lang}
          theme={theme}
          onToggleLang={toggleLang}
          onToggleTheme={toggleTheme}
          onAuthenticated={(u) => {
            setUser(u);
            setPreviewRole(null);
            setPreviewRoleHeader(null);
            setActiveView('dashboard');
            showToast(`Signed in as ${u.name} (${u.pen})`);
          }}
          onOpenVerify={() => handleOpenVerify()}
        />
      ) : (
        <Shell
          user={user}
          effectiveRole={effectiveRole}
          previewRole={previewRole}
          onChangePreviewRole={handleChangePreviewRole}
          activeView={activeView}
          breadcrumbExtra={activeView === 'schedules' && selectedScheduleId ? selectedScheduleId : undefined}
          onNavigate={(v) => {
            setSelectedScheduleId(null);
            setActiveView(v);
          }}
          lang={lang}
          theme={theme}
          onToggleLang={toggleLang}
          onToggleTheme={toggleTheme}
          onLogout={() => void handleLogout()}
          onOpenVerify={() => handleOpenVerify()}
          notifications={notifications}
          onMarkNotificationRead={(id) => void handleMarkNotificationRead(id)}
        >
          {renderMain()}
        </Shell>
      )}

      {examTarget && (
        <ExamModal
          scheduleId={examTarget.scheduleId}
          examType={examTarget.type}
          onClose={() => setExamTarget(null)}
          onSubmitted={(msg) => {
            showToast(msg, 'ok');
            void refreshNotifications();
          }}
        />
      )}

      {verifyModalOpen && (
        <VerifyCertificateModal
          initialCertNo={verifyModalCertNo}
          onClose={() => {
            setVerifyModalOpen(false);
            setVerifyModalCertNo(undefined);
            if (parseVerifyHash()) {
              window.history.replaceState(null, '', window.location.pathname + window.location.search);
            }
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-md border text-xs font-medium shadow-md ${
            toast.tone === 'err'
              ? 'bg-rose-50 dark:bg-rose-950 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </>
  );
}
