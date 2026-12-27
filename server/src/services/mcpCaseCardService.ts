import type { ActorInfo } from "../auth.js";
import { db } from "../db.js";
import { AppError } from "../lib/appError.js";
import { assertCanViewCase, canViewInternalNotes, type CaseAccessSubject } from "./accessPolicy.js";

export const MAX_MCP_OUTPUT_BYTES = 24 * 1024;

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

  const coreCandidate =
    cloned.summary && typeof cloned.summary === "object" && !Array.isArray(cloned.summary)
      ? (cloned.summary as Record<string, unknown>)
      : cloned.case && typeof cloned.case === "object" && !Array.isArray(cloned.case)
        ? (cloned.case as Record<string, unknown>)
        : null;

  if (coreCandidate && typeof coreCandidate.description === "string" && coreCandidate.description.length > 1500) {
    const coreKey = cloned.summary && typeof cloned.summary === "object" && !Array.isArray(cloned.summary) ? "summary" : "case";
    cloned[coreKey] = {
      ...coreCandidate,
      description: `${coreCandidate.description.slice(0, 1500)}...`,
    };
    cloned.truncated = true;
    cloned.truncation_hint = "Output trimmed to fit 24 KB limit. Request narrower detail.";
    bytes = Buffer.byteLength(JSON.stringify(cloned), "utf8");
  }

  return { payload: cloned, resultBytes: bytes, truncated: true };
}

export function loadCaseDetailForMcp(
  actorInfo: ActorInfo,
  caseId: string,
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
              u_eng.display_name AS responsible_engineer_name
       FROM cases c
       LEFT JOIN users u_ent ON u_ent.id = c.entered_by
       LEFT JOIN users u_eng ON u_eng.id = c.responsible_engineer_id
       WHERE c.id = ? OR c.case_no = ?`,
    )
    .get(caseId, caseId) as (CaseAccessSubject & Record<string, unknown>) | undefined;

  if (!row) throw new AppError(404, "not_found", "找不到指定案件");
  assertCanViewCase(actorInfo, row);

  const internalOk = canViewInternalNotes(actorInfo);
  const caseObj: Record<string, unknown> = { ...row };
  if (!internalOk) {
    for (const field of INTERNAL_ONLY_CASE_FIELDS) {
      delete caseObj[field];
    }
  }

  const updates = db
    .prepare(
      internalOk
        ? "SELECT id, body, visibility, entered_by, created_at FROM case_updates WHERE case_id = ? ORDER BY created_at DESC LIMIT 20"
        : "SELECT id, body, visibility, entered_by, created_at FROM case_updates WHERE case_id = ? AND visibility != 'internal' ORDER BY created_at DESC LIMIT 20",
    )
    .all(row.id);
  const reviews = internalOk
    ? db
        .prepare("SELECT id, reviewer_id, opinion, comment, visibility, created_at FROM case_reviews WHERE case_id = ? ORDER BY created_at DESC LIMIT 20")
        .all(row.id)
    : [];
  const blockers = db
    .prepare("SELECT id, reason_category, blocked_by_party_id, expected_resume_date, ended_at, note FROM case_blockers WHERE case_id = ? ORDER BY started_at DESC LIMIT 10")
    .all(row.id);

  return capCaseDetailPayload({ case: caseObj, updates, reviews, blockers });
}
