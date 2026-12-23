import { db, withTx } from "../db.js";
import { audit, taipeiToday, ts } from "../lib/activity.js";
import { isClosedCaseStatus } from "../lib/caseStatuses.js";
import { updateCaseStatus } from "./caseStatus.js";

import { AppError } from "../lib/appError.js";

export class HandoverError extends AppError {
  constructor(
    status: number,
    code: string,
    message: string,
    detail?: unknown,
  ) {
    super(status, code, message, detail);
  }
  get detail(): unknown {
    return this.details;
  }
}

export interface HandoverResultInput {
  case_id: string;
  result: "pass" | "fail" | null;
  note?: string;
  rework_reason?: string;
}

interface HandoverRow {
  id: string;
  name: string;
  status: string;
}

export function getHandoverCandidates(locationIds: string[]) {
  const ids = [...new Set(locationIds.filter(Boolean))];
  if (!ids.length) throw new HandoverError(422, "validation_failed", "location_ids required");
  const validLocations = db.prepare(`SELECT id FROM locations WHERE id IN (${placeholders(ids.length)})`).all(...ids) as Array<{ id: string }>;
  if (validLocations.length !== ids.length) throw new HandoverError(422, "validation_failed", "location_ids 包含無效區域");
  return db.prepare(`
    SELECT c.id AS case_id, c.case_no, c.description, c.status, l.id AS location_id,
           l.name AS location_name, l.drawing_code
    FROM cases c
    JOIN case_locations cl ON cl.case_id = c.id AND cl.is_primary = 1 AND cl.removed_at IS NULL
    JOIN locations l ON l.id = cl.location_id
    WHERE l.id IN (${placeholders(ids.length)}) AND c.status = 'internally_closed'
      AND NOT EXISTS (SELECT 1 FROM project_parties pp WHERE pp.id = c.reporter_party_id AND pp.is_self = 1)
      AND NOT EXISTS (
        SELECT 1 FROM handover_cases hc JOIN handovers h ON h.id = hc.handover_id
        WHERE hc.case_id = c.id AND hc.in_scope = 1 AND hc.removed_at IS NULL AND h.status = 'planned'
      )
    ORDER BY l.drawing_code, l.name, c.case_no
  `).all(...ids);
}

export function createHandover(input: { id: string; projectId: string; name: string; plannedDate: string | null; locationIds: string[]; caseIds: string[]; assigneeIds: string[]; actor: string }) {
  const locIds = [...new Set(input.locationIds.filter(Boolean))];
  let selected: string[] = [];
  let rejected: Array<{ case_id: string; reason: string }> = [];
  if (locIds.length > 0) {
    const locations = db.prepare(`SELECT id, project_id FROM locations WHERE id IN (${placeholders(locIds.length)})`).all(...locIds) as Array<{ id: string; project_id: string }>;
    if (locations.length !== locIds.length) throw new HandoverError(422, "validation_failed", "location_ids 包含無效區域");
    const conflict = db.prepare(`SELECT hl.location_id, h.name FROM handover_locations hl JOIN handovers h ON h.id=hl.handover_id WHERE hl.location_id IN (${placeholders(locIds.length)}) AND hl.removed_at IS NULL AND h.status='planned' LIMIT 1`).get(...locIds) as { location_id: string; name: string } | undefined;
    if (conflict) throw new HandoverError(409, "location_locked", `區域已在預定批次「${conflict.name}」中`, conflict);
    const candidates = getHandoverCandidates(locIds) as Array<{ case_id: string }>;
    const allowed = new Set(candidates.map((c) => c.case_id));
    selected = input.caseIds.length ? [...new Set(input.caseIds)].filter((id) => allowed.has(id)) : candidates.map((c) => c.case_id);
    rejected = input.caseIds.filter((id) => !allowed.has(id)).map((case_id) => ({ case_id, reason: "不符合候選條件或已被其他批次鎖定" }));
  } else if (input.caseIds.length > 0) {
    rejected = input.caseIds.map((case_id) => ({ case_id, reason: "未指定點交區域時請建立後再加入案件" }));
  }
  const now = ts();
  withTx(() => {
    db.prepare(`INSERT INTO handovers (id, project_id, name, scope_type, status, planned_date, created_at, updated_at) VALUES (?, ?, ?, 'area', 'planned', ?, ?, ?)`).run(input.id, input.projectId, input.name, input.plannedDate, now, now);
    const putLocation = db.prepare("INSERT INTO handover_locations (handover_id, location_id) VALUES (?, ?)");
    for (const loc of locIds) putLocation.run(input.id, loc);
    const putCase = db.prepare("INSERT INTO handover_cases (handover_id, case_id, in_scope, created_at, updated_at) VALUES (?, ?, 1, ?, ?)");
    for (const caseId of selected) putCase.run(input.id, caseId, now, now);
    const putAssignee = db.prepare("INSERT OR IGNORE INTO handover_assignees (handover_id, engineer_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?)");
    for (const eid of input.assigneeIds) putAssignee.run(input.id, eid, input.actor, now);
    audit(input.actor, "handover", input.id, "create_handover", null, input.name, null);
  });
  return { case_count: selected.length, rejected };
}

