import type { ActorInfo, Role } from "../auth.js";
import { db, withTx } from "../db.js";
import { audit, taipeiToday, ts } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import { actorInfoFromUserRow } from "./accessPolicy.js";
import { resolveSiteSkills } from "./aiSkillService.js";
import { getAdminBotSettings, type AiModelProvider } from "./botSettingsService.js";
import { runDailyDigestForActor } from "./eventEngineService.js";
import { readFeatureRoutes, ROUTABLE_AI_FEATURES, type AiFeatureRoutes } from "./llmRouterService.js";

const AUTOMATION_KEYS = [
  "ai_active_provider",
  "ai_active_model",
  "ai_vision_enabled",
  "ai_local_only",
  "ai_site_rules_text",
  "ai_feature_routes_json",
  "mcp_allowed_roles_json",
  "bot_dispatch_notify_mode",
  "bot_digest_enabled",
  "bot_digest_times_json",
  "bot_digest_weekdays_json",
  "bot_emergency_instant_push",
  "bot_last_digest_slot",
] as const;

export const INTERNAL_MCP_ROLES = ["admin", "pm", "engineer"] as const;
type InternalMcpRole = (typeof INTERNAL_MCP_ROLES)[number];
const DEFAULT_MCP_ROLES: InternalMcpRole[] = ["admin", "pm"];

const VALID_PROVIDERS: AiModelProvider[] = ["openai", "gemini", "anthropic", "openrouter", "ollama", "custom"];
const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export type DispatchNotifyMode = "batched_digest" | "instant";

export interface AutomationSettingsData {
  ai_active_provider: AiModelProvider | "";
  ai_active_model: string;
  ai_vision_enabled: boolean;
  ai_local_only: boolean;
  ai_site_rules_text: string;
  ai_feature_routes: AiFeatureRoutes;
  mcp_allowed_roles: Role[];
  bot_dispatch_notify_mode: DispatchNotifyMode;
  bot_digest_enabled: boolean;
  bot_digest_times: string[];
  bot_digest_weekdays: number[];
  bot_emergency_instant_push: boolean;
  bot_last_digest_slot: string;
  next_scheduled_slot: string | null;
  configured_ai_providers: Array<{ provider: AiModelProvider; model: string | null }>;
}

export interface UpdateAutomationSettingsInput {
  ai_active_provider?: string;
  ai_active_model?: string;
  ai_vision_enabled?: boolean;
  ai_local_only?: boolean;
  ai_site_rules_text?: string;
  ai_feature_routes?: AiFeatureRoutes;
  mcp_allowed_roles?: string[];
  bot_dispatch_notify_mode?: string;
  bot_digest_enabled?: boolean;
  bot_digest_times?: string[];
  bot_digest_weekdays?: number[];
  bot_emergency_instant_push?: boolean;
}

function parseMcpAllowedRolesJson(raw: string | undefined): InternalMcpRole[] {
  try {
    const parsed = JSON.parse(raw ?? JSON.stringify(DEFAULT_MCP_ROLES)) as unknown;
    if (Array.isArray(parsed)) {
      const valid = [
        ...new Set(
          parsed.filter(
            (v): v is InternalMcpRole =>
              typeof v === "string" && (INTERNAL_MCP_ROLES as readonly string[]).includes(v),
          ),
        ),
      ];
      if (!valid.includes("admin")) valid.unshift("admin");
      return valid;
    }
  } catch { /* fallback */ }
  return [...DEFAULT_MCP_ROLES];
}

export function getMcpAllowedRoles(): InternalMcpRole[] {
  const row = db.prepare("SELECT value FROM system_settings WHERE key = 'mcp_allowed_roles_json'").get() as { value: string } | undefined;
  return parseMcpAllowedRolesJson(row?.value);
}

export function isRoleAllowedMcp(actorInfo: ActorInfo): boolean {
  if (!actorInfo || actorInfo.external === true) return false;
  if (!(INTERNAL_MCP_ROLES as readonly string[]).includes(actorInfo.role)) return false;
  if (actorInfo.role === "admin") return true;
  return getMcpAllowedRoles().includes(actorInfo.role as InternalMcpRole);
}

function readSettingsMap(): Map<string, string> {
  const placeholders = AUTOMATION_KEYS.map(() => "?").join(", ");
  const rows = db
    .prepare(`SELECT key, value FROM system_settings WHERE key IN (${placeholders})`)
    .all(...AUTOMATION_KEYS) as Array<{ key: string; value: string }>;
  return new Map(rows.map((r) => [r.key, r.value]));
}

