import { Router } from "express";
import { db, withTx } from "../db.js";
import { requireActor, requireRoles } from "../auth.js";
import { audit, ts } from "../lib/activity.js";
import { isClosedCaseStatus } from "../lib/caseStatuses.js";
import { canAttachInitialReportAsset, type CaseAccessSubject } from "../lib/caseAccess.js";

export const router = Router();

// GET /api/locations — 區域清單
router.get("/locations", requireActor, (req, res) => {
  const projectId = req.query.project_id as string | undefined;
  const rows = projectId
    ? (db
        .prepare("SELECT * FROM locations WHERE project_id = ? ORDER BY COALESCE(drawing_code, ''), name")
        .all(projectId) as Array<Record<string, unknown>>)
    : (db
        .prepare("SELECT * FROM locations ORDER BY COALESCE(drawing_code, ''), name")
        .all() as Array<Record<string, unknown>>);
  res.json({ data: rows });
});

// POST /api/locations — 建立正式區域（僅 PM／管理員可新增，方案 B）
router.post("/locations", requireRoles("pm", "admin"), (req, res) => {
  const p = req.body ?? {};
  const name = String(p.name ?? "").trim();
  const drawingCode = String(p.drawing_code ?? "").trim().toUpperCase();
  if (!drawingCode) {
    return res.status(422).json({ error: "validation_failed", message: "請填寫區域編號（drawing_code）" });
  }
  if (!name) {
    return res.status(422).json({ error: "validation_failed", message: "請填寫區域名稱（name）" });
  }

  const projectId = p.project_id ?? "t_demo";
  const dup = db
    .prepare("SELECT id, drawing_code, name FROM locations WHERE UPPER(drawing_code) = UPPER(?) LIMIT 1")
    .get(drawingCode) as { id: string; drawing_code: string; name: string } | undefined;
  if (dup) {
    return res.status(409).json({
      error: "duplicate_location",
      message: `區域編號 ${drawingCode} 已存在（${dup.name}）`,
    });
  }

  const id = `loc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = ts();
  const locType = p.location_type ?? "space";
  const aliases = String(p.aliases ?? "").trim();
  db.prepare(
    "INSERT INTO locations (id, project_id, parent_id, drawing_code, name, aliases, location_type, nearest_location_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,NULL,?,?)",
  ).run(
    id,
    projectId,
    p.parent_id ?? null,
    drawingCode,
    name,
    aliases,
    locType,
    now,
    now,
  );
  const actor: string = req.actorInfo?.actor ?? "system";
  audit(actor, "location", id, "location_create", null, `${drawingCode} ${name}`, null);
  res.status(201).json({
    data: {
      id,
      project_id: projectId,
      parent_id: p.parent_id ?? null,
      drawing_code: drawingCode,
      name,
      aliases,
      location_type: locType,
      created_at: now,
      updated_at: now,
    },
  });
});

// PATCH /api/locations/:id — 更新區域名稱、別稱或類型（僅 PM／管理員）
router.patch("/locations/:id", requireRoles("pm", "admin"), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare("SELECT * FROM locations WHERE id = ?").get(id) as Record<string, string | number | null> | undefined;
  if (!existing) {
    return res.status(404).json({ error: "not_found", message: "找不到該區域" });
  }
  const p = req.body ?? {};
  const nextName = p.name !== undefined ? String(p.name).trim() : existing.name;
  if (!nextName) {
    return res.status(422).json({ error: "validation_failed", message: "區域名稱不可為空" });
  }
  const nextAliases = p.aliases !== undefined ? String(p.aliases).trim() : (existing.aliases ?? "");
  const nextType = p.location_type !== undefined ? String(p.location_type).trim() : existing.location_type;
  const now = ts();

  db.prepare("UPDATE locations SET name = ?, aliases = ?, location_type = ?, updated_at = ? WHERE id = ?").run(
    nextName,
    nextAliases,
    nextType,
    now,
    id,
  );
  const actor: string = req.actorInfo?.actor ?? "system";
  audit(
    actor,
    "location",
    id,
    "location_update",
    JSON.stringify({ name: existing.name, aliases: existing.aliases ?? "", location_type: existing.location_type }),
    JSON.stringify({ name: nextName, aliases: nextAliases, location_type: nextType }),
    null,
  );
  const updated = db.prepare("SELECT * FROM locations WHERE id = ?").get(id);
  res.json({ data: updated });
});

// DELETE /api/locations/:id — 刪除正式區域（僅 PM／管理員；若仍有關聯案件則拒絕）
router.delete("/locations/:id", requireRoles("pm", "admin"), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare("SELECT * FROM locations WHERE id = ?").get(id) as Record<string, string | number | null> | undefined;
  if (!existing) {
    return res.status(404).json({ error: "not_found", message: "找不到該區域" });
  }
  const refCount = db
    .prepare("SELECT COUNT(*) as cnt FROM case_locations WHERE location_id = ? AND removed_at IS NULL")
    .get(id) as { cnt: number };
  if (refCount.cnt > 0) {
    return res.status(409).json({
      error: "location_in_use",
      message: `此區域目前仍有 ${refCount.cnt} 筆案件綁定，請先改綁後再刪除`,
    });
  }
  db.prepare("DELETE FROM locations WHERE id = ?").run(id);
  const actor: string = req.actorInfo?.actor ?? "system";
  audit(actor, "location", id, "location_delete", `${existing.drawing_code ?? ""} ${existing.name ?? ""}`.trim(), null, null);
  res.json({ data: { id } });
});

// POST /api/cases/:id/locations — 將區域掛到 Case（可設主要區域）
router.post("/cases/:id/locations", requireActor, (req, res) => {
  const { id } = req.params;
  const p = req.body ?? {};
  const locId = p.location_id;
  if (!locId) return res.status(422).json({ error: "validation_failed", message: "location_id required" });

  const c = db
    .prepare("SELECT id, status, responsible_engineer_id, contractor_user_id, entered_by, visibility FROM cases WHERE id = ?")
    .get(id) as CaseAccessSubject | undefined;
  if (!c) return res.status(404).json({ error: "not_found", message: "case not found" });
  if (!canAttachInitialReportAsset(req.actorInfo, c)) {
    return res.status(403).json({ error: "forbidden", message: "無權限修改此案件區域" });
  }
  if (isClosedCaseStatus(c.status)) {
    return res.status(409).json({ error: "case_locked", message: "案件已結案、合併或作廢，不可修改區域" });
  }
  const locExists = db.prepare("SELECT id FROM locations WHERE id = ?").get(locId) as { id: string } | undefined;
  if (!locExists) {
    return res.status(422).json({ error: "validation_failed", message: "無效的 location_id" });
  }

  const isPrimary = p.is_primary === false ? 0 : 1;
  const actor: string = req.actorInfo?.actor ?? "system";
  withTx(() => {
    if (isPrimary === 1) {
      db.prepare("UPDATE case_locations SET is_primary = 0 WHERE case_id = ?").run(id);
    }
    db.prepare(
      `INSERT INTO case_locations (case_id, location_id, is_primary, removed_at, removed_by)
       VALUES (?,?,?,NULL,NULL)
       ON CONFLICT(case_id, location_id)
       DO UPDATE SET is_primary = excluded.is_primary, removed_at = NULL, removed_by = NULL`,
    ).run(id, locId, isPrimary);
    audit(actor, "case_location", id, "location_attach", null, locId, null);
  });
  res.json({ data: { case_id: id, location_id: locId, is_primary: isPrimary } });
});

export default router;
