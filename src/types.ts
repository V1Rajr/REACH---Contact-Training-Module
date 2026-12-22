export type Role =
  | 'super_admin'
  | 'executive_director'
  | 'director_academics'
  | 'office_head'
  | 'employee';

export type Language = 'en' | 'ml';
export type Theme = 'light' | 'dark';

export interface User {
  pen: string;
  name: string;
  designation: string;
  role: Role;
  district: string;
  office: string;
  service_years: number;
  email: string;
  office_head_pen: string | null;
  active: boolean;
  has_password?: boolean;
  created_at?: string;
}

export interface Programme {
  code: string;
  name: string;
  category: 'centralised' | 'decentralised';
  duration_label: string;
  description: string;
  expertise_tags: string[];
}

export interface FacultyBlockedDate {
  start: string;
  end: string;
  reason?: string;
}

export interface Faculty {
  id: string;
  name: string;
  type: 'internal' | 'external';
  institution: string;
  designation: string;
  email: string;
  phone: string;
  expertise_tags: string[];
  blocked_dates: FacultyBlockedDate[];
  created_at?: string;
}

export interface DigitalSignature {
  signed_by_pen: string;
  signed_by_name: string;
  signed_by_role: string;
  signed_at: string;
  hash: string;
}

export type ScheduleStatus =
  | 'draft'
  | 'pending_ed_approval'
  | 'published'
  | 'selection_generated'
  | 'pending_final_list_approval'
  | 'list_approved'
  | 'ongoing'
  | 'attendance_pending_ed'
  | 'attendance_locked'
  | 'completed';

export interface Schedule {
  id: string;
  programme_code: string;
  programme_category: 'centralised' | 'decentralised';
  duration_label: string;
  programme_description: string;
  programme_tags: string[];
  title: string;
  batch_label: string;
  venue: string;
  start_date: string;
  end_date: string;
  application_deadline: string;
  seats: number;
  assigned_faculty_ids: string[];
  assigned_faculty: Faculty[];
  notes: string;
  status: ScheduleStatus;
  entrance_duration_minutes: number;
  entrance_total_marks: number;
  entrance_question_count: number;
  final_duration_minutes: number;
  final_total_marks: number;
  final_pass_percent: number;
  schedule_signature: DigitalSignature | null;
  final_list_signature: DigitalSignature | null;
  attendance_signature: DigitalSignature | null;
  created_by_pen: string;
  created_at: string;
  updated_at: string;
  metrics: {
    total_applications: number;
    approved_applications: number;
    pending_applications: number;
    selected_count: number;
  };
}

export interface ApplicationRow {
  id: string;
  schedule_id: string;
  employee_pen: string;
  name: string;
  designation: string;
  district: string;
  office: string;
  service_years: number;
  application_type: 'self' | 'direct_nomination';
  status: 'pending_office_head' | 'approved' | 'rejected' | 'withdrawn';
  schedule_title?: string;
  programme_code?: string;
  start_date?: string;
  end_date?: string;
  schedule_status?: ScheduleStatus;
  selection_outcome: string | null;
  selection_rank: number | null;
  override_reason: string | null;
  override_by_pen: string | null;
  attendance_status: 'pending' | 'present' | 'absent' | 'substituted';
  attendance_note: string | null;
  substituted_by_pen: string | null;
  substitute_name?: string | null;
  substitute_designation?: string | null;
  entrance_score: number | null;
  entrance_submitted: boolean;
  entrance_auto?: boolean;
  final_score: number | null;
  final_submitted: boolean;
  cert_number?: string | null;
  cert_type?: 'completion' | 'participation' | null;
  cert_revoked?: boolean;
}

export interface SelectionCandidate {
  employee_pen: string;
  name: string;
  designation: string;
  district: string;
  office: string;
  service_years: number;
  entrance_score: number;
  missed_test?: boolean;
  rank: number;
  outcome?: string;
  selection_reason?: string;
  stage_note?: string;
  cooling_off_last_date?: string | null;
  skip_cause?: string;
}

export interface SelectionResult {
  parameters: {
    seats: number;
    cooling_off_months: number;
    district_quota: number;
    cooling_cutoff_date: string;
  };
  counts: {
    total_candidates: number;
    primary_pool: number;
    supplementary_cooling_off: number;
    main_pass_selected: number;
    backfill_quota: number;
    backfill_cooling_off: number;
    final_selected: number;
    skipped_due_to_quota: number;
    vacant_seats: number;
  };
  stages: {
    probability_list: SelectionCandidate[];
    supplementary_list: SelectionCandidate[];
    main_selected: SelectionCandidate[];
    quota_skipped: SelectionCandidate[];
    backfill_from_quota: SelectionCandidate[];
    backfill_from_supplementary: SelectionCandidate[];
    final_selected: SelectionCandidate[];
    not_selected_quota: SelectionCandidate[];
    not_selected_cooling_off: SelectionCandidate[];
  };
  district_distribution: Record<string, number>;
  equity_analytics: {
    pure_merit_avg_score: number;
    selected_avg_score: number;
    score_delta: number;
    districts_represented: number;
    high_scorers_displaced_count: number;
    displaced_candidates: Array<{
      employee_pen: string;
      name: string;
      district: string;
      entrance_score: number;
      rank: number;
      cause: string;
    }>;
    admitted_via_equity_count: number;
  };
}

export interface Certificate {
  cert_number: string;
  schedule_id: string;
  employee_pen: string;
  employee_name: string;
  designation: string;
  district: string;
  programme_code: string;
  programme_title: string;
  schedule_dates: string;
  cert_type: 'completion' | 'participation';
  final_score_percent: number;
  pass_threshold_percent?: number;
  issued_at: string;
  issued_by_pen?: string;
  revoked: number | boolean;
  revoked_reason?: string | null;
  revoked_at?: string | null;
}

export interface SystemConfig {
  cooling_off_months: number;
  district_quota: number;
  entrance_duration_minutes: number;
  final_pass_percent: number;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actor_pen: string;
  actor_name: string;
  actor_role: string;
  preview_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: string;
  schedule_id: string | null;
  read: boolean;
  created_at: string;
}

export type ViewKey =
  | 'dashboard'
  | 'schedules'
  | 'calendar'
  | 'programmes'
  | 'applications'
  | 'faculty'
  | 'certificates'
  | 'feedback'
  | 'analytics'
  | 'audit'
  | 'admin';
