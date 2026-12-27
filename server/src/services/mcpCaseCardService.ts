import type { ActorInfo } from "../auth.js";
import { db } from "../db.js";
import { AppError } from "../lib/appError.js";
import { assertCanViewCase, canViewInternalNotes, type CaseAccessSubject } from "./accessPolicy.js";

export const MAX_MCP_OUTPUT_BYTES = 24 * 1024;

export const CASE_DETAIL_CARDS = [
  "summary",
  "updates",
  "reviews",
  "blockers",
  "timeline",
  "evidences",
  "handovers",
  "relations",
] as const;

export type CaseDetailCard = (typeof CASE_DETAIL_CARDS)[number];
export type CaseDetailInclude = CaseDetailCard | "all";

const LAYERED_TRIM_ORDER = [
  "reviews",
  "updates",
  "blockers",
  "timeline",
  "evidences",
  "handovers",
  "relations",
] as const;

const INTERNAL_ONLY_CASE_FIELDS = [
  "remark",
  "on_behalf_of",
  "source_batch_id",
  "contractor_user_id",
  "emergency_suggested",
  "classification_source",
] as const;

type CaseDetailRow = CaseAccessSubject & Record<string, unknown> & { case_no: string };

export function capCaseDetailPayload(
  payload: Record<string, unknown>,
  maxBytes = MAX_MCP_OUTPUT_BYTES,
): { payload: Record<string, unknown>; resultBytes: number; truncated: boolean } {
  const cloned: Record<string, unknown> = { ...payload };
  let bytes = Buffer.byteLength(JSON.stringify(cloned), "utf8");
  if (bytes <= maxBytes) {
    return { payload: cloned, resultBytes: bytes, truncated: false };
  }

  for (const key of LAYERED_TRIM_ORDER) {
    if (!Array.isArray(cloned[key])) continue;
    const items = [...(cloned[key] as unknown[])];
    while (items.length > 0 && bytes > maxBytes) {
      items.pop();
      cloned[key] = items;
      cloned.truncated = true;
      cloned.truncation_hint = "Output trimmed to fit 24 KB limit. Request narrower detail.";
      bytes = Buffer.byteLength(JSON.stringify(cloned), "utf8");
    }
    if (bytes <= maxBytes) {
      return { payload: cloned, resultBytes: bytes, truncated: true };
    }
  }

  const coreKey =
    cloned.summary && typeof cloned.summary === "object" && !Array.isArray(cloned.summary)
      ? "summary"
      : cloned.case && typeof cloned.case === "object" && !Array.isArray(cloned.case)
        ? "case"
        : null;

  if (coreKey) {
    const coreObj = cloned[coreKey] as Record<string, unknown>;
    if (typeof coreObj.description === "string" && coreObj.description.length > 1500) {
      cloned[coreKey] = {
        ...coreObj,
        description: `${coreObj.description.slice(0, 1500)}...`,
      };
      cloned.truncated = true;
      cloned.truncation_hint = "Output trimmed to fit 24 KB limit. Request narrower detail.";
      bytes = Buffer.byteLength(JSON.stringify(cloned), "utf8");
    }
  }

  return { payload: cloned, resultBytes: bytes, truncated: true };
}

export function loadCaseSummaryCard(actorInfo: ActorInfo, row: CaseDetailRow): Record<string, unknown> {
  const internalOk = canViewInternalNotes(actorInfo);
  const summary: Record<string, unknown> = { ...row };
  if (!internalOk) {
    for (const field of INTERNAL_ONLY_CASE_FIELDS) {
      delete summary[field];
    }
  }

  const locations = db
    .prepare(
      `SELECT cl.location_id, l.name, l.drawing_code, cl.is_primary
       FROM case_locations cl
       JOIN locations l ON l.id = cl.location_id
       WHERE cl.case_id = ? AND cl.removed_at IS NULL
       ORDER BY cl.is_primary DESC, l.name ASC`,
    )
    .all(row.id);

  const countRows = db
    .prepare(
      `SELECT el.phase, COUNT(*) AS cnt
       FROM evidence_links el
       JOIN evidences e ON e.id = el.evidence_id
       WHERE el.target_type = 'case' AND el.target_id = ? AND el.removed_at IS NULL AND e.voided = 0
       GROUP BY el.phase`,
    )
    .all(row.id) as Array<{ phase: string | null; cnt: number }>;

  const evidenceCounts = { before: 0, during: 0, after: 0, total: 0 };
  for (const r of countRows) {
    const n = Number(r.cnt ?? 0);
    evidenceCounts.total += n;
    if (r.phase === "before" || r.phase === "during" || r.phase === "after") {
      evidenceCounts[r.phase] += n;
    }
  }

  return {
    ...summary,
    locations,
    evidence_counts: evidenceCounts,
  };
}

