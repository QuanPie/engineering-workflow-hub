import { Router } from "express";
import { db, withTx } from "../db.js";
import { actorFromRequest, requireActor, requireRoles } from "../auth.js";
import { ts } from "../lib/activity.js";
import { OPEN_STATUSES_SQL } from "../lib/caseStatuses.js";
import { canViewCase, type CaseAccessSubject } from "../lib/caseAccess.js";
import { sendEmail } from "../services/notifier.js";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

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

// POST /api/notifications — create notification record (admin / pm only)
router.post("/", requireActor, requireRoles("admin", "pm"), async (req, res, next) => {
  try {
    const p = req.body ?? {};
    const id = `nt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const targetUserId = String(p.user_id ?? "u_1");
    const eventType = String(p.event_type ?? "case_submitted");
    const targetId = p.target_id ? String(p.target_id) : null;
    const channel = String(p.channel ?? "inapp");
    const now = ts();

    db.prepare(
      "INSERT INTO notifications (id, user_id, event_type, target_id, channel, sent_at, read_at, created_at, updated_at) VALUES (?,?,?,?,?,?,NULL,?,?)",
    ).run(id, targetUserId, eventType, targetId, channel, now, now, now);

    let sent = false;
    let sendReason: string | undefined;
    if (channel === "email") {
      const uc = db.prepare("SELECT address FROM user_channels WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").all(targetUserId) as Array<{ address?: string | null }>;
      const addr = typeof uc[0]?.address === "string" && uc[0].address.trim() ? uc[0].address.trim() : null;
      if (addr) {
        const subject = `[工程專案] 案件通知：${eventType}`;
        const html = `<p>工程專案管理平台通知</p><p>事件類型：<b>${escapeHtml(eventType)}</b></p><p>案件 ID：<b>${escapeHtml(targetId ?? "-")}</b></p>`;
        const r = await sendEmail(addr, subject, html);
        sent = r.sent;
        sendReason = r.reason;
      }
    }

    res.status(201).json({ data: { id, channel, sent, sendReason } });
  } catch (err) {
    next(err);
  }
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

// POST /api/notifications/digest — 產生每日彙整（依呼叫者權限過濾可見案件）
router.post("/digest", requireActor, (req, res) => {
  const info = req.actorInfo ?? actorFromRequest(req)!;
  const userId = info.actor;
  const open = db
    .prepare(
      `SELECT id, status, visibility, responsible_engineer_id, contractor_user_id, entered_by
       FROM cases WHERE status IN (${OPEN_STATUSES_SQL})`,
    )
    .all() as unknown as CaseAccessSubject[];
  const actionable = open.filter(
    (c) => (c.status === "submitted" || c.status === "processing") && canViewCase(info, c),
  );
  const now = ts();
  const notifications = actionable.map((c) => ({
    user_id: userId,
    event_type: c.status === "submitted" ? "case_submitted" : "case_update",
    target_id: c.id,
    channel: "inapp",
    sent_at: now,
  }));
  withTx(() => {
    const insertStmt = db.prepare(
      "INSERT INTO notifications (id, user_id, event_type, target_id, channel, sent_at, read_at, created_at, updated_at) VALUES (?,?,?,?,?,?,NULL,?,?)",
    );
    for (const n of notifications) {
      insertStmt.run(`nt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, n.user_id, n.event_type, n.target_id, n.channel, n.sent_at, now, now);
    }
  });
  res.json({ data: { user_id: userId, digest_count: notifications.length } });
});
