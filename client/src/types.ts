import type { AvatarConfig } from "./config/avatarCatalog";
export type { AvatarConfig };

export interface Case {
  id: string;
  tenant_id: string;
  case_no: string;
  case_type: string;
  trade_id: string | null;
  symptom_id: string | null;
  cause_id: string | null;
  classification_source: string;
  priority: string;
  initial_due_date: string | null;
  due_date: string | null;
  is_emergency: number;
  emergency_suggested: number;
  description: string;
  improvement_method: string | null;
  remark: string | null;
  status: string;
  source_batch_id: string | null;
  external_ref: string | null;
  location_detail: string | null;
  no_before_photo_reason: string | null;
  reporter_party_id: string | null;
  reporter_person_id: string | null;
  occurred_at: string | null;
  reported_at: string | null;
  responsible_engineer_id: string | null;
  responsible_engineer_name?: string | null;
  responsible_engineer_avatar?: AvatarConfig | null;
  contractor_party_id: string | null;
  contractor_contact_id: string | null;
  contractor_user_id?: string | null;
  responsible_party_id: string | null;
  asset_tag: string | null;
  contractor_reported_at: string | null;
  submitted_at: string | null;
  internally_closed_at: string | null;
  externally_closed_at: string | null;
  external_handover_date?: string | null;
  completed_handover_id?: string | null;
  lifecycle_stage: string | null;
  visibility: string;
  entered_by: string | null;
  on_behalf_of: string | null;
  created_at: string;
  updated_at: string;
  primary_location_id?: string | null;
  primary_location_name?: string | null;
  primary_location_code?: string | null;
  primary_location_aliases?: string | null;
  active_blocker_count?: number;
  before_photo_count?: number;
  after_photo_count?: number;
  last_activity_at?: string | null;
  handover_ids?: string[];
  handover_names?: string[];
  active_handover_id?: string | null;
  active_handover_name?: string | null;
  active_handover_draft_result?: "pass" | "fail" | null;
}

export interface TimelineItem {
  at: string;
  kind: string;
  label: string;
  meta?: Record<string, unknown>;
}

export interface BoardMetadata {
  projectName: string;
  location: string;
  reporter: string;
  reporter_name?: string | null;
  capturedAt: string;
  capturedAtSource: "exif" | "upload";
  summary: string;
}

export interface EvidenceItem {
  id: string;
  project_id: string;
  storage_path: string;
  original_file_path?: string | null;
  watermarked_file_path?: string | null;
  board_metadata_json?: string | null;
  board_metadata?: BoardMetadata | null;
  file_hash: string | null;
  taken_at: string | null;
  time_source: string;
  uploaded_at: string;
  uploaded_by: string | null;
  uploaded_by_name?: string | null;
  updated_at?: string;
  voided: number;
  void_reason: string | null;
  phase: "before" | "during" | "after" | "other";
  is_representative: number;
  caption: string | null;
  sort_order: number;
}

export interface AuditLogItem {
  id: string;
  actor_id: string | null;
  actor_name?: string | null;
  actor_avatar?: AvatarConfig | null;
  entity_type?: string;
  entity_id?: string;
  action: string;
  old_value?: string | null;
  new_value?: string | null;
  old_value_label?: string | null;
  new_value_label?: string | null;
  reason?: string | null;
  occurred_at: string;
  created_at?: string;
}

export interface CaseLocationItem {
  id?: string;
  location_id?: string;
  name?: string;
  location_name?: string;
  floor?: string | null;
  drawing_code?: string | null;
  is_primary?: number | boolean;
  area?: string | null;
  zone?: string | null;
}

export interface CaseUpdateItem {
  id: string;
  case_id?: string;
  body?: string;
  note?: string;
  content?: string;
  visibility?: string;
  entered_by?: string | null;
  entered_by_name?: string | null;
  entered_by_avatar?: AvatarConfig | null;
  created_by?: string | null;
  actor_name?: string | null;
  created_at: string;
}

export interface CaseBlockerItem {
  id: string;
  case_id?: string;
  blocker_type?: string | null;
  reason_category?: string | null;
  reason?: string | null;
  note?: string | null;
  description?: string | null;
  blocked_by_party_id?: string | null;
  blocked_by_trade_id?: string | null;
  expected_resume_date?: string | null;
  started_at?: string;
  ended_at?: string | null;
  resolved_at?: string | null;
  created_by?: string | null;
  resolved_by?: string | null;
}