export function loadCaseUpdatesCard(actorInfo: ActorInfo, caseId: string) {
  const internalOk = canViewInternalNotes(actorInfo);
  return db
    .prepare(
      internalOk
        ? "SELECT id, body, visibility, entered_by, created_at FROM case_updates WHERE case_id = ? ORDER BY created_at DESC LIMIT 20"
        : "SELECT id, body, visibility, entered_by, created_at FROM case_updates WHERE case_id = ? AND visibility != 'internal' ORDER BY created_at DESC LIMIT 20",
    )
    .all(caseId);
}

export function loadCaseReviewsCard(actorInfo: ActorInfo, caseId: string) {
  if (!canViewInternalNotes(actorInfo)) return [];
  return db
    .prepare(
      "SELECT id, reviewer_id, opinion, comment, visibility, created_at FROM case_reviews WHERE case_id = ? ORDER BY created_at DESC LIMIT 20",
    )
    .all(caseId);
}

export function loadCaseBlockersCard(caseId: string) {
  return db
    .prepare(
      `SELECT b.id, b.reason_category, b.blocked_by_party_id, o.name AS blocked_by_org_name,
              b.started_at, b.expected_resume_date, b.ended_at, b.note
       FROM case_blockers b
       LEFT JOIN project_parties pp ON pp.id = b.blocked_by_party_id
       LEFT JOIN organizations o ON o.id = pp.organization_id
       WHERE b.case_id = ?
       ORDER BY b.started_at DESC
       LIMIT 10`,
    )
    .all(caseId);
}

export function loadCaseTimelineCard(caseId: string) {
  const statusRows = db
    .prepare(
      `SELECT id, from_status, to_status, changed_by, changed_at
       FROM case_status_history
       WHERE case_id = ?
       ORDER BY changed_at DESC
       LIMIT 30`,
    )
    .all(caseId) as Array<{ id: string; from_status: string | null; to_status: string; changed_by: string | null; changed_at: string }>;

  const decisionRows = db
    .prepare(
      `SELECT id, decision, source, rework_reason, reason, decided_by, decided_at
       FROM case_decisions
       WHERE case_id = ?
       ORDER BY decided_at DESC
       LIMIT 30`,
    )
    .all(caseId) as Array<{ id: string; decision: string; source: string; rework_reason: string | null; reason: string | null; decided_by: string | null; decided_at: string }>;

  const events = [
    ...statusRows.map((r) => ({
      id: r.id,
      type: "status_change" as const,
      from_status: r.from_status,
      to_status: r.to_status,
      actor_id: r.changed_by,
      occurred_at: r.changed_at,
    })),
    ...decisionRows.map((r) => ({
      id: r.id,
      type: "decision" as const,
      decision: r.decision,
      source: r.source,
      rework_reason: r.rework_reason,
      reason: r.reason,
      actor_id: r.decided_by,
      occurred_at: r.decided_at,
    })),
  ];

  events.sort((a, b) => (b.occurred_at > a.occurred_at ? 1 : b.occurred_at < a.occurred_at ? -1 : 0));
  return events.slice(0, 30);
}

export function loadCaseEvidencesCard(caseId: string) {
  return db
    .prepare(
      `SELECT el.evidence_id, el.phase, el.is_representative, el.caption,
              e.taken_at, e.uploaded_at, e.uploaded_by
       FROM evidence_links el
       JOIN evidences e ON e.id = el.evidence_id
       WHERE el.target_type = 'case' AND el.target_id = ? AND el.removed_at IS NULL AND e.voided = 0
       ORDER BY el.sort_order ASC, e.uploaded_at DESC
       LIMIT 50`,
    )
    .all(caseId);
}

export function loadCaseHandoversCard(caseId: string) {
  return db
    .prepare(
      `SELECT hc.handover_id, h.name, h.status, h.planned_date, hc.result, hc.rework_reason
       FROM handover_cases hc
       JOIN handovers h ON h.id = hc.handover_id
       WHERE hc.case_id = ? AND hc.removed_at IS NULL
       ORDER BY h.planned_date DESC`,
    )
    .all(caseId);
}

