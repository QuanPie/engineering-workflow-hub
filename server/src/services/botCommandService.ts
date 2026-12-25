import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ActorInfo, Role } from "../auth.js";
import { UPLOAD_DIR } from "../config.js";
import { db } from "../db.js";
import { ts } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import { isDispatchedCaseStatus } from "../lib/caseStatuses.js";
import { actorInfoFromUserRow, canEditCase, canViewCase, type CaseAccessSubject } from "./accessPolicy.js";
import { addCaseBlocker, addCaseUpdate, createCase, submitCase } from "./caseWorkflowService.js";
import {
  getChannelAdapter,
  type BotPlatform,
  type ChannelAdapter,
  type NormalizedIncomingEvent,
} from "./channelAdapter.js";
import {
  consumeChannelBindCode,
  saveBotMessageContext,
} from "./eventEngineService.js";
import {
  assertMaxImageDimensions,
  detectImageMime,
  persistEvidenceUpload,
  removeFileQuietly,
} from "./evidenceService.js";

interface GroupBindingRow {
  id: string;
  platform: BotPlatform;
  group_chat_id: string;
  group_type: "internal" | "external";
  contractor_id: string | null;
  default_actor_id: string | null;
  active: number;
}

interface BotContextRow {
  case_id: string;
  pending_action: string | null;
  actor_user_id: string | null;
  expires_at: string;
}

interface UserLookupRow {
  id: string;
  role: Role;
  ui_profile: string;
  display_name: string | null;
  status: string;
}

function findBoundActor(platform: BotPlatform, externalId: string): ActorInfo | null {
  const row = db
    .prepare(
      `SELECT u.id, u.role, u.ui_profile, u.display_name, u.status
       FROM user_channels uc
       JOIN users u ON u.id = uc.user_id
       WHERE uc.channel = ? AND (uc.address = ? OR uc.line_identity_id = ?) AND u.status = 'active'
       LIMIT 1`,
    )
    .get(platform, externalId, externalId) as UserLookupRow | undefined;
  return row ? actorInfoFromUserRow(row) : null;
}

function findActorById(userId: string | null | undefined): ActorInfo | null {
  if (!userId) return null;
  const row = db
    .prepare("SELECT id, role, ui_profile, display_name, status FROM users WHERE id = ? AND status = 'active'")
    .get(userId) as UserLookupRow | undefined;
  return row ? actorInfoFromUserRow(row) : null;
}

function findActiveGroupBinding(platform: BotPlatform, groupChatId: string): GroupBindingRow | undefined {
  return db
    .prepare(
      `SELECT id, platform, group_chat_id, group_type, contractor_id, default_actor_id, active
       FROM group_bindings
       WHERE platform = ? AND group_chat_id = ? AND active = 1`,
    )
    .get(platform, groupChatId) as GroupBindingRow | undefined;
}

function assertGroupCaseAccess(binding: GroupBindingRow, caseId: string): void {
  if (binding.group_type !== "external") return;
  const c = db
    .prepare(
      `SELECT id, status, visibility, responsible_engineer_id, contractor_user_id, contractor_party_id, entered_by
       FROM cases WHERE id = ?`,
    )
    .get(caseId) as (CaseAccessSubject & { contractor_party_id: string | null }) | undefined;
  if (!c) throw new AppError(404, "not_found", "案件不存在");
  if (!isDispatchedCaseStatus(c.status)) {
    throw new AppError(403, "forbidden", "外部群組不可存取未派工案件");
  }
  if (binding.contractor_id) {
    const match =
      c.contractor_user_id === binding.contractor_id ||
      c.contractor_party_id === binding.contractor_id;
    if (!match) {
      throw new AppError(403, "forbidden", "外部群組不可存取其他承攬商案件");
    }
  } else if (c.visibility !== "shared" && c.visibility !== "public") {
    throw new AppError(403, "forbidden", "外部群組僅能存取共享案件");
  }
}

