import { randomUUID } from "node:crypto";
import { Router, type Request } from "express";
import { db } from "../db.js";
import { actorFromRequest, requireActor, requireRoles } from "../auth.js";
import { audit, ts } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import { sendEmail } from "../services/notifier.js";
import { issueChannelBindCode, runDailyDigestForActor } from "../services/eventEngineService.js";
import { getChannelAdapter } from "../services/channelAdapter.js";
import { verifyLineSignature } from "../services/lineAdapter.js";
import { processIncomingBotEvents } from "../services/botCommandService.js";
import {
  adminIssueBindCodeForUser,
  adminSendTestPush,
  adminUnbindUserChannel,
  getAdminBindingsOverview,
} from "../services/botBindingAdminService.js";
import {
  fetchOllamaModels,
  fetchProviderModels,
  getAdminBotSettings,
  getBotChannelsStatus,
  testBotSettingsConnection,
  updateAdminBotSettings,
} from "../services/botSettingsService.js";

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
  res.json({
    data: rows,
    channels_status: getBotChannelsStatus(),
  });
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

// POST /api/notifications/digest — 產生每日彙整（依呼叫者權限過濾可見案件，並推播已綁定 Bot）
router.post("/digest", requireActor, async (req, res, next) => {
  try {
    const info = req.actorInfo ?? actorFromRequest(req)!;
    const data = await runDailyDigestForActor(info);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// POST /api/notifications/bind-code — 產生 6 位數一次性 Bot 綁定碼（10 分鐘有效，30 秒冷卻）
router.post("/bind-code", requireActor, (req, res, next) => {
  try {
    const info = req.actorInfo ?? actorFromRequest(req)!;
    const data = issueChannelBindCode(info.actor);
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});

// GET /api/notifications/group-bindings
router.get("/group-bindings", requireActor, requireRoles("admin", "pm"), (_req, res) => {
  const rows = db
    .prepare("SELECT * FROM group_bindings ORDER BY updated_at DESC")
    .all() as Array<Record<string, unknown>>;
  res.json({ data: rows });
});

// POST /api/notifications/group-bindings
router.post("/group-bindings", requireActor, requireRoles("admin", "pm"), (req, res, next) => {
  try {
    const info = req.actorInfo ?? actorFromRequest(req)!;
    const p = (req.body ?? {}) as Record<string, unknown>;
    const platform = p.platform === "telegram" || p.platform === "line" ? p.platform : null;
    const groupChatId = typeof p.group_chat_id === "string" ? p.group_chat_id.trim() : "";
    const groupType = p.group_type === "internal" || p.group_type === "external" ? p.group_type : null;
    if (!platform || !groupChatId || !groupType) {
      throw new AppError(422, "validation_failed", "platform, group_chat_id, group_type 必填");
    }
    const contractorId =
      typeof p.contractor_id === "string" && p.contractor_id.trim() ? p.contractor_id.trim() : null;
    const defaultActorId =
      typeof p.default_actor_id === "string" && p.default_actor_id.trim()
        ? p.default_actor_id.trim()
        : null;
    const active = p.active === false || p.active === 0 ? 0 : 1;
    const now = ts();
    const id = `gb_${randomUUID().slice(0, 12)}`;

    db.prepare(
      `INSERT INTO group_bindings (id, platform, group_chat_id, group_type, contractor_id, default_actor_id, active, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(platform, group_chat_id) DO UPDATE SET
         group_type = excluded.group_type,
         contractor_id = excluded.contractor_id,
         default_actor_id = excluded.default_actor_id,
         active = excluded.active,
         updated_at = excluded.updated_at`,
    ).run(id, platform, groupChatId, groupType, contractorId, defaultActorId, active, info.actor, now, now);

    const saved = db
      .prepare("SELECT * FROM group_bindings WHERE platform = ? AND group_chat_id = ?")
      .get(platform, groupChatId) as Record<string, unknown>;
    audit(info.actor, "group_binding", String(saved.id ?? id), "group_binding_upsert", null, groupType, groupChatId);
    res.status(201).json({ data: saved });
  } catch (err) {
    next(err);
  }
});

// GET /api/notifications/admin/bindings-overview
router.get("/admin/bindings-overview", requireActor, requireRoles("admin"), (_req, res) => {
  res.json({ data: getAdminBindingsOverview() });
});

// POST /api/notifications/admin/users/:userId/bind-code
router.post("/admin/users/:userId/bind-code", requireActor, requireRoles("admin"), (req, res, next) => {
  try {
    const info = req.actorInfo ?? actorFromRequest(req)!;
    const data = adminIssueBindCodeForUser(info.actor, String(req.params.userId));
    res.status(201).json({ data });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/notifications/admin/user-channels/:userId/:platform
router.delete("/admin/user-channels/:userId/:platform", requireActor, requireRoles("admin"), async (req, res, next) => {
  try {
    const info = req.actorInfo ?? actorFromRequest(req)!;
    const data = await adminUnbindUserChannel(info.actor, String(req.params.userId), req.params.platform);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// POST /api/notifications/admin/test-push
router.post("/admin/test-push", requireActor, requireRoles("admin"), async (req, res, next) => {
  try {
    const info = req.actorInfo ?? actorFromRequest(req)!;
    const p = (req.body ?? {}) as Record<string, unknown>;
    const userId = typeof p.user_id === "string" ? p.user_id.trim() : "";
    if (!userId) {
      throw new AppError(422, "validation_failed", "user_id 必填");
    }
    const data = await adminSendTestPush(info.actor, userId, p.platform);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// GET /api/notifications/admin/bot-settings
router.get("/admin/bot-settings", requireActor, requireRoles("admin"), (_req, res) => {
  res.json({ data: getAdminBotSettings() });
});

// PUT /api/notifications/admin/bot-settings
router.put("/admin/bot-settings", requireActor, requireRoles("admin"), (req, res, next) => {
  try {
    const info = req.actorInfo ?? actorFromRequest(req)!;
    const p = (req.body ?? {}) as Record<string, unknown>;
    const data = updateAdminBotSettings(info.actor, {
      telegram_bot_token: typeof p.telegram_bot_token === "string" ? p.telegram_bot_token : undefined,
      line_channel_access_token: typeof p.line_channel_access_token === "string" ? p.line_channel_access_token : undefined,
      line_channel_secret: typeof p.line_channel_secret === "string" ? p.line_channel_secret : undefined,
      openai_api_key: typeof p.openai_api_key === "string" ? p.openai_api_key : undefined,
      openai_model: typeof p.openai_model === "string" ? p.openai_model : undefined,
      gemini_api_key: typeof p.gemini_api_key === "string" ? p.gemini_api_key : undefined,
      gemini_model: typeof p.gemini_model === "string" ? p.gemini_model : undefined,
      anthropic_api_key: typeof p.anthropic_api_key === "string" ? p.anthropic_api_key : undefined,
      anthropic_model: typeof p.anthropic_model === "string" ? p.anthropic_model : undefined,
      ollama_base_url: typeof p.ollama_base_url === "string" ? p.ollama_base_url : undefined,
      ollama_api_key: typeof p.ollama_api_key === "string" ? p.ollama_api_key : undefined,
      ollama_model: typeof p.ollama_model === "string" ? p.ollama_model : undefined,
      openrouter_api_key: typeof p.openrouter_api_key === "string" ? p.openrouter_api_key : undefined,
      openrouter_model: typeof p.openrouter_model === "string" ? p.openrouter_model : undefined,
      custom_ai_base_url: typeof p.custom_ai_base_url === "string" ? p.custom_ai_base_url : undefined,
      custom_ai_api_key: typeof p.custom_ai_api_key === "string" ? p.custom_ai_api_key : undefined,
      custom_ai_model: typeof p.custom_ai_model === "string" ? p.custom_ai_model : undefined,
      clear_telegram: Boolean(p.clear_telegram),
      clear_line: Boolean(p.clear_line),
      clear_openai: Boolean(p.clear_openai),
      clear_gemini: Boolean(p.clear_gemini),
      clear_anthropic: Boolean(p.clear_anthropic),
      clear_ollama: Boolean(p.clear_ollama),
      clear_openrouter: Boolean(p.clear_openrouter),
      clear_custom: Boolean(p.clear_custom),
    });
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// POST /api/notifications/admin/bot-settings/test
router.post("/admin/bot-settings/test", requireActor, requireRoles("admin"), async (req, res, next) => {
  try {
    const data = await testBotSettingsConnection((req.body ?? {}).platform);
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// POST /api/notifications/admin/bot-settings/models
router.post("/admin/bot-settings/models", requireActor, requireRoles("admin"), async (req, res, next) => {
  try {
    const p = (req.body ?? {}) as Record<string, unknown>;
    const data = await fetchProviderModels(p.provider, {
      base_url: typeof p.base_url === "string" ? p.base_url : undefined,
      api_key: typeof p.api_key === "string" ? p.api_key : undefined,
    });
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// POST /api/notifications/admin/bot-settings/ollama-models
router.post("/admin/bot-settings/ollama-models", requireActor, requireRoles("admin"), async (req, res, next) => {
  try {
    const p = (req.body ?? {}) as Record<string, unknown>;
    const data = await fetchOllamaModels(
      typeof p.base_url === "string" ? p.base_url : undefined,
      typeof p.api_key === "string" ? p.api_key : undefined,
    );
    res.json({ data });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/notifications/group-bindings/:id
router.delete("/group-bindings/:id", requireActor, requireRoles("admin", "pm"), (req, res) => {
  const info = req.actorInfo ?? actorFromRequest(req)!;
  const existing = db
    .prepare("SELECT id, group_type, group_chat_id FROM group_bindings WHERE id = ?")
    .get(req.params.id) as { id: string; group_type: string; group_chat_id: string } | undefined;
  if (!existing) {
    return res.status(404).json({ error: "not_found", message: "群組綁定不存在" });
  }
  db.prepare("DELETE FROM group_bindings WHERE id = ?").run(req.params.id);
  audit(info.actor, "group_binding", existing.id, "group_binding_delete", existing.group_type, null, existing.group_chat_id);
  res.json({ data: { ok: true, id: req.params.id } });
});

// accept-allow: S-01 LINE webhook authenticates via HMAC-SHA256 x-line-signature
router.post("/webhooks/line", async (req, res, next) => {
  try {
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
    const sigHeader = typeof req.headers["x-line-signature"] === "string" ? req.headers["x-line-signature"] : undefined;
    if (!verifyLineSignature(rawBody, sigHeader)) {
      return res.status(401).json({ error: "invalid_signature", message: "LINE 簽章驗證失敗" });
    }
    const adapter = getChannelAdapter("line");
    if (adapter) {
      const events = adapter.parseIncoming(req.body);
      if (events.length > 0) {
        await processIncomingBotEvents(events);
      }
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
