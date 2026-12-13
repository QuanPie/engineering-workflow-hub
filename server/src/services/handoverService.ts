import { db } from "../db.js";
import { audit, ts } from "../lib/activity.js";
import { updateCaseStatus } from "./caseStatus.js";

export class HandoverError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public detail?: unknown,
  ) {
    super(message);
  }
}

export interface HandoverResultInput {
  case_id: string;
  result: "pass" | "fail";
  note?: string;
  rework_reason?: string;
}

interface HandoverRow {
  id: string;
  name: string;
  status: string;
}

const NON_HANDOVER_STATUSES = new Set(["externally_closed", "merged", "voided"]);

const placeholders = (n: number) => Array(n).fill("?").join(",");

function transaction<T>(fn: () => T): T {
  db.exec("BEGIN");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function getPlannedHandover(id: string): HandoverRow {
  const h = db.prepare("SELECT id, name, status FROM handovers WHERE id = ?").get(id) as HandoverRow | undefined;
  if (!h) throw new HandoverError(404, "not_found", "點交批次不存在");
  if (h.status !== "planned") {
    throw new HandoverError(409, "handover_locked", "僅預定中的點交批次可調整");
  }
  return h;
}

export function addCasesToHandover(handoverId: string, caseIds: string[], actor: string) {
  const h = getPlannedHandover(handoverId);
  const ids = Array.from(new Set(caseIds));
  if (ids.length === 0) throw new HandoverError(422, "validation_failed", "case_ids required");

  const cases = db
    .prepare(`SELECT id, case_no, status FROM cases WHERE id IN (${placeholders(ids.length)})`)
    .all(...ids) as Array<{ id: string; case_no: string; status: string }>;
  const caseMap = new Map(cases.map((c) => [c.id, c]));

  const occupied = db
    .prepare(
      `SELECT hc.case_id, h.name
       FROM handover_cases hc JOIN handovers h ON h.id = hc.handover_id
       WHERE hc.case_id IN (${placeholders(ids.length)}) AND hc.handover_id != ?
         AND hc.in_scope = 1 AND hc.removed_at IS NULL AND hc.result IS NULL AND h.status = 'planned'`,
    )
    .all(...ids, h.id) as Array<{ case_id: string; name: string }>;
  const occupiedMap = new Map(occupied.map((o) => [o.case_id, o.name]));

  const existing = db
    .prepare(`SELECT case_id, removed_at FROM handover_cases WHERE handover_id = ? AND case_id IN (${placeholders(ids.length)})`)
    .all(h.id, ...ids) as Array<{ case_id: string; removed_at: string | null }>;
  const existingMap = new Map(existing.map((e) => [e.case_id, e]));

  const accepted: string[] = [];
  const rejected: Array<{ case_id: string; case_no: string | null; reason: string }> = [];
  for (const id of ids) {
    const c = caseMap.get(id);
    const row = existingMap.get(id);
    let reason: string | null = null;
    if (!c) reason = "案件不存在";
    else if (NON_HANDOVER_STATUSES.has(c.status)) reason = "案件已結案、合併或作廢，不納入點交";
    else if (occupiedMap.has(id)) reason = `已在預定批次「${occupiedMap.get(id)}」中`;
    else if (row && !row.removed_at) reason = "已在此批次中";
    if (reason) rejected.push({ case_id: id, case_no: c?.case_no ?? null, reason });
    else accepted.push(id);
  }

  const now = ts();
  transaction(() => {
    const insert = db.prepare(
      `INSERT INTO handover_cases (handover_id, case_id, in_scope, created_at, updated_at) VALUES (?, ?, 1, ?, ?)`,
    );
    const revive = db.prepare(
      `UPDATE handover_cases SET in_scope = 1, removed_at = NULL, removed_by = NULL, result = NULL, note = NULL, updated_at = ?
       WHERE handover_id = ? AND case_id = ?`,
    );
    for (const id of accepted) {
      if (existingMap.has(id)) revive.run(now, h.id, id);
      else insert.run(h.id, id, now, now);
      audit(actor, "case", id, "handover_added", null, h.name, null);
    }
    if (accepted.length > 0) {
      audit(actor, "handover", h.id, "add_cases", null, accepted.join(","), null);
    }
  });

  return { added: accepted.length, rejected };
}

export function canExternalAccessCase(actor: string, caseId: string): boolean {
  const row = db
    .prepare(
      `SELECT 1 FROM cases c
       WHERE c.id = ? AND (
         c.responsible_engineer_id = ?
         OR EXISTS (
           SELECT 1 FROM handover_cases hc
           JOIN handover_assignees ha ON ha.handover_id = hc.handover_id
           WHERE hc.case_id = c.id AND hc.removed_at IS NULL AND ha.engineer_id = ?
         )
       )`,
    )
    .get(caseId, actor, actor);
  return Boolean(row);
}

export function isAssignedToHandover(actor: string, handoverId: string): boolean {
  return Boolean(
    db.prepare("SELECT 1 FROM handover_assignees WHERE handover_id = ? AND engineer_id = ?").get(handoverId, actor),
  );
}

export function removeCaseFromHandover(handoverId: string, caseId: string, actor: string) {
  const h = getPlannedHandover(handoverId);
  const row = db
    .prepare("SELECT result FROM handover_cases WHERE handover_id = ? AND case_id = ? AND removed_at IS NULL")
    .get(h.id, caseId) as { result: string | null } | undefined;
  if (!row) throw new HandoverError(404, "not_found", "此案件不在該點交批次中");
  if (row.result) throw new HandoverError(409, "result_recorded", "已登記點交結果的案件不可移出");

  const now = ts();
  transaction(() => {
    db.prepare(
      `UPDATE handover_cases SET in_scope = 0, removed_at = ?, removed_by = ?, updated_at = ? WHERE handover_id = ? AND case_id = ?`,
    ).run(now, actor, now, h.id, caseId);
    audit(actor, "case", caseId, "handover_removed", h.name, null, null);
    audit(actor, "handover", h.id, "remove_case", caseId, null, null);
  });
}

export function removeCaseFromPlannedHandovers(caseId: string, actor: string, reason: string) {
  const rows = db
    .prepare(
      `SELECT hc.handover_id, h.name
       FROM handover_cases hc JOIN handovers h ON h.id = hc.handover_id
       WHERE hc.case_id = ? AND hc.in_scope = 1 AND hc.removed_at IS NULL AND hc.result IS NULL AND h.status = 'planned'`,
    )
    .all(caseId) as Array<{ handover_id: string; name: string }>;
  if (rows.length === 0) return;

  const now = ts();
  const removeStmt = db.prepare(
    `UPDATE handover_cases SET in_scope = 0, removed_at = ?, removed_by = ?, updated_at = ?
     WHERE handover_id = ? AND case_id = ?`,
  );
  const countStmt = db.prepare(
    `SELECT
       SUM(CASE WHEN result IS NULL THEN 1 ELSE 0 END) AS pending,
       SUM(CASE WHEN result IS NOT NULL THEN 1 ELSE 0 END) AS recorded
     FROM handover_cases
     WHERE handover_id = ? AND in_scope = 1 AND removed_at IS NULL`,
  );
  const completeStmt = db.prepare(
    `UPDATE handovers SET status = 'completed', handover_date = ?, updated_at = ? WHERE id = ?`,
  );

  for (const r of rows) {
    removeStmt.run(now, actor, now, r.handover_id, caseId);
    audit(actor, "case", caseId, "handover_removed", r.name, null, reason);
    audit(actor, "handover", r.handover_id, "remove_case", caseId, null, reason);

    const counts = countStmt.get(r.handover_id) as { pending: number | null; recorded: number | null };
    if ((counts.recorded ?? 0) > 0 && (counts.pending ?? 0) === 0) {
      completeStmt.run(now.slice(0, 10), now, r.handover_id);
      audit(actor, "handover", r.handover_id, "complete_handover", "planned", "completed", reason);
    }
  }
}

export function cancelHandover(handoverId: string, actor: string) {
  const h = getPlannedHandover(handoverId);
  const active = db
    .prepare("SELECT case_id, result FROM handover_cases WHERE handover_id = ? AND removed_at IS NULL")
    .all(h.id) as Array<{ case_id: string; result: string | null }>;
  if (active.some((r) => r.result)) {
    throw new HandoverError(409, "result_recorded", "此點交批次已有案件登記結果，無法取消");
  }

  const now = ts();
  transaction(() => {
    db.prepare(
      `UPDATE handover_cases SET in_scope = 0, removed_at = ?, removed_by = ?, updated_at = ? WHERE handover_id = ? AND removed_at IS NULL`,
    ).run(now, actor, now, h.id);
    db.prepare("UPDATE handovers SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, h.id);
    for (const r of active) audit(actor, "case", r.case_id, "handover_cancelled", h.name, null, null);
    audit(actor, "handover", h.id, "cancel_handover", h.name, null, null);
  });
}

export function recordHandoverResults(
  handoverId: string,
  results: HandoverResultInput[],
  signer: string,
  actor: string,
) {
  const h = getPlannedHandover(handoverId);
  if (!signer.trim()) throw new HandoverError(422, "validation_failed", "點交登記必填：簽署人");
  if (results.length === 0) throw new HandoverError(422, "validation_failed", "results required");

  const ids = results.map((r) => r.case_id);
  const rows = db
    .prepare(
      `SELECT hc.case_id, hc.result, c.case_no, c.status, c.responsible_party_id
       FROM handover_cases hc JOIN cases c ON c.id = hc.case_id
       WHERE hc.handover_id = ? AND hc.removed_at IS NULL AND hc.case_id IN (${placeholders(ids.length)})`,
    )
    .all(h.id, ...ids) as Array<{
    case_id: string;
    result: string | null;
    case_no: string;
    status: string;
    responsible_party_id: string | null;
  }>;
  const rowMap = new Map(rows.map((r) => [r.case_id, r]));

  const problems: Array<{ case_id: string; reason: string }> = [];
  for (const r of results) {
    const row = rowMap.get(r.case_id);
    if (r.result !== "pass" && r.result !== "fail") problems.push({ case_id: r.case_id, reason: "結果須為通過或未過" });
    else if (!row) problems.push({ case_id: r.case_id, reason: "案件不在此點交批次中" });
    else if (row.result) problems.push({ case_id: r.case_id, reason: "已登記過點交結果" });
    else if (row.status !== "internally_closed") problems.push({ case_id: r.case_id, reason: "案件尚未內部結案" });
    else if (r.result === "fail" && !r.rework_reason?.trim()) problems.push({ case_id: r.case_id, reason: "未過必填原因類別" });
  }
  if (problems.length > 0) {
    throw new HandoverError(422, "validation_failed", "部分案件無法登記點交結果", problems);
  }

  const now = ts();
  let completed = false;
  transaction(() => {
    const setResult = db.prepare(
      `UPDATE handover_cases SET result = ?, note = ?, updated_at = ? WHERE handover_id = ? AND case_id = ?`,
    );
    const insertDecision = db.prepare(
      `INSERT INTO case_decisions (id, case_id, decision, source, rework_reason, attributed_party_id, attribution_status, handover_case_id, reason, decided_by, on_behalf_of, decided_at, created_at, updated_at)
       VALUES (?, ?, 'return', 'external_handover', ?, ?, 'assigned', ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const r of results) {
      const row = rowMap.get(r.case_id)!;
      const note = r.note?.trim() || null;
      const auditReason = [`簽署人：${signer.trim()}`, note].filter(Boolean).join("；");
      setResult.run(r.result, note, now, h.id, r.case_id);
      if (r.result === "pass") {
        updateCaseStatus(r.case_id, "externally_closed", actor);
        audit(actor, "case", r.case_id, "handover_pass", "internally_closed", "externally_closed", auditReason);
      } else {
        insertDecision.run(
          `dec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          r.case_id,
          r.rework_reason!.trim(),
          row.responsible_party_id,
          h.id,
          note ?? "點交未通過",
          actor,
          signer.trim(),
          now,
          now,
          now,
        );
        updateCaseStatus(r.case_id, "processing", actor);
        audit(actor, "case", r.case_id, "handover_fail", "internally_closed", "processing", auditReason);
      }
    }

    const pending = (
      db
        .prepare("SELECT COUNT(*) AS n FROM handover_cases WHERE handover_id = ? AND in_scope = 1 AND removed_at IS NULL AND result IS NULL")
        .get(h.id) as { n: number }
    ).n;
    if (pending === 0) {
      completed = true;
      db.prepare("UPDATE handovers SET status = 'completed', handover_date = ?, updated_at = ? WHERE id = ?").run(
        now.slice(0, 10),
        now,
        h.id,
      );
      audit(actor, "handover", h.id, "complete_handover", "planned", "completed", signer.trim());
    }
  });

  return { updated: results.length, completed };
}