function findContextByMessage(platform: BotPlatform, chatId: string, messageId?: string): BotContextRow | undefined {
  const now = ts();
  if (messageId) {
    const exact = db
      .prepare(
        `SELECT case_id, pending_action, actor_user_id, expires_at
         FROM bot_message_contexts
         WHERE platform = ? AND chat_id = ? AND message_id = ? AND expires_at > ?`,
      )
      .get(platform, chatId, messageId, now) as BotContextRow | undefined;
    if (exact) return exact;
  }
  return db
    .prepare(
      `SELECT case_id, pending_action, actor_user_id, expires_at
       FROM bot_message_contexts
       WHERE platform = ? AND chat_id = ? AND pending_action IS NOT NULL AND expires_at > ?
       ORDER BY created_at DESC
       LIMIT 1`,
    )
    .get(platform, chatId, now) as BotContextRow | undefined;
}

async function attachMediaFromBot(
  adapter: ChannelAdapter,
  event: NormalizedIncomingEvent,
  caseId: string,
  phase: "before" | "during" | "after" | "other",
  actorInfo: ActorInfo,
): Promise<boolean> {
  if (!event.mediaId) return false;
  let tmpPath: string | undefined;
  try {
    const media = await adapter.downloadMedia(event.mediaId);
    const detected = detectImageMime(media.buffer);
    if (!detected) return false;
    assertMaxImageDimensions(media.buffer);
    const tmpName = `bot_tmp_${Date.now()}_${randomBytes(4).toString("hex")}.${detected.ext}`;
    tmpPath = join(UPLOAD_DIR, tmpName);
    writeFileSync(tmpPath, media.buffer);
    await persistEvidenceUpload({
      actorInfo,
      body: { case_id: caseId, phase },
      origFile: { path: tmpPath, filename: tmpName },
      wmFile: { path: tmpPath, filename: tmpName },
      extraFiles: [],
    });
    return true;
  } catch {
    removeFileQuietly(tmpPath);
    return false;
  }
}

function parseActionParams(raw: string): Record<string, string> {
  const params = new URLSearchParams(raw);
  const out: Record<string, string> = {};
  for (const [k, v] of params.entries()) out[k] = v;
  return out;
}

function parseBindCommand(text: string): string | null {
  const cleaned = text.trim().replace(/^\/bind\s+/i, "").replace(/\s+/g, "");
  return /^\d{6}$/.test(cleaned) ? cleaned : null;
}

function parseDraftReportCommand(text: string): string | null {
  const cleaned = text.trim().replace(/^@\S+\s+/, "");
  const m = cleaned.match(/^\/報修\s+([\s\S]+)$/);
  return m ? m[1].trim() : null;
}

async function replyText(adapter: ChannelAdapter, event: NormalizedIncomingEvent, text: string): Promise<void> {
  await adapter.sendText(event.chatId, text, {
    replyToken: event.replyToken,
    replyToMessageId: event.isGroup ? event.messageId : undefined,
  });
}