export function getSignerContacts() {
  return db.prepare(`SELECT pc.id AS signer_contact_id, pc.project_id, pc.person_id, p.name, pc.title
    FROM project_contacts pc LEFT JOIN persons p ON p.id = pc.person_id
    WHERE pc.can_sign_handover = 1 ORDER BY pc.project_id, p.name`).all();
}

const placeholders = (n: number) => Array(n).fill("?").join(",");

export function getPlannedHandover(id: string): HandoverRow {
  const h = db.prepare("SELECT id, name, status FROM handovers WHERE id = ?").get(id) as HandoverRow | undefined;
  if (!h) throw new HandoverError(404, "not_found", "點交批次不存在");
  if (h.status !== "planned") {
    throw new HandoverError(409, "handover_locked", "僅預定中的點交批次可調整");
  }
  return h;
}

function getLocationCaseCounts(handoverId: string, locationIds: string[]): Map<string, number> {
  if (locationIds.length === 0) return new Map();
  const rows = db
    .prepare(
      `SELECT cl.location_id, COUNT(*) AS cnt
       FROM handover_cases hc
       JOIN case_locations cl ON cl.case_id = hc.case_id AND cl.is_primary = 1 AND cl.removed_at IS NULL
       WHERE hc.handover_id = ? AND hc.in_scope = 1 AND hc.removed_at IS NULL
         AND cl.location_id IN (${placeholders(locationIds.length)})
       GROUP BY cl.location_id`,
    )
    .all(handoverId, ...locationIds) as Array<{ location_id: string; cnt: number }>;
  return new Map(rows.map((r) => [r.location_id, r.cnt]));
}

