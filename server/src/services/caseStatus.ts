import type { SQLInputValue } from "node:sqlite";
import { db, withTx } from "../db.js";
import { audit, ts } from "../lib/activity.js";
import { isValidCaseStatus, type CaseStatus } from "../lib/caseStatuses.js";

export function updateCaseStatus(caseId: string, toStatus: CaseStatus, changedBy: string) {
  if (!isValidCaseStatus(toStatus)) {
    throw new Error(`Invalid case status: ${String(toStatus)}`);
  }
  return withTx(() => {
    const row = db.prepare("SELECT status, case_no FROM cases WHERE id = ?").get(caseId) as { status: string; case_no: string } | undefined;
    const fromStatus = row?.status ?? null;
    if (!row) return null;
    if (fromStatus === toStatus) return row;

    const now = ts();
    const extra: string[] = ["status = ?", "updated_at = ?"];
    const vals: SQLInputValue[] = [toStatus, now];
    if (toStatus === "submitted") {
      extra.push("submitted_at = ?");
      vals.push(now);
    }
    if (toStatus === "internally_closed") {
      extra.push("internally_closed_at = ?");
      vals.push(now);
    }
    if (toStatus === "externally_closed") {
      extra.push("externally_closed_at = ?");
      vals.push(now);
    }
    vals.push(caseId);
    db.prepare(`UPDATE cases SET ${extra.join(", ")} WHERE id = ?`).run(...vals);

    db.prepare(
      "INSERT INTO case_status_history (id, case_id, from_status, to_status, changed_by, changed_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run(
      `hist_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      caseId,
      fromStatus,
      toStatus,
      changedBy,
      now,
      now,
    );

    audit(changedBy, "case", caseId, "status_change", fromStatus, toStatus, null);
    return db.prepare("SELECT * FROM cases WHERE id = ?").get(caseId) as Record<string, unknown> | undefined;
  });
}
