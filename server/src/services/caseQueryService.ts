import { db } from "../db.js";
import type { ActorInfo } from "../auth.js";
import { AppError } from "../lib/appError.js";
import {
  getActiveBlockerCountMap,
  getEvidenceCountsMap,
  getLastActivityMap,
  getPrimaryLocationMetaMap,
  isStaleNeedingReview,
  taipeiToday,
} from "../lib/activity.js";
import {
  CLOSED_STATUSES_SQL,
  OVERDUE_ELIGIBLE_STATUSES_SQL,
} from "../lib/caseStatuses.js";
import { parseAvatarConfigJson, type AvatarConfig } from "../lib/avatarCatalog.js";
import {
  assertCanViewCase,
  buildCaseVisibilityWhere,
  canViewInternalNotes,
} from "./accessPolicy.js";
import { parseBoardMetadataJson } from "./evidenceService.js";

const STATUS_LABEL_SET: Record<string, string> = {
  new: "新案件",
  processing: "處理中",
  submitted: "待內部驗證",
  internally_closed: "待外部確認",
  externally_closed: "已結案",
  merged: "已合併",
  returned: "已退回",
};

export class CaseServiceError extends AppError {
  constructor(status: number, code: string, message?: string, details?: Record<string, unknown>) {
    super(status, code, message, details);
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
  contractor_user_id: string | null;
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

export interface CaseLocationRow {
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

export interface CaseStatusHistoryRow {
  id: string;
  case_id: string;
  from_status: string | null;
  to_status: string;
  changed_by: string | null;
  changed_at: string;
  created_at: string;
}

export interface CaseUpdateRow {
  id: string;
  case_id: string;
  body: string;
  visibility: string;
  entered_by: string | null;
  on_behalf_of: string | null;
  created_at: string;
  updated_at: string;
}

export interface CaseBlockerRow {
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

export interface CaseDecisionRow {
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

export interface EvidenceRow {
  id: string;
  phase: string;
  is_representative: number;
  caption: string | null;
  sort_order: number;
  voided: number;
  file_hash: string | null;
  taken_at: string | null;
  uploaded_at: string | null;
  uploaded_by?: string | null;
  created_at: string;
  original_file_path?: string | null;
  watermarked_file_path?: string | null;
  board_metadata_json?: string | null;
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

export function getCaseOrThrow(id: string): CaseRow {
  const c = db.prepare("SELECT * FROM cases WHERE id = ?").get(id) as CaseRow | undefined;
  if (!c) throw new CaseServiceError(404, "not_found");
  return c;
}

export function buildTimelineFromRows(
  history: CaseStatusHistoryRow[],
  updates: CaseUpdateRow[],
  blockers: CaseBlockerRow[],
  decisions: CaseDecisionRow[],
  evidences: EvidenceRow[],
): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const h of history) {
    items.push({ at: h.changed_at, kind: "status", label: `狀態 ${h.from_status ?? "—"} → ${h.to_status}`, meta: h });
  }
  for (const u of updates) {
    items.push({ at: u.created_at, kind: "update", label: `進度：${u.body}`, meta: u });
  }
  for (const b of blockers) {
    items.push({ at: b.started_at ?? b.created_at, kind: "blocker_start", label: `登記卡關：${b.reason_category}`, meta: b });
    if (b.ended_at) items.push({ at: b.ended_at, kind: "blocker_end", label: `結束卡關：${b.reason_category}`, meta: b });
  }
  for (const d of decisions) {
    items.push({
      at: d.decided_at ?? d.created_at,
      kind: "decision",
      label: `決定：${d.decision}${d.rework_reason ? `（${d.rework_reason}）` : ""}`,
      meta: d,
    });
  }
  for (const e of evidences) {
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

export function buildTimeline(caseId: string, viewer: ActorInfo | null = null): TimelineItem[] {
  const history = db.prepare("SELECT * FROM case_status_history WHERE case_id = ?").all(caseId) as unknown as CaseStatusHistoryRow[];
  const updates = canViewInternalNotes(viewer)
    ? (db.prepare("SELECT * FROM case_updates WHERE case_id = ?").all(caseId) as unknown as CaseUpdateRow[])
    : (db
        .prepare("SELECT * FROM case_updates WHERE case_id = ? AND visibility IN ('shared', 'public')")
        .all(caseId) as unknown as CaseUpdateRow[]);
  const blockers = db.prepare("SELECT * FROM case_blockers WHERE case_id = ?").all(caseId) as unknown as CaseBlockerRow[];
  const decisions = db.prepare("SELECT * FROM case_decisions WHERE case_id = ?").all(caseId) as unknown as CaseDecisionRow[];
  const evidences = db
    .prepare(
      `SELECT e.*, el.phase FROM evidences e JOIN evidence_links el ON el.evidence_id = e.id
       WHERE el.target_type = 'case' AND el.target_id = ? AND el.removed_at IS NULL`,
    )
    .all(caseId) as unknown as EvidenceRow[];
  return buildTimelineFromRows(history, updates, blockers, decisions, evidences);
}

export function listCases(query: ListCasesQuery, reqActor: ActorInfo | null) {
  const { project_id, status, engineer_id, emergency, tab, visibility } = query;
  const where: string[] = [];
  const params: Array<string | number> = [];
  const today = taipeiToday();

  if (project_id) { where.push("tenant_id = ?"); params.push(project_id); }
  if (visibility) { where.push("visibility = ?"); params.push(visibility); }
  const vis = buildCaseVisibilityWhere(reqActor);
  where.push(vis.sql);
  params.push(...vis.params);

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
    where.push(
      `(status = 'returned_triage' OR (status = 'processing' AND id IN (SELECT case_id FROM case_decisions WHERE decision = 'return')))`,
    );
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

  const pageIds = rows.map((c) => c.id);
  const locationMetaMap = getPrimaryLocationMetaMap(pageIds);
  const blockerCountMap = getActiveBlockerCountMap(pageIds);
  const evidenceCountMap = getEvidenceCountsMap(pageIds);
  const handoverMap = new Map<string, { ids: string[]; names: string[] }>();
  const externalHandoverDateMap = new Map<string, string>();
  const engineerIds = Array.from(
    new Set(rows.map((c) => c.responsible_engineer_id).filter((id): id is string => Boolean(id))),
  );
  const engineerNameMap = new Map<string, string>();
  const engineerAvatarMap = new Map<string, AvatarConfig | null>();
  if (engineerIds.length > 0) {
    const placeholders = engineerIds.map(() => "?").join(",");
    for (const u of db
      .prepare(`SELECT id, display_name, avatar_config_json FROM users WHERE id IN (${placeholders})`)
      .all(...engineerIds) as Array<{ id: string; display_name: string | null; avatar_config_json: string | null }>) {
      const name = u.display_name?.trim();
      if (name) engineerNameMap.set(u.id, name);
      engineerAvatarMap.set(u.id, parseAvatarConfigJson(u.avatar_config_json));
    }
  }
  if (pageIds.length > 0) {
    const placeholders = pageIds.map(() => "?").join(",");
    for (const row of db
      .prepare(
        `SELECT hc.case_id, h.id AS handover_id, h.name AS handover_name, h.status AS handover_status, h.handover_date, hc.result
         FROM handover_cases hc
         JOIN handovers h ON h.id = hc.handover_id
         WHERE hc.in_scope = 1 AND hc.removed_at IS NULL AND h.status != 'cancelled'
           AND hc.case_id IN (${placeholders})
         ORDER BY h.created_at DESC`,
      )
      .all(...pageIds) as Array<{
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
  }

  const enriched = rows.map((c) => {
    const ev = evidenceCountMap.get(c.id) ?? { before: 0, during: 0, after: 0, other: 0 };
    const locMeta = locationMetaMap.get(c.id);
    return {
      ...c,
      responsible_engineer_name: c.responsible_engineer_id
        ? (engineerNameMap.get(c.responsible_engineer_id) ?? null)
        : null,
      responsible_engineer_avatar: c.responsible_engineer_id
        ? (engineerAvatarMap.get(c.responsible_engineer_id) ?? null)
        : null,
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

const USER_VALUE_AUDIT_ACTIONS = new Set([
  "engineer_change",
  "contractor_user_change",
  "manager_approve_tracking",
  "assign",
]);

export interface AuditLogWithNames {
  actor_id: string | null;
  action: string;
  old_value: string | null;
  new_value: string | null;
  actor_name: string | null;
  old_value_label: string | null;
  new_value_label: string | null;
}

export function enrichAuditLogsWithUserNames<
  T extends { actor_id: string | null; action: string; old_value: string | null; new_value: string | null },
>(rows: T[]): Array<T & Pick<AuditLogWithNames, "actor_name" | "old_value_label" | "new_value_label">> {
  if (rows.length === 0) return [];
  const ids = new Set<string>();
  for (const r of rows) {
    if (r.actor_id) ids.add(r.actor_id);
    if (USER_VALUE_AUDIT_ACTIONS.has(r.action)) {
      if (r.old_value) ids.add(r.old_value);
      if (r.new_value) ids.add(r.new_value);
    }
  }
  const nameMap = new Map<string, string>();
  const avatarMap = new Map<string, AvatarConfig | null>();
  if (ids.size > 0) {
    const idList = Array.from(ids);
    const placeholders = idList.map(() => "?").join(",");
    for (const u of db
      .prepare(`SELECT id, display_name, avatar_config_json FROM users WHERE id IN (${placeholders})`)
      .all(...idList) as Array<{ id: string; display_name: string | null; avatar_config_json: string | null }>) {
      const name = u.display_name?.trim();
      if (name) nameMap.set(u.id, name);
      avatarMap.set(u.id, parseAvatarConfigJson(u.avatar_config_json));
    }
  }
  return rows.map((r) => {
    const isUserVal = USER_VALUE_AUDIT_ACTIONS.has(r.action);
    return {
      ...r,
      actor_name: r.actor_id ? (nameMap.get(r.actor_id) ?? null) : null,
      actor_avatar: r.actor_id ? (avatarMap.get(r.actor_id) ?? null) : null,
      old_value_label: isUserVal && r.old_value ? (nameMap.get(r.old_value) ?? null) : null,
      new_value_label: isUserVal && r.new_value ? (nameMap.get(r.new_value) ?? null) : null,
    };
  });
}

function getAuditLogsForCase(caseId: string, viewer: ActorInfo | null) {
  if (!canViewInternalNotes(viewer)) return [];
  const rows = db
    .prepare(
      `SELECT * FROM audit_logs
       WHERE (entity_type = 'case' AND entity_id = ?)
          OR (entity_type IN ('case_decision','case_blocker','evidence','case_location') AND entity_id = ?)
       ORDER BY occurred_at DESC LIMIT 100`,
    )
    .all(caseId, caseId) as Array<{
    id: string;
    actor_id: string | null;
    entity_type: string;
    entity_id: string;
    action: string;
    old_value: string | null;
    new_value: string | null;
    reason: string | null;
    occurred_at: string;
  }>;
  return enrichAuditLogsWithUserNames(rows);
}

export function getCaseDetail(id: string, viewer: ActorInfo | null) {
  const c = getCaseOrThrow(id);
  assertCanViewCase(viewer, c);

  const locations = db.prepare(
    `SELECT cl.*, l.drawing_code, l.name AS location_name, l.location_type, l.parent_id, l.nearest_location_id
     FROM case_locations cl JOIN locations l ON l.id = cl.location_id
     WHERE cl.case_id = ? AND cl.removed_at IS NULL
     ORDER BY cl.is_primary DESC`,
  ).all(id) as unknown as CaseLocationRow[];

  const canSeeInternal = canViewInternalNotes(viewer);
  const updates = canSeeInternal
    ? (db
        .prepare("SELECT * FROM case_updates WHERE case_id = ? ORDER BY created_at DESC LIMIT 50")
        .all(id) as unknown as CaseUpdateRow[])
    : (db
        .prepare(
          "SELECT * FROM case_updates WHERE case_id = ? AND visibility IN ('shared', 'public') ORDER BY created_at DESC LIMIT 50",
        )
        .all(id) as unknown as CaseUpdateRow[]);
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
  const audit_logs = getAuditLogsForCase(id, viewer);
  const timeline = buildTimelineFromRows(history, updates, blockers, decisions, evidences);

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

  const parsedEvidences = evidences.map((e) => ({
    row: e,
    bm: parseBoardMetadataJson(e.board_metadata_json),
  }));
  const detailUserIds = Array.from(
    new Set(
      [
        c.responsible_engineer_id,
        c.entered_by,
        ...updates.map((u) => u.entered_by),
        ...parsedEvidences.map((x) => x.row.uploaded_by),
        ...parsedEvidences.map((x) => x.bm?.reporter),
      ].filter((v): v is string => Boolean(v)),
    ),
  );
  const detailUserMap = new Map<string, string>();
  const detailAvatarMap = new Map<string, AvatarConfig | null>();
  if (detailUserIds.length > 0) {
    const ph = detailUserIds.map(() => "?").join(",");
    for (const u of db
      .prepare(`SELECT id, display_name, avatar_config_json FROM users WHERE id IN (${ph})`)
      .all(...detailUserIds) as Array<{ id: string; display_name: string | null; avatar_config_json: string | null }>) {
      const name = u.display_name?.trim();
      if (name) detailUserMap.set(u.id, name);
      detailAvatarMap.set(u.id, parseAvatarConfigJson(u.avatar_config_json));
    }
  }
  const responsible_engineer_name = c.responsible_engineer_id
    ? (detailUserMap.get(c.responsible_engineer_id) ?? null)
    : null;
  const responsible_engineer_avatar = c.responsible_engineer_id
    ? (detailAvatarMap.get(c.responsible_engineer_id) ?? null)
    : null;
  const entered_by_name = c.entered_by ? (detailUserMap.get(c.entered_by) ?? null) : null;
  const entered_by_avatar = c.entered_by ? (detailAvatarMap.get(c.entered_by) ?? null) : null;

  return {
    ...c,
    responsible_engineer_name,
    responsible_engineer_avatar,
    entered_by_name,
    entered_by_avatar,
    primary_location_name,
    locations,
    updates: updates.map((u) => ({
      ...u,
      entered_by_name: u.entered_by ? (detailUserMap.get(u.entered_by) ?? null) : null,
      entered_by_avatar: u.entered_by ? (detailAvatarMap.get(u.entered_by) ?? null) : null,
    })),
    blockers,
    decisions,
    history,
    evidences: parsedEvidences.map(({ row: e, bm }) => ({
      ...e,
      uploaded_by_name: e.uploaded_by ? (detailUserMap.get(e.uploaded_by) ?? null) : null,
      board_metadata: bm
        ? { ...bm, reporter_name: detailUserMap.get(bm.reporter) ?? null }
        : null,
    })),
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

export function exportCase(id: string, viewer: ActorInfo | null) {
  const c = getCaseOrThrow(id);
  assertCanViewCase(viewer, c);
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

  const exportPhotoRows = evidences
    .filter((e) => ["before", "during", "after"].includes(e.phase) && !e.voided)
    .map((e) => ({ row: e, bm: parseBoardMetadataJson(e.board_metadata_json) }));
  const exportUserIds = Array.from(
    new Set(
      [
        ...exportPhotoRows.map((x) => x.row.uploaded_by),
        ...exportPhotoRows.map((x) => x.bm?.reporter),
      ].filter((v): v is string => Boolean(v)),
    ),
  );
  const exportUserMap = new Map<string, string>();
  if (exportUserIds.length > 0) {
    const ph = exportUserIds.map(() => "?").join(",");
    for (const u of db
      .prepare(`SELECT id, display_name FROM users WHERE id IN (${ph})`)
      .all(...exportUserIds) as Array<{ id: string; display_name: string | null }>) {
      const name = u.display_name?.trim();
      if (name) exportUserMap.set(u.id, name);
    }
  }

  const photos = exportPhotoRows.map(({ row: e, bm }) => ({
    evidence_id: e.id,
    phase: e.phase,
    is_representative: !!e.is_representative,
    caption: e.caption,
    file_url: `/api/evidence/${encodeURIComponent(e.id)}/file`,
    file_hash: e.file_hash,
    taken_at: e.taken_at,
    uploaded_by_name: e.uploaded_by ? (exportUserMap.get(e.uploaded_by) ?? null) : null,
    board_metadata: bm
      ? { ...bm, reporter_name: exportUserMap.get(bm.reporter) ?? null }
      : null,
  }));

  const audit_logs = getAuditLogsForCase(id, viewer);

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
      contractor_user_id: c.contractor_user_id,
      responsible_party_id: c.responsible_party_id,
      no_before_photo_reason: c.no_before_photo_reason,
      location: primaryLoc ? { id: primaryLoc.location_id, name: primaryLoc.location_name, drawing_code: primaryLoc.drawing_code, location_type: primaryLoc.location_type } : null,
      location_detail: c.location_detail,
      external_ref: c.external_ref,
      source_batch_id: c.source_batch_id,
    },
    photos,
    timeline: buildTimeline(id, viewer),
    audit_logs,
    handover_ids: handoverRows.map((r) => r.id),
    handover_names: handoverRows.map((r) => r.name),
  };
}
