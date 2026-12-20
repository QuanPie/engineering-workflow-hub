import { db, withTx } from "../db.js";
import type { ActorInfo } from "../auth.js";
import {
  audit,
  getActiveBlockerCountMap,
  getEvidenceCountsMap,
  getLastActivityMap,
  getPrimaryLocationMetaMap,
  isStaleNeedingReview,
  taipeiToday,
  ts,
} from "../lib/activity.js";
import {
  CLOSED_STATUSES_SQL,
  OVERDUE_ELIGIBLE_STATUSES_SQL,
  isClosedCaseStatus,
  isValidInitialCaseStatus,
} from "../lib/caseStatuses.js";
import { updateCaseStatus } from "./caseStatus.js";
import {
  canExternalAccessCase,
  removeCaseFromPlannedHandovers,
} from "./handoverService.js";

const STATUS_LABEL_SET: Record<string, string> = {
  new: "新案件",
  processing: "處理中",
  submitted: "待內部驗證",
  internally_closed: "待外部確認",
  externally_closed: "已結案",
  merged: "已合併",
  returned: "已退回",
};

export class CaseServiceError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(status: number, code: string, message?: string, details?: Record<string, unknown>) {
    super(message ?? code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface CaseRow {
  id: string;
  tenant_id: string;
  case_no: string;
  case_type: string;
  trade_id: string | null;
  symptom_id: string | null;
  cause_id: string | null;
  classification_source: string | null;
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
  contractor_party_id: string | null;
  contractor_contact_id: string | null;
  responsible_party_id: string | null;
  asset_tag: string | null;
  contractor_reported_at: string | null;
  submitted_at: string | null;
  internally_closed_at: string | null;
  externally_closed_at: string | null;
  lifecycle_stage: string | null;
  visibility: string;
  entered_by: string | null;
  on_behalf_of: string | null;
  created_at: string;
  updated_at: string;
}

interface CaseLocationRow {
  id: string;
  case_id: string;
  location_id: string;
  is_primary: number;
  drawing_code: string | null;
  location_name: string | null;
  location_type: string | null;
  parent_id: string | null;
  nearest_location_id: string | null;
}

interface CaseStatusHistoryRow {
  id: string;
  case_id: string;
  from_status: string | null;
  to_status: string;
  changed_by: string | null;
  changed_at: string;
  created_at: string;
}

interface CaseUpdateRow {
  id: string;
  case_id: string;
  body: string;
  visibility: string;
  entered_by: string | null;
  on_behalf_of: string | null;
  created_at: string;
  updated_at: string;
}

interface CaseBlockerRow {
  id: string;
  case_id: string;
  reason_category: string;
  blocked_by_party_id: string | null;
  blocked_by_trade_id: string | null;
  started_at: string | null;
  expected_resume_date: string | null;
  ended_at: string | null;
  note: string | null;
  created_at: string;
  updated_at: string;
}

interface CaseDecisionRow {
  id: string;
  case_id: string;
  decision: string;
  source: string;
  rework_reason: string | null;
  attributed_party_id: string | null;
  attribution_status: string | null;
  handover_case_id: string | null;
  reason: string | null;
  decided_by: string | null;
  on_behalf_of: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

interface EvidenceRow {
  id: string;
  phase: string;
  is_representative: number;
  caption: string | null;
  sort_order: number;
  voided: number;
  file_hash: string | null;
  taken_at: string | null;
  uploaded_at: string | null;
  created_at: string;
}

export interface TimelineItem {
  at: string;
  kind: string;
  label: string;
  meta?: unknown;
}

export interface ListCasesQuery {
  project_id?: string;
  status?: string;
  engineer_id?: string;
  emergency?: string;
  tab?: string;
  visibility?: string;
  limit?: string | number;
  offset?: string | number;
  page?: string | number;
}

export interface CreateCaseInput {
  tenant_id?: string;
  case_no?: string;
  case_type?: string;
  trade_id?: string | null;
  symptom_id?: string | null;
  cause_id?: string | null;
  classification_source?: string;
  priority?: string;
  initial_due_date?: string | null;
  due_date?: string | null;
  is_emergency?: boolean | number;
  emergency_suggested?: boolean | number;
  description?: string;
  improvement_method?: string | null;
  remark?: string | null;
  status?: string;
  source_batch_id?: string | null;
  external_ref?: string | null;
  location_detail?: string | null;
  location_code?: string;
  location_id?: string;
  no_before_photo_reason?: string | null;
  reporter_party_id?: string | null;
  reporter_person_id?: string | null;
  occurred_at?: string | null;
  responsible_engineer_id?: string | null;
  contractor_party_id?: string | null;
  contractor_contact_id?: string | null;
  responsible_party_id?: string | null;
  asset_tag?: string | null;
  contractor_reported_at?: string | null;
  submitted_at?: string | null;
  internally_closed_at?: string | null;
  externally_closed_at?: string | null;
  lifecycle_stage?: string | null;
  visibility?: string;
  entered_by?: string | null;
  on_behalf_of?: string | null;
}

export interface PatchCaseInput {
  description?: string;
  improvement_method?: string | null;
  remark?: string | null;
  trade_id?: string | null;
  symptom_id?: string | null;
  cause_id?: string | null;
  due_date?: string | null;
  initial_due_date?: string | null;
  priority?: string;
  is_emergency?: boolean | number;
  no_before_photo_reason?: string | null;
  contractor_reported_at?: string | null;
  responsible_party_id?: string | null;
  responsible_engineer_id?: string | null;
  contractor_party_id?: string | null;
  contractor_contact_id?: string | null;
  asset_tag?: string | null;
  lifecycle_stage?: string | null;
  visibility?: string;
  location_detail?: string | null;
  on_behalf_of?: string | null;
  reason?: string | null;
  [key: string]: unknown;
}

export interface AssignCaseInput {
  responsible_engineer_id?: string | null;
  contractor_party_id?: string | null;
  contractor_contact_id?: string | null;
  responsible_party_id?: string | null;
  trade_id?: string | null;
  symptom_id?: string | null;
  improvement_method?: string | null;
  due_date?: string | null;
  priority?: string;
  is_emergency?: boolean | number;
  signoff_note?: string | null;
  on_behalf_of?: string | null;
}

export interface RejectCaseInput {
  action?: string;
  reason?: string;
  on_behalf_of?: string | null;
}

export interface SubmitCaseInput {
  no_before_photo_reason?: string | null;
  contractor_reported_at?: string | null;
}

export interface InternalCloseInput {
  cause_id?: string | null;
  reason?: string | null;
  on_behalf_of?: string | null;
}

export interface ReturnCaseInput {
  rework_reason?: string | null;
  attributed_party_id?: string | null;
  attribution_status?: string | null;
  reason?: string | null;
  on_behalf_of?: string | null;
}

export interface MergeCaseInput {
  duplicate_of_case_id?: string;
}

export interface AddUpdateInput {
  body?: string;
  visibility?: string;
  on_behalf_of?: string | null;
}

export interface AddBlockerInput {
  reason_category?: string;
  blocked_by_party_id?: string | null;
  blocked_by_trade_id?: string | null;
  expected_resume_date?: string | null;
  note?: string | null;
}

export interface EvidenceLinkInput {
  evidence_id?: string;
  phase?: string;
  is_representative?: boolean | number;
  caption?: string | null;
}

function isPmActor(actor?: string): boolean {
  const a = (actor ?? "pm").trim().toLowerCase();
  return a === "pm" || a === "u_1" || a.startsWith("pm");
}

function actorCanEditCase(actor: string | undefined, c: CaseRow | undefined): boolean {
  const a = (actor ?? "pm").trim();
  if (isPmActor(a)) return true;
  return Boolean(c && c.responsible_engineer_id && String(c.responsible_engineer_id) === a);
}

function getCaseOrThrow(id: string): CaseRow {
  const c = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as CaseRow | undefined;
  if (!c) throw new CaseServiceError(404, "not_found");
  return c;
}

export function buildTimeline(caseId: string): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const h of db.prepare("SELECT * FROM case_status_history WHERE case_id = ?").all(caseId) as unknown as CaseStatusHistoryRow[]) {
    items.push({ at: h.changed_at, kind: "status", label: `狀態 ${h.from_status ?? "—"} → ${h.to_status}`, meta: h });
  }
  for (const u of db.prepare("SELECT * FROM case_updates WHERE case_id = ?").all(caseId) as unknown as CaseUpdateRow[]) {
    items.push({ at: u.created_at, kind: "update", label: `進度：${u.body}`, meta: u });
  }
  for (const b of db.prepare("SELECT * FROM case_blockers WHERE case_id = ?").all(caseId) as unknown as CaseBlockerRow[]) {
    items.push({ at: b.started_at ?? b.created_at, kind: "blocker_start", label: `登記卡關：${b.reason_category}`, meta: b });
    if (b.ended_at) items.push({ at: b.ended_at, kind: "blocker_end", label: `結束卡關：${b.reason_category}`, meta: b });
  }
  for (const d of db.prepare("SELECT * FROM case_decisions WHERE case_id = ?").all(caseId) as unknown as CaseDecisionRow[]) {
    items.push({
      at: d.decided_at ?? d.created_at,
      kind: "decision",
      label: `決定：${d.decision}${d.rework_reason ? `（${d.rework_reason}）` : ""}`,
      meta: d,
    });
  }
  for (const e of db
    .prepare(
      `SELECT e.*, el.phase FROM evidences e JOIN evidence_links el ON el.evidence_id = e.id
       WHERE el.target_type = 'case' AND el.target_id = ? AND el.removed_at IS NULL`,
    )
    .all(caseId) as unknown as EvidenceRow[]) {
    items.push({
      at: e.uploaded_at ?? e.created_at,
      kind: "evidence",
      label: `上傳照片（${e.phase}${e.voided ? "，已作廢" : ""}）`,
      meta: e,
    });
  }
  items.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return items;
}

function generateCaseNo(c: CreateCaseInput): string {
  const nowDate = new Date();
  const yyyy = nowDate.getFullYear();
  const mm = String(nowDate.getMonth() + 1).padStart(2, "0");
  const dd = String(nowDate.getDate()).padStart(2, "0");
  const datePart = `${yyyy}${mm}${dd}`;

  let areaCode = "";
  if (c.location_code && String(c.location_code).trim()) {
    areaCode = String(c.location_code).trim();
  } else if (c.location_id && String(c.location_id).trim()) {
    const loc = db
      .prepare("SELECT drawing_code, name FROM locations WHERE id = ?")
      .get(String(c.location_id).trim()) as { drawing_code: string | null; name: string | null } | undefined;
    if (loc?.drawing_code) areaCode = String(loc.drawing_code).trim();
  } else if (c.location_detail && String(c.location_detail).trim()) {
    const cleaned = String(c.location_detail).replace(/^區域:\s*/, "").trim();
    const m = cleaned.match(/^([A-Za-z][A-Za-z0-9-]{0,10})\b/);
    if (m) areaCode = m[1];
  }
  areaCode = areaCode.replace(/\s+/g, "") || "NA";

  const prefix = `${datePart}-${areaCode}-`;
  const existing = db
    .prepare("SELECT case_no FROM cases WHERE case_no LIKE ?")
    .all(`${prefix}%`) as { case_no: string }[];

  let maxSeq = 0;
  for (const row of existing) {
    const suffix = row.case_no.slice(prefix.length);
    const n = parseInt(suffix, 10);
    if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
}

export function listCases(query: ListCasesQuery, reqActor: ActorInfo | null) {
  const { project_id, status, engineer_id, emergency, tab, visibility } = query;
  const where: string[] = [];
  const params: Array<string | number> = [];
  const today = taipeiToday();

  if (project_id) { where.push("tenant_id = ?"); params.push(project_id); }
  if (visibility) { where.push("visibility = ?"); params.push(visibility); }
  if (!reqActor) {
    where.push("visibility = 'shared'");
  } else if (reqActor.external) {
    where.push(
      `(responsible_engineer_id = ? OR id IN (
        SELECT hc.case_id FROM handover_cases hc
        JOIN handover_assignees ha ON ha.handover_id = hc.handover_id
        WHERE hc.removed_at IS NULL AND ha.engineer_id = ?))`,
    );
    params.push(reqActor.actor, reqActor.actor);
  } else if (reqActor.role === "engineer") {
    where.push("responsible_engineer_id = ?");
    params.push(reqActor.actor);
  } else if (reqActor.role === "third_party") {
    where.push("(visibility = 'shared' OR entered_by = ?)");
    params.push(reqActor.actor);
  }

  if (status) { where.push("status = ?"); params.push(status); }
  if (engineer_id) { where.push("responsible_engineer_id = ?"); params.push(engineer_id); }
  if (emergency === "1" || emergency === "true") {
    where.push("(is_emergency = 1 OR priority IN ('urgent','急'))");
  }

  if (tab === "overdue") {
    where.push("due_date IS NOT NULL AND substr(due_date, 1, 10) < ?");
    where.push(`status IN (${OVERDUE_ELIGIBLE_STATUSES_SQL})`);
    params.push(today);
  } else if (tab === "today") {
    where.push("substr(due_date, 1, 10) = ?");
    where.push(`status NOT IN (${CLOSED_STATUSES_SQL})`);
    params.push(today);
  } else if (tab === "returned") {
    where.push(`id IN (SELECT case_id FROM case_decisions WHERE decision = 'return') AND status = 'processing'`);
  } else if (tab === "stale") {
    where.push("status IN ('processing','submitted')");
  } else if (tab === "open") {
    where.push(`status NOT IN (${CLOSED_STATUSES_SQL})`);
  }

  const parsedLimit = query.limit !== undefined && query.limit !== "" ? Number(query.limit) : NaN;
  const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(500, Math.floor(parsedLimit)) : null;
  const parsedOffset = query.offset !== undefined && query.offset !== "" ? Number(query.offset) : NaN;
  const parsedPage = query.page !== undefined && query.page !== "" ? Number(query.page) : NaN;
  const offset =
    Number.isFinite(parsedOffset) && parsedOffset >= 0
      ? Math.floor(parsedOffset)
      : limit !== null && Number.isFinite(parsedPage) && parsedPage >= 1
        ? (Math.floor(parsedPage) - 1) * limit
        : 0;

  const whereSql = where.length ? ` WHERE ${where.join(" AND ")}` : "";
  let total = 0;
  let sql = `SELECT * FROM cases${whereSql} ORDER BY updated_at DESC, case_no DESC`;
  const sqlParams: Array<string | number> = [...params];
  if (tab !== "stale") {
    const countRow = db.prepare(`SELECT COUNT(*) AS n FROM cases${whereSql}`).get(...params) as { n: number } | undefined;
    total = countRow?.n ?? 0;
    if (limit !== null) {
      sql += " LIMIT ? OFFSET ?";
      sqlParams.push(limit, offset);
    } else {
      sql += " LIMIT 2000";
    }
  } else {
    sql += " LIMIT 2000";
  }

  let rows = db.prepare(sql).all(...sqlParams) as unknown as CaseRow[];
  const activityMap = getLastActivityMap(rows.map((c) => c.id));
  if (tab === "stale") {
    rows = rows.filter((c) => isStaleNeedingReview(c, activityMap.get(c.id)));
    total = rows.length;
    if (limit !== null) {
      rows = rows.slice(offset, offset + limit);
    }
  }

  const locationMetaMap = getPrimaryLocationMetaMap();
  const blockerCountMap = getActiveBlockerCountMap();
  const evidenceCountMap = getEvidenceCountsMap();
  const handoverMap = new Map<string, { ids: string[]; names: string[] }>();
  const externalHandoverDateMap = new Map<string, string>();
  for (const row of db
    .prepare(
      `SELECT hc.case_id, h.id AS handover_id, h.name AS handover_name, h.status AS handover_status, h.handover_date, hc.result
       FROM handover_cases hc
       JOIN handovers h ON h.id = hc.handover_id
       WHERE hc.in_scope = 1 AND hc.removed_at IS NULL AND h.status != 'cancelled'
       ORDER BY h.created_at DESC`,
    )
    .all() as Array<{
    case_id: string;
    handover_id: string;
    handover_name: string;
    handover_status: string;
    handover_date: string | null;
    result: string | null;
  }>) {
    const entry = handoverMap.get(row.case_id) ?? { ids: [], names: [] };
    entry.ids.push(row.handover_id);
    entry.names.push(row.handover_name);
    handoverMap.set(row.case_id, entry);
    if (
      row.handover_status === "completed" &&
      row.result === "pass" &&
      row.handover_date &&
      !externalHandoverDateMap.has(row.case_id)
    ) {
      externalHandoverDateMap.set(row.case_id, String(row.handover_date).slice(0, 10));
    }
  }

  const enriched = rows.map((c) => {
    const ev = evidenceCountMap.get(c.id) ?? { before: 0, during: 0, after: 0, other: 0 };
    const locMeta = locationMetaMap.get(c.id);
    return {
      ...c,
      primary_location_id: locMeta?.id ?? null,
      primary_location_name: locMeta?.name ?? null,
      primary_location_code: locMeta?.drawing_code ?? null,
      primary_location_aliases: locMeta?.aliases ?? null,
      active_blocker_count: blockerCountMap.get(c.id) ?? 0,
      before_photo_count: ev.before,
      after_photo_count: ev.after,
      last_activity_at: activityMap.get(c.id) ?? c.created_at,
      handover_ids: handoverMap.get(c.id)?.ids ?? [],
      handover_names: handoverMap.get(c.id)?.names ?? [],
      external_handover_date: externalHandoverDateMap.get(c.id) ?? null,
    };
  });

  return { data: enriched, count: enriched.length, total, limit, offset };
}

export function createCase(body: CreateCaseInput, creator: ActorInfo | null): CaseRow {
  if (!creator) {
    throw new CaseServiceError(401, "unauthorized", "需登入後建立案件");
  }
  const c: CreateCaseInput = {
    ...body,
    entered_by: creator.actor,
    visibility: body.visibility ?? (creator.role === "third_party" ? "shared" : "internal"),
  };
  if (!c.description || !String(c.description).trim()) {
    throw new CaseServiceError(422, "validation_failed", "description required");
  }
  const id = `case_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const caseNo = c.case_no ? String(c.case_no).trim() : generateCaseNo(c);
  const now = ts();
  const initialStatus = c.status ?? "new";
  if (!isValidInitialCaseStatus(initialStatus)) {
    throw new CaseServiceError(422, "validation_failed", `不合法的初始案件狀態: ${initialStatus}`);
  }

  return withTx(() => {
    db.prepare(
      `INSERT INTO cases (id, tenant_id, case_no, case_type, trade_id, symptom_id, cause_id, classification_source, priority, initial_due_date, due_date, is_emergency, emergency_suggested, description, improvement_method, remark, status, source_batch_id, external_ref, location_detail, no_before_photo_reason, reporter_party_id, reporter_person_id, occurred_at, reported_at, responsible_engineer_id, contractor_party_id, contractor_contact_id, responsible_party_id, asset_tag, contractor_reported_at, submitted_at, internally_closed_at, externally_closed_at, lifecycle_stage, visibility, entered_by, on_behalf_of, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      id, c.tenant_id ?? "t_demo", caseNo, c.case_type ?? "missing",
      c.trade_id ?? null, c.symptom_id ?? null, c.cause_id ?? null, c.classification_source ?? "manual",
      c.priority ?? "general", c.initial_due_date ?? null, c.due_date ?? null,
      c.is_emergency ? 1 : 0, c.emergency_suggested ? 1 : 0, String(c.description).trim(),
      c.improvement_method ?? null, c.remark ?? null, initialStatus,
      c.source_batch_id ?? null, c.external_ref ?? null, c.location_detail ?? null,
      c.no_before_photo_reason ?? null, c.reporter_party_id ?? null, c.reporter_person_id ?? null,
      c.occurred_at ?? null, now, c.responsible_engineer_id ?? null, c.contractor_party_id ?? null,
      c.contractor_contact_id ?? null, c.responsible_party_id ?? null, c.asset_tag ?? null,
      c.contractor_reported_at ?? null, c.submitted_at ?? null, c.internally_closed_at ?? null,
      c.externally_closed_at ?? null, c.lifecycle_stage ?? null, c.visibility ?? "internal",
      c.entered_by ?? null, c.on_behalf_of ?? null, now, now,
    );

    db.prepare("INSERT INTO case_status_history (id, case_id, from_status, to_status, changed_by, changed_at, created_at) VALUES (?,?,?,?,?,?,?)").run(
      `hist_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, id, null, initialStatus, c.entered_by ?? "system", now, now,
    );

    audit(c.entered_by ?? "system", "case", id, "created", null, initialStatus, null);
    return getCaseOrThrow(id);
  });
}

export function getCaseDetail(id: string, viewer: ActorInfo | null) {
  const c = getCaseOrThrow(id);
  if (!viewer && c.visibility !== "shared") {
    throw new CaseServiceError(403, "forbidden", "需登入後檢視");
  }
  if (viewer?.external && !canExternalAccessCase(viewer.actor, c.id)) {
    throw new CaseServiceError(403, "forbidden", "僅能檢視派給自己的案件");
  }

  const locations = db.prepare(
    `SELECT cl.*, l.drawing_code, l.name AS location_name, l.location_type, l.parent_id, l.nearest_location_id
     FROM case_locations cl JOIN locations l ON l.id = cl.location_id
     WHERE cl.case_id = ? AND cl.removed_at IS NULL
     ORDER BY cl.is_primary DESC`,
  ).all(id) as unknown as CaseLocationRow[];

  const updates = db.prepare("SELECT * FROM case_updates WHERE case_id = ? ORDER BY created_at DESC LIMIT 50").all(id) as unknown as CaseUpdateRow[];
  const blockers = db.prepare("SELECT * FROM case_blockers WHERE case_id = ? ORDER BY created_at DESC").all(id) as unknown as CaseBlockerRow[];
  const decisions = db.prepare("SELECT * FROM case_decisions WHERE case_id = ? ORDER BY decided_at DESC LIMIT 20").all(id) as unknown as CaseDecisionRow[];
  const history = db.prepare("SELECT * FROM case_status_history WHERE case_id = ? ORDER BY created_at DESC").all(id) as unknown as CaseStatusHistoryRow[];
  const evidences = db.prepare(
    `SELECT e.*, el.phase, el.is_representative, el.caption, el.sort_order
     FROM evidences e JOIN evidence_links el ON el.evidence_id = e.id
     WHERE el.target_type = 'case' AND el.target_id = ? AND el.removed_at IS NULL
     ORDER BY el.sort_order, e.uploaded_at`,
  ).all(id) as unknown as EvidenceRow[];
  const related = db.prepare("SELECT * FROM case_relations WHERE case_id = ? OR related_case_id = ?").all(id, id);
  const audit_logs = db.prepare(
    `SELECT * FROM audit_logs
     WHERE (entity_type = 'case' AND entity_id = ?)
        OR (entity_type IN ('case_decision','case_blocker','evidence','case_location') AND entity_id = ?)
     ORDER BY occurred_at DESC LIMIT 100`,
  ).all(id, id);
  const timeline = buildTimeline(id);

  const primaryLoc = locations.find((l) => l.is_primary) ?? locations[0] ?? null;
  const primary_location_name = primaryLoc
    ? [primaryLoc.drawing_code, primaryLoc.location_name].filter(Boolean).join(" ")
    : null;

  const handoverRows = db
    .prepare(
      `SELECT hc.handover_id AS id, COALESCE(h.name, CASE WHEN hc.handover_id = 'ho_demo' THEN '舊版示範點交（唯讀）' ELSE hc.handover_id END) AS name, h.status, h.handover_date, hc.result, hc.note FROM handover_cases hc LEFT JOIN handovers h ON h.id = hc.handover_id
       WHERE hc.case_id = ? AND hc.in_scope = 1 AND hc.removed_at IS NULL AND (h.status IS NULL OR h.status != 'cancelled')
       ORDER BY h.handover_date DESC, h.created_at DESC`,
    )
    .all(id) as Array<{ id: string; name: string; status: string; handover_date: string | null; result: string | null }>;
  const handover_ids = handoverRows.map((r) => r.id);
  const handover_names = handoverRows.map((r) => r.name);
  const activeHandover = handoverRows.find((r) => r.status === "planned" && r.id !== "ho_demo") ?? null;
  const completedHandover = handoverRows.find((r) => r.status === "completed" && r.result === "pass" && r.id !== "ho_demo") ?? null;

  return {
    ...c,
    primary_location_name,
    locations,
    updates,
    blockers,
    decisions,
    history,
    evidences,
    related,
    audit_logs,
    timeline,
    handover_ids,
    handover_names,
    active_handover_id: activeHandover?.id ?? null,
    active_handover_name: activeHandover?.name ?? null,
    active_handover_draft_result: activeHandover?.result ?? null,
    completed_handover_id: completedHandover?.id ?? null,
    external_handover_date: completedHandover?.handover_date ? String(completedHandover.handover_date).slice(0, 10) : null,
  };
}

export function exportCase(id: string) {
  const c = getCaseOrThrow(id);
  const locations = db.prepare(
    `SELECT cl.*, l.drawing_code, l.name AS location_name, l.location_type, l.parent_id, l.nearest_location_id
     FROM case_locations cl JOIN locations l ON l.id = cl.location_id
     WHERE cl.case_id = ? AND cl.removed_at IS NULL
     ORDER BY cl.is_primary DESC`,
  ).all(id) as unknown as CaseLocationRow[];

  const evidences = db.prepare(
    `SELECT e.*, el.phase, el.is_representative, el.caption, el.sort_order
     FROM evidences e JOIN evidence_links el ON el.evidence_id = e.id
     WHERE el.target_type = 'case' AND el.target_id = ? AND el.removed_at IS NULL
     ORDER BY el.sort_order, e.uploaded_at`,
  ).all(id) as unknown as EvidenceRow[];

  const photos = evidences
    .filter((e) => ["before", "during", "after"].includes(e.phase) && !e.voided)
    .map((e) => ({
      evidence_id: e.id,
      phase: e.phase,
      is_representative: !!e.is_representative,
      caption: e.caption,
      file_url: `/api/evidence/${encodeURIComponent(e.id)}/file`,
      file_hash: e.file_hash,
      taken_at: e.taken_at,
    }));

  const audit_logs = db.prepare(
    `SELECT * FROM audit_logs
     WHERE (entity_type = 'case' AND entity_id = ?)
        OR (entity_type IN ('case_decision','case_blocker','evidence','case_location') AND entity_id = ?)
     ORDER BY occurred_at DESC LIMIT 100`,
  ).all(id, id);

  const primaryLoc = locations.find((l) => l.is_primary) ?? locations[0] ?? null;
  const handoverRows = db
    .prepare(
      `SELECT h.id, h.name FROM handover_cases hc JOIN handovers h ON h.id = hc.handover_id
       WHERE hc.case_id = ? AND hc.in_scope = 1 AND hc.removed_at IS NULL AND h.status != 'cancelled'
       ORDER BY h.created_at DESC`,
    )
    .all(id) as Array<{ id: string; name: string }>;

  return {
    template: "default_v1",
    exported_at: new Date().toISOString(),
    case: {
      case_no: c.case_no,
      case_type: c.case_type,
      description: c.description,
      improvement_method: c.improvement_method,
      remark: c.remark,
      status: c.status,
      status_label: STATUS_LABEL_SET[c.status] ?? c.status,
      priority: c.priority,
      is_emergency: !!c.is_emergency,
      emergency_suggested: !!c.emergency_suggested,
      initial_due_date: c.initial_due_date,
      due_date: c.due_date,
      occurred_at: c.occurred_at,
      reported_at: c.reported_at,
      reporter_party_id: c.reporter_party_id,
      reporter_person_id: c.reporter_person_id,
      responsible_engineer_id: c.responsible_engineer_id,
      contractor_party_id: c.contractor_party_id,
      contractor_contact_id: c.contractor_contact_id,
      responsible_party_id: c.responsible_party_id,
      no_before_photo_reason: c.no_before_photo_reason,
      location: primaryLoc ? { id: primaryLoc.location_id, name: primaryLoc.location_name, drawing_code: primaryLoc.drawing_code, location_type: primaryLoc.location_type } : null,
      location_detail: c.location_detail,
      external_ref: c.external_ref,
      source_batch_id: c.source_batch_id,
    },
    photos,
    timeline: buildTimeline(id),
    audit_logs,
    handover_ids: handoverRows.map((r) => r.id),
    handover_names: handoverRows.map((r) => r.name),
  };
}

export function patchCase(id: string, p: PatchCaseInput, actor: string): CaseRow {
  const c = getCaseOrThrow(id);
  const isVisibilityOnly = p.visibility !== undefined && Object.keys(p).every((k) => k === "visibility");
  if (isClosedCaseStatus(c.status) && !isVisibilityOnly) {
    throw new CaseServiceError(409, "case_locked", "已外部結案或合併，不可修改");
  }
  if (!actorCanEditCase(actor, c)) {
    throw new CaseServiceError(403, "forbidden", "工程師僅可編輯負責自己的案件");
  }

  const sets: string[] = [];
  const vals: Array<string | number | null> = [];
  const cols: Array<[keyof PatchCaseInput, string]> = [
    ["description", "description"], ["improvement_method", "improvement_method"], ["remark", "remark"],
    ["trade_id", "trade_id"], ["symptom_id", "symptom_id"], ["cause_id", "cause_id"],
    ["due_date", "due_date"], ["initial_due_date", "initial_due_date"], ["priority", "priority"],
    ["is_emergency", "is_emergency"], ["no_before_photo_reason", "no_before_photo_reason"],
    ["contractor_reported_at", "contractor_reported_at"],
    ["responsible_party_id", "responsible_party_id"], ["responsible_engineer_id", "responsible_engineer_id"],
    ["contractor_party_id", "contractor_party_id"], ["contractor_contact_id", "contractor_contact_id"],
    ["asset_tag", "asset_tag"], ["lifecycle_stage", "lifecycle_stage"], ["visibility", "visibility"],
    ["location_detail", "location_detail"], ["on_behalf_of", "on_behalf_of"],
  ];
  for (const [key, col] of cols) {
    if (p[key] !== undefined) {
      sets.push(`${col} = ?`);
      vals.push(key === "is_emergency" ? (p[key] ? 1 : 0) : (p[key] as string | number | null));
    }
  }
  if (sets.length) {
    withTx(() => {
      if (p.visibility !== undefined && p.visibility !== c.visibility) {
        audit(actor, "case", id, "visibility_change", c.visibility, p.visibility, p.reason ?? null);
      }
      if (p.due_date !== undefined && p.due_date !== c.due_date) {
        audit(actor, "case", id, "due_date_change", c.due_date, p.due_date, p.reason ?? null);
      }
      if (p.responsible_engineer_id !== undefined && p.responsible_engineer_id !== c.responsible_engineer_id) {
        audit(actor, "case", id, "engineer_change", c.responsible_engineer_id, p.responsible_engineer_id, p.reason ?? null);
      }
      if (p.contractor_party_id !== undefined && p.contractor_party_id !== c.contractor_party_id) {
        audit(actor, "case", id, "contractor_change", c.contractor_party_id, p.contractor_party_id, p.reason ?? null);
      }
      sets.push("updated_at = ?");
      vals.push(ts());
      db.prepare(`UPDATE cases SET ${sets.join(", ")} WHERE id = ?`).run(...vals, id);
    });
  }
  return getCaseOrThrow(id);
}

export function assignCase(id: string, p: AssignCaseInput, actorId: string) {
  const c = getCaseOrThrow(id);
  if (c.status !== "new" && c.status !== "pending_triage" && c.status !== "returned_triage" && c.status !== "processing") {
    throw new CaseServiceError(409, "invalid_transition", undefined, { current: c.status });
  }

  const now = ts();
  const sets: string[] = ["updated_at = ?"];
  const vals: Array<string | number | null> = [now];
  if (p.responsible_engineer_id !== undefined) { sets.push("responsible_engineer_id = ?"); vals.push(p.responsible_engineer_id); }
  if (p.contractor_party_id !== undefined) { sets.push("contractor_party_id = ?"); vals.push(p.contractor_party_id); }
  if (p.contractor_contact_id !== undefined) { sets.push("contractor_contact_id = ?"); vals.push(p.contractor_contact_id); }
  if (p.responsible_party_id !== undefined) { sets.push("responsible_party_id = ?"); vals.push(p.responsible_party_id); }
  if (p.trade_id !== undefined) { sets.push("trade_id = ?"); vals.push(p.trade_id); }
  if (p.symptom_id !== undefined) { sets.push("symptom_id = ?"); vals.push(p.symptom_id); }
  if (p.improvement_method !== undefined) { sets.push("improvement_method = ?"); vals.push(p.improvement_method); }
  if (p.due_date !== undefined) {
    sets.push("due_date = ?"); vals.push(p.due_date);
    if (!c.initial_due_date) { sets.push("initial_due_date = ?"); vals.push(p.due_date); }
  }
  if (p.priority !== undefined) { sets.push("priority = ?"); vals.push(p.priority); }
  if (p.is_emergency !== undefined) { sets.push("is_emergency = ?"); vals.push(p.is_emergency ? 1 : 0); }
  vals.push(id);

  const signoffNote = p.signoff_note ? String(p.signoff_note).trim() : null;
  const isInitialSignoff = c.status === "new" || c.status === "pending_triage" || c.status === "returned_triage";

  return withTx(() => {
    db.prepare(`UPDATE cases SET ${sets.join(", ")} WHERE id = ?`).run(...vals);
    if (isInitialSignoff) {
      db.prepare(
        `INSERT INTO case_decisions (id, case_id, decision, source, rework_reason, attributed_party_id, attribution_status, handover_case_id, reason, decided_by, on_behalf_of, decided_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).run(
        `dec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        id, "approve", "triage", null, null, "assigned", null,
        signoffNote ?? "工程主管確認簽核進入追蹤", actorId, p.on_behalf_of ?? null, now, now, now,
      );
      audit(actorId, "case", id, "manager_approve_tracking", c.status, p.responsible_engineer_id ?? "processing", signoffNote);
    } else {
      audit(actorId, "case", id, "assign", null, p.responsible_engineer_id ?? null, signoffNote);
    }
    return updateCaseStatus(id, "processing", actorId);
  });
}

export function rejectCase(id: string, p: RejectCaseInput, actorId: string) {
  const c = getCaseOrThrow(id);
  if (c.status !== "new" && c.status !== "pending_triage" && c.status !== "returned_triage") {
    throw new CaseServiceError(409, "invalid_transition", "僅待簽核階段可執行退回或作廢", { current: c.status });
  }
  const action = p.action === "void" ? "void" : "return";
  const reason = String(p.reason ?? "").trim();
  if (!reason) {
    throw new CaseServiceError(422, "validation_failed", "請填寫退回或作廢原因");
  }

  const now = ts();
  const nextStatus = action === "void" ? "voided" : "returned_triage";

  return withTx(() => {
    db.prepare(
      `INSERT INTO case_decisions (id, case_id, decision, source, rework_reason, attributed_party_id, attribution_status, handover_case_id, reason, decided_by, on_behalf_of, decided_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      `dec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      id, action === "void" ? "void" : "return", "triage",
      action === "void" ? "主管作廢" : "簽核退回補件",
      null, "assigned", null, reason, actorId, p.on_behalf_of ?? null, now, now, now,
    );
    audit(actorId, "case_decision", id, action === "void" ? "manager_void_case" : "manager_reject_return", c.status, nextStatus, reason);

    const updated = updateCaseStatus(id, nextStatus, actorId);
    if (nextStatus === "voided") {
      removeCaseFromPlannedHandovers(id, actorId, "案件作廢自動移出");
    }
    return updated;
  });
}

export function submitCase(id: string, p: SubmitCaseInput, subActor: string) {
  const c = getCaseOrThrow(id);
  if (c.status !== "processing") {
    throw new CaseServiceError(409, "invalid_transition", undefined, { current: c.status });
  }
  if (!actorCanEditCase(subActor, c)) {
    throw new CaseServiceError(403, "forbidden", "工程師僅可提交負責自己的案件");
  }
  const noBeforeReason =
    p.no_before_photo_reason !== undefined
      ? String(p.no_before_photo_reason).trim() || null
      : c.no_before_photo_reason;

  const before = db.prepare(
    `SELECT e.id, el.phase FROM evidence_links el JOIN evidences e ON e.id = el.evidence_id
     WHERE el.target_type = 'case' AND el.target_id = ? AND el.phase = 'before' AND el.removed_at IS NULL AND e.voided = 0`,
  ).all(id);
  const after = db.prepare(
    `SELECT e.id, el.phase FROM evidence_links el JOIN evidences e ON e.id = el.evidence_id
     WHERE el.target_type = 'case' AND el.target_id = ? AND el.phase = 'after' AND el.removed_at IS NULL AND e.voided = 0`,
  ).all(id);

  if (!(before.length > 0 || !!noBeforeReason)) {
    throw new CaseServiceError(422, "missing_evidence", "缺少改善前照片或改善前照片略過理由", { missing: ["before"] });
  }
  if (after.length === 0) {
    throw new CaseServiceError(422, "missing_evidence", "缺少改善後照片", { missing: ["after"] });
  }

  return withTx(() => {
    if (p.no_before_photo_reason !== undefined || p.contractor_reported_at !== undefined) {
      const sets: string[] = ["updated_at = ?"];
      const vals: Array<string | number | null> = [ts()];
      if (p.no_before_photo_reason !== undefined) {
        sets.push("no_before_photo_reason = ?");
        vals.push(noBeforeReason);
      }
      if (p.contractor_reported_at !== undefined) {
        sets.push("contractor_reported_at = ?");
        vals.push(p.contractor_reported_at || null);
      }
      vals.push(id);
      db.prepare(`UPDATE cases SET ${sets.join(", ")} WHERE id = ?`).run(...vals);
    }
    return updateCaseStatus(id, "submitted", subActor);
  });
}

export function internalCloseCase(id: string, p: InternalCloseInput, actor: string) {
  const c = getCaseOrThrow(id);
  if (c.status !== "submitted") {
    throw new CaseServiceError(409, "invalid_transition", undefined, { current: c.status });
  }
  const causeId = p.cause_id ?? c.cause_id;
  if (!causeId) {
    throw new CaseServiceError(422, "validation_failed", "內部結案需要 cause_id（原因分類）");
  }

  return withTx(() => {
    const now = ts();
    if (causeId !== c.cause_id) {
      db.prepare("UPDATE cases SET cause_id = ?, updated_at = ? WHERE id = ?").run(causeId, now, id);
    }
    db.prepare(
      `INSERT INTO case_decisions (id, case_id, decision, source, rework_reason, attributed_party_id, attribution_status, handover_case_id, reason, decided_by, on_behalf_of, decided_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      `dec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      id, "approve", "internal", null, null, "assigned", null,
      p.reason ?? null, actor, p.on_behalf_of ?? null, now, now, now,
    );
    audit(actor, "case_decision", id, "internal_close", null, String(causeId), p.reason ?? null);
    return updateCaseStatus(id, "internally_closed", actor);
  });
}

export function returnCase(id: string, p: ReturnCaseInput, actor: string) {
  const c = getCaseOrThrow(id);
  if (c.status !== "submitted") {
    throw new CaseServiceError(409, "invalid_transition", undefined, { current: c.status });
  }

  const now = ts();
  return withTx(() => {
    db.prepare(
      `INSERT INTO case_decisions (id, case_id, decision, source, rework_reason, attributed_party_id, attribution_status, handover_case_id, reason, decided_by, on_behalf_of, decided_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      `dec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      id, "return", "internal", p.rework_reason ?? null,
      p.attributed_party_id ?? c.responsible_party_id, p.attribution_status ?? "assigned",
      null, p.reason ?? null, actor, p.on_behalf_of ?? null, now, now, now,
    );
    audit(actor, "case_decision", id, "return", null, "processing", p.reason ?? p.rework_reason ?? null);
    return updateCaseStatus(id, "processing", actor);
  });
}

export function mergeCase(id: string, p: MergeCaseInput, actorId: string) {
  const c = getCaseOrThrow(id);
  if (isClosedCaseStatus(c.status)) {
    throw new CaseServiceError(409, "case_locked", "已外部結案或合併");
  }
  const dupId = p.duplicate_of_case_id;
  if (!dupId) {
    throw new CaseServiceError(422, "validation_failed", "duplicate_of_case_id required");
  }

  return withTx(() => {
    db.prepare("INSERT INTO case_relations (id, case_id, related_case_id, relation_type, created_at) VALUES (?,?,?,?,?)").run(
      `rel_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, id, dupId, "duplicate_of", ts(),
    );
    const updated = updateCaseStatus(id, "merged", actorId);
    removeCaseFromPlannedHandovers(id, actorId, "案件合併自動移出");
    return updated;
  });
}

export function addCaseUpdate(id: string, p: AddUpdateInput, updActor: string) {
  const c = getCaseOrThrow(id);
  if (isClosedCaseStatus(c.status)) {
    throw new CaseServiceError(409, "case_locked", "已外部結案或合併，不可新增進度");
  }
  if (!actorCanEditCase(updActor, c)) {
    throw new CaseServiceError(403, "forbidden", "工程師僅可編輯負責自己的案件");
  }
  if (!p.body || !String(p.body).trim()) {
    throw new CaseServiceError(422, "validation_failed", "updates.body required");
  }

  const updId = `upd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = ts();
  const body = String(p.body).trim();
  withTx(() => {
    db.prepare(
      "INSERT INTO case_updates (id, case_id, body, visibility, entered_by, on_behalf_of, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
    ).run(updId, id, body, p.visibility ?? c.visibility, updActor, p.on_behalf_of ?? null, now, now);
    db.prepare("UPDATE cases SET updated_at = ? WHERE id = ?").run(now, id);
  });
  return { id: updId, case_id: id, body, created_at: now };
}

export function addCaseBlocker(id: string, p: AddBlockerInput, blkActor: string) {
  const c = getCaseOrThrow(id);
  if (c.status !== "processing") {
    throw new CaseServiceError(409, "invalid_state", "僅處理中可登記卡關", { current: c.status });
  }
  if (!actorCanEditCase(blkActor, c)) {
    throw new CaseServiceError(403, "forbidden", "工程師僅可編輯負責自己的案件");
  }
  if (!p.reason_category) {
    throw new CaseServiceError(422, "validation_failed", "reason_category required");
  }

  const bId = `blk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = ts();
  withTx(() => {
    db.prepare(
      `INSERT INTO case_blockers (id, case_id, reason_category, blocked_by_party_id, blocked_by_trade_id, started_at, expected_resume_date, ended_at, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,NULL,?,?,?)`,
    ).run(bId, id, String(p.reason_category), p.blocked_by_party_id ?? null, p.blocked_by_trade_id ?? null, now, p.expected_resume_date ?? null, p.note ?? null, now, now);
    db.prepare("UPDATE cases SET updated_at = ? WHERE id = ?").run(now, id);
    audit(blkActor, "case_blocker", id, "blocker_start", null, p.reason_category ?? null, p.note ?? null);
  });

  return {
    id: bId,
    case_id: id,
    reason_category: p.reason_category,
    blocked_by_party_id: p.blocked_by_party_id ?? null,
    blocked_by_trade_id: p.blocked_by_trade_id ?? null,
    expected_resume_date: p.expected_resume_date ?? null,
    note: p.note ?? null,
    started_at: now,
  };
}

export function endCaseBlocker(id: string, bid: string, blkEndActor: string) {
  const b = db.prepare("SELECT * FROM case_blockers WHERE id = ? AND case_id = ?").get(bid, id) as CaseBlockerRow | undefined;
  if (!b) throw new CaseServiceError(404, "not_found");
  if (b.ended_at) throw new CaseServiceError(409, "already_ended");
  const blkEndCase = getCaseOrThrow(id);
  if (!actorCanEditCase(blkEndActor, blkEndCase)) {
    throw new CaseServiceError(403, "forbidden", "工程師僅可編輯負責自己的案件");
  }

  const now = ts();
  withTx(() => {
    db.prepare("UPDATE case_blockers SET ended_at = ?, updated_at = ? WHERE id = ?").run(now, now, bid);
    db.prepare("UPDATE cases SET updated_at = ? WHERE id = ?").run(now, id);
    audit(blkEndActor, "case_blocker", id, "blocker_end", b.reason_category, null, null);
  });
  return { ...b, ended_at: now };
}

export function linkCaseEvidence(id: string, p: EvidenceLinkInput, evActor: string) {
  const c = getCaseOrThrow(id);
  if (isClosedCaseStatus(c.status)) {
    throw new CaseServiceError(409, "case_locked", "已外部結案或合併");
  }
  if (!actorCanEditCase(evActor, c)) {
    throw new CaseServiceError(403, "forbidden", "工程師僅可編輯負責自己的案件");
  }
  if (!p.evidence_id) {
    throw new CaseServiceError(422, "validation_failed", "evidence_id required");
  }
  const phase = p.phase && ["before", "during", "after", "other"].includes(p.phase) ? p.phase : "other";
  db.prepare(
    `INSERT INTO evidence_links (evidence_id, target_type, target_id, phase, is_representative, caption, sort_order, removed_at, removed_by)
     VALUES (?,?,?,?,?,?,?,NULL,NULL)
     ON CONFLICT(evidence_id, target_type, target_id)
     DO UPDATE SET phase = excluded.phase, is_representative = excluded.is_representative, caption = excluded.caption, removed_at = NULL, removed_by = NULL`,
  ).run(p.evidence_id, "case", id, phase, p.is_representative ? 1 : 0, p.caption ?? null, 0);
  return { evidence_id: p.evidence_id, target_id: id, phase };
}
