import { Router } from "express";
import { db } from "../db.js";
import { requireRoles } from "../auth.js";
import { audit, ts } from "../lib/activity.js";

export const router = Router();

// GET /api/handovers - 列出所有點交批次與準備度統計
router.get("/", (_req, res) => {
  const rows = db
    .prepare("SELECT * FROM handovers ORDER BY created_at DESC")
    .all() as any[];

  const casesByHandover = new Map<string, any[]>();
  const allHc = db
    .prepare(
      `SELECT hc.handover_id, hc.in_scope, hc.result, c.status
       FROM handover_cases hc
       JOIN cases c ON c.id = hc.case_id
       WHERE hc.in_scope = 1`,
    )
    .all() as any[];
  for (const row of allHc) {
    const list = casesByHandover.get(row.handover_id) ?? [];
    list.push(row);
    casesByHandover.set(row.handover_id, list);
  }

  const assigneesByHandover = new Map<string, string[]>();
  const allAssignees = db
    .prepare("SELECT handover_id, engineer_id FROM handover_assignees ORDER BY engineer_id")
    .all() as any[];
  for (const row of allAssignees) {
    const list = assigneesByHandover.get(row.handover_id) ?? [];
    list.push(row.engineer_id);
    assigneesByHandover.set(row.handover_id, list);
  }

  const data = rows.map((h) => {
    const cases = casesByHandover.get(h.id) ?? [];
    const total = cases.length;
    const ready = cases.filter(
      (c) => c.status === "internally_closed" || c.status === "externally_closed",
    ).length;
    const passed = cases.filter((c) => c.result === "pass" || c.status === "externally_closed").length;
    const failed = cases.filter((c) => c.result === "fail").length;
    const assignees = assigneesByHandover.get(h.id) ?? [];

    return {
      ...h,
      total_cases: total,
      ready_cases: ready,
      passed_cases: passed,
      failed_cases: failed,
      readiness_pct: total > 0 ? Math.round((ready / total) * 100) : 0,
      assignees,
    };
  });

  res.json({ data });
});

// GET /api/handovers/:id - 取得單一點交批次明細
router.get("/:id", (req, res) => {
  const h = db.prepare("SELECT * FROM handovers WHERE id = ?").get(req.params.id) as any;
  if (!h) return res.status(404).json({ error: "not_found" });

  const cases = db
    .prepare(
      `SELECT hc.*, c.case_no, c.description, c.status AS case_status, c.responsible_engineer_id, c.due_date
       FROM handover_cases hc
       JOIN cases c ON c.id = hc.case_id
       WHERE hc.handover_id = ?
       ORDER BY c.case_no ASC`,
    )
    .all(h.id);

  const assignees = (
    db
      .prepare("SELECT engineer_id FROM handover_assignees WHERE handover_id = ? ORDER BY engineer_id")
      .all(h.id) as any[]
  ).map((a) => a.engineer_id);

  res.json({ data: { ...h, cases, assignees } });
});

// POST /api/handovers - 建立點交批次（可同時帶入 case_ids）
router.post("/", requireRoles("pm", "admin"), (req, res) => {
  const b = req.body ?? {};
  const name = String(b.name ?? "").trim();
  if (!name) {
    return res.status(422).json({ error: "validation_failed", message: "name required" });
  }

  const id = `ho_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = ts();
  const actor: string = (req as any).actorInfo.actor;
  const caseIds: string[] = Array.isArray(b.case_ids) ? b.case_ids : [];
  const assigneeIds: string[] = Array.isArray(b.assignee_ids) ? b.assignee_ids : [];

  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT INTO handovers (id, project_id, name, scope_type, status, planned_date, created_at, updated_at)
       VALUES (?, ?, ?, 'area', 'planned', ?, ?, ?)`,
    ).run(id, b.project_id ?? "p_demo", name, b.planned_date ?? null, now, now);

    const insertHc = db.prepare(
      `INSERT OR IGNORE INTO handover_cases (handover_id, case_id, in_scope, created_at, updated_at)
       VALUES (?, ?, 1, ?, ?)`,
    );
    for (const cid of caseIds) {
      insertHc.run(id, cid, now, now);
    }

    const insertAssignee = db.prepare(
      `INSERT OR IGNORE INTO handover_assignees (handover_id, engineer_id, assigned_by, assigned_at)
       VALUES (?, ?, ?, ?)`,
    );
    for (const eid of assigneeIds) {
      insertAssignee.run(id, eid, actor, now);
    }

    audit(actor, "handover", id, "create_handover", null, name, null);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  res.status(201).json({
    data: { id, name, planned_date: b.planned_date ?? null, case_count: caseIds.length, assignees: assigneeIds },
  });
});