function syncHandoverLocationsTx(
  handoverId: string,
  mode: "replace" | "add",
  rawLocationIds: string[],
  rawTransferIds: string[],
  actor: string,
  now: string,
) {
  const nextIds = [...new Set(rawLocationIds.filter(Boolean))];
  if (nextIds.length > 0) {
    const valid = db
      .prepare(`SELECT id FROM locations WHERE id IN (${placeholders(nextIds.length)})`)
      .all(...nextIds) as Array<{ id: string }>;
    if (valid.length !== nextIds.length) {
      throw new HandoverError(422, "validation_failed", "location_ids 包含無效區域");
    }
  }

  const currentRows = db
    .prepare("SELECT location_id FROM handover_locations WHERE handover_id = ? AND removed_at IS NULL")
    .all(handoverId) as Array<{ location_id: string }>;
  const currentSet = new Set(currentRows.map((r) => r.location_id));
  const nextSet = new Set(nextIds);

  const toAdd = nextIds.filter((id) => !currentSet.has(id));
  const toRemove = mode === "replace" ? [...currentSet].filter((id) => !nextSet.has(id)) : [];

  if (toRemove.length > 0) {
    const counts = getLocationCaseCounts(handoverId, toRemove);
    const blocking = toRemove.filter((id) => (counts.get(id) ?? 0) > 0);
    if (blocking.length > 0) {
      throw new HandoverError(
        409,
        "location_has_cases",
        "無法移除仍有案件的點交區域，請先移出該區案件",
        { location_ids: blocking },
      );
    }
  }

  const transferSet = new Set(rawTransferIds.filter(Boolean));
  if (toAdd.length > 0) {
    const conflicts = db
      .prepare(
        `SELECT hl.location_id, hl.handover_id, h.name
         FROM handover_locations hl
         JOIN handovers h ON h.id = hl.handover_id
         WHERE hl.location_id IN (${placeholders(toAdd.length)})
           AND hl.handover_id != ?
           AND hl.removed_at IS NULL
           AND h.status = 'planned'`,
      )
      .all(...toAdd, handoverId) as Array<{ location_id: string; handover_id: string; name: string }>;

    const unapproved = conflicts.filter((c) => !transferSet.has(c.location_id));
    if (unapproved.length > 0) {
      throw new HandoverError(
        409,
        "location_locked",
        `區域已在預定批次「${unapproved[0].name}」中`,
        unapproved,
      );
    }

    const softRemoveOther = db.prepare(
      "UPDATE handover_locations SET removed_at = ?, removed_by = ? WHERE handover_id = ? AND location_id = ?",
    );
    for (const c of conflicts) {
      const otherCounts = getLocationCaseCounts(c.handover_id, [c.location_id]);
      if ((otherCounts.get(c.location_id) ?? 0) > 0) {
        throw new HandoverError(
          409,
          "source_location_has_cases",
          `區域在原預定批次「${c.name}」中仍有案件，無法直接改排`,
          c,
        );
      }
      softRemoveOther.run(now, actor, c.handover_id, c.location_id);
      audit(actor, "handover", c.handover_id, "remove_location", c.location_id, null, `transferred_to:${handoverId}`);
    }
  }

  if (toRemove.length > 0) {
    const softRemove = db.prepare(
      "UPDATE handover_locations SET removed_at = ?, removed_by = ? WHERE handover_id = ? AND location_id = ?",
    );
    for (const locId of toRemove) {
      softRemove.run(now, actor, handoverId, locId);
      audit(actor, "handover", handoverId, "remove_location", locId, null, null);
    }
  }

  if (toAdd.length > 0) {
    const upsert = db.prepare(
      `INSERT INTO handover_locations (handover_id, location_id, removed_at, removed_by)
       VALUES (?, ?, NULL, NULL)
       ON CONFLICT(handover_id, location_id) DO UPDATE SET removed_at = NULL, removed_by = NULL`,
    );
    for (const locId of toAdd) {
      upsert.run(handoverId, locId);
      audit(actor, "handover", handoverId, "add_location", null, locId, null);
    }
  }

  return { added_locations: toAdd, removed_locations: toRemove };
}

function addCasesInsideTx(handover: HandoverRow, rawCaseIds: string[], actor: string, now: string) {
  const ids = Array.from(new Set(rawCaseIds.filter(Boolean)));
  if (ids.length === 0) return { added: 0, rejected: [] as Array<{ case_id: string; case_no: string | null; reason: string }> };

  const cases = db
    .prepare(`SELECT id, case_no, status FROM cases WHERE id IN (${placeholders(ids.length)})`)
    .all(...ids) as Array<{ id: string; case_no: string; status: string }>;
  const caseMap = new Map(cases.map((c) => [c.id, c]));

  const occupied = db
    .prepare(
      `SELECT hc.case_id, h.name
       FROM handover_cases hc JOIN handovers h ON h.id = hc.handover_id
       WHERE hc.case_id IN (${placeholders(ids.length)}) AND hc.handover_id != ?
         AND hc.in_scope = 1 AND hc.removed_at IS NULL AND h.status = 'planned'`,
    )
    .all(...ids, handover.id) as Array<{ case_id: string; name: string }>;
  const occupiedMap = new Map(occupied.map((o) => [o.case_id, o.name]));

  const existing = db
    .prepare(`SELECT case_id, removed_at FROM handover_cases WHERE handover_id = ? AND case_id IN (${placeholders(ids.length)})`)
    .all(handover.id, ...ids) as Array<{ case_id: string; removed_at: string | null }>;
  const existingMap = new Map(existing.map((e) => [e.case_id, e]));

  const accepted: string[] = [];
  const rejected: Array<{ case_id: string; case_no: string | null; reason: string }> = [];
  for (const id of ids) {
    const c = caseMap.get(id);
    const row = existingMap.get(id);
    let reason: string | null = null;
    if (!c) reason = "案件不存在";
    else if (isClosedCaseStatus(c.status)) reason = "案件已結案、合併或作廢，不納入點交";
    else if (occupiedMap.has(id)) reason = `已在預定批次「${occupiedMap.get(id)}」中`;
    else if (row && !row.removed_at) reason = "已在此批次中";
    if (reason) rejected.push({ case_id: id, case_no: c?.case_no ?? null, reason });
    else accepted.push(id);
  }

  const insert = db.prepare(
    `INSERT INTO handover_cases (handover_id, case_id, in_scope, created_at, updated_at) VALUES (?, ?, 1, ?, ?)`,
  );
  const revive = db.prepare(
    `UPDATE handover_cases SET in_scope = 1, removed_at = NULL, removed_by = NULL, result = NULL, note = NULL, updated_at = ?
     WHERE handover_id = ? AND case_id = ?`,
  );
  for (const id of accepted) {
    if (existingMap.has(id)) revive.run(now, handover.id, id);
    else insert.run(handover.id, id, now, now);
    audit(actor, "case", id, "handover_added", null, handover.name, null);
  }
  if (accepted.length > 0) {
    audit(actor, "handover", handover.id, "add_cases", null, accepted.join(","), null);
  }
  return { added: accepted.length, rejected };
}

