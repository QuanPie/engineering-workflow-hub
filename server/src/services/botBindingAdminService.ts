import { db } from "../db.js";
import { audit } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import { getChannelAdapter, type BotPlatform } from "./channelAdapter.js";
import { issueChannelBindCode } from "./eventEngineService.js";
import { getBotChannelsStatus, type BotChannelsStatus } from "./botSettingsService.js";

function assertPlatform(raw: unknown): BotPlatform {
  if (raw === "telegram" || raw === "line") return raw;
  throw new AppError(422, "validation_failed", "platform 須為 telegram 或 line");
}

export interface AdminGroupBindingRow {
  id: string;
  platform: BotPlatform;
  group_chat_id: string;
  group_type: "internal" | "external";
  contractor_id: string | null;
  contractor_name: string | null;
  default_actor_id: string | null;
  default_actor_name: string | null;
  active: number;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminBindingsOverview {
  channels_status: BotChannelsStatus;
  summary: {
    bound_users: number;
    telegram_bound: number;
    line_bound: number;
    active_groups: number;
    total_groups: number;
  };
  group_bindings: AdminGroupBindingRow[];
}

export function getAdminBindingsOverview(): AdminBindingsOverview {
  const groupBindings = db
    .prepare(
      `SELECT
         gb.id,
         gb.platform,
         gb.group_chat_id,
         gb.group_type,
         gb.contractor_id,
         c.name AS contractor_name,
         gb.default_actor_id,
         u_def.display_name AS default_actor_name,
         gb.active,
         gb.created_by,
         u_cre.display_name AS created_by_name,
         gb.created_at,
         gb.updated_at
       FROM group_bindings gb
       LEFT JOIN organizations c ON c.id = gb.contractor_id
       LEFT JOIN users u_def ON u_def.id = gb.default_actor_id
       LEFT JOIN users u_cre ON u_cre.id = gb.created_by
       ORDER BY gb.updated_at DESC`,
    )
    .all() as unknown as AdminGroupBindingRow[];

  const counts = db
    .prepare(
      `SELECT
         COUNT(DISTINCT CASE
           WHEN channel IN ('telegram', 'line')
             AND ((address IS NOT NULL AND address != '') OR (line_identity_id IS NOT NULL AND line_identity_id != ''))
           THEN user_id
         END) AS bound_users,
         SUM(CASE
           WHEN channel = 'telegram' AND address IS NOT NULL AND address != ''
           THEN 1 ELSE 0
         END) AS telegram_bound,
         SUM(CASE
           WHEN channel = 'line'
             AND ((line_identity_id IS NOT NULL AND line_identity_id != '') OR (address IS NOT NULL AND address != ''))
           THEN 1 ELSE 0
         END) AS line_bound
       FROM user_channels`,
    )
    .get() as
    | { bound_users: number | null; telegram_bound: number | null; line_bound: number | null }
    | undefined;

  const activeGroups = groupBindings.filter((g) => g.active === 1).length;

  return {
    channels_status: getBotChannelsStatus(),
    summary: {
      bound_users: Number(counts?.bound_users ?? 0),
      telegram_bound: Number(counts?.telegram_bound ?? 0),
      line_bound: Number(counts?.line_bound ?? 0),
      active_groups: activeGroups,
      total_groups: groupBindings.length,
    },
    group_bindings: groupBindings,
  };
}

export function adminIssueBindCodeForUser(
  actorId: string,
  targetUserId: string,
): { code: string; expires_at: string; cooldown_sec: number } {
  const user = db
    .prepare("SELECT id, status FROM users WHERE id = ?")
    .get(targetUserId) as { id: string; status: string } | undefined;
  if (!user) {
    throw new AppError(404, "not_found", "使用者不存在");
  }
  if (user.status !== "active") {
    throw new AppError(422, "user_disabled", "停用中的帳號無法產生綁定碼");
  }
  const result = issueChannelBindCode(targetUserId);
  audit(actorId, "user_channel", targetUserId, "bind_code_issue_admin", null, "issued", null);
  return result;
}

export async function adminUnbindUserChannel(
  actorId: string,
  targetUserId: string,
  rawPlatform: unknown,
): Promise<{ ok: true; user_id: string; platform: BotPlatform; notified: boolean }> {
  const platform = assertPlatform(rawPlatform);
  const existing = db
    .prepare(
      "SELECT address, line_identity_id FROM user_channels WHERE user_id = ? AND channel = ?",
    )
    .get(targetUserId, platform) as
    | { address: string | null; line_identity_id: string | null }
    | undefined;
  if (!existing) {
    throw new AppError(404, "not_found", "該使用者尚未綁定此平台");
  }

  let notified = false;
  const targetId =
    platform === "line" ? existing.line_identity_id || existing.address : existing.address;
  const adapter = getChannelAdapter(platform);
  if (targetId && adapter && adapter.isConfigured()) {
    try {
      const sent = await adapter.sendCard(targetId, {
        title: "Bot 通知已取消綁定",
        body: "系統管理員已解除您在此平台的通知機器人綁定。即日起將不再收到即時推播，如需重新接收通知請至系統個人資料重新綁定。",
      });
      notified = sent.ok;
    } catch {
      /* best-effort notification before unbind */
    }
  }

  db.prepare("DELETE FROM user_channels WHERE user_id = ? AND channel = ?").run(
    targetUserId,
    platform,
  );
  audit(actorId, "user_channel", targetUserId, "channel_unbind_admin", platform, null, notified ? "notified" : null);
  return { ok: true, user_id: targetUserId, platform, notified };
}

export async function adminSendTestPush(
  actorId: string,
  targetUserId: string,
  rawPlatform: unknown,
): Promise<{ ok: boolean; externalMessageId?: string; error?: string }> {
  const platform = assertPlatform(rawPlatform);
  const row = db
    .prepare(
      "SELECT address, line_identity_id FROM user_channels WHERE user_id = ? AND channel = ?",
    )
    .get(targetUserId, platform) as
    | { address: string | null; line_identity_id: string | null }
    | undefined;
  const targetId =
    platform === "line" ? row?.line_identity_id || row?.address : row?.address;
  if (!targetId) {
    throw new AppError(422, "not_bound", "該使用者尚未綁定此平台");
  }

  const adapter = getChannelAdapter(platform);
  if (!adapter || !adapter.isConfigured()) {
    return {
      ok: false,
      error: `${platform === "telegram" ? "Telegram" : "LINE"} Bot 尚未完成系統組態設定`,
    };
  }

  const result = await adapter.sendCard(targetId, {
    title: "系統管理員測試通知",
    body: "此為工程專案管理系統發送的 Bot 連線測試訊息，收到代表推播設定正常。",
  });

  audit(
    actorId,
    "user_channel",
    targetUserId,
    "channel_test_push",
    null,
    platform,
    result.ok ? "ok" : (result.error ?? "failed"),
  );

  return {
    ok: result.ok,
    externalMessageId: result.externalMessageId,
    error: result.error,
  };
}
