import { db, withTx } from "../db.js";
import type { ActorInfo } from "../auth.js";
import { audit, ts } from "../lib/activity.js";
import { isClosedCaseStatus, isValidInitialCaseStatus } from "../lib/caseStatuses.js";
import { canEditCase, canViewInternalNotes, isManagerRole } from "./accessPolicy.js";
import { updateCaseStatus } from "./caseStatus.js";
import { removeCaseFromPlannedHandovers } from "./handoverService.js";
import { emitCaseEvent } from "./eventEngineService.js";
import { shouldPushDispatchImmediately } from "./digestSchedulerService.js";
import {
  CaseServiceError,
  getCaseOrThrow,
  type CaseBlockerRow,
  type CaseRow,
} from "./caseQueryService.js";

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
  contractor_user_id?: string | null;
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
  contractor_user_id?: string | null;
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
  contractor_user_id?: string | null;
  responsible_party_id?: string | null;
  trade_id?: string | null;
  symptom_id?: string | null;
  improvement_method?: string | null;
  due_date?: string | null;
  priority?: string;
  is_emergency?: boolean | number;
  visibility?: string;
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

const CONTRACTOR_PATCH_ALLOWED_KEYS = new Set(["contractor_reported_at", "no_before_photo_reason"]);

function validateContractorUserId(val: string | null | undefined): string | null {
  if (val === null || val === undefined || String(val).trim() === "") return null;
  const trimmed = String(val).trim();
  const user = db
    .prepare("SELECT id, role, status FROM users WHERE id = ?")
    .get(trimmed) as { id: string; role: string; status: string } | undefined;
  if (!user || user.status !== "active" || user.role !== "contractor") {
    throw new CaseServiceError(422, "validation_failed", "無效的承攬商帳號");
  }
  return trimmed;
}