export function updateHandoverDetails(
  handoverId: string,
  input: {
    name?: string;
    plannedDate?: string | null;
    locationIds?: string[];
    transferLocationIds?: string[];
    addCaseIds?: string[];
  },
  actor: string,
) {
  const h = getPlannedHandover(handoverId);
  const current = db.prepare("SELECT planned_date FROM handovers WHERE id = ?").get(h.id) as { planned_date: string | null };
  const name = input.name !== undefined ? String(input.name).trim() : h.name;
  if (!name) throw new HandoverError(422, "validation_failed", "name required");
  const plannedDate = input.plannedDate !== undefined ? input.plannedDate || null : current.planned_date;
  const now = ts();

  let caseResult = { added: 0, rejected: [] as Array<{ case_id: string; case_no: string | null; reason: string }> };
  withTx(() => {
    db.prepare("UPDATE handovers SET name = ?, planned_date = ?, updated_at = ? WHERE id = ?").run(name, plannedDate, now, h.id);
    if (name !== h.name) audit(actor, "handover", h.id, "update_handover", h.name, name, null);
    if (plannedDate !== current.planned_date) {
      audit(actor, "handover", h.id, "update_planned_date", current.planned_date, plannedDate, null);
    }
    if (input.locationIds !== undefined) {
      syncHandoverLocationsTx(h.id, "replace", input.locationIds, input.transferLocationIds ?? [], actor, now);
    }
    if (input.addCaseIds && input.addCaseIds.length > 0) {
      caseResult = addCasesInsideTx({ ...h, name }, input.addCaseIds, actor, now);
    }
  });

  const updated = db.prepare("SELECT * FROM handovers WHERE id = ?").get(h.id) as Record<string, unknown>;
  const locations = db
    .prepare(
      `SELECT l.id, l.name, l.drawing_code FROM handover_locations hl
       JOIN locations l ON l.id = hl.location_id
       WHERE hl.handover_id = ? AND hl.removed_at IS NULL
       ORDER BY l.drawing_code, l.name`,
    )
    .all(h.id) as Array<{ id: string; name: string; drawing_code: string | null }>;
  return {
    ...updated,
    locations,
    location_ids: locations.map((l) => l.id),
    added_cases: caseResult.added,
    rejected: caseResult.rejected,
  };
}

