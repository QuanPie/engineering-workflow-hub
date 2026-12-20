import { Router } from "express";
import { db } from "../db.js";
import { actorFromRequest, requireActor, requireRoles } from "../auth.js";
import { ts } from "../lib/activity.js";
import { OPEN_STATUSES_SQL } from "../lib/caseStatuses.js";
import { sendEmail } from "../services/notifier.js";

export const router = Router();

// GET /api/notification-rules
router.get("/notification-rules", requireActor, requireRoles("admin", "pm"), (_req, res) => {
  const rows = db.prepare("SELECT * FROM notification_rules ORDER BY created_at").all() as Array<Record<string, unknown>>;
  res.json({ data: rows });
});

// POST /api/notification-rules
router.post("/notification-rules", requireActor, requireRoles("admin", "pm"), (req, res) => {
  const p = req.body ?? {};
  if (!p.event_type) return res.status(422).json({ error: "validation_failed", message: "event_type required" });
  const id = `nr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  db.prepare(
    "INSERT INTO notification_rules (id, event_type, threshold_days, target_role, channel, daily_cap, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
  ).run(id, p.event_type, p.threshold_days ?? 0, p.target_role ?? "pm", p.channel ?? "inapp", p.daily_cap ?? 0, ts(), ts());
  res.status(201).json({ data: { id } });
});

// GET /api/notifications
router.get("/", requireActor, (req, res) => {
  const info = actorFromRequest(req)!;
  const actor = info.actor;
  const role = info.role;
  const requestedUser = String(req.query.user_id ?? actor);
  if (requestedUser !== actor && role !== "admin" && role !== "pm") {
    return res.status(403).json({ error: "forbidden", message: "僅能檢視自己的通知" });
  }
  const event_type = typeof req.query.event_type === "string" ? req.query.event_type : undefined;
  const where: string[] = [];
  const params: string[] = [];
  where.push("user_id = ?"); params.push(requestedUser);
  if (event_type) { where.push("event_type = ?"); params.push(event_type); }
  const rows = db
    .prepare(`SELECT * FROM notifications ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY sent_at DESC LIMIT 200`)
    .all(...params) as Array<Record<string, unknown>>;
  res.json({ data: rows });
});

// POST /api/notifications — create notification record
router.post("/", requireActor, async (req, res) => {
  const p = req.body ?? {};
  const id = `nt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  db.prepare(
    "INSERT INTO notifications (id, user_id, event_type, target_id, channel, sent_at, read_at, created_at, updated_at) VALUES (?,?,?,?,?,?,NULL,?,?)",
  ).run(id, p.user_id ?? "u_1", p.event_type ?? "case_submitted", p.target_id ?? null, p.channel ?? "inapp", ts(), ts(), ts());

  let sent = false;
  let sendReason: string | undefined;
  if ((p.channel ?? "inapp") === "email") {
    const uc = db.prepare("SELECT * FROM user_channels WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").all(p.user_id ?? "u_1") as Array<Record<string, unknown>>;
    const addr = uc[0]?.address ?? p.recipient_email ?? null;
    if (addr) {
      const subject = `[工程專案] 案件通知：${p.event_type ?? "case_submitted"}`;
      const html = `<p>工程專案管理平台通知</p><p>事件類型：<b>${p.event_type ?? "case_submitted"}</b></p><p>案件 ID：<b>${p.target_id ?? "-"}</b></p>`;
      const r = await sendEmail(addr, subject, html);
      sent = r.sent;
      sendReason = r.reason;
    }
  }

  res.status(201).json({ data: { id, channel: p.channel ?? "inapp", sent, sendReason } });
});

// GET /api/user-channels?user_id=
router.get("/user-channels", requireActor, (req, res) => {
  const info = actorFromRequest(req)!;
  const actor = info.actor;
  const role = info.role;
  const userId = String(req.query.user_id ?? actor);
  if (userId !== actor && role !== "admin" && role !== "pm") {
    return res.status(403).json({ error: "forbidden", message: "僅能檢視自己的通知管道" });
  }
  const rows = db
    .prepare("SELECT * FROM user_channels WHERE user_id = ? ORDER BY created_at")
    .all(userId) as Array<Record<string, unknown>>;
  res.json({ data: rows });
});

// POST /api/user-channels
router.post("/user-channels", requireActor, (req, res) => {
  const p = req.body ?? {};
  const info = actorFromRequest(req)!;
  const actor = info.actor;
  const userId = String(p.user_id ?? actor);
  const role = info.role;
  if (userId !== actor && role !== "admin" && role !== "pm") {
    return res.status(403).json({ error: "forbidden", message: "僅能修改自己的通知管道" });
  }
  const channel = String(p.channel ?? "inapp");
  const address = p.address ? String(p.address) : null;
  const digestFrequency = String(p.digest_frequency ?? "daily");
  const lineIdentityId = p.line_identity_id ? String(p.line_identity_id) : null;
  const now = ts();

  db.prepare(
    `INSERT INTO user_channels (user_id, channel, address, digest_frequency, line_identity_id, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(user_id, channel) DO UPDATE SET
       address = excluded.address,
       digest_frequency = excluded.digest_frequency,
       line_identity_id = excluded.line_identity_id,
       updated_at = excluded.updated_at`,
  ).run(userId, channel, address, digestFrequency, lineIdentityId, now, now);
  res.status(201).json({ data: { user_id: userId, channel } });
});

// POST /api/notifications/digest — 產生每日彙整（MVP stub：查詢待辦並產生通知記錄）
router.post("/digest", requireActor, (req, res) => {
  const userId = actorFromRequest(req)!.actor;
  const open = db.prepare(`SELECT * FROM cases WHERE status IN (${OPEN_STATUSES_SQL})`).all() as Array<{ id: string; due_date: string | null; status: string; case_no: string }>;
  const actionable = open.filter((c) => c.status === "submitted" || c.status === "processing");
  const notifications = actionable.map((c) => ({
    user_id: userId,
    event_type: c.status === "submitted" ? "case_submitted" : "case_update",
    target_id: c.id,
    channel: "inapp",
    sent_at: ts(),
  }));
  for (const n of notifications) {
    db.prepare(
      "INSERT INTO notifications (id, user_id, event_type, target_id, channel, sent_at, read_at, created_at, updated_at) VALUES (?,?,?,?,?,?,NULL,?,?)",
    ).run(`nt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, n.user_id, n.event_type, n.target_id, n.channel, n.sent_at, ts(), ts());
  }
  res.json({ data: { user_id: userId, digest_count: notifications.length } });
});
