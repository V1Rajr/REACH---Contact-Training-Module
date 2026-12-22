import type { Language, Role, ScheduleStatus } from './types';

export const ROLE_LABELS: Record<Role, { en: string; ml: string }> = {
  super_admin: { en: 'Super Admin', ml: 'സൂപ്പർ അഡ്മിൻ' },
  executive_director: { en: 'ILDM Executive Director', ml: 'എക്സിക്യൂട്ടീവ് ഡയറക്ടർ (ILDM)' },
  director_academics: { en: 'ILDM Director (Academics)', ml: 'ഡയറക്ടർ - അക്കാദമിക്സ് (ILDM)' },
  office_head: { en: 'Office Head / DDO', ml: 'ഓഫീസ് ഹെഡ് / DDO' },
  employee: { en: 'Employee', ml: 'ഉദ്യോഗസ്ഥൻ' },
};

export const STATUS_LABELS: Record<ScheduleStatus, { en: string; ml: string }> = {
  draft: { en: 'Draft', ml: 'കരട്' },
  pending_ed_approval: { en: 'Pending ED Approval', ml: 'ED അനുമതി കാത്തിരിക്കുന്നു' },
  published: { en: 'Published', ml: 'പ്രസിദ്ധീകരിച്ചു' },
  selection_generated: { en: 'Under Scrutiny', ml: 'സൂക്ഷ്മപരിശോധനയിൽ' },
  pending_final_list_approval: { en: 'List Awaiting ED Sign', ml: 'പട്ടിക ED ഒപ്പിനായി' },
  list_approved: { en: 'List Approved', ml: 'പട്ടിക അംഗീകരിച്ചു' },
  ongoing: { en: 'Ongoing', ml: 'നടന്നുകൊണ്ടിരിക്കുന്നു' },
  attendance_pending_ed: { en: 'Attendance Awaiting ED', ml: 'ഹാജർ ED ഒപ്പിനായി' },
  attendance_locked: { en: 'Final Test Open', ml: 'അവസാന പരീക്ഷ തുറന്നു' },
  completed: { en: 'Completed', ml: 'പൂർത്തിയായി' },
};

const EN = {
  brand: 'REACH',
  moduleSubtitle: 'Contact Training Platform',
  nav: {
    dashboard: 'Dashboard',
    schedules: 'Training Schedules',
    calendar: 'Calendar',
    programmes: 'Programme Catalog',
    applications: 'Applications',
    faculty: 'Faculty Directory',
    certificates: 'Certificates',
    feedback: 'Feedback',
    analytics: 'HR Intelligence',
    audit: 'Audit Trail',
    admin: 'Administration',
  },
  common: {
    signOut: 'Sign Out',
    notifications: 'Notifications',
    noNotifications: 'No notifications yet.',
    previewAs: 'Persona Preview',
    darkMode: 'Dark Mode',
    lightMode: 'Light Mode',
    save: 'Save',
    cancel: 'Cancel',
    submit: 'Submit',
    approve: 'Approve',
    reject: 'Reject',
    close: 'Close',
    search: 'Search',
    loading: 'Loading...',
    resetFilters: 'Reset',
    verifyCertificate: 'Verify Certificate',
    digitalSignature: 'Digital Signature',
    confirmSign: 'Sign & Approve',
    refresh: 'Refresh',
    viewDetails: 'Open Workspace',
    all: 'All',
  },
  login: {
    title: 'REACH Contact Training',
    dept: 'Kerala Revenue Department · Institute of Land and Disaster Management',
    penLabel: 'Login ID (PEN)',
    passwordLabel: 'Password',
    confirmPasswordLabel: 'Confirm Password',
    setupHeading: 'First-Run Super Admin Setup',
    setupCopy: 'Create your password for Vishnu Raj R (Login ID 943837) to claim Super Admin access. Your password is hashed on the Python server using scrypt.',
    claimBtn: 'Set Password & Enter',
    signInBtn: 'Sign In',
    verifyLink: 'Verify a Certificate by Number',
    quickNote: 'After signing in as Super Admin (943837), use Persona Preview in the sidebar to test all five DPR roles.',
  },
  dashboard: {
    welcome: 'Overview',
    subtitle: 'Automated scheduling, merit-and-equity selection, live attendance, and QR-verifiable certification.',
    upcoming: 'Active & Upcoming Schedules',
    recentActivity: 'Recent Audit Activity',
    openSchedules: 'Manage Schedules',
    applyNow: 'Apply for Training',
  },
  selection: {
    title: '4-Stage Automated Selection Engine',
    runBtn: 'Run 4-Stage Selection',
    probability: '1. Probability List',
    coolingOff: '2. Cooling-Off',
    mainList: '3. District Quota',
    backfill: '4. Backfill & Final',
    equity: 'Cost of Equity',
  },
};