export interface CaseDecisionItem {
  id: string;
  case_id?: string;
  decision: string;
  reason?: string | null;
  rework_reason?: string | null;
  decided_by?: string | null;
  decided_at?: string;
  created_at?: string;
}

export interface CaseDetail extends Case {
  entered_by_name?: string | null;
  entered_by_avatar?: AvatarConfig | null;
  locations: CaseLocationItem[];
  updates: CaseUpdateItem[];
  blockers: CaseBlockerItem[];
  decisions: CaseDecisionItem[];
  history: unknown[];
  evidences: EvidenceItem[];
  related: unknown[];
  audit_logs?: AuditLogItem[];
  timeline?: TimelineItem[];
}

export interface HandoverSummary {
  id: string;
  project_id: string;
  name: string;
  scope_type: string;
  status: "planned" | "completed" | "cancelled";
  planned_date: string | null;
  handover_date: string | null;
  signed_by_person_id: string | null;
  created_at: string;
  updated_at: string;
  total_cases: number;
  ready_cases: number;
  passed_cases: number;
  failed_cases: number;
  readiness_pct: number;
  assignees: string[];
  locations: HandoverLocationRef[];
  location_ids: string[];
  locked_location_ids?: string[];
  signer_contact_id?: string | null;
  on_behalf_of?: string | null;
  completed_by?: string | null;
}

export interface HandoverLocationRef { id: string; name: string; drawing_code: string | null }
export interface HandoverSigner { signer_contact_id: string; project_id: string; person_id: string; name: string | null; title: string | null }
export interface HandoverCandidate { case_id: string; case_no: string; description: string; status: string; location_id: string; location_name: string; drawing_code: string | null }

export interface HandoverCaseRow {
  handover_id: string;
  case_id: string;
  in_scope: number;
  result: "pass" | "fail" | null;
  note: string | null;
  case_no: string;
  description: string;
  case_status: string;
  responsible_engineer_id: string | null;
  due_date: string | null;
  rework_reason?: string | null;
}

export interface HandoverDetail extends HandoverSummary {
  cases: HandoverCaseRow[];
}

export interface HandoverResultInput {
  case_id: string;
  result: "pass" | "fail" | null;
  note?: string;
  rework_reason?: string;
}

export interface AddHandoverCasesResult {
  added: number;
  rejected: Array<{ case_id: string; case_no: string | null; reason: string }>;
}

export interface DashboardCaseSummary {
  id: string;
  case_no: string;
  description: string;
  status: string;
  priority: string;
  is_emergency: number;
  due_date: string | null;
  days_overdue: number;
  responsible_engineer_id: string | null;
  responsible_engineer_name?: string | null;
  contractor_party_id: string | null;
  location_name: string | null;
  active_blocker_count: number;
  last_activity_at: string | null;
  visibility: string;
}

export interface HandoverReadiness {
  ready_count?: number;
  id: string;
  name: string;
  planned_date: string | null;
  days_until: number | null;
  total_cases: number;
  open_count: number;
  overdue_count: number;
  blocked_count: number;
  status_counts: Record<string, number>;
}

export interface DashboardStats {
  today: string;
  thresholds: { stale_processing_days: number; stale_submitted_days: number };
  pending_me: {
    total: number;
    pending_triage: number;
    awaiting_internal_verify: number;
    needs_blocker_review: number;
    pending_handover_results: number;
  };
  emergencies: { total: number; overdue: number };
  overdue: { total: number };
  open: {
    total: number;
    total_all: number;
    by_status: Record<string, number>;
    all_by_status: Record<string, number>;
    open_blockers: number;
  };
  lists: {
    pending_triage: DashboardCaseSummary[];
    pending_me: DashboardCaseSummary[];
    awaiting_internal_verify: DashboardCaseSummary[];
    needs_blocker_review: DashboardCaseSummary[];
    emergencies: DashboardCaseSummary[];
    overdue: DashboardCaseSummary[];
  };
  engineer_load: { engineer_id: string; open_count: number; overdue_count: number }[];
  handovers: HandoverReadiness[];
}

export interface LocationItem {
  id: string;
  project_id: string;
  parent_id: string | null;
  drawing_code: string | null;
  name: string;
  aliases?: string;
  location_type: string;
}

export interface FeedbackItem {
  id: string;
  report_type: string;
  affected_page: string;
  title: string;
  description: string;
  screenshot_name: string | null;
  status: "open" | "resolved" | "completed";
  admin_note: string | null;
  created_by: string;
  created_by_name: string | null;
  created_by_login: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
}

export interface FeedbackListSummary {
  total: number;
  open: number;
  resolved: number;
  completed: number;
}
