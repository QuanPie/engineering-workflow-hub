import { Router } from "express";
import { randomUUID } from "node:crypto";
import { db } from "../db.js";
import { requireActor, requireRoles } from "../auth.js";
import { audit, ts } from "../lib/activity.js";

export const router = Router();

/**
 * 列出所有承包商（organizations）
 */
router.get("/", requireActor, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT id, name, tax_id, contact_name, contact_phone, created_at, updated_at
       FROM organizations
       ORDER BY created_at DESC, name ASC`
    )
    .all();
  res.json({ data: rows });
});

/**
 * 新增承包商（僅限 admin / pm）
 */
router.post("/", requireActor, requireRoles("admin", "pm"), (req, res) => {
  const name = String(req.body?.name ?? "").trim();
  const taxId = req.body?.tax_id != null ? String(req.body.tax_id).trim() || null : null;
  const contactName = req.body?.contact_name != null ? String(req.body.contact_name).trim() || null : null;
  const contactPhone = req.body?.contact_phone != null ? String(req.body.contact_phone).trim() || null : null;
  if (!name) {
    return res.status(400).json({ error: "name_required", message: "請輸入承包商名稱" });
  }

  const id = `org_${randomUUID().slice(0, 8)}`;
  const now = ts();

  db.prepare(
    `INSERT INTO organizations (id, name, tax_id, contact_name, contact_phone, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, name, taxId, contactName, contactPhone, now, now);

  audit("organization", id, "created", "name", null, name, (req as any).actorInfo?.actor ?? "system");
  const created = db
    .prepare(`SELECT id, name, tax_id, contact_name, contact_phone, created_at, updated_at FROM organizations WHERE id = ?`)
    .get(id);
  return res.status(201).json({ data: created });
});

/**
 * 更新承包商（僅限 admin / pm）
 */
router.patch("/:id", requireActor, requireRoles("admin", "pm"), (req, res) => {
  const { id } = req.params;
  const existing = db
    .prepare(`SELECT id, name, tax_id, contact_name, contact_phone FROM organizations WHERE id = ?`)
    .get(id) as { id: string; name: string; tax_id: string | null; contact_name: string | null; contact_phone: string | null } | undefined;

  if (!existing) {
    return res.status(404).json({ error: "not_found" });
  }

  const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
  const taxId =
    req.body?.tax_id !== undefined
      ? String(req.body.tax_id ?? "").trim() || null
      : existing.tax_id;
  const contactName =
    req.body?.contact_name !== undefined
      ? String(req.body.contact_name ?? "").trim() || null
      : existing.contact_name;
  const contactPhone =
    req.body?.contact_phone !== undefined
      ? String(req.body.contact_phone ?? "").trim() || null
      : existing.contact_phone;

  if (!name) {
    return res.status(400).json({ error: "name_required", message: "承包商名稱不可為空" });
  }

  const now = ts();
  db.prepare(
    `UPDATE organizations SET name = ?, tax_id = ?, contact_name = ?, contact_phone = ?, updated_at = ? WHERE id = ?`
  ).run(name, taxId, contactName, contactPhone, now, id);

  audit("organization", id, "updated", "name", existing.name, name, (req as any).actorInfo?.actor ?? "system");
  const updated = db
    .prepare(`SELECT id, name, tax_id, contact_name, contact_phone, created_at, updated_at FROM organizations WHERE id = ?`)
    .get(id);
  return res.json({ data: updated });
});

/**
 * 刪除承包商（僅限 admin / pm）
 */
router.delete("/:id", requireActor, requireRoles("admin", "pm"), (req, res) => {
  const { id } = req.params;
  const existing = db
    .prepare(`SELECT id, name FROM organizations WHERE id = ?`)
    .get(id) as { id: string; name: string } | undefined;

  if (!existing) {
    return res.status(404).json({ error: "not_found" });
  }

  db.prepare(`DELETE FROM organizations WHERE id = ?`).run(id);
  audit("organization", id, "deleted", "name", existing.name, null, (req as any).actorInfo?.actor ?? "system");
  return res.json({ ok: true });
});
