import { Router, type NextFunction, type Request, type Response } from "express";
import { db, withTx } from "../db.js";
import { actorFromRequest, requireActor, requireRoles } from "../auth.js";
import { audit, ts } from "../lib/activity.js";
import {
  HandoverError,
  addCasesToHandover,
  cancelHandover,
  completeHandover,
  correctCompletedHandoverCase,
  createHandover,
  getHandoverCandidates,
  getSignerContacts,
  getPlannedHandover,
  isAssignedToHandover,
  recordHandoverResults,
  removeCaseFromHandover,
  updateHandoverDetails,
} from "../services/handoverService.js";

export const router = Router();

const actorOf = (req: Request): string => actorFromRequest(req)?.actor ?? "";

router.get("/candidates", requireActor, requireRoles("pm", "admin"), (req, res) => {
  try {
    const raw = String(req.query.location_ids ?? "");
    const locationIds = raw.split(",").map((s) => s.trim()).filter(Boolean);
    res.json({ data: getHandoverCandidates(locationIds) });
  } catch (err) {
    if (err instanceof HandoverError) return res.status(err.status).json({ error: err.code, message: err.message, details: err.detail });
    throw err;
  }
});

router.get("/signers", requireActor, (_req, res) => res.json({ data: getSignerContacts() }));

function requireHandoverVerifier(req: Request, res: Response, next: NextFunction) {
  const info = actorFromRequest(req);
  if (!info) return res.status(401).json({ error: "unauthorized", message: "需登入後使用此操作" });
  const allowed = info.role === "pm" || info.role === "admin" || (info.external && isAssignedToHandover(info.actor, req.params.id));
  if (!allowed) return res.status(403).json({ error: "forbidden", message: "權限不足：僅被指派的點交驗證人可登記結果" });
  (req as Request & { actorInfo?: typeof info }).actorInfo = info;
  next();
}

function handle(res: Response, fn: () => unknown) {
  try {
    res.json({ data: fn() });
  } catch (err) {
    if (err instanceof HandoverError) {
      return res.status(err.status).json({ error: err.code, message: err.message, details: err.detail });
    }
    throw err;
  }
}

