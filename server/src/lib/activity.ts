import { db } from "../db.js";
import { isOverdueEligibleStatus } from "./caseStatuses.js";

export const STALE_PROCESSING_DAYS = 7;
export const STALE_SUBMITTED_DAYS = 3;

const TAIPEI_DATE_FMT = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" });

export function taipeiToday(date: Date = new Date()): string {
  return TAIPEI_DATE_FMT.format(date);
}

export function ts(): string {
  return new Date().toISOString().slice(0, 19).replace("T", " ");
}

export function audit(
  actorId: string,
  entityType: string,
  entityId: string,
  action: string,
  oldValue: string | null,
  newValue: string | null,
  reason: string | null,
) {
  const now = ts();
  db.prepare(
    "INSERT INTO audit_logs (id, actor_id, entity_type, entity_id, action, old_value, new_value, reason, occurred_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    actorId,
    entityType,
    entityId,
    action,
    oldValue,
    newValue,
    reason,
    now,
    now,
  );
}

export function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 19).replace("T", " ");
}

export function isOverdueCase(c: { due_date?: string | null; status?: string }, today: string): boolean {
  if (!c.due_date) return false;
  if (!isOverdueEligibleStatus(c.status)) return false;
  return String(c.due_date).slice(0, 10) < today;
}

export function isEmergencyOrUrgent(c: { is_emergency?: number; priority?: string | null }): boolean {
  return c.is_emergency === 1 || c.priority === "urgent" || c.priority === "急";
}

export function daysOverdue(dueDate: string | null | undefined, today: string): number {
  if (!dueDate) return 0;
  const due = String(dueDate).slice(0, 10);
  if (due >= today) return 0;
  const ms = new Date(`${today}T00:00:00Z`).getTime() - new Date(`${due}T00:00:00Z`).getTime();
  return Math.max(0, Math.floor(ms / 86400000));
}

/**
 * Spec v0.4: 最後動靜 = 進度紀錄、照片關聯、卡關登記與結束、狀態變更四者最新時間；
 * 只改備註或其他欄位不算動靜（僅以 created_at 作為初始基準，不取 cases.updated_at）。
 */
export function getLastActivityMap(caseIds?: string[]): Map<string, string> {
  const map = new Map<string, string>();
  if (caseIds && caseIds.length === 0) return map;
  const scopedIds = caseIds && caseIds.length > 0 ? [...new Set(caseIds)] : null;
  const placeholders = scopedIds ? scopedIds.map(() => "?").join(",") : "";
  const idWhere = scopedIds ? ` WHERE id IN (${placeholders})` : "";
  const caseWhere = scopedIds ? ` WHERE case_id IN (${placeholders})` : "";
  const targetAnd = scopedIds ? ` AND el.target_id IN (${placeholders})` : "";
  const args = scopedIds ?? [];

  const bump = (caseId: string, t: string | null) => {
    if (!t) return;
    const prev = map.get(caseId);
    if (!prev || t > prev) map.set(caseId, t);
  };

  for (const r of db.prepare(`SELECT id, created_at FROM cases${idWhere}`).all(...args) as Array<{ id: string; created_at: string }>) {
    bump(r.id, r.created_at);
  }
  for (const r of db.prepare(`SELECT case_id, MAX(created_at) AS t FROM case_updates${caseWhere} GROUP BY case_id`).all(...args) as Array<{ case_id: string; t: string }>) {
    bump(r.case_id, r.t);
  }
  for (const r of db
    .prepare(
      `SELECT el.target_id AS case_id, MAX(COALESCE(el.removed_at, e.uploaded_at, e.created_at)) AS t
       FROM evidence_links el JOIN evidences e ON e.id = el.evidence_id
       WHERE el.target_type = 'case'${targetAnd} GROUP BY el.target_id`,
    )
    .all(...args) as Array<{ case_id: string; t: string }>) {
    bump(r.case_id, r.t);
  }
  for (const r of db
    .prepare(
      `SELECT case_id, MAX(COALESCE(ended_at, started_at, created_at)) AS t
       FROM case_blockers${caseWhere} GROUP BY case_id`,
    )
    .all(...args) as Array<{ case_id: string; t: string }>) {
    bump(r.case_id, r.t);
  }
  for (const r of db
    .prepare(`SELECT case_id, MAX(changed_at) AS t FROM case_status_history${caseWhere} GROUP BY case_id`)
    .all(...args) as Array<{ case_id: string; t: string }>) {
    bump(r.case_id, r.t);
  }

  return map;
}

