import { Router } from "express";
import { db, withTx } from "../db.js";
import { requireActor, requireRoles } from "../auth.js";
import { audit, ts } from "../lib/activity.js";

export const router = Router();

const VALID_TYPES = new Set(["系統問題", "功能建議", "介面錯誤"]);
const VALID_STATUSES = new Set(["open", "resolved", "completed"]);

interface FeedbackRow {
  id: string;
  report_type: string;
  affected_page: string;
  title: string;
  description: string;
  screenshot_name: string | null;
  status: "open" | "resolved" | "completed";
  admin_note: string | null;
  created_by: string;
  created_by_name: string | null;
  created_by_login: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
}

const SELECT_FEEDBACK = `
  SELECT f.*, u.display_name AS created_by_name, u.login_id AS created_by_login
  FROM feedbacks f
  LEFT JOIN users u ON u.id = f.created_by
`;

router.get("/mine", requireActor, (req, res) => {
  const actor = req.actorInfo!.actor;
  const rows = db
    .prepare(`${SELECT_FEEDBACK} WHERE f.created_by = ? ORDER BY f.created_at DESC`)
    .all(actor) as unknown as FeedbackRow[];
  res.json({ data: rows });
});

router.post("/", requireActor, (req, res) => {
  const actor = req.actorInfo!.actor;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const reportType = String(body.report_type ?? "").trim();
  const affectedPage = String(body.affected_page ?? "").trim() || "其他頁面";
  const title = String(body.title ?? "").trim();
  const description = String(body.description ?? "").trim();
  const screenshotName = body.screenshot_name ? String(body.screenshot_name).trim().slice(0, 255) : null;

  if (!VALID_TYPES.has(reportType)) {
    return res.status(422).json({ error: "validation_failed", message: "無效的回報類型" });
  }
  if (!title) {
    return res.status(422).json({ error: "validation_failed", message: "請填寫標題" });
  }
  if (!description) {
    return res.status(422).json({ error: "validation_failed", message: "請填寫詳細說明" });
  }

  const id = `FB-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const now = ts();

  const created = withTx(() => {
    db.prepare(
      `INSERT INTO feedbacks (id, report_type, affected_page, title, description, screenshot_name, status, admin_note, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', NULL, ?, ?, ?)`,
    ).run(id, reportType, affectedPage, title.slice(0, 200), description.slice(0, 4000), screenshotName, actor, now, now);
    audit(actor, "feedback", id, "feedback_create", null, reportType, title.slice(0, 120));
    return db.prepare(`${SELECT_FEEDBACK} WHERE f.id = ?`).get(id) as unknown as FeedbackRow;
  });

  res.status(201).json({ data: created });
});

router.get("/", requireRoles("admin"), (req, res) => {
  const statusParam = typeof req.query.status === "string" ? req.query.status.trim() : "";
  const typeParam = typeof req.query.report_type === "string" ? req.query.report_type.trim() : "";
  const keyword = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
  const where: string[] = [];
  const params: string[] = [];

  if (statusParam && statusParam !== "all") {
    if (!VALID_STATUSES.has(statusParam)) {
      return res.status(422).json({ error: "validation_failed", message: "無效的狀態篩選" });
    }
    where.push("f.status = ?");
    params.push(statusParam);
  }
  if (typeParam && typeParam !== "all") {
    if (!VALID_TYPES.has(typeParam)) {
      return res.status(422).json({ error: "validation_failed", message: "無效的回報類型篩選" });
    }
    where.push("f.report_type = ?");
    params.push(typeParam);
  }
  if (keyword) {
    where.push("(LOWER(f.id) LIKE ? OR LOWER(f.title) LIKE ? OR LOWER(f.description) LIKE ? OR LOWER(f.affected_page) LIKE ? OR LOWER(COALESCE(u.display_name, '')) LIKE ?)");
    const like = `%${keyword}%`;
    params.push(like, like, like, like, like);
  }

  const sql = `${SELECT_FEEDBACK}${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY f.created_at DESC`;
  const rows = db.prepare(sql).all(...params) as unknown as FeedbackRow[];
  const countsRow = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open_count,
         SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) AS resolved_count,
         SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_count
       FROM feedbacks`,
    )
    .get() as { total: number; open_count: number | null; resolved_count: number | null; completed_count: number | null };

  res.json({
    data: rows,
    summary: {
      total: countsRow?.total ?? 0,
      open: countsRow?.open_count ?? 0,
      resolved: countsRow?.resolved_count ?? 0,
      completed: countsRow?.completed_count ?? 0,
    },
  });
});

router.patch("/:id", requireRoles("admin"), (req, res) => {
  const actor = req.actorInfo!.actor;
  const id = req.params.id;
  const existing = db.prepare("SELECT * FROM feedbacks WHERE id = ?").get(id) as FeedbackRow | undefined;
  if (!existing) {
    return res.status(404).json({ error: "not_found", message: "找不到該筆意見回報" });
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  if (body.status === undefined && body.admin_note === undefined) {
    return res.status(422).json({ error: "validation_failed", message: "請提供要更新的狀態或回覆內容" });
  }

  const nextStatus = body.status !== undefined ? String(body.status).trim() : existing.status;
  if (!VALID_STATUSES.has(nextStatus)) {
    return res.status(422).json({ error: "validation_failed", message: "無效的狀態" });
  }

  let nextNote = existing.admin_note;
  const noteProvided = body.admin_note !== undefined;
  if (noteProvided) {
    const trimmed = String(body.admin_note ?? "").trim();
    if (trimmed.length < 2) {
      return res.status(422).json({ error: "validation_failed", message: "回覆內容不可為空白，且至少需 2 個字" });
    }
    if (trimmed.length > 2000) {
      return res.status(422).json({ error: "validation_failed", message: "回覆內容不可超過 2000 字" });
    }
    nextNote = trimmed;
  }

  const statusChanged = nextStatus !== existing.status;
  if (statusChanged && (nextStatus === "resolved" || nextStatus === "completed") && !nextNote) {
    return res.status(422).json({
      error: "validation_failed",
      message: "更新為「已修復」或「處理完成」前，請先填寫處理說明",
    });
  }
  if (statusChanged && nextStatus === "open" && !noteProvided) {
    return res.status(422).json({
      error: "validation_failed",
      message: "退回為「待處理」必須填寫原因說明",
    });
  }

  const now = ts();
  const resolvedAt = nextStatus === "open" ? null : (existing.resolved_at ?? now);
  const resolvedBy = nextStatus === "open" ? null : (existing.resolved_by ?? actor);

  const updated = withTx(() => {
    db.prepare(
      `UPDATE feedbacks SET status = ?, admin_note = ?, resolved_at = ?, resolved_by = ?, updated_at = ? WHERE id = ?`,
    ).run(nextStatus, nextNote, resolvedAt, resolvedBy, now, id);
    if (statusChanged) {
      audit(actor, "feedback", id, "feedback_status_change", existing.status, nextStatus, nextNote);
    } else if (nextNote !== existing.admin_note) {
      audit(actor, "feedback", id, "feedback_reply", existing.admin_note, nextNote, nextStatus);
    }
    return db.prepare(`${SELECT_FEEDBACK} WHERE f.id = ?`).get(id) as unknown as FeedbackRow;
  });

  res.json({ data: updated });
});