function parseTimesJson(raw: string | undefined): string[] {
  try {
    const parsed = JSON.parse(raw ?? '["08:30","16:30"]') as unknown;
    if (Array.isArray(parsed)) {
      const valid = [...new Set(parsed.filter((v): v is string => typeof v === "string" && HHMM_RE.test(v)))].sort();
      if (valid.length > 0) return valid.slice(0, 3);
    }
  } catch { /* fallback */ }
  return ["08:30", "16:30"];
}

function parseWeekdaysJson(raw: string | undefined): number[] {
  try {
    const parsed = JSON.parse(raw ?? "[0,1,2,3,4,5,6]") as unknown;
    if (Array.isArray(parsed)) {
      const valid = [...new Set(parsed.filter((v): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 6))].sort((a, b) => a - b);
      return valid;
    }
  } catch { /* fallback */ }
  return [0, 1, 2, 3, 4, 5, 6];
}

export function getTaipeiClockParts(now = new Date()): { date: string; weekday: number; hhmm: string } {
  const date = taipeiToday(now);
  const hhmm = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Taipei",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now).replace(/^24:/, "00:");
  const dayStr = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", weekday: "short" }).format(now);
  const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { date, weekday: dayMap[dayStr] ?? 0, hhmm };
}

function computeNextSlot(enabled: boolean, times: string[], weekdays: number[], lastSlot: string, now = new Date()): string | null {
  if (!enabled || times.length === 0 || weekdays.length === 0) return null;
  const { date, weekday, hhmm } = getTaipeiClockParts(now);
  const daySet = new Set(weekdays);
  for (let offset = 0; offset <= 7; offset += 1) {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + offset);
    const candidateDate = taipeiToday(d);
    const candidateDay = (weekday + offset) % 7;
    if (!daySet.has(candidateDay)) continue;
    for (const t of times) {
      const slot = `${candidateDate} ${t}`;
      if (offset === 0 && (t < hhmm || slot === lastSlot)) continue;
      return slot;
    }
  }
  return null;
}

export function getAutomationSettings(now = new Date()): AutomationSettingsData {
  const m = readSettingsMap();
  const rawProvider = m.get("ai_active_provider")?.trim() ?? "";
  const aiActiveProvider = VALID_PROVIDERS.includes(rawProvider as AiModelProvider) ? (rawProvider as AiModelProvider) : "";
  const botDigestEnabled = (m.get("bot_digest_enabled") ?? "true") !== "false";
  const botDigestTimes = parseTimesJson(m.get("bot_digest_times_json"));
  const botDigestWeekdays = parseWeekdaysJson(m.get("bot_digest_weekdays_json"));
  const botLastDigestSlot = m.get("bot_last_digest_slot")?.trim() ?? "";
  const botMode: DispatchNotifyMode = m.get("bot_dispatch_notify_mode") === "instant" ? "instant" : "batched_digest";

  const botSettings = getAdminBotSettings();
  const configuredAi: Array<{ provider: AiModelProvider; model: string | null }> = [];
  for (const p of VALID_PROVIDERS) {
    const entry = botSettings.ai[p];
    if (entry.configured) configuredAi.push({ provider: p, model: entry.model });
  }

  return {
    ai_active_provider: aiActiveProvider,
    ai_active_model: m.get("ai_active_model")?.trim() ?? "",
    ai_vision_enabled: (m.get("ai_vision_enabled") ?? "true") !== "false",
    ai_local_only: m.get("ai_local_only") === "true",
    ai_site_rules_text: m.get("ai_site_rules_text") ?? "",
    ai_feature_routes: readFeatureRoutes(),
    mcp_allowed_roles: parseMcpAllowedRolesJson(m.get("mcp_allowed_roles_json")),
    bot_dispatch_notify_mode: botMode,
    bot_digest_enabled: botDigestEnabled,
    bot_digest_times: botDigestTimes,
    bot_digest_weekdays: botDigestWeekdays,
    bot_emergency_instant_push: (m.get("bot_emergency_instant_push") ?? "true") !== "false",
    bot_last_digest_slot: botLastDigestSlot,
    next_scheduled_slot: computeNextSlot(botDigestEnabled, botDigestTimes, botDigestWeekdays, botLastDigestSlot, now),
    configured_ai_providers: configuredAi,
  };
}

export function getSiteRulesText(): string {
  return resolveSiteSkills("all").text;
}

export function isVisionEnabled(): boolean {
  const row = db.prepare("SELECT value FROM system_settings WHERE key = 'ai_vision_enabled'").get() as { value: string } | undefined;
  return (row?.value ?? "true") !== "false";
}