export function createCase(body: CreateCaseInput, creator: ActorInfo | null): CaseRow {
  if (!creator) {
    throw new CaseServiceError(401, "unauthorized", "需登入後建立案件");
  }
  if (creator.role === "contractor") {
    throw new CaseServiceError(403, "forbidden", "承攬商帳號不可建立新案件");
  }
  const c: CreateCaseInput = {
    ...body,
    entered_by: creator.actor,
    visibility: body.visibility ?? (creator.role === "third_party" ? "shared" : "internal"),
  };
  if (!c.description || !String(c.description).trim()) {
    throw new CaseServiceError(422, "validation_failed", "description required");
  }
  const initialStatus = c.status ?? "new";
  if (!isValidInitialCaseStatus(initialStatus)) {
    throw new CaseServiceError(422, "validation_failed", `不合法的初始案件狀態: ${initialStatus}`);
  }
  const contractorUserId = isManagerRole(creator) ? validateContractorUserId(c.contractor_user_id) : null;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return withTx(() => {
        const id = `case_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const caseNo = c.case_no ? String(c.case_no).trim() : generateCaseNo(c);
        const now = ts();
        db.prepare(
          `INSERT INTO cases (id, tenant_id, case_no, case_type, trade_id, symptom_id, cause_id, classification_source, priority, initial_due_date, due_date, is_emergency, emergency_suggested, description, improvement_method, remark, status, source_batch_id, external_ref, location_detail, no_before_photo_reason, reporter_party_id, reporter_person_id, occurred_at, reported_at, responsible_engineer_id, contractor_party_id, contractor_contact_id, contractor_user_id, responsible_party_id, asset_tag, contractor_reported_at, submitted_at, internally_closed_at, externally_closed_at, lifecycle_stage, visibility, entered_by, on_behalf_of, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        ).run(
          id, c.tenant_id ?? "t_demo", caseNo, c.case_type ?? "missing",
          c.trade_id ?? null, c.symptom_id ?? null, c.cause_id ?? null, c.classification_source ?? "manual",
          c.priority ?? "general", c.initial_due_date ?? null, c.due_date ?? null,
          c.is_emergency ? 1 : 0, c.emergency_suggested ? 1 : 0, String(c.description).trim(),
          c.improvement_method ?? null, c.remark ?? null, initialStatus,
          c.source_batch_id ?? null, c.external_ref ?? null, c.location_detail ?? null,
          c.no_before_photo_reason ?? null, c.reporter_party_id ?? null, c.reporter_person_id ?? null,
          c.occurred_at ?? null, now, c.responsible_engineer_id ?? null, c.contractor_party_id ?? null,
          c.contractor_contact_id ?? null, contractorUserId, c.responsible_party_id ?? null, c.asset_tag ?? null,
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
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (!c.case_no && msg.includes("UNIQUE constraint failed") && attempt < 2) {
        continue;
      }
      throw err;
    }
  }
  throw new CaseServiceError(409, "duplicate_case_no", "案件編號產生衝突，請重試");
}

export function patchCase(id: string, p: PatchCaseInput, actorInfo: ActorInfo): CaseRow {
  const c = getCaseOrThrow(id);
  const isVisibilityOnly = p.visibility !== undefined && Object.keys(p).every((k) => k === "visibility");
  if (isClosedCaseStatus(c.status) && !isVisibilityOnly) {
    throw new CaseServiceError(409, "case_locked", "已外部結案或合併，不可修改");
  }
  if (!canEditCase(actorInfo, c)) {
    throw new CaseServiceError(403, "forbidden", "工程師僅可編輯負責自己的案件");
  }
  if (actorInfo.role === "contractor") {
    for (const [k, v] of Object.entries(p)) {
      if (v !== undefined && !CONTRACTOR_PATCH_ALLOWED_KEYS.has(k)) {
        throw new CaseServiceError(403, "forbidden", "承攬商僅可更新完工回報與照片略過說明");
      }
    }
  }
  if (!isManagerRole(actorInfo) && (p.contractor_user_id !== undefined || p.visibility !== undefined)) {
    throw new CaseServiceError(403, "forbidden", "僅主管可變更承攬商帳號指派或可見範圍");
  }
  const actor = actorInfo.actor;
  const nextContractorUserId =
    p.contractor_user_id !== undefined ? validateContractorUserId(p.contractor_user_id) : undefined;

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
    ["contractor_user_id", "contractor_user_id"],
    ["asset_tag", "asset_tag"], ["lifecycle_stage", "lifecycle_stage"], ["visibility", "visibility"],
    ["location_detail", "location_detail"], ["on_behalf_of", "on_behalf_of"],
  ];
  for (const [key, col] of cols) {
    if (p[key] !== undefined) {
      sets.push(`${col} = ?`);
      if (key === "is_emergency") vals.push(p[key] ? 1 : 0);
      else if (key === "contractor_user_id") vals.push(nextContractorUserId ?? null);
      else vals.push(p[key] as string | number | null);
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
      if (nextContractorUserId !== undefined && nextContractorUserId !== c.contractor_user_id) {
        audit(actor, "case", id, "contractor_user_change", c.contractor_user_id, nextContractorUserId, p.reason ?? null);
      }
      sets.push("updated_at = ?");
      vals.push(ts());
      db.prepare(`UPDATE cases SET ${sets.join(", ")} WHERE id = ?`).run(...vals, id);
    });
    const assignedIds = [
      p.responsible_engineer_id !== undefined && p.responsible_engineer_id !== c.responsible_engineer_id ? p.responsible_engineer_id : null,
      nextContractorUserId !== undefined && nextContractorUserId !== c.contractor_user_id ? nextContractorUserId : null,
    ].filter((v): v is string => Boolean(v));
    if (assignedIds.length > 0) {
      const effectiveIsEmergency = Boolean(p.is_emergency !== undefined ? p.is_emergency : c.is_emergency);
      void emitCaseEvent({
        type: "case_assigned",
        caseId: id,
        actorId: actor,
        recipientUserIds: assignedIds,
        summary: `已指派案件 ${c.case_no}`,
        inAppOnly: !shouldPushDispatchImmediately(effectiveIsEmergency),
      });
    }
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
  const nextContractorUserId =
    p.contractor_user_id !== undefined ? validateContractorUserId(p.contractor_user_id) : undefined;
  if (p.contractor_party_id !== undefined) { sets.push("contractor_party_id = ?"); vals.push(p.contractor_party_id); }
  if (p.contractor_contact_id !== undefined) { sets.push("contractor_contact_id = ?"); vals.push(p.contractor_contact_id); }
  if (nextContractorUserId !== undefined) { sets.push("contractor_user_id = ?"); vals.push(nextContractorUserId); }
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

  const signoffNote = p.signoff_note ? String(p.signoff_note).trim() : null;
  const isInitialSignoff = c.status === "new" || c.status === "pending_triage" || c.status === "returned_triage";
  let nextVisibility: string | undefined;
  if (p.visibility !== undefined) {
    nextVisibility = String(p.visibility);
  } else if (isInitialSignoff && c.visibility === "internal") {
    const rp = (c.reporter_party_id ?? "").trim();
    if (rp.length > 0 && rp !== "我方") {
      const isSelf = db.prepare("SELECT 1 FROM project_parties WHERE id = ? AND is_self = 1").get(rp);
      if (!isSelf) nextVisibility = "shared";
    }
  }
  if (nextVisibility !== undefined) {
    sets.push("visibility = ?");
    vals.push(nextVisibility);
  }
  vals.push(id);

  const updated = withTx(() => {
    db.prepare(`UPDATE cases SET ${sets.join(", ")} WHERE id = ?`).run(...vals);
    if (nextContractorUserId !== undefined && nextContractorUserId !== c.contractor_user_id) {
      audit(actorId, "case", id, "contractor_user_change", c.contractor_user_id, nextContractorUserId, signoffNote);
    }
    if (nextVisibility !== undefined && nextVisibility !== c.visibility) {
      audit(actorId, "case", id, "visibility_change", c.visibility, nextVisibility, signoffNote);
    }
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
  const targets = [p.responsible_engineer_id, nextContractorUserId].filter((v): v is string => Boolean(v));
  if (targets.length > 0) {
    const effectiveIsEmergency = Boolean(p.is_emergency !== undefined ? p.is_emergency : c.is_emergency);
    void emitCaseEvent({
      type: "case_assigned",
      caseId: id,
      actorId,
      recipientUserIds: targets,
      summary: `已指派案件 ${c.case_no}`,
      inAppOnly: !shouldPushDispatchImmediately(effectiveIsEmergency),
    });
  }
  return updated;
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

  const result = withTx(() => {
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
  if (nextStatus === "returned_triage" && c.entered_by) {
    void emitCaseEvent({ type: "case_returned", caseId: id, actorId, recipientUserIds: [c.entered_by], summary: `案件 ${c.case_no} 已退回補件：${reason}` });
  }
  return result;
}

export function submitCase(id: string, p: SubmitCaseInput, actorInfo: ActorInfo) {
  const c = getCaseOrThrow(id);
  if (c.status !== "processing") {
    throw new CaseServiceError(409, "invalid_transition", undefined, { current: c.status });
  }
  if (!canEditCase(actorInfo, c)) {
    throw new CaseServiceError(403, "forbidden", "工程師僅可提交負責自己的案件");
  }
  const subActor = actorInfo.actor;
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
  const res = withTx(() => {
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
  const returnTargets = [c.responsible_engineer_id, c.contractor_user_id, c.entered_by].filter((v): v is string => Boolean(v));
  void emitCaseEvent({ type: "case_returned", caseId: id, actorId: actor, recipientUserIds: returnTargets, summary: `案件 ${c.case_no} 退回重工：${p.reason ?? p.rework_reason ?? ""}` });
  return res;
}

export function mergeCase(id: string, p: MergeCaseInput, actorId: string) {
  const c = getCaseOrThrow(id);
  if (isClosedCaseStatus(c.status)) {
    throw new CaseServiceError(409, "case_locked", "已外部結案或合併");
  }
  const dupId = String(p.duplicate_of_case_id ?? "").trim();
  if (!dupId) {
    throw new CaseServiceError(422, "validation_failed", "duplicate_of_case_id required");
  }
  if (dupId === id) {
    throw new CaseServiceError(422, "validation_failed", "不可合併至自身案件");
  }
  const target = db.prepare("SELECT id FROM cases WHERE id = ?").get(dupId) as { id: string } | undefined;
  if (!target) {
    throw new CaseServiceError(404, "not_found", "合併目標案件不存在");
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

export function addCaseUpdate(id: string, p: AddUpdateInput, actorInfo: ActorInfo) {
  const c = getCaseOrThrow(id);
  if (isClosedCaseStatus(c.status)) {
    throw new CaseServiceError(409, "case_locked", "已外部結案或合併，不可新增進度");
  }
  if (!canEditCase(actorInfo, c)) {
    throw new CaseServiceError(403, "forbidden", "工程師僅可編輯負責自己的案件");
  }
  const updActor = actorInfo.actor;
  if (!p.body || !String(p.body).trim()) {
    throw new CaseServiceError(422, "validation_failed", "updates.body required");
  }

  const updId = `upd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = ts();
  const body = String(p.body).trim();
  const effectiveVisibility = !canViewInternalNotes(actorInfo) ? "shared" : (p.visibility ?? c.visibility);
  withTx(() => {
    db.prepare(
      "INSERT INTO case_updates (id, case_id, body, visibility, entered_by, on_behalf_of, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
    ).run(updId, id, body, effectiveVisibility, updActor, p.on_behalf_of ?? null, now, now);
    db.prepare("UPDATE cases SET updated_at = ? WHERE id = ?").run(now, id);
  });
  return { id: updId, case_id: id, body, visibility: effectiveVisibility, created_at: now };
}

export function addCaseBlocker(id: string, p: AddBlockerInput, actorInfo: ActorInfo) {
  const c = getCaseOrThrow(id);
  if (c.status !== "processing") {
    throw new CaseServiceError(409, "invalid_state", "僅處理中可登記卡關", { current: c.status });
  }
  if (!canEditCase(actorInfo, c)) {
    throw new CaseServiceError(403, "forbidden", "工程師僅可編輯負責自己的案件");
  }
  const blkActor = actorInfo.actor;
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
  const mgrs = (db.prepare("SELECT id FROM users WHERE role IN ('admin', 'pm') AND status = 'active'").all() as Array<{ id: string }>).map((r) => r.id);
  const blkTargets = c.responsible_engineer_id ? [...mgrs, c.responsible_engineer_id] : mgrs;
  void emitCaseEvent({ type: "case_blocked", caseId: id, actorId: blkActor, recipientUserIds: blkTargets, summary: `案件 ${c.case_no} 登記卡關：${p.reason_category}` });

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

export function endCaseBlocker(id: string, bid: string, actorInfo: ActorInfo) {
  const b = db.prepare("SELECT * FROM case_blockers WHERE id = ? AND case_id = ?").get(bid, id) as CaseBlockerRow | undefined;
  if (!b) throw new CaseServiceError(404, "not_found");
  if (b.ended_at) throw new CaseServiceError(409, "already_ended");
  const blkEndCase = getCaseOrThrow(id);
  if (!canEditCase(actorInfo, blkEndCase)) {
    throw new CaseServiceError(403, "forbidden", "工程師僅可編輯負責自己的案件");
  }
  const blkEndActor = actorInfo.actor;

  const now = ts();
  withTx(() => {
    db.prepare("UPDATE case_blockers SET ended_at = ?, updated_at = ? WHERE id = ?").run(now, now, bid);
    db.prepare("UPDATE cases SET updated_at = ? WHERE id = ?").run(now, id);
    audit(blkEndActor, "case_blocker", id, "blocker_end", b.reason_category, null, null);
  });
  return { ...b, ended_at: now };
}

export function linkCaseEvidence(id: string, p: EvidenceLinkInput, actorInfo: ActorInfo) {
  const c = getCaseOrThrow(id);
  if (isClosedCaseStatus(c.status)) {
    throw new CaseServiceError(409, "case_locked", "已外部結案或合併");
  }
  if (!canEditCase(actorInfo, c)) {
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