const ML: typeof EN = {
  brand: 'REACH',
  moduleSubtitle: 'കോണ്ടാക്റ്റ് ട്രെയിനിംഗ് പ്ലാറ്റ്ഫോം',
  nav: {
    dashboard: 'ഡാഷ്ബോർഡ്',
    schedules: 'പരിശീലന പട്ടികകൾ',
    calendar: 'കലണ്ടർ',
    programmes: 'കോഴ്സ് കാറ്റലോഗ്',
    applications: 'അപേക്ഷകൾ',
    faculty: 'ഫാക്കൽറ്റി ഡയറക്ടറി',
    certificates: 'സർട്ടിഫിക്കറ്റുകൾ',
    feedback: 'പ്രതികരണം',
    analytics: 'HR ഇന്റലിജൻസ്',
    audit: 'ഓഡിറ്റ് ലോഗ്',
    admin: 'അഡ്മിനിസ്ട്രേഷൻ',
  },
  common: {
    signOut: 'പുറത്തു കടക്കുക',
    notifications: 'അറിയിപ്പുകൾ',
    noNotifications: 'പുതിയ അറിയിപ്പുകളില്ല.',
    previewAs: 'റോൾ പ്രിവ്യൂ',
    darkMode: 'ഡാർക്ക് മോഡ്',
    lightMode: 'ലൈറ്റ് മോഡ്',
    save: 'സേവ് ചെയ്യുക',
    cancel: 'റദ്ദാക്കുക',
    submit: 'സമർപ്പിക്കുക',
    approve: 'അംഗീകരിക്കുക',
    reject: 'നിരസിക്കുക',
    close: 'അടയ്ക്കുക',
    search: 'തിരയുക',
    loading: 'ലോഡ് ചെയ്യുന്നു...',
    resetFilters: 'പുനഃസജ്ജമാക്കുക',
    verifyCertificate: 'സർട്ടിഫിക്കറ്റ് പരിശോധിക്കുക',
    digitalSignature: 'ഡിജിറ്റൽ ഒപ്പ്',
    confirmSign: 'ഒപ്പിട്ട് അംഗീകരിക്കുക',
    refresh: 'പുതുക്കുക',
    viewDetails: 'തുറക്കുക',
    all: 'എല്ലാം',
  },
  login: {
    title: 'REACH കോണ്ടാക്റ്റ് ട്രെയിനിംഗ്',
    dept: 'കേരള റവന്യൂ വകുപ്പ് · ഇൻസ്റ്റിറ്റ്യൂട്ട് ഓഫ് ലാൻഡ് ആൻഡ് ഡിസാസ്റ്റർ മാനേജ്മെന്റ്',
    penLabel: 'ലോഗിൻ ഐഡി (PEN)',
    passwordLabel: 'പാസ്‌വേഡ്',
    confirmPasswordLabel: 'പാസ്‌വേഡ് സ്ഥിരീകരിക്കുക',
    setupHeading: 'സൂപ്പർ അഡ്മിൻ പ്രാഥമിക സജ്ജീകരണം',
    setupCopy: 'വിഷ്ണു രാജ് ആർ (ലോഗിൻ ഐഡി 943837) സൂപ്പർ അഡ്മിൻ ആക്സസിനായി ഒരു പാസ്‌വേഡ് നൽകുക.',
    claimBtn: 'പാസ്‌വേഡ് സജ്ജീകരിച്ച് പ്രവേശിക്കുക',
    signInBtn: 'പ്രവേശിക്കുക',
    verifyLink: 'സർട്ടിഫിക്കറ്റ് നമ്പർ പരിശോധിക്കുക',
    quickNote: '943837 ആയി പ്രവേശിച്ച ശേഷം സൈഡ്‌ബാറിലെ റോൾ പ്രിവ്യൂ ഉപയോഗിച്ച് എല്ലാ DPR റോളുകളും പരിശോധിക്കാം.',
  },
  dashboard: {
    welcome: 'അവലോകനം',
    subtitle: 'ഓട്ടോമേറ്റഡ് ഷെഡ്യൂളിംഗ്, 4-ഘട്ട തിരഞ്ഞെടുപ്പ്, ഹാജർ, QR സർട്ടിഫിക്കറ്റുകൾ.',
    upcoming: 'സജീവവും വരാനിരിക്കുന്നതുമായ പരിശീലനങ്ങൾ',
    recentActivity: 'സമീപകാല ഓഡിറ്റ് പ്രവർത്തനങ്ങൾ',
    openSchedules: 'ഷെഡ്യൂളുകൾ കാണുക',
    applyNow: 'പരിശീലനത്തിന് അപേക്ഷിക്കുക',
  },
  selection: {
    title: '4-ഘട്ട ഓട്ടോമേറ്റഡ് സെലക്ഷൻ എഞ്ചിൻ',
    runBtn: 'സെലക്ഷൻ പ്രവർത്തിപ്പിക്കുക',
    probability: '1. പ്രോബബിലിറ്റി ലിസ്റ്റ്',
    coolingOff: '2. കൂളിംഗ്-ഓഫ്',
    mainList: '3. ജില്ലാ ക്വാട്ട',
    backfill: '4. ബാക്ക്ഫിൽ & അന്തിമം',
    equity: 'ഇക്വിറ്റി വിശകലനം',
  },
};

export function t(lang: Language) {
  return lang === 'ml' ? ML : EN;
}

export function roleLabel(role: Role, lang: Language): string {
  return ROLE_LABELS[role]?.[lang] || role;
}

export function statusLabel(status: ScheduleStatus, lang: Language): string {
  return STATUS_LABELS[status]?.[lang] || status;
}

export function outcomeLabel(outcome: string | null): string {
  if (!outcome) return '—';
  const map: Record<string, string> = {
    main_selected: 'Selected (Main Pass)',
    backfill_quota: 'Selected (Quota Backfill)',
    backfill_cooling_off: 'Selected (Cooling-Off Backfill)',
    skipped_quota: 'Skipped (District Quota)',
    cooling_off_waitlist: 'Supplementary (Cooling-Off)',
    not_selected: 'Not Selected (Capacity)',
    override_added: 'Override Added (Logged)',
    override_removed: 'Override Removed (Logged)',
  };
  return map[outcome] || outcome;
}