async function handleActionEvent(adapter: ChannelAdapter, event: NormalizedIncomingEvent): Promise<void> {
  const params = parseActionParams(event.actionData ?? "");
  const action = params.action;
  const caseId = params.case;
  if (!action || !caseId) return;

  let actorInfo = findBoundActor(event.platform, event.senderExternalId);
  if (event.isGroup) {
    const binding = findActiveGroupBinding(event.platform, event.chatId);
    if (!binding) return;
    try {
      assertGroupCaseAccess(binding, caseId);
    } catch {
      await replyText(adapter, event, "無權限於此群組操作該案件。");
      return;
    }
    actorInfo = actorInfo ?? findActorById(binding.default_actor_id);
  }
  if (!actorInfo) {
    await replyText(adapter, event, "請先在系統產生 6 位數綁定碼並私訊本 Bot 綁定帳號。");
    return;
  }

  const c = db
    .prepare(
      `SELECT id, case_no, status, visibility, responsible_engineer_id, contractor_user_id, entered_by
       FROM cases WHERE id = ?`,
    )
    .get(caseId) as (CaseAccessSubject & { case_no: string }) | undefined;
  if (!c || !canViewCase(actorInfo, c)) {
    await replyText(adapter, event, "無權限檢視或操作此案件。");
    return;
  }

  if (action === "blocker") {
    try {
      addCaseBlocker(caseId, { reason_category: "其他", note: `由 ${event.platform.toUpperCase()} Bot 登記` }, actorInfo);
      saveBotMessageContext({
        platform: event.platform,
        chatId: event.chatId,
        messageId: `pending_blocker_${Date.now()}`,
        caseId,
        pendingAction: "blocker_photo",
        actorUserId: actorInfo.actor,
      });
      await replyText(adapter, event, `已為案件 ${c.case_no} 登記卡關，如需補充照片請直接回覆傳送。`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "登記卡關失敗";
      await replyText(adapter, event, `無法登記卡關：${msg}`);
    }
    return;
  }

  if (action === "complete") {
    if (!canEditCase(actorInfo, c)) {
      await replyText(adapter, event, "無權限回報此案件完工。");
      return;
    }
    const now = ts();
    db.prepare("UPDATE cases SET contractor_reported_at = ?, updated_at = ? WHERE id = ?").run(now, now, caseId);
    addCaseUpdate(caseId, { body: `已透過 ${event.platform.toUpperCase()} Bot 回報完工`, visibility: "shared" }, actorInfo);
    saveBotMessageContext({
      platform: event.platform,
      chatId: event.chatId,
      messageId: `pending_after_${Date.now()}`,
      caseId,
      pendingAction: "after_photo",
      actorUserId: actorInfo.actor,
    });
    try {
      submitCase(caseId, { contractor_reported_at: now }, actorInfo);
      await replyText(adapter, event, `已為案件 ${c.case_no} 回報完工並送出驗證。`);
    } catch {
      await replyText(adapter, event, `已記錄案件 ${c.case_no} 完工回報，請接著傳送改善後照片以完成送審。`);
    }
  }
}

function buildStartHelpMessage(actorInfo: ActorInfo | null): string {
  if (!actorInfo) {
    return [
      "歡迎使用工程專案通知機器人！",
      "",
      "請依以下步驟完成帳號綁定：",
      "1. 登入系統 → 點右上角「個人資料」→ 找到「Bot 通知綁定」",
      "2. 點擊「產生 6 位數綁定碼」並複製",
      "3. 直接將 6 位數綁定碼傳送至此聊天室（10 分鐘內有效）",
      "",
      "隨時可輸入 /start 或 /help 查看操作說明。",
    ].join("\n");
  }
  const label = actorInfo.display_name || actorInfo.actor;
  return [
    `您好 ${label}，您的帳號已完成綁定！`,
    "",
    "支援操作：",
    "• 自動接收新派工、退回補件與每日逾期彙整通知",
    "• 直接回覆通知卡片（文字或照片）→ 新增案件公開進度 / 附件",
    "• 點擊通知卡片按鈕 → 快速登記卡關或回報完工",
    "• 群組輸入 @Bot /報修 <內容> → 建立報修草稿案件",
    "",
    "如需重新綁定，請於系統重新產生 6 位數綁定碼並傳送至此。",
  ].join("\n");
}

function buildBindSuccessMessage(userId: string): string {
  const actor = findActorById(userId);
  const label = actor?.display_name || userId;
  return [
    `帳號綁定完成！（${label}）`,
    "",
    "即日起您將可於此接收案件通知並直接互動：",
    "• 新派工、退回補件與每日逾期彙整推播",
    "• 回覆通知卡片文字或照片 → 寫入公開進度 / 附件",
    "• 點擊卡片快速按鈕 → 登記卡關或回報完工",
    "",
    "輸入 /start 或 /help 可隨時查看操作提示。",
  ].join("\n");
}

async function handleMessageEvent(adapter: ChannelAdapter, event: NormalizedIncomingEvent): Promise<void> {
  const text = (event.text ?? "").trim();

  // 1. DM /start or /help usage instructions (works for both unbound and bound users)
  if (!event.isGroup && /^\/(?:start|help)\b/i.test(text)) {
    const existing = findBoundActor(event.platform, event.senderExternalId);
    await replyText(adapter, event, buildStartHelpMessage(existing));
    return;
  }

  // 2. DM account binding via 6-digit one-time code
  if (!event.isGroup && text) {
    const code = parseBindCommand(text);
    if (code) {
      try {
        const { userId } = consumeChannelBindCode(code, event.platform, event.senderExternalId);
        await replyText(adapter, event, buildBindSuccessMessage(userId));
      } catch (err) {
        const msg = err instanceof Error ? err.message : "綁定失敗";
        await replyText(adapter, event, `綁定失敗：${msg}`);
      }
      return;
    }
  }

  let binding: GroupBindingRow | undefined;
  let actorInfo = findBoundActor(event.platform, event.senderExternalId);
  if (event.isGroup) {
    binding = findActiveGroupBinding(event.platform, event.chatId);
    if (!binding) return;
    actorInfo = actorInfo ?? findActorById(binding.default_actor_id);
  }

  // 2. Group draft case creation: "@Bot /報修 <text>" (+ optional photo)
  if (event.isGroup && binding && text) {
    const draftDesc = parseDraftReportCommand(text);
    if (draftDesc) {
      const creator: ActorInfo | null =
        actorInfo && actorInfo.role !== "contractor"
          ? actorInfo
          : findActorById(binding.default_actor_id);
      if (!creator) {
        await replyText(adapter, event, "群組尚未設定可建立報修草稿的預設帳號。");
        return;
      }
      const visibility = binding.group_type === "external" ? "shared" : "internal";
      const created = createCase(
        {
          description: draftDesc,
          status: "pending_triage",
          visibility,
          ...(binding.group_type === "external" && binding.contractor_id
            ? { contractor_party_id: binding.contractor_id }
            : {}),
        },
        creator,
      );
      const attached = await attachMediaFromBot(adapter, event, created.id, "before", creator);
      await replyText(
        adapter,
        event,
        `已建立報修草稿：${created.case_no}${attached ? "（已附照片）" : ""}，待工程主管審核。`,
      );
      return;
    }
  }

  // 3. Reply to Bot card (or pending photo follow-up) -> append public comment and/or photo
  const ctx = findContextByMessage(event.platform, event.chatId, event.replyToExternalMessageId);
  if (!ctx) {
    if (!event.isGroup && !actorInfo && text) {
      await replyText(
        adapter,
        event,
        "您好！請先於系統「個人資料 → Bot 通知綁定」產生 6 位數綁定碼，並直接傳送至此完成綁定。",
      );
    }
    return;
  }

  if (event.isGroup && binding) {
    try {
      assertGroupCaseAccess(binding, ctx.case_id);
    } catch {
      await replyText(adapter, event, "無權限於此群組操作該案件。");
      return;
    }
  }

  const effectiveActor = actorInfo ?? findActorById(ctx.actor_user_id);
  if (!effectiveActor) {
    await replyText(adapter, event, "請先綁定系統帳號後再回覆案件卡片。");
    return;
  }

  const photoPhase: "after" | "during" = ctx.pending_action === "after_photo" ? "after" : "during";
  const attached = await attachMediaFromBot(adapter, event, ctx.case_id, photoPhase, effectiveActor);
  let commented = false;
  if (text) {
    addCaseUpdate(ctx.case_id, { body: text, visibility: "shared" }, effectiveActor);
    commented = true;
  }
  if (attached || commented) {
    if (ctx.pending_action === "after_photo" && attached) {
      try {
        submitCase(ctx.case_id, {}, effectiveActor);
        await replyText(adapter, event, "已上傳改善後照片並自動送出驗證。");
        return;
      } catch {
        /* keep waiting if before photo is still missing */
      }
    }
    const parts: string[] = [];
    if (commented) parts.push("已新增公開進度");
    if (attached) parts.push("已附加照片");
    await replyText(adapter, event, parts.join("、"));
  }
}

export async function processIncomingBotEvents(events: NormalizedIncomingEvent[]): Promise<void> {
  for (const event of events) {
    const adapter = getChannelAdapter(event.platform);
    if (!adapter) continue;
    if (event.eventKind === "action") {
      await handleActionEvent(adapter, event);
    } else {
      await handleMessageEvent(adapter, event);
    }
  }
}
