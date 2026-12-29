-- Engineering Workflow Management Platform - MVP schema (SQLite dialect of spec v0.3/v0.4)
-- Source: docs/03-specifications/engineering-workflow-spec-v0.4.md

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_org_id TEXT,
  settings TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tax_id TEXT,
  contact_name TEXT,
  contact_phone TEXT,
  work_types TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS persons (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  name TEXT NOT NULL,
  title TEXT,
  phone TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  person_id TEXT,
  login_id TEXT NOT NULL UNIQUE,
  auth_subject TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  is_tenant_admin INTEGER NOT NULL DEFAULT 0,
  is_system INTEGER NOT NULL DEFAULT 0,
  display_name TEXT,
  org TEXT,
  role TEXT NOT NULL DEFAULT 'engineer',
  ui_profile TEXT NOT NULL DEFAULT 'default',
  password_hash TEXT,
  avatar_config_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  code TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  start_date TEXT,
  end_date TEXT,
  license_start TEXT,
  license_end TEXT,
  license_status TEXT NOT NULL DEFAULT 'unknown',
  requires_external_acceptance INTEGER NOT NULL DEFAULT 1,
  data_use_consent INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS project_parties (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  organization_id TEXT,
  party_role TEXT NOT NULL,
  default_trade_id TEXT,
  default_engineer_id TEXT,
  is_self INTEGER NOT NULL DEFAULT 0,
  hired_by_party_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS project_members (
  project_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE IF NOT EXISTS project_contacts (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  person_id TEXT,
  party_id TEXT,
  title TEXT,
  can_sign_handover INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS locations (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  parent_id TEXT,
  drawing_code TEXT,
  name TEXT NOT NULL,
  aliases TEXT NOT NULL DEFAULT '',
  location_type TEXT NOT NULL DEFAULT 'area',
  nearest_location_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS classifications (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  dimension TEXT NOT NULL,
  name TEXT NOT NULL,
  system_code TEXT,
  requires_note INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS cases (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_no TEXT NOT NULL,
  case_type TEXT NOT NULL DEFAULT 'missing',
  trade_id TEXT,
  symptom_id TEXT,
  cause_id TEXT,
  classification_source TEXT NOT NULL DEFAULT 'manual',
  priority TEXT NOT NULL DEFAULT 'general',
  initial_due_date TEXT,
  due_date TEXT,
  is_emergency INTEGER NOT NULL DEFAULT 0,
  emergency_suggested INTEGER NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  improvement_method TEXT,
  remark TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('pending_triage','new','returned_triage','processing','submitted','internally_closed','externally_closed','merged','voided')),
  source_batch_id TEXT,
  external_ref TEXT,
  location_detail TEXT,
  no_before_photo_reason TEXT,
  reporter_party_id TEXT,
  reporter_person_id TEXT,
  occurred_at TEXT,
  reported_at TEXT NOT NULL DEFAULT (datetime('now')),
  responsible_engineer_id TEXT,
  contractor_party_id TEXT,
  contractor_contact_id TEXT,
  contractor_user_id TEXT,
  responsible_party_id TEXT,
  asset_tag TEXT,
  contractor_reported_at TEXT,
  submitted_at TEXT,
  internally_closed_at TEXT,
  externally_closed_at TEXT,
  lifecycle_stage TEXT,
  visibility TEXT NOT NULL DEFAULT 'internal',
  entered_by TEXT,
  on_behalf_of TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS case_locations (
  case_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  is_primary INTEGER NOT NULL DEFAULT 0,
  removed_at TEXT,
  removed_by TEXT,
  PRIMARY KEY (case_id, location_id)
);

CREATE TABLE IF NOT EXISTS case_relations (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  related_case_id TEXT NOT NULL,
  relation_type TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS source_batches (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  reference TEXT,
  received_at TEXT NOT NULL DEFAULT (datetime('now')),
  from_party_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS case_reports (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  party_id TEXT NOT NULL,
  person_id TEXT,
  source_batch_id TEXT,
  external_ref TEXT,
  reported_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS case_updates (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  body TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'internal',
  entered_by TEXT,
  on_behalf_of TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS case_blockers (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  reason_category TEXT NOT NULL,
  blocked_by_party_id TEXT,
  blocked_by_trade_id TEXT,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  expected_resume_date TEXT,
  ended_at TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS case_reviews (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  reviewer_id TEXT NOT NULL,
  opinion TEXT,
  comment TEXT,
  visibility TEXT NOT NULL DEFAULT 'internal',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS case_decisions (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  decision TEXT NOT NULL,
  source TEXT NOT NULL,
  rework_reason TEXT,
  attributed_party_id TEXT,
  attribution_status TEXT NOT NULL DEFAULT 'assigned',
  handover_case_id TEXT,
  reason TEXT,
  decided_by TEXT,
  on_behalf_of TEXT,
  decided_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS case_status_history (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  changed_by TEXT,
  changed_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS work_orders (
  id TEXT PRIMARY KEY,
  order_no TEXT NOT NULL UNIQUE,
  contractor_party_id TEXT,
  printed_by TEXT,
  printed_at TEXT,
  signed_at TEXT,
  signed_evidence_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS work_order_cases (
  work_order_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  due_date_snapshot TEXT,
  PRIMARY KEY (work_order_id, case_id)
);

-- handovers.status: planned | completed | cancelled
-- case_decisions.handover_case_id stores handovers.id (with case_id it identifies one handover_cases row)
CREATE TABLE IF NOT EXISTS handovers (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  scope_type TEXT NOT NULL DEFAULT 'area',
  status TEXT NOT NULL DEFAULT 'planned',
  planned_date TEXT,
  handover_date TEXT,
  signed_by_person_id TEXT,
  signer_contact_id TEXT,
  on_behalf_of TEXT,
  completed_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS handover_locations (
  handover_id TEXT NOT NULL,
  location_id TEXT NOT NULL,
  removed_at TEXT,
  removed_by TEXT,
  PRIMARY KEY (handover_id, location_id)
);

CREATE TABLE IF NOT EXISTS handover_cases (
  handover_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  in_scope INTEGER NOT NULL DEFAULT 1,
  result TEXT,
  note TEXT,
  rework_reason TEXT,
  removed_at TEXT,
  removed_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (handover_id, case_id)
);

CREATE TABLE IF NOT EXISTS handover_assignees (
  handover_id TEXT NOT NULL,
  engineer_id TEXT NOT NULL,
  assigned_by TEXT,
  assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (handover_id, engineer_id)
);

CREATE TABLE IF NOT EXISTS evidences (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  original_file_path TEXT,
  watermarked_file_path TEXT,
  board_metadata_json TEXT,
  file_hash TEXT,
  taken_at TEXT,
  time_source TEXT NOT NULL DEFAULT 'manual',
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
  uploaded_by TEXT,
  voided INTEGER NOT NULL DEFAULT 0,
  void_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS evidence_links (
  evidence_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  phase TEXT NOT NULL,
  is_representative INTEGER NOT NULL DEFAULT 0,
  caption TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  removed_at TEXT,
  removed_by TEXT,
  PRIMARY KEY (evidence_id, target_type, target_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  reason TEXT,
  occurred_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  target_id TEXT,
  channel TEXT NOT NULL DEFAULT 'inapp',
  sent_at TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_channels (
  user_id TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'inapp',
  address TEXT,
  digest_frequency TEXT NOT NULL DEFAULT 'daily',
  line_identity_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, channel)
);

CREATE TABLE IF NOT EXISTS notification_rules (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  threshold_days INTEGER NOT NULL DEFAULT 0,
  target_role TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'inapp',
  daily_cap INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS export_templates (
  id TEXT PRIMARY KEY,
  project_id TEXT,
  name TEXT NOT NULL,
  format TEXT NOT NULL,
  column_mapping TEXT NOT NULL DEFAULT '{}',
  photo_layout TEXT NOT NULL DEFAULT '{}',
  status_label_set TEXT NOT NULL DEFAULT '{}',
  filter TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cases_status ON cases(status);
CREATE INDEX IF NOT EXISTS idx_cases_engineer ON cases(responsible_engineer_id);
CREATE INDEX IF NOT EXISTS idx_cases_due_date ON cases(due_date);
CREATE INDEX IF NOT EXISTS idx_cases_updated_at ON cases(updated_at);
CREATE INDEX IF NOT EXISTS idx_case_locations_case ON case_locations(case_id);
CREATE INDEX IF NOT EXISTS idx_case_locations_location ON case_locations(location_id);
CREATE INDEX IF NOT EXISTS idx_case_updates_case ON case_updates(case_id);
CREATE INDEX IF NOT EXISTS idx_case_blockers_case_ended ON case_blockers(case_id, ended_at);
CREATE INDEX IF NOT EXISTS idx_case_status_history_case ON case_status_history(case_id);
CREATE INDEX IF NOT EXISTS idx_evidence_links_target ON evidence_links(target_type, target_id, removed_at);
CREATE INDEX IF NOT EXISTS idx_handovers_status ON handovers(status);
CREATE INDEX IF NOT EXISTS idx_handover_cases_handover ON handover_cases(handover_id);
CREATE INDEX IF NOT EXISTS idx_handover_cases_case ON handover_cases(case_id);
CREATE INDEX IF NOT EXISTS idx_handover_cases_handover_case ON handover_cases(handover_id, case_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS feedbacks (
  id TEXT PRIMARY KEY,
  report_type TEXT NOT NULL,
  affected_page TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  screenshot_name TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  admin_note TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT,
  resolved_by TEXT,
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_feedbacks_status_created ON feedbacks(status, created_at);
CREATE INDEX IF NOT EXISTS idx_feedbacks_created_by ON feedbacks(created_by);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  actor TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  response_body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  PRIMARY KEY (actor, method, path, key)
);

CREATE INDEX IF NOT EXISTS idx_idempotency_keys_expires ON idempotency_keys(expires_at);

CREATE TABLE IF NOT EXISTS user_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions(expires_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cases_tenant_case_no ON cases(tenant_id, case_no);
CREATE INDEX IF NOT EXISTS idx_cases_visibility ON cases(visibility);
CREATE INDEX IF NOT EXISTS idx_cases_entered_by ON cases(entered_by);
CREATE INDEX IF NOT EXISTS idx_case_decisions_case_decided ON case_decisions(case_id, decided_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user_sent ON notifications(user_id, sent_at);
CREATE INDEX IF NOT EXISTS idx_handover_assignees_engineer ON handover_assignees(engineer_id);

CREATE TABLE IF NOT EXISTS channel_bind_codes (
  code TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  consumed_at TEXT,
  consumed_channel TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_channel_bind_codes_user ON channel_bind_codes(user_id);

CREATE TABLE IF NOT EXISTS group_bindings (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL CHECK (platform IN ('telegram', 'line')),
  group_chat_id TEXT NOT NULL,
  group_type TEXT NOT NULL CHECK (group_type IN ('internal', 'external')),
  contractor_id TEXT,
  default_actor_id TEXT REFERENCES users(id),
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (platform, group_chat_id)
);
CREATE INDEX IF NOT EXISTS idx_group_bindings_lookup ON group_bindings(platform, group_chat_id, active);

CREATE TABLE IF NOT EXISTS bot_message_contexts (
  platform TEXT NOT NULL CHECK (platform IN ('telegram', 'line')),
  chat_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  pending_action TEXT,
  actor_user_id TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (platform, chat_id, message_id)
);
CREATE INDEX IF NOT EXISTS idx_bot_message_contexts_chat ON bot_message_contexts(platform, chat_id, expires_at);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_call_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 't_demo',
  actor_id TEXT NOT NULL REFERENCES users(id),
  feature TEXT NOT NULL,
  provider TEXT,
  model TEXT,
  tool_name TEXT,
  args_hash TEXT,
  result_bytes INTEGER,
  truncated INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('ok', 'error', 'blocked', 'aborted')),
  latency_ms INTEGER NOT NULL DEFAULT 0,
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  error_message TEXT,
  token_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ai_call_logs_created ON ai_call_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_call_logs_actor_feature ON ai_call_logs(actor_id, feature, created_at DESC);

CREATE TABLE IF NOT EXISTS mcp_api_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  tenant_id TEXT NOT NULL DEFAULT 't_demo',
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  scopes_json TEXT NOT NULL DEFAULT '["read"]',
  last_used_at TEXT,
  expires_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_mcp_api_tokens_user ON mcp_api_tokens(user_id, revoked_at);

CREATE TABLE IF NOT EXISTS mcp_action_proposals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 't_demo',
  proposal_type TEXT NOT NULL CHECK (proposal_type IN ('case_draft', 'dispatch_plan', 'internal_note')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  created_by_token_id TEXT REFERENCES mcp_api_tokens(id),
  target_case_id TEXT REFERENCES cases(id),
  title TEXT NOT NULL,
  summary_text TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  review_note TEXT,
  applied_result_json TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_mcp_proposals_status_exp ON mcp_action_proposals(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_mcp_proposals_user_status ON mcp_action_proposals(created_by_user_id, status);

CREATE TABLE IF NOT EXISTS ai_skills (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL DEFAULT 't_demo',
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL CHECK (scope IN ('all', 'photo_prefill', 'case_field_assist', 'mcp')),
  trade_id TEXT NULL,
  content TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  priority INTEGER NOT NULL DEFAULT 100,
  is_builtin INTEGER NOT NULL DEFAULT 0,
  builtin_key TEXT NULL,
  updated_by TEXT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_skills_scope_enabled
  ON ai_skills (tenant_id, scope, enabled, priority DESC);
CREATE INDEX IF NOT EXISTS idx_ai_skills_trade
  ON ai_skills (tenant_id, trade_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_skills_builtin_key
  ON ai_skills (tenant_id, builtin_key)
  WHERE builtin_key IS NOT NULL;