export function addCasesToHandover(
  handoverId: string,
  caseIds: string[],
  actor: string,
  options?: { addLocationIds?: string[]; transferLocationIds?: string[] },
) {
  const h = getPlannedHandover(handoverId);
  const ids = Array.from(new Set(caseIds.filter(Boolean)));
  if (ids.length === 0) throw new HandoverError(422, "validation_failed", "case_ids required");

  const now = ts();
  return withTx(() => {
    const locResult =
      options?.addLocationIds && options.addLocationIds.length > 0
        ? syncHandoverLocationsTx(h.id, "add", options.addLocationIds, options.transferLocationIds ?? [], actor, now)
        : { added_locations: [] as string[], removed_locations: [] as string[] };
    const caseResult = addCasesInsideTx(h, ids, actor, now);
    return { ...caseResult, added_locations: locResult.added_locations };
  });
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
    db
      .prepare(
        `SELECT 1 FROM handover_assignees ha
         WHERE ha.handover_id = ?
           AND (
             ha.engineer_id = ?
             OR ha.engineer_id = 'pc_' || ?
             OR ha.engineer_id = (SELECT display_name FROM users WHERE id = ?)
           )`,
      )
      .get(handoverId, actor, actor, actor),
  );
}

export function removeCaseFromHandover(handoverId: string, caseId: string, actor: string) {
  const h = getPlannedHandover(handoverId);
  const row = db
    .prepare("SELECT hc.result, c.status FROM handover_cases hc JOIN cases c ON c.id=hc.case_id WHERE hc.handover_id = ? AND hc.case_id = ? AND hc.removed_at IS NULL")
    .get(h.id, caseId) as { result: string | null; status: string } | undefined;
  if (!row) throw new HandoverError(404, "not_found", "此案件不在該點交批次中");
  if (row.status !== "internally_closed" && db.prepare("SELECT 1 FROM case_decisions WHERE case_id=? AND handover_case_id=? LIMIT 1").get(caseId, h.id)) throw new HandoverError(409, "result_recorded", "已完成點交的案件不可移出");

  const now = ts();
  withTx(() => {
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
       WHERE hc.case_id = ? AND hc.in_scope = 1 AND hc.removed_at IS NULL AND h.status = 'planned'`,
    )
    .all(caseId) as Array<{ handover_id: string; name: string }>;
  if (rows.length === 0) return;

  const now = ts();
  const removeStmt = db.prepare(
    `UPDATE handover_cases SET in_scope = 0, removed_at = ?, removed_by = ?, updated_at = ?
     WHERE handover_id = ? AND case_id = ?`,
  );

  for (const r of rows) {
    removeStmt.run(now, actor, now, r.handover_id, caseId);
    audit(actor, "case", caseId, "handover_removed", r.name, null, reason);
    audit(actor, "handover", r.handover_id, "remove_case", caseId, null, reason);

  }
}

export function cancelHandover(handoverId: string, actor: string) {
  const h = getPlannedHandover(handoverId);
  const active = db
    .prepare(`SELECT hc.case_id FROM handover_cases hc JOIN cases c ON c.id=hc.case_id WHERE hc.handover_id=? AND hc.removed_at IS NULL AND c.status!='internally_closed' AND EXISTS (SELECT 1 FROM case_decisions cd WHERE cd.case_id=hc.case_id AND cd.handover_case_id=hc.handover_id)`)
    .all(h.id) as Array<{ case_id: string }>;
  if (active.length) {
    throw new HandoverError(409, "result_recorded", "此點交批次已有案件登記結果，無法取消");
  }

  const affectedCases = db
    .prepare("SELECT case_id FROM handover_cases WHERE handover_id = ? AND removed_at IS NULL")
    .all(h.id) as Array<{ case_id: string }>;

  const now = ts();
  withTx(() => {
    db.prepare(
      `UPDATE handover_cases SET in_scope = 0, removed_at = ?, removed_by = ?, updated_at = ? WHERE handover_id = ? AND removed_at IS NULL`,
    ).run(now, actor, now, h.id);
    db.prepare("UPDATE handovers SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, h.id);
    for (const r of affectedCases) audit(actor, "case", r.case_id, "handover_cancelled", h.name, null, null);
    audit(actor, "handover", h.id, "cancel_handover", h.name, null, null);
  });
}

function applyHandoverDecisionRowTx(
  handoverId: string,
  row: { case_id: string; responsible_party_id: string | null },
  value: { result: "pass" | "fail"; note: string | null; rework_reason: string | null },
  actor: string,
  effectiveSigner: string,
  auditReason: string | null,
  now: string,
) {
  db.prepare(
    `UPDATE handover_cases SET result = ?, note = ?, rework_reason = ?, updated_at = ? WHERE handover_id = ? AND case_id = ?`,
  ).run(value.result, value.note, value.result === "fail" ? value.rework_reason : null, now, handoverId, row.case_id);

  const decId = `dec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  if (value.result === "pass") {
    db.prepare(
      `INSERT INTO case_decisions (id, case_id, decision, source, handover_case_id, reason, decided_by, on_behalf_of, decided_at, created_at, updated_at)
       VALUES (?, ?, 'external_close', 'external_handover', ?, ?, ?, ?, ?, ?, ?)`,
    ).run(decId, row.case_id, handoverId, value.note ?? "外部點交通過", actor, effectiveSigner, now, now, now);
    updateCaseStatus(row.case_id, "externally_closed", actor);
    audit(actor, "case", row.case_id, "handover_pass", "internally_closed", "externally_closed", auditReason);
  } else {
    db.prepare(
      `INSERT INTO case_decisions (id, case_id, decision, source, rework_reason, attributed_party_id, attribution_status, handover_case_id, reason, decided_by, on_behalf_of, decided_at, created_at, updated_at)
       VALUES (?, ?, 'return', 'external_handover', ?, ?, 'assigned', ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      decId,
      row.case_id,
      value.rework_reason,
      row.responsible_party_id,
      handoverId,
      value.note ?? "點交未通過",
      actor,
      effectiveSigner,
      now,
      now,
      now,
    );
    updateCaseStatus(row.case_id, "processing", actor);
    audit(actor, "case", row.case_id, "handover_fail", "internally_closed", "processing", auditReason);
  }
}

function markHandoverCompletedTx(
  handoverId: string,
  handoverDate: string,
  signerContactId: string,
  onBehalfOf: string | undefined,
  actor: string,
  now: string,
) {
  db.prepare(
    `UPDATE handovers SET status = 'completed', handover_date = ?, signer_contact_id = ?, signed_by_person_id = (SELECT person_id FROM project_contacts WHERE id = ?), on_behalf_of = ?, completed_by = ?, updated_at = ? WHERE id = ?`,
  ).run(handoverDate, signerContactId, signerContactId, onBehalfOf?.trim() || null, actor, now, handoverId);
  audit(actor, "handover", handoverId, "complete_handover", "planned", "completed", signerContactId.trim());
}

export function recordHandoverResults(
  handoverId: string,
  results: HandoverResultInput[],
  signer: string,
  actor: string,
  mode: "draft" | "complete" = "complete",
  options: { handoverDate?: string; onBehalfOf?: string } = {},
) {
  const h = getPlannedHandover(handoverId);
  if (results.length === 0) throw new HandoverError(422, "validation_failed", "results required");
  if (mode === "complete") {
    if (!signer.trim() || !db.prepare("SELECT pc.id FROM project_contacts pc LEFT JOIN persons p ON p.id=pc.person_id WHERE pc.id=? AND pc.can_sign_handover=1").get(signer)) throw new HandoverError(422,"invalid_signer","簽署人不存在或未具點交簽署資格");
    if (!options.handoverDate || !/^\d{4}-\d{2}-\d{2}$/.test(options.handoverDate)) throw new HandoverError(422,"validation_failed","handover_date 必須為 YYYY-MM-DD");
  }

  const ids = results.map((r) => r.case_id);
  const rows = db
    .prepare(
      `SELECT hc.case_id, hc.result, c.case_no, c.status, c.responsible_party_id
       FROM handover_cases hc JOIN cases c ON c.id = hc.case_id
       WHERE hc.handover_id = ? AND hc.in_scope = 1 AND hc.removed_at IS NULL AND hc.case_id IN (${placeholders(ids.length)})`,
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
    if (r.result !== "pass" && r.result !== "fail" && !(mode === "draft" && r.result === null)) problems.push({ case_id: r.case_id, reason: "結果須為通過、未過或草稿清除" });
    else if (!row) problems.push({ case_id: r.case_id, reason: "案件不在此點交批次中" });
    else if (row.status !== "internally_closed") problems.push({ case_id: r.case_id, reason: "案件尚未內部結案" });
    else if (r.result === "fail" && mode === "complete" && !r.rework_reason?.trim()) problems.push({ case_id: r.case_id, reason: "未過必填原因類別" });
  }
  if (problems.length > 0) {
    throw new HandoverError(422, "validation_failed", "部分案件無法登記點交結果", problems);
  }

  const now = ts();
  let completed = false;
  withTx(() => {
    const setDraft = db.prepare(
      `UPDATE handover_cases SET result = ?, note = ?, rework_reason = ?, updated_at = ? WHERE handover_id = ? AND case_id = ?`,
    );
    const effectiveSigner = options.onBehalfOf?.trim() || signer;
    for (const r of results) {
      const row = rowMap.get(r.case_id)!;
      const note = r.note?.trim() || null;
      if (mode === "draft") {
        setDraft.run(r.result, note, r.result === "fail" ? r.rework_reason?.trim() || null : null, now, h.id, r.case_id);
        audit(actor, "case", r.case_id, "handover_draft_saved", row.result, r.result, note);
        continue;
      }
      const auditReason = [`簽署人：${signer.trim()}`, note].filter(Boolean).join("；");
      applyHandoverDecisionRowTx(
        h.id,
        row,
        { result: r.result as "pass" | "fail", note, rework_reason: r.result === "fail" ? r.rework_reason!.trim() : null },
        actor,
        effectiveSigner,
        auditReason,
        now,
      );
    }

    if (mode === "draft") return;
    const pending = (
      db
        .prepare("SELECT COUNT(*) AS n FROM handover_cases hc JOIN cases c ON c.id=hc.case_id WHERE hc.handover_id = ? AND hc.in_scope = 1 AND hc.removed_at IS NULL AND c.status = 'internally_closed'")
        .get(h.id) as { n: number }
    ).n;
    if (pending === 0) {
      completed = true;
      markHandoverCompletedTx(h.id, options.handoverDate!, signer, options.onBehalfOf, actor, now);
    }
  });

  return { updated: results.length, completed };
}

export function completeHandover(handoverId: string, results: HandoverResultInput[], signer: string, actor: string, options: { handoverDate?: string; onBehalfOf?: string } = {}) {
  const h = getPlannedHandover(handoverId);
  let resolvedSigner = signer.trim();
  if (!resolvedSigner) {
    const assigned = db
      .prepare(
        `SELECT pc.id
         FROM handover_assignees ha
         JOIN project_contacts pc ON pc.can_sign_handover = 1
         LEFT JOIN persons p ON p.id = pc.person_id
         WHERE ha.handover_id = ?
           AND (pc.id = 'pc_' || ha.engineer_id OR p.name = ha.engineer_id)
         ORDER BY pc.id
         LIMIT 1`,
      )
      .get(h.id) as { id: string } | undefined;
    resolvedSigner = assigned?.id ?? "";
  }
  if (!resolvedSigner) {
    const fallback = db.prepare("SELECT id FROM project_contacts WHERE can_sign_handover=1 ORDER BY id LIMIT 1").get() as { id: string } | undefined;
    resolvedSigner = fallback?.id ?? "";
  }
  if (!resolvedSigner || !db.prepare("SELECT pc.id FROM project_contacts pc LEFT JOIN persons p ON p.id=pc.person_id WHERE pc.id=? AND pc.can_sign_handover=1").get(resolvedSigner)) throw new HandoverError(422, "invalid_signer", "簽署人不存在或未具點交簽署資格");
  const resolvedDate = options.handoverDate?.trim() || taipeiToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(resolvedDate)) throw new HandoverError(422, "validation_failed", "handover_date 必須為 YYYY-MM-DD");
  const rows = db.prepare(`SELECT hc.case_id,hc.result,hc.note,hc.rework_reason,c.case_no,c.status,c.responsible_party_id FROM handover_cases hc JOIN cases c ON c.id=hc.case_id WHERE hc.handover_id=? AND hc.in_scope=1 AND hc.removed_at IS NULL`).all(h.id) as Array<{case_id:string;result:string|null;note:string|null;rework_reason:string|null;case_no:string;status:string;responsible_party_id:string|null}>;
  if (!rows.length) throw new HandoverError(422, "validation_failed", "點交批次沒有有效範圍案件");
  const byId = new Map(rows.map((r) => [r.case_id, r]));
  const problems: Array<{case_id:string;reason:string}> = [];
  for (const item of results) {
    const row = byId.get(item.case_id);
    if (!row) { problems.push({case_id:item.case_id,reason:"案件不在此點交批次中"}); continue; }
    if (row.status !== "internally_closed") problems.push({case_id:item.case_id,reason:"案件尚未內部結案"});
    if (!["pass","fail",null].includes(item.result)) problems.push({case_id:item.case_id,reason:"結果須為通過或未過"});
  }
  const merged = new Map<string,{result:string|null;note:string|null;rework_reason:string|null}>();
  for (const row of rows) merged.set(row.case_id,{result:row.result,note:row.note,rework_reason:row.rework_reason});
  for (const item of results) merged.set(item.case_id,{result:item.result,note:item.note?.trim()||null,rework_reason:item.result === "fail" ? item.rework_reason?.trim()||null : null});
  for (const row of rows) if (row.status === "internally_closed") {
    const value=merged.get(row.case_id)!;
    if (value.result !== "pass" && value.result !== "fail") problems.push({case_id:row.case_id,reason:"缺少點交結果"});
    else if (value.result === "fail" && !value.rework_reason) problems.push({case_id:row.case_id,reason:"未過必填原因類別"});
  }
  if (problems.length) throw new HandoverError(422,"validation_failed","點交結果尚未完整",problems);
  const now=ts();
  withTx(() => {
    const effective = options.onBehalfOf?.trim() || resolvedSigner;
    for (const row of rows) {
      if (row.status !== "internally_closed") continue;
      const value = merged.get(row.case_id)!;
      applyHandoverDecisionRowTx(
        h.id,
        row,
        { result: value.result as "pass" | "fail", note: value.note, rework_reason: value.rework_reason },
        actor,
        effective,
        value.note,
        now,
      );
    }
    markHandoverCompletedTx(h.id, resolvedDate, resolvedSigner, options.onBehalfOf, actor, now);
  });
  return {updated: rows.filter((r)=>r.status === "internally_closed").length,completed:true};
}

export function correctCompletedHandoverCase(handoverId: string, caseId: string, reason: string, actor: string) {
  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    throw new HandoverError(422, "validation_failed", "更正原因為必填");
  }

  const h = db.prepare("SELECT id, name, status FROM handovers WHERE id = ?").get(handoverId) as HandoverRow | undefined;
  if (!h) throw new HandoverError(404, "not_found", "點交批次不存在");
  if (h.status !== "completed") {
    throw new HandoverError(409, "handover_not_completed", "僅已完成的點交批次可執行更正");
  }

  const hc = db
    .prepare(
      `SELECT hc.result, c.status AS case_status
       FROM handover_cases hc
       JOIN cases c ON c.id = hc.case_id
       WHERE hc.handover_id = ? AND hc.case_id = ? AND hc.in_scope = 1 AND hc.removed_at IS NULL`,
    )
    .get(handoverId, caseId) as { result: string | null; case_status: string } | undefined;
  if (!hc) throw new HandoverError(404, "not_found", "此案件不在該點交批次範圍內");
  if (hc.result !== "pass" || hc.case_status !== "externally_closed") {
    throw new HandoverError(409, "case_not_correctable", "僅已外部結案且點交通過的案件可更正退回");
  }

  const now = ts();
  const decisionId = `dec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  withTx(() => {
    db.prepare(
      `INSERT INTO case_decisions (id, case_id, decision, source, handover_case_id, reason, decided_by, decided_at, created_at, updated_at)
       VALUES (?, ?, 'correction', 'external_handover_correction', ?, ?, ?, ?, ?, ?)`,
    ).run(decisionId, caseId, handoverId, trimmedReason, actor, now, now, now);
    updateCaseStatus(caseId, "internally_closed", actor);
    db.prepare("UPDATE cases SET externally_closed_at = NULL, updated_at = ? WHERE id = ?").run(now, caseId);
    audit(actor, "case", caseId, "handover_correction", "externally_closed", "internally_closed", trimmedReason);
    audit(actor, "handover", handoverId, "correct_handover_case", caseId, "internally_closed", trimmedReason);
  });

  return { ok: true, handover_id: handoverId, case_id: caseId, status: "internally_closed", decision_id: decisionId };
}