// PATCH /api/handovers/:id - 編輯點交批次名稱與預計點交日
router.patch("/:id", requireRoles("pm", "admin"), (req, res) => {
  const h = db.prepare("SELECT * FROM handovers WHERE id = ?").get(req.params.id) as any;
  if (!h) return res.status(404).json({ error: "not_found" });

  const b = req.body ?? {};
  const name = b.name !== undefined ? String(b.name).trim() : h.name;
  if (!name) {
    return res.status(422).json({ error: "validation_failed", message: "name required" });
  }
  const plannedDate = b.planned_date !== undefined ? (b.planned_date || null) : h.planned_date;
  const now = ts();
  const actor: string = (req as any).actorInfo.actor;

  db.prepare("UPDATE handovers SET name = ?, planned_date = ?, updated_at = ? WHERE id = ?").run(
    name,
    plannedDate,
    now,
    h.id,
  );
  audit(actor, "handover", h.id, "update_handover", h.name, name, null);
  const updated = db.prepare("SELECT * FROM handovers WHERE id = ?").get(h.id);
  res.json({ data: updated });
});

// DELETE /api/handovers/:id - 刪除點交批次（若已有外部點交通過案件則禁止刪除）
router.delete("/:id", requireRoles("pm", "admin"), (req, res) => {
  const h = db.prepare("SELECT * FROM handovers WHERE id = ?").get(req.params.id) as any;
  if (!h) return res.status(404).json({ error: "not_found" });

  const passedCount = (
    db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM handover_cases hc
         JOIN cases c ON c.id = hc.case_id
         WHERE hc.handover_id = ? AND (hc.result = 'pass' OR c.status = 'externally_closed')`,
      )
      .get(h.id) as { cnt: number }
  ).cnt;
  if (passedCount > 0) {
    return res.status(409).json({
      error: "conflict",
      message: "此點交批次已有案件完成外部點交，無法刪除",
    });
  }

  const actor: string = (req as any).actorInfo.actor;
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM handover_cases WHERE handover_id = ?").run(h.id);
    db.prepare("DELETE FROM handover_assignees WHERE handover_id = ?").run(h.id);
    db.prepare("DELETE FROM handovers WHERE id = ?").run(h.id);
    audit(actor, "handover", h.id, "delete_handover", h.name, null, null);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  res.json({ ok: true });
});

// POST /api/handovers/:id/cases - 將案件加入既有預定點交批次
router.post("/:id/cases", requireRoles("pm", "admin"), (req, res) => {
  const h = db.prepare("SELECT * FROM handovers WHERE id = ?").get(req.params.id) as any;
  if (!h) return res.status(404).json({ error: "not_found" });

  const caseIds: string[] = Array.isArray(req.body?.case_ids) ? req.body.case_ids : [];
  const actor: string = (req as any).actorInfo.actor;
  const now = ts();
  const insertHc = db.prepare(
    `INSERT OR IGNORE INTO handover_cases (handover_id, case_id, in_scope, created_at, updated_at)
     VALUES (?, ?, 1, ?, ?)`,
  );
  db.exec("BEGIN");
  try {
    for (const cid of caseIds) {
      insertHc.run(h.id, cid, now, now);
    }
    audit(actor, "handover", h.id, "add_cases", null, String(caseIds.length), null);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  res.json({ data: { ok: true, added: caseIds.length } });
});

// POST /api/handovers/:id/assignees - 指派點交批次給複數工程師
router.post("/:id/assignees", requireRoles("pm", "admin"), (req, res) => {
  const h = db.prepare("SELECT * FROM handovers WHERE id = ?").get(req.params.id) as any;
  if (!h) return res.status(404).json({ error: "not_found" });

  const assigneeIds: string[] = Array.isArray(req.body?.assignee_ids) ? req.body.assignee_ids : [];
  const actor: string = (req as any).actorInfo.actor;
  const now = ts();

  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM handover_assignees WHERE handover_id = ?").run(h.id);
    const insertAssignee = db.prepare(
      `INSERT OR IGNORE INTO handover_assignees (handover_id, engineer_id, assigned_by, assigned_at)
       VALUES (?, ?, ?, ?)`,
    );
    for (const eid of assigneeIds) {
      insertAssignee.run(h.id, eid, actor, now);
    }

    audit(actor, "handover", h.id, "assign_engineers", null, assigneeIds.join(","), null);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  res.json({ data: { ok: true, assignees: assigneeIds } });
});

// POST /api/handovers/:id/result - 登記點交結果（通過 -> 外部結案 / 未通過 -> 退回處理中）
router.post("/:id/result", requireRoles("pm", "admin"), (req, res) => {
  const h = db.prepare("SELECT * FROM handovers WHERE id = ?").get(req.params.id) as any;
  if (!h) return res.status(404).json({ error: "not_found" });

  const results: Array<{ case_id: string; result: "pass" | "fail"; note?: string }> =
    Array.isArray(req.body?.results) ? req.body.results : [];
  const actor: string = (req as any).actorInfo.actor;
  const now = ts();

  db.exec("BEGIN");
  try {
    for (const r of results) {
      const existingCase = db.prepare("SELECT status FROM cases WHERE id = ?").get(r.case_id) as any;
      const fromStatus = existingCase?.status ?? null;

      db.prepare(
        `UPDATE handover_cases SET result = ?, note = ?, updated_at = ? WHERE handover_id = ? AND case_id = ?`,
      ).run(r.result, r.note ?? null, now, h.id, r.case_id);

      if (r.result === "pass") {
        db.prepare(
          `UPDATE cases SET status = 'externally_closed', externally_closed_at = ?, updated_at = ? WHERE id = ?`,
        ).run(now, now, r.case_id);
        db.prepare(
          `INSERT INTO case_status_history (id, case_id, from_status, to_status, changed_by, changed_at, created_at)
           VALUES (?, ?, ?, 'externally_closed', ?, ?, ?)`,
        ).run(`sh_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, r.case_id, fromStatus, actor, now, now);
        audit(actor, "case", r.case_id, "handover_pass", fromStatus ?? "internally_closed", "externally_closed", r.note ?? null);
      } else if (r.result === "fail") {
        db.prepare(`UPDATE cases SET status = 'processing', updated_at = ? WHERE id = ?`).run(now, r.case_id);
        db.prepare(
          `INSERT INTO case_status_history (id, case_id, from_status, to_status, changed_by, changed_at, created_at)
           VALUES (?, ?, ?, 'processing', ?, ?, ?)`,
        ).run(`sh_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, r.case_id, fromStatus, actor, now, now);
        const decId = `dec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        db.prepare(
          `INSERT INTO case_decisions (id, case_id, decision, source, handover_case_id, reason, decided_by, decided_at, created_at, updated_at)
           VALUES (?, ?, 'return', 'external_handover', ?, ?, ?, ?, ?, ?)`,
        ).run(decId, r.case_id, h.id, r.note ?? "點交未通過", actor, now, now, now);
        audit(actor, "case", r.case_id, "handover_fail", fromStatus ?? "internally_closed", "processing", r.note ?? null);
      }
    }

    db.prepare(`UPDATE handovers SET status = 'completed', handover_date = ?, updated_at = ? WHERE id = ?`).run(
      now.slice(0, 10),
      now,
      h.id,
    );
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  res.json({ data: { ok: true, updated: results.length } });
});

export default router;
