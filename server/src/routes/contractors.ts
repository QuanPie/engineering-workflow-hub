import { Router } from "express";
import { randomUUID } from "node:crypto";
import { db, withTx } from "../db.js";
import { requireActor, requireRoles } from "../auth.js";
import { audit, ts } from "../lib/activity.js";

export const router = Router();

function parseWorkTypes(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((v) => String(v).trim()).filter(Boolean);
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((v) => String(v).trim()).filter(Boolean);
      }
    } catch {
      return raw
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
    }
  }
  return [];
}

function serializeRow(row: Record<string, unknown> | undefined, maskPii = false) {
  if (!row) return row;
  return {
    id: row.id,
    name: row.name,
    contact_name: maskPii ? null : (row.contact_name ?? null),
    contact_phone: maskPii ? null : (row.contact_phone ?? null),
    work_types: parseWorkTypes(row.work_types),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * 列出所有承包商（organizations）
 */
router.get("/", requireActor, (req, res) => {
  const maskPii = req.actorInfo?.role === "third_party";
  const rows = db
    .prepare(
      `SELECT id, name, contact_name, contact_phone, work_types, created_at, updated_at
       FROM organizations
       ORDER BY created_at DESC, name ASC`
    )
    .all();
  res.json({ data: rows.map((r) => serializeRow(r, maskPii)) });
});

/**
 * 新增承包商（僅限 admin / pm）
 */
router.post("/", requireActor, requireRoles("admin", "pm"), (req, res) => {
  const name = String(req.body?.name ?? "").trim();
  const contactName = req.body?.contact_name != null ? String(req.body.contact_name).trim() || null : null;
  const contactPhone = req.body?.contact_phone != null ? String(req.body.contact_phone).trim() || null : null;
  const workTypes = parseWorkTypes(req.body?.work_types);
  if (!name) {
    return res.status(400).json({ error: "name_required", message: "請輸入承包商名稱" });
  }

  const id = `org_${randomUUID().slice(0, 8)}`;
  const now = ts();
  const actor = req.actorInfo?.actor ?? "system";

  const created = withTx(() => {
    db.prepare(
      `INSERT INTO organizations (id, name, contact_name, contact_phone, work_types, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, name, contactName, contactPhone, JSON.stringify(workTypes), now, now);

    audit(actor, "organization", id, "created", null, name, null);
    return db
      .prepare(`SELECT id, name, contact_name, contact_phone, work_types, created_at, updated_at FROM organizations WHERE id = ?`)
      .get(id);
  });
  return res.status(201).json({ data: serializeRow(created) });
});

/**
 * 更新承包商（僅限 admin / pm）
 */
router.patch("/:id", requireActor, requireRoles("admin", "pm"), (req, res) => {
  const { id } = req.params;
  const existing = db
    .prepare(`SELECT id, name, contact_name, contact_phone, work_types FROM organizations WHERE id = ?`)
    .get(id) as
    | {
        id: string;
        name: string;
        contact_name: string | null;
        contact_phone: string | null;
        work_types: string | null;
      }
    | undefined;

  if (!existing) {
    return res.status(404).json({ error: "not_found" });
  }

  const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
  const contactName =
    req.body?.contact_name !== undefined
      ? String(req.body.contact_name ?? "").trim() || null
      : existing.contact_name;
  const contactPhone =
    req.body?.contact_phone !== undefined
      ? String(req.body.contact_phone ?? "").trim() || null
      : existing.contact_phone;
  const workTypes =
    req.body?.work_types !== undefined
      ? parseWorkTypes(req.body.work_types)
      : parseWorkTypes(existing.work_types);

  if (!name) {
    return res.status(400).json({ error: "name_required", message: "承包商名稱不可為空" });
  }

  const now = ts();
  const actor = req.actorInfo?.actor ?? "system";
  const updated = withTx(() => {
    db.prepare(
      `UPDATE organizations SET name = ?, contact_name = ?, contact_phone = ?, work_types = ?, updated_at = ? WHERE id = ?`
    ).run(name, contactName, contactPhone, JSON.stringify(workTypes), now, id);

    audit(actor, "organization", id, "updated", existing.name, name, null);
    return db
      .prepare(`SELECT id, name, contact_name, contact_phone, work_types, created_at, updated_at FROM organizations WHERE id = ?`)
      .get(id);
  });
  return res.json({ data: serializeRow(updated) });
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

  const actor = req.actorInfo?.actor ?? "system";
  withTx(() => {
    db.prepare(`DELETE FROM organizations WHERE id = ?`).run(id);
    audit(actor, "organization", id, "deleted", existing.name, null, null);
  });
  return res.json({ ok: true });
});