export function loadCaseRelationsCard(caseId: string) {
  const relatedCases = db
    .prepare(
      `SELECT id, case_id, related_case_id, relation_type, created_at
       FROM case_relations
       WHERE case_id = ? OR related_case_id = ?
       ORDER BY created_at DESC`,
    )
    .all(caseId, caseId);

  const workOrders = db
    .prepare(
      `SELECT wo.id AS work_order_id, wo.order_no, wo.printed_at, wo.signed_at, woc.due_date_snapshot
       FROM work_order_cases woc
       JOIN work_orders wo ON wo.id = woc.work_order_id
       WHERE woc.case_id = ?
       ORDER BY wo.created_at DESC`,
    )
    .all(caseId);

  return { related_cases: relatedCases, work_orders: workOrders };
}

function resolveIncludeSet(include?: string[]): Set<CaseDetailCard> {
  if (!include || include.length === 0) return new Set<CaseDetailCard>(["summary"]);
  const out = new Set<CaseDetailCard>();
  for (const item of include) {
    if (item === "all") {
      for (const c of CASE_DETAIL_CARDS) out.add(c);
    } else if ((CASE_DETAIL_CARDS as readonly string[]).includes(item)) {
      out.add(item as CaseDetailCard);
    }
  }
  return out.size > 0 ? out : new Set<CaseDetailCard>(["summary"]);
}

export function loadCaseDetailForMcp(
  actorInfo: ActorInfo,
  caseId: string,
  include?: string[],
): { payload: Record<string, unknown>; resultBytes: number; truncated: boolean } {
  const row = db
    .prepare(
      `SELECT c.id, c.tenant_id, c.case_no, c.case_type, c.trade_id, c.symptom_id, c.cause_id,
              c.priority, c.initial_due_date, c.due_date, c.is_emergency, c.description,
              c.improvement_method, c.status, c.external_ref, c.location_detail,
              c.no_before_photo_reason, c.reporter_party_id, c.reporter_person_id,
              c.occurred_at, c.reported_at, c.responsible_engineer_id, c.contractor_party_id,
              c.contractor_contact_id, c.responsible_party_id, c.asset_tag,
              c.contractor_reported_at, c.submitted_at, c.internally_closed_at,
              c.externally_closed_at, c.lifecycle_stage, c.visibility, c.entered_by,
              c.created_at, c.updated_at,
              c.remark, c.on_behalf_of, c.source_batch_id, c.contractor_user_id,
              c.emergency_suggested, c.classification_source,
              u_ent.display_name AS entered_by_name,
              u_eng.display_name AS responsible_engineer_name,
              o_con.name AS contractor_name
       FROM cases c
       LEFT JOIN users u_ent ON u_ent.id = c.entered_by
       LEFT JOIN users u_eng ON u_eng.id = c.responsible_engineer_id
       LEFT JOIN project_parties pp_con ON pp_con.id = c.contractor_party_id
       LEFT JOIN organizations o_con ON o_con.id = pp_con.organization_id
       WHERE c.id = ? OR c.case_no = ?`,
    )
    .get(caseId, caseId) as CaseDetailRow | undefined;

  if (!row) throw new AppError(404, "not_found", "找不到指定案件");
  assertCanViewCase(actorInfo, row);

  const requested = resolveIncludeSet(include);
  const payload: Record<string, unknown> = {};
  if (!requested.has("summary")) {
    payload.case_id = row.id;
    payload.case_no = row.case_no;
  }

  if (requested.has("summary")) payload.summary = loadCaseSummaryCard(actorInfo, row);
  if (requested.has("updates")) payload.updates = loadCaseUpdatesCard(actorInfo, row.id);
  if (requested.has("reviews")) payload.reviews = loadCaseReviewsCard(actorInfo, row.id);
  if (requested.has("blockers")) payload.blockers = loadCaseBlockersCard(row.id);
  if (requested.has("timeline")) payload.timeline = loadCaseTimelineCard(row.id);
  if (requested.has("evidences")) payload.evidences = loadCaseEvidencesCard(row.id);
  if (requested.has("handovers")) payload.handovers = loadCaseHandoversCard(row.id);
  if (requested.has("relations")) payload.relations = loadCaseRelationsCard(row.id);

  return capCaseDetailPayload(payload);
}