// GET /api/handovers - 列出所有點交批次與準備度統計
router.get("/", requireActor, (req, res) => {
  const viewer = actorFromRequest(req);
  const allRows = db
    .prepare("SELECT * FROM handovers WHERE status != 'cancelled' ORDER BY created_at DESC")
    .all() as Array<Record<string, unknown> & { id: string }>;

  const assigneesByHandover = new Map<string, string[]>();
  const allAssignees = db
    .prepare("SELECT handover_id, engineer_id FROM handover_assignees ORDER BY engineer_id")
    .all() as Array<{ handover_id: string; engineer_id: string }>;
  for (const row of allAssignees) {
    const list = assigneesByHandover.get(row.handover_id) ?? [];
    list.push(row.engineer_id);
    assigneesByHandover.set(row.handover_id, list);
  }

  const rows =
    viewer?.external || viewer?.role === "third_party"
      ? allRows.filter((h) => {
          const list = assigneesByHandover.get(h.id) ?? [];
          return list.some(
            (eid) =>
              eid === viewer.actor ||
              eid === `pc_${viewer.actor}` ||
              (viewer.display_name && eid === viewer.display_name),
          );
        })
      : allRows;

  const casesByHandover = new Map<string, Array<Record<string, unknown>>>();
  const allHc = db
    .prepare(
      `SELECT hc.handover_id, hc.in_scope, hc.result, c.status
       FROM handover_cases hc
       JOIN cases c ON c.id = hc.case_id
       WHERE hc.in_scope = 1 AND hc.removed_at IS NULL`,
    )
    .all() as Array<Record<string, unknown> & { handover_id: string }>;
  for (const row of allHc) {
    const list = casesByHandover.get(row.handover_id) ?? [];
    list.push(row);
    casesByHandover.set(row.handover_id, list);
  }

  const locationsByHandover = new Map<string, Array<{ id: string; name: string; drawing_code: string | null }>>();
  const allLocations = db
    .prepare(
      `SELECT hl.handover_id, l.id, l.name, l.drawing_code
       FROM handover_locations hl
       JOIN locations l ON l.id = hl.location_id
       WHERE hl.removed_at IS NULL
       ORDER BY l.drawing_code, l.name`,
    )
    .all() as Array<{ handover_id: string; id: string; name: string; drawing_code: string | null }>;
  for (const row of allLocations) {
    const list = locationsByHandover.get(row.handover_id) ?? [];
    list.push({ id: row.id, name: row.name, drawing_code: row.drawing_code });
    locationsByHandover.set(row.handover_id, list);
  }

  const lockedLocationsByHandover = new Map<string, string[]>();
  const allLockedLocs = db
    .prepare(
      `SELECT DISTINCT hc.handover_id, cl.location_id
       FROM handover_cases hc
       JOIN case_locations cl ON cl.case_id = hc.case_id AND cl.is_primary = 1 AND cl.removed_at IS NULL
       WHERE hc.in_scope = 1 AND hc.removed_at IS NULL`,
    )
    .all() as Array<{ handover_id: string; location_id: string }>;
  for (const row of allLockedLocs) {
    const list = lockedLocationsByHandover.get(row.handover_id) ?? [];
    list.push(row.location_id);
    lockedLocationsByHandover.set(row.handover_id, list);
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
    const locations = locationsByHandover.get(h.id) ?? [];

    return {
      ...h,
      locations,
      location_ids: locations.map((l) => l.id),
      locked_location_ids: lockedLocationsByHandover.get(h.id) ?? [],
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
router.get("/:id", requireActor, (req, res) => {
  const h = db.prepare("SELECT * FROM handovers WHERE id = ?").get(req.params.id) as (Record<string, unknown> & { id: string }) | undefined;
  if (!h) return res.status(404).json({ error: "not_found" });
  const viewer = actorFromRequest(req);
  if ((viewer?.external || viewer?.role === "third_party") && !isAssignedToHandover(viewer.actor, h.id)) {
    return res.status(403).json({ error: "forbidden", message: "僅能檢視指派給自己的點交批次" });
  }

  const cases = db
    .prepare(
      `SELECT hc.*, c.case_no, c.description, c.status AS case_status, c.responsible_engineer_id, c.due_date
       FROM handover_cases hc
       JOIN cases c ON c.id = hc.case_id
       WHERE hc.handover_id = ? AND hc.removed_at IS NULL
       ORDER BY c.case_no ASC`,
    )
    .all(h.id);

  const assignees = (
    db
      .prepare("SELECT engineer_id FROM handover_assignees WHERE handover_id = ? ORDER BY engineer_id")
      .all(h.id) as Array<Record<string, unknown> & { id: string }>
  ).map((a) => a.engineer_id);

  const locations = db.prepare(`SELECT l.id, l.name, l.drawing_code FROM handover_locations hl JOIN locations l ON l.id=hl.location_id WHERE hl.handover_id=? AND hl.removed_at IS NULL ORDER BY l.drawing_code,l.name`).all(h.id) as Array<{ id: string; name: string; drawing_code: string | null }>;
  res.json({ data: { ...h, cases, assignees, locations, location_ids: locations.map((l) => l.id) } });
});

// POST /api/handovers - 建立點交批次（可同時帶入 case_ids，經資格檢核）
router.post("/", requireRoles("pm", "admin"), (req, res) => {
  const b = req.body ?? {};
  const name = String(b.name ?? "").trim();
  if (!name) {
    return res.status(422).json({ error: "validation_failed", message: "name required" });
  }

  const id = `ho_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const actor = actorOf(req);
  const caseIds: string[] = Array.isArray(b.case_ids) ? b.case_ids : [];
  const assigneeIds: string[] = Array.isArray(b.assignee_ids) ? b.assignee_ids : [];

  try {
    const result = createHandover({ id, projectId: String(b.project_id ?? "p_demo"), name, plannedDate: b.planned_date ?? null, locationIds: Array.isArray(b.location_ids) ? b.location_ids.map(String) : [], caseIds, assigneeIds, actor });
    res.status(201).json({ data: { id, name, planned_date: b.planned_date ?? null, location_ids: [...new Set((b.location_ids ?? []).map(String))], case_count: result.case_count, rejected: result.rejected, assignees: assigneeIds } });
  } catch (err) {
    if (err instanceof HandoverError) return res.status(err.status).json({ error: err.code, message: err.message, details: err.detail });
    throw err;
  }
});

// PATCH /api/handovers/:id - 編輯點交批次名稱、預計點交日與點交區域（僅預定中）
router.patch("/:id", requireRoles("pm", "admin"), (req, res) => {
  handle(res, () => {
    const b = req.body ?? {};
    return updateHandoverDetails(
      req.params.id,
      {
        name: b.name !== undefined ? String(b.name) : undefined,
        plannedDate: b.planned_date !== undefined ? (b.planned_date || null) : undefined,
        locationIds: Array.isArray(b.location_ids) ? b.location_ids.map(String) : undefined,
        transferLocationIds: Array.isArray(b.transfer_location_ids) ? b.transfer_location_ids.map(String) : undefined,
        addCaseIds: Array.isArray(b.add_case_ids) ? b.add_case_ids.map(String) : undefined,
      },
      actorOf(req),
    );
  });
});

// DELETE /api/handovers/:id - 取消點交批次（軟刪除，保留紀錄與稽核；已有結果則禁止）
router.delete("/:id", requireRoles("pm", "admin"), (req, res) => {
  handle(res, () => {
    cancelHandover(req.params.id, actorOf(req));
    return { ok: true };
  });
});

// POST /api/handovers/:id/cases - 將案件加入預定點交批次（可同時加入／改排區域）
router.post("/:id/cases", requireRoles("pm", "admin"), (req, res) => {
  handle(res, () => {
    const b = req.body ?? {};
    const caseIds: string[] = Array.isArray(b.case_ids) ? b.case_ids.map(String) : [];
    const addLocationIds = Array.isArray(b.add_location_ids) ? b.add_location_ids.map(String) : undefined;
    const transferLocationIds = Array.isArray(b.transfer_location_ids) ? b.transfer_location_ids.map(String) : undefined;
    return addCasesToHandover(req.params.id, caseIds, actorOf(req), { addLocationIds, transferLocationIds });
  });
});

// DELETE /api/handovers/:id/cases/:caseId - 將案件軟移出預定點交批次
router.delete("/:id/cases/:caseId", requireRoles("pm", "admin"), (req, res) => {
  handle(res, () => {
    removeCaseFromHandover(req.params.id, req.params.caseId, actorOf(req));
    return { ok: true };
  });
});

// POST /api/handovers/:id/cases/:caseId/correct - 系統管理員受控更正已完成點交的單一案件（退回內部結案）
router.post("/:id/cases/:caseId/correct", requireRoles("admin"), (req, res) => {
  handle(res, () => {
    return correctCompletedHandoverCase(
      req.params.id,
      req.params.caseId,
      String(req.body?.reason ?? ""),
      actorOf(req),
    );
  });
});

// POST /api/handovers/:id/assignees - 指派點交批次給複數工程師（僅預定中）
router.post("/:id/assignees", requireRoles("pm", "admin"), (req, res) => {
  handle(res, () => {
    const h = getPlannedHandover(req.params.id);
    const assigneeIds: string[] = Array.isArray(req.body?.assignee_ids) ? req.body.assignee_ids : [];
    const actor = actorOf(req);
    const now = ts();

    withTx(() => {
      db.prepare("DELETE FROM handover_assignees WHERE handover_id = ?").run(h.id);
      const insertAssignee = db.prepare(
        `INSERT OR IGNORE INTO handover_assignees (handover_id, engineer_id, assigned_by, assigned_at) VALUES (?, ?, ?, ?)`,
      );
      for (const eid of assigneeIds) insertAssignee.run(h.id, eid, actor, now);
      audit(actor, "handover", h.id, "assign_engineers", null, assigneeIds.join(","), null);
    });
    return { ok: true, assignees: assigneeIds };
  });
});

// POST /api/handovers/:id/result - 登記點交結果（簽署人必填；通過 -> 外部結案 / 未過 -> 退回處理中）
const resultHandler = (req: Request, res: Response) => {
  handle(res, () => {
    const results = Array.isArray(req.body?.results) ? req.body.results : [];
    const mode = req.body?.mode === "draft" ? "draft" : "complete";
    return recordHandoverResults(req.params.id, results, String(req.body?.signer_contact_id ?? ""), actorOf(req), mode, { handoverDate: req.body?.handover_date, onBehalfOf: req.body?.on_behalf_of });
  });
};
router.post("/:id/results", requireHandoverVerifier, resultHandler);
router.post("/:id/result", requireHandoverVerifier, resultHandler);

router.patch("/:id/draft", requireHandoverVerifier, (req, res) => handle(res, () => recordHandoverResults(req.params.id, Array.isArray(req.body?.results) ? req.body.results : [], "", actorOf(req), "draft")));
router.post("/:id/complete", requireHandoverVerifier, (req, res) => handle(res, () => completeHandover(req.params.id, Array.isArray(req.body?.results) ? req.body.results : [], String(req.body?.signer_contact_id ?? ""), actorOf(req), { handoverDate: req.body?.handover_date, onBehalfOf: req.body?.on_behalf_of })));

export default router;
