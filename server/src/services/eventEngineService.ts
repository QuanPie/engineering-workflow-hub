import { randomInt } from "node:crypto";
import type { ActorInfo, Role } from "../auth.js";
import { db, withTx } from "../db.js";
import { audit, taipeiToday, ts } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import { OPEN_STATUSES_SQL, isOverdueEligibleStatus } from "../lib/caseStatuses.js";
import { actorInfoFromUserRow, canViewCase, type CaseAccessSubject } from "./accessPolicy.js";
import { getChannelAdapter, type BotCardPayload, type BotPlatform } from "./channelAdapter.js";

export type CaseEventType = "case_assigned" | "case_blocked" | "case_returned" | "case_mention";

export interface EmitCaseEventInput {
  type: CaseEventType;
  caseId: string;
  actorId: string;
  recipientUserIds: string[];
  summary: string;
  inAppOnly?: boolean;
}

const EVENT_TITLES: Record<CaseEventType, string> = {
  case_assigned: "案件指派通知",
  case_blocked: "案件卡關通報",
  case_returned: "案件退回通知",
  case_mention: "案件 @標註通知",
};

const BIND_CODE_TTL_MS = 10 * 60_000;
const CONTEXT_TTL_MS = 7 * 24 * 60 * 60_000;

function formatOffsetTs(offsetMs: number): string {
  return new Date(Date.now() + offsetMs).toISOString().slice(0, 19).replace("T", " ");
}