export function isStaleNeedingReview(c: { status: string }, lastActivity: string | undefined): boolean {
  if (c.status === "processing") {
    const cutoff = daysAgoIso(STALE_PROCESSING_DAYS);
    return !lastActivity || lastActivity < cutoff;
  }
  if (c.status === "submitted") {
    const cutoff = daysAgoIso(STALE_SUBMITTED_DAYS);
    return !lastActivity || lastActivity < cutoff;
  }
  return false;
}

function buildCaseIdFilter(caseIds?: string[], col = "case_id"): { clause: string; args: string[] } | null {
  if (!caseIds) return { clause: "", args: [] };
  const unique = [...new Set(caseIds.filter(Boolean))];
  if (unique.length === 0) return null;
  const placeholders = unique.map(() => "?").join(",");
  return { clause: ` AND ${col} IN (${placeholders})`, args: unique };
}

export function getPrimaryLocationMap(caseIds?: string[]): Map<string, string> {
  const map = new Map<string, string>();
  const filter = buildCaseIdFilter(caseIds, "cl.case_id");
  if (!filter) return map;
  const rows = db
    .prepare(
      `SELECT cl.case_id, l.name
       FROM case_locations cl
       JOIN locations l ON l.id = cl.location_id
       WHERE cl.removed_at IS NULL${filter.clause}
       ORDER BY cl.is_primary DESC`,
    )
    .all(...filter.args) as Array<{ case_id: string; name: string }>;
  for (const r of rows) {
    if (!map.has(r.case_id)) map.set(r.case_id, r.name);
  }
  return map;
}

export interface PrimaryLocationMeta {
  id: string;
  name: string;
  drawing_code: string | null;
  aliases: string;
}

export function getPrimaryLocationMetaMap(caseIds?: string[]): Map<string, PrimaryLocationMeta> {
  const map = new Map<string, PrimaryLocationMeta>();
  const filter = buildCaseIdFilter(caseIds, "cl.case_id");
  if (!filter) return map;
  const rows = db
    .prepare(
      `SELECT cl.case_id, l.id, l.name, l.drawing_code, COALESCE(l.aliases, '') AS aliases
       FROM case_locations cl
       JOIN locations l ON l.id = cl.location_id
       WHERE cl.removed_at IS NULL${filter.clause}
       ORDER BY cl.is_primary DESC`,
    )
    .all(...filter.args) as Array<{ case_id: string; id: string; name: string; drawing_code: string | null; aliases: string | null }>;
  for (const r of rows) {
    if (!map.has(r.case_id)) {
      map.set(r.case_id, {
        id: r.id,
        name: r.name,
        drawing_code: r.drawing_code ?? null,
        aliases: r.aliases ?? "",
      });
    }
  }
  return map;
}

export function getActiveBlockerCountMap(caseIds?: string[]): Map<string, number> {
  const map = new Map<string, number>();
  const filter = buildCaseIdFilter(caseIds, "case_id");
  if (!filter) return map;
  const rows = db
    .prepare(`SELECT case_id, COUNT(*) AS cnt FROM case_blockers WHERE ended_at IS NULL${filter.clause} GROUP BY case_id`)
    .all(...filter.args) as Array<{ case_id: string; cnt: number }>;
  for (const r of rows) map.set(r.case_id, Number(r.cnt));
  return map;
}

export function getEvidenceCountsMap(caseIds?: string[]): Map<string, { before: number; during: number; after: number; other: number }> {
  const map = new Map<string, { before: number; during: number; after: number; other: number }>();
  const filter = buildCaseIdFilter(caseIds, "el.target_id");
  if (!filter) return map;
  const rows = db
    .prepare(
      `SELECT el.target_id AS case_id, el.phase, COUNT(*) AS cnt
       FROM evidence_links el
       JOIN evidences e ON e.id = el.evidence_id
       WHERE el.target_type = 'case' AND el.removed_at IS NULL AND e.voided = 0${filter.clause}
       GROUP BY el.target_id, el.phase`,
    )
    .all(...filter.args) as Array<{ case_id: string; phase: string | null; cnt: number }>;
  for (const r of rows) {
    const cur = map.get(r.case_id) ?? { before: 0, during: 0, after: 0, other: 0 };
    if (r.phase === "before" || r.phase === "during" || r.phase === "after" || r.phase === "other") {
      cur[r.phase as "before" | "during" | "after" | "other"] = Number(r.cnt);
    }
    map.set(r.case_id, cur);
  }
  return map;
}