export function shouldPushDispatchImmediately(isEmergency: boolean): boolean {
  const m = readSettingsMap();
  if (m.get("bot_dispatch_notify_mode") === "instant") return true;
  if (isEmergency && (m.get("bot_emergency_instant_push") ?? "true") !== "false") return true;
  return false;
}

export function updateAutomationSettings(actorId: string, input: UpdateAutomationSettingsInput): AutomationSettingsData {
  const now = ts();
  const upsert = db.prepare(
    `INSERT INTO system_settings (key, value, updated_by, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
  );

  const updates: Array<[string, string]> = [];
  if (input.ai_active_provider !== undefined) {
    const p = input.ai_active_provider.trim();
    if (p !== "" && !VALID_PROVIDERS.includes(p as AiModelProvider)) {
      throw new AppError(422, "validation_failed", "不支援的 AI 供應商");
    }
    updates.push(["ai_active_provider", p]);
  }
  if (input.ai_active_model !== undefined) {
    updates.push(["ai_active_model", input.ai_active_model.trim().slice(0, 120)]);
  }
  if (input.ai_vision_enabled !== undefined) {
    updates.push(["ai_vision_enabled", input.ai_vision_enabled ? "true" : "false"]);
  }
  if (input.ai_local_only !== undefined) {
    updates.push(["ai_local_only", input.ai_local_only ? "true" : "false"]);
  }
  if (input.ai_site_rules_text !== undefined) {
    if (input.ai_site_rules_text.length > 2000) {
      throw new AppError(422, "validation_failed", "工地規則不可超過 2000 字元");
    }
    updates.push(["ai_site_rules_text", input.ai_site_rules_text]);
  }
  if (input.ai_feature_routes !== undefined) {
    if (!input.ai_feature_routes || typeof input.ai_feature_routes !== "object" || Array.isArray(input.ai_feature_routes)) {
      throw new AppError(422, "validation_failed", "功能模型路由設定格式錯誤");
    }
    const sanitized: AiFeatureRoutes = {};
    for (const key of Object.keys(input.ai_feature_routes)) {
      if (!(ROUTABLE_AI_FEATURES as readonly string[]).includes(key)) {
        throw new AppError(422, "validation_failed", `不支援的功能路由鍵值：${key}`);
      }
      const featureKey = key as (typeof ROUTABLE_AI_FEATURES)[number];
      const entry = input.ai_feature_routes[featureKey];
      if (!entry) continue;
      if (typeof entry !== "object" || Array.isArray(entry)) {
        throw new AppError(422, "validation_failed", `功能路由設定格式錯誤：${key}`);
      }
      const provider = typeof entry.provider === "string" ? entry.provider.trim() : "";
      if (provider !== "" && !VALID_PROVIDERS.includes(provider as AiModelProvider)) {
        throw new AppError(422, "validation_failed", `不支援的 AI 供應商：${provider}`);
      }
      const model = typeof entry.model === "string" ? entry.model.trim().slice(0, 120) : "";
      if (provider || model) {
        sanitized[featureKey] = {
          ...(provider ? { provider: provider as AiModelProvider } : {}),
          ...(model ? { model } : {}),
        };
      }
    }
    updates.push(["ai_feature_routes_json", JSON.stringify(sanitized)]);
  }
  if (input.mcp_allowed_roles !== undefined) {
    if (!Array.isArray(input.mcp_allowed_roles)) {
      throw new AppError(422, "validation_failed", "MCP 允許角色格式錯誤");
    }
    const invalid = input.mcp_allowed_roles.some(
      (r) => typeof r !== "string" || !(INTERNAL_MCP_ROLES as readonly string[]).includes(r),
    );
    if (invalid) {
      throw new AppError(422, "validation_failed", "MCP 僅開放內部團隊角色（admin、pm、engineer）");
    }
    const deduped = [...new Set(["admin", ...(input.mcp_allowed_roles as InternalMcpRole[])])];
    updates.push(["mcp_allowed_roles_json", JSON.stringify(deduped)]);
  }
  if (input.bot_dispatch_notify_mode !== undefined) {
    if (input.bot_dispatch_notify_mode !== "batched_digest" && input.bot_dispatch_notify_mode !== "instant") {
      throw new AppError(422, "validation_failed", "無效的派工通知模式");
    }
    updates.push(["bot_dispatch_notify_mode", input.bot_dispatch_notify_mode]);
  }
  if (input.bot_digest_enabled !== undefined) {
    updates.push(["bot_digest_enabled", input.bot_digest_enabled ? "true" : "false"]);
  }
  if (input.bot_digest_times !== undefined) {
    if (!Array.isArray(input.bot_digest_times) || input.bot_digest_times.length < 1 || input.bot_digest_times.length > 3) {
      throw new AppError(422, "validation_failed", "推播時段需設定 1 至 3 組");
    }
    for (const t of input.bot_digest_times) {
      if (typeof t !== "string" || !HHMM_RE.test(t.trim())) {
        throw new AppError(422, "validation_failed", `無效的時間格式：${String(t)}（須為 HH:mm）`);
      }
    }
    const deduped = [...new Set(input.bot_digest_times.map((t) => t.trim()))].sort();
    updates.push(["bot_digest_times_json", JSON.stringify(deduped)]);
  }
  if (input.bot_digest_weekdays !== undefined) {
    if (!Array.isArray(input.bot_digest_weekdays)) {
      throw new AppError(422, "validation_failed", "星期設定格式錯誤");
    }
    const invalid = input.bot_digest_weekdays.some((d) => typeof d !== "number" || !Number.isInteger(d) || d < 0 || d > 6);
    if (invalid) throw new AppError(422, "validation_failed", "星期設定須為 0（日）至 6（六）");
    const deduped = [...new Set(input.bot_digest_weekdays)].sort((a, b) => a - b);
    updates.push(["bot_digest_weekdays_json", JSON.stringify(deduped)]);
  }
  if (input.bot_emergency_instant_push !== undefined) {
    updates.push(["bot_emergency_instant_push", input.bot_emergency_instant_push ? "true" : "false"]);
  }

  withTx(() => {
    for (const [k, v] of updates) upsert.run(k, v, actorId, now);
    audit(actorId, "system_setting", "automation_settings", "automation_settings_updated", null, JSON.stringify(updates.map(([k]) => k)), null);
  });

  return getAutomationSettings();
}

export async function runDigestForAllBoundUsers(): Promise<{
  processed_users: number;
  pushed_users: number;
  skipped_zero_noise: number;
}> {
  const users = db
    .prepare(
      `SELECT DISTINCT u.id, u.role, u.ui_profile, u.display_name
       FROM users u
       JOIN user_channels uc ON uc.user_id = u.id
       WHERE u.status = 'active' AND uc.channel IN ('telegram', 'line') AND uc.digest_frequency != 'off'`,
    )
    .all() as Array<{ id: string; role: string; ui_profile: string | null; display_name: string | null }>;

  let pushedUsers = 0;
  let skippedZeroNoise = 0;
  for (const u of users) {
    const res = await runDailyDigestForActor(actorInfoFromUserRow(u));
    if (res.digest_count === 0) skippedZeroNoise += 1;
    else if (res.pushed) pushedUsers += 1;
  }
  return { processed_users: users.length, pushed_users: pushedUsers, skipped_zero_noise: skippedZeroNoise };
}

export async function runScheduledDigestTick(now = new Date()): Promise<{
  triggered: boolean;
  slot?: string;
  processed_users?: number;
  pushed_users?: number;
  skipped_zero_noise?: number;
}> {
  const m = readSettingsMap();
  if ((m.get("bot_digest_enabled") ?? "true") === "false") return { triggered: false };
  const times = parseTimesJson(m.get("bot_digest_times_json"));
  const weekdays = parseWeekdaysJson(m.get("bot_digest_weekdays_json"));
  const { date, weekday, hhmm } = getTaipeiClockParts(now);
  if (!weekdays.includes(weekday) || !times.includes(hhmm)) return { triggered: false };
  const slot = `${date} ${hhmm}`;
  if (m.get("bot_last_digest_slot") === slot) return { triggered: false };

  // Persist slot before sending to prevent duplicate sends across restarts.
  db.prepare(
    `INSERT INTO system_settings (key, value, updated_by, updated_at)
     VALUES ('bot_last_digest_slot', ?, NULL, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(slot, ts());

  const stats = await runDigestForAllBoundUsers();
  return { triggered: true, slot, ...stats };
}

let schedulerTimer: NodeJS.Timeout | null = null;

export function startDigestScheduler(): void {
  if (process.env.NODE_ENV === "test" || schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    void runScheduledDigestTick().catch((err) => {
      console.error("[digest scheduler tick failed]", err instanceof Error ? err.message : err);
    });
  }, 60_000);
  schedulerTimer.unref();
}

export function stopDigestScheduler(): void {
  if (!schedulerTimer) return;
  clearInterval(schedulerTimer);
  schedulerTimer = null;
}