function addDaysToTaipeiDate(baseDate: string, days: number): string {
  const dt = new Date(`${baseDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return taipeiToday(dt);
}

export const BIND_CODE_COOLDOWN_SEC = 30;

export function issueChannelBindCode(userId: string): {
  code: string;
  expires_at: string;
  cooldown_sec: number;
} {
  const latest = db
    .prepare(
      "SELECT created_at FROM channel_bind_codes WHERE user_id = ? ORDER BY created_at DESC LIMIT 1",
    )
    .get(userId) as { created_at: string } | undefined;
  if (latest?.created_at) {
    const latestMs = Date.parse(`${latest.created_at.replace(" ", "T")}Z`);
    const elapsedSec = Math.floor((Date.now() - latestMs) / 1000);
    if (Number.isFinite(elapsedSec) && elapsedSec >= 0 && elapsedSec < BIND_CODE_COOLDOWN_SEC) {
      const remaining = BIND_CODE_COOLDOWN_SEC - elapsedSec;
      throw new AppError(
        429,
        "bind_code_cooldown",
        `請稍候 ${remaining} 秒後再重新產生綁定碼`,
        { retry_after_sec: remaining },
      );
    }
  }

  const now = ts();
  const expiresAt = formatOffsetTs(BIND_CODE_TTL_MS);
  const code = String(randomInt(100000, 1000000));

  withTx(() => {
    db.prepare(
      "UPDATE channel_bind_codes SET consumed_at = ? WHERE user_id = ? AND consumed_at IS NULL",
    ).run(now, userId);
    db.prepare(
      "INSERT INTO channel_bind_codes (code, user_id, expires_at, consumed_at, consumed_channel, created_at) VALUES (?, ?, ?, NULL, NULL, ?)",
    ).run(code, userId, expiresAt, now);
  });

  return { code, expires_at: expiresAt, cooldown_sec: BIND_CODE_COOLDOWN_SEC };
}

export function consumeChannelBindCode(
  rawCode: string,
  platform: BotPlatform,
  externalId: string,
): { userId: string } {
  const code = rawCode.trim();
  if (!/^\d{6}$/.test(code)) {
    throw new AppError(422, "invalid_bind_code", "綁定碼須為 6 位數字");
  }
  const now = ts();
  return withTx(() => {
    const row = db
      .prepare("SELECT code, user_id, expires_at, consumed_at FROM channel_bind_codes WHERE code = ?")
      .get(code) as
      | { code: string; user_id: string; expires_at: string; consumed_at: string | null }
      | undefined;
    if (!row || row.consumed_at) {
      throw new AppError(422, "invalid_bind_code", "綁定碼無效或已被使用");
    }
    if (row.expires_at <= now) {
      throw new AppError(422, "expired_bind_code", "綁定碼已過期，請重新產生");
    }

    db.prepare(
      "UPDATE channel_bind_codes SET consumed_at = ?, consumed_channel = ? WHERE code = ?",
    ).run(now, platform, code);

    const lineId = platform === "line" ? externalId : null;
    db.prepare(
      `INSERT INTO user_channels (user_id, channel, address, digest_frequency, line_identity_id, created_at, updated_at)
       VALUES (?, ?, ?, 'daily', ?, ?, ?)
       ON CONFLICT(user_id, channel) DO UPDATE SET
         address = excluded.address,
         line_identity_id = COALESCE(excluded.line_identity_id, user_channels.line_identity_id),
         updated_at = excluded.updated_at`,
    ).run(row.user_id, platform, externalId, lineId, now, now);

    audit(row.user_id, "user_channel", row.user_id, "channel_bind", null, platform, externalId);
    recordNotification(row.user_id, "channel_bound", platform, "inapp");
    return { userId: row.user_id };
  });
}

export function saveBotMessageContext(params: {
  platform: BotPlatform;
  chatId: string;
  messageId: string;
  caseId: string;
  pendingAction?: string | null;
  actorUserId?: string | null;
}): void {
  const now = ts();
  const expiresAt = formatOffsetTs(CONTEXT_TTL_MS);
  db.prepare(
    `INSERT INTO bot_message_contexts (platform, chat_id, message_id, case_id, pending_action, actor_user_id, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(platform, chat_id, message_id) DO UPDATE SET
       case_id = excluded.case_id,
       pending_action = excluded.pending_action,
       actor_user_id = excluded.actor_user_id,
       expires_at = excluded.expires_at`,
  ).run(
    params.platform,
    params.chatId,
    params.messageId,
    params.caseId,
    params.pendingAction ?? null,
    params.actorUserId ?? null,
    expiresAt,
    now,
  );
}

function recordNotification(userId: string, eventType: string, targetId: string, channel: string): void {
  const now = ts();
  db.prepare(
    `INSERT INTO notifications (id, user_id, event_type, target_id, channel, sent_at, read_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
  ).run(`nt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, userId, eventType, targetId, channel, now, now, now);
}

export async function emitCaseEvent(input: EmitCaseEventInput): Promise<{ pushed: number; fallbackInApp: number }> {
  const recipients = [...new Set(input.recipientUserIds.filter((id) => id && id !== input.actorId))];
  if (recipients.length === 0) return { pushed: 0, fallbackInApp: 0 };

  const caseRow = db
    .prepare(
      `SELECT id, case_no, status, visibility, responsible_engineer_id, contractor_user_id, entered_by
       FROM cases WHERE id = ?`,
    )
    .get(input.caseId) as (CaseAccessSubject & { case_no: string }) | undefined;
  if (!caseRow) return { pushed: 0, fallbackInApp: 0 };

  const card: BotCardPayload = {
    title: EVENT_TITLES[input.type],
    caseId: caseRow.id,
    caseNo: caseRow.case_no,
    body: input.summary,
    fields: [{ label: "狀態", value: caseRow.status }],
    actions: [
      { label: "登記卡關", data: `action=blocker&case=${caseRow.id}` },
      { label: "回報完工", data: `action=complete&case=${caseRow.id}` },
    ],
  };

  let pushed = 0;
  let fallbackInApp = 0;

  for (const uid of recipients) {
    const user = db
      .prepare("SELECT id, role, ui_profile, display_name, status FROM users WHERE id = ?")
      .get(uid) as { id: string; role: Role; ui_profile: string; display_name: string | null; status: string } | undefined;
    if (!user || user.status !== "active") continue;
    if (!canViewCase(actorInfoFromUserRow(user), caseRow)) continue;

    if (input.inAppOnly) {
      fallbackInApp += 1;
      recordNotification(uid, input.type, caseRow.id, "inapp");
      continue;
    }

    const channels = db
      .prepare("SELECT channel, address, line_identity_id FROM user_channels WHERE user_id = ? AND channel IN ('telegram', 'line')")
      .all(uid) as Array<{ channel: BotPlatform; address: string | null; line_identity_id: string | null }>;

    let delivered = false;
    for (const ch of channels) {
      const adapter = getChannelAdapter(ch.channel);
      const targetId = ch.channel === "line" ? (ch.line_identity_id ?? ch.address) : ch.address;
      if (!adapter || !adapter.isConfigured() || !targetId) continue;

      const result = await adapter.sendCard(targetId, card);
      if (result.ok) {
        delivered = true;
        pushed += 1;
        recordNotification(uid, input.type, caseRow.id, ch.channel);
        if (result.externalMessageId) {
          saveBotMessageContext({
            platform: ch.channel,
            chatId: targetId,
            messageId: result.externalMessageId,
            caseId: caseRow.id,
            actorUserId: uid,
          });
        }
      }
    }

    // Failure or unbound fallback: record in notifications table ONLY (no email fallback).
    if (!delivered) {
      fallbackInApp += 1;
      recordNotification(uid, input.type, caseRow.id, "inapp");
    }
  }

  return { pushed, fallbackInApp };
}

export async function runDailyDigestForActor(actorInfo: ActorInfo): Promise<{
  user_id: string;
  digest_count: number;
  overdue_count: number;
  approaching_count: number;
  pushed: boolean;
}> {
  const userId = actorInfo.actor;
  const today = taipeiToday();
  const soonDate = addDaysToTaipeiDate(today, 3);

  const open = db
    .prepare(
      `SELECT id, case_no, status, visibility, responsible_engineer_id, contractor_user_id, entered_by, due_date
       FROM cases WHERE status IN (${OPEN_STATUSES_SQL})`,
    )
    .all() as unknown as Array<CaseAccessSubject & { case_no: string; due_date: string | null }>;

  const visible = open.filter((c) => canViewCase(actorInfo, c));
  const overdue = visible.filter(
    (c) => c.due_date && isOverdueEligibleStatus(c.status) && String(c.due_date).slice(0, 10) < today,
  );
  const approaching = visible.filter((c) => {
    if (!c.due_date || !isOverdueEligibleStatus(c.status)) return false;
    const d = String(c.due_date).slice(0, 10);
    return d >= today && d <= soonDate;
  });
  const actionableIds = new Set<string>();
  const digestRows: Array<{ event_type: string; target_id: string }> = [];

  for (const c of visible) {
    const due = c.due_date ? String(c.due_date).slice(0, 10) : null;
    if (due && isOverdueEligibleStatus(c.status) && due < today) {
      actionableIds.add(c.id);
      digestRows.push({ event_type: "case_overdue", target_id: c.id });
    } else if (due && isOverdueEligibleStatus(c.status) && due >= today && due <= soonDate) {
      actionableIds.add(c.id);
      digestRows.push({ event_type: "case_due_soon", target_id: c.id });
    } else if (c.status === "submitted" || c.status === "processing") {
      // PlanRadar Mute-Self rule: skip noise if the latest update/audit was triggered by the actor themselves.
      const lastUpd = db
        .prepare("SELECT entered_by FROM case_updates WHERE case_id = ? ORDER BY created_at DESC LIMIT 1")
        .get(c.id) as { entered_by: string | null } | undefined;
      if (lastUpd?.entered_by && lastUpd.entered_by === userId) continue;
      const lastAudit = db
        .prepare("SELECT actor_id FROM audit_logs WHERE entity_id = ? ORDER BY created_at DESC LIMIT 1")
        .get(c.id) as { actor_id: string | null } | undefined;
      if (!lastUpd && lastAudit?.actor_id && lastAudit.actor_id === userId) continue;
      actionableIds.add(c.id);
      digestRows.push({
        event_type: c.status === "submitted" ? "case_submitted" : "case_update",
        target_id: c.id,
      });
    }
  }

  const now = ts();
  withTx(() => {
    const stmt = db.prepare(
      `INSERT INTO notifications (id, user_id, event_type, target_id, channel, sent_at, read_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'inapp', ?, NULL, ?, ?)`,
    );
    for (const n of digestRows) {
      stmt.run(`nt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, userId, n.event_type, n.target_id, now, now, now);
    }
  });

  let pushed = false;
  if (digestRows.length > 0) {
    const channels = db
      .prepare(
        "SELECT channel, address, line_identity_id, digest_frequency FROM user_channels WHERE user_id = ? AND channel IN ('telegram', 'line')",
      )
      .all(userId) as Array<{
      channel: BotPlatform;
      address: string | null;
      line_identity_id: string | null;
      digest_frequency: string;
    }>;

    const card: BotCardPayload = {
      title: `每日案件彙整（${today}）`,
      body: `共 ${actionableIds.size} 件待關注案件`,
      fields: [
        { label: "已逾期", value: `${overdue.length} 件` },
        { label: "3 天內到期", value: `${approaching.length} 件` },
      ],
    };

    for (const ch of channels) {
      if (ch.digest_frequency === "off") continue;
      const adapter = getChannelAdapter(ch.channel);
      const targetId = ch.channel === "line" ? (ch.line_identity_id ?? ch.address) : ch.address;
      if (!adapter || !adapter.isConfigured() || !targetId) continue;
      const res = await adapter.sendCard(targetId, card);
      if (res.ok) pushed = true;
    }
  }

  return {
    user_id: userId,
    digest_count: digestRows.length,
    overdue_count: overdue.length,
    approaching_count: approaching.length,
    pushed,
  };
}
