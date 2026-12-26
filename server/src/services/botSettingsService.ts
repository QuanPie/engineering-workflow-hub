import { db, withTx } from "../db.js";
import { audit, ts } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import { getChannelAdapter, type BotPlatform } from "./channelAdapter.js";
import { processIncomingBotEvents } from "./botCommandService.js";
import { startTelegramPolling, stopTelegramPolling } from "./telegramAdapter.js";

const INITIAL_ENV = {
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN ?? "",
  LINE_CHANNEL_ACCESS_TOKEN: process.env.LINE_CHANNEL_ACCESS_TOKEN ?? "",
  LINE_CHANNEL_SECRET: process.env.LINE_CHANNEL_SECRET ?? "",
  OPENAI_API_KEY: process.env.OPENAI_API_KEY ?? "",
  OPENAI_MODEL: process.env.OPENAI_MODEL ?? "",
  GEMINI_API_KEY: process.env.GEMINI_API_KEY ?? "",
  GEMINI_MODEL: process.env.GEMINI_MODEL ?? "",
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY ?? "",
  ANTHROPIC_MODEL: process.env.ANTHROPIC_MODEL ?? "",
  OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL ?? "",
  OLLAMA_API_KEY: process.env.OLLAMA_API_KEY ?? "",
  OLLAMA_MODEL: process.env.OLLAMA_MODEL ?? "",
  OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY ?? "",
  OPENROUTER_MODEL: process.env.OPENROUTER_MODEL ?? "",
  CUSTOM_AI_BASE_URL: process.env.CUSTOM_AI_BASE_URL ?? "",
  CUSTOM_AI_API_KEY: process.env.CUSTOM_AI_API_KEY ?? "",
  CUSTOM_AI_MODEL: process.env.CUSTOM_AI_MODEL ?? "",
};

const SETTING_KEYS = {
  TELEGRAM_BOT_TOKEN: "telegram_bot_token",
  LINE_CHANNEL_ACCESS_TOKEN: "line_channel_access_token",
  LINE_CHANNEL_SECRET: "line_channel_secret",
  OPENAI_API_KEY: "openai_api_key",
  OPENAI_MODEL: "openai_model",
  GEMINI_API_KEY: "gemini_api_key",
  GEMINI_MODEL: "gemini_model",
  ANTHROPIC_API_KEY: "anthropic_api_key",
  ANTHROPIC_MODEL: "anthropic_model",
  OLLAMA_BASE_URL: "ollama_base_url",
  OLLAMA_API_KEY: "ollama_api_key",
  OLLAMA_MODEL: "ollama_model",
  OPENROUTER_API_KEY: "openrouter_api_key",
  OPENROUTER_MODEL: "openrouter_model",
  CUSTOM_AI_BASE_URL: "custom_ai_base_url",
  CUSTOM_AI_API_KEY: "custom_ai_api_key",
  CUSTOM_AI_MODEL: "custom_ai_model",
} as const;

const PROFILE_KEYS = {
  telegram: "telegram_bot_profile",
  line: "line_bot_profile",
} as const;

type EnvKey = keyof typeof INITIAL_ENV;
type SettingKey = (typeof SETTING_KEYS)[EnvKey];
type KeyProvider = BotPlatform | "openai" | "gemini" | "anthropic" | "ollama" | "openrouter" | "custom";

const ALL_SETTING_KEYS: SettingKey[] = Object.values(SETTING_KEYS);
const PLACEHOLDERS = ALL_SETTING_KEYS.map(() => "?").join(", ");

interface SettingDbRow {
  key: string;
  value: string;
  updated_at: string;
  updated_by_name: string | null;
}

export interface BotSecretFieldStatus {
  configured: boolean;
  source: "db" | "env" | "none";
  masked_value: string | null;
  updated_at: string | null;
  updated_by_name: string | null;
}

export interface BotUrlFieldStatus {
  configured: boolean;
  source: "db" | "env" | "none";
  value: string | null;
  updated_at: string | null;
  updated_by_name: string | null;
}

export interface TelegramBotProfile {
  name: string | null;
  username: string | null;
}

export interface LineBotProfile {
  name: string | null;
  basic_id: string | null;
}

export interface BotChannelsStatus {
  telegram: { configured: boolean; bot_name: string | null; bot_username: string | null };
  line: { configured: boolean; bot_name: string | null; basic_id: string | null };
}

export interface AiKeyProviderStatus extends BotSecretFieldStatus {
  model: string | null;
}

export interface AdminBotSettingsData {
  telegram: {
    configured: boolean;
    bot_token: BotSecretFieldStatus;
    bot_profile: TelegramBotProfile | null;
  };
  line: {
    configured: boolean;
    channel_access_token: BotSecretFieldStatus;
    channel_secret: BotSecretFieldStatus;
    bot_profile: LineBotProfile | null;
  };
  ai: {
    openai: AiKeyProviderStatus;
    gemini: AiKeyProviderStatus;
    anthropic: AiKeyProviderStatus;
    ollama: {
      configured: boolean;
      base_url: BotUrlFieldStatus;
      api_key: BotSecretFieldStatus;
      model: string | null;
    };
    openrouter: AiKeyProviderStatus;
    custom: {
      configured: boolean;
      base_url: BotUrlFieldStatus;
      api_key: BotSecretFieldStatus;
      model: string | null;
    };
  };
}

export interface UpdateBotSettingsInput {
  telegram_bot_token?: string;
  line_channel_access_token?: string;
  line_channel_secret?: string;
  openai_api_key?: string;
  openai_model?: string;
  gemini_api_key?: string;
  gemini_model?: string;
  anthropic_api_key?: string;
  anthropic_model?: string;
  ollama_base_url?: string;
  ollama_api_key?: string;
  ollama_model?: string;
  openrouter_api_key?: string;
  openrouter_model?: string;
  custom_ai_base_url?: string;
  custom_ai_api_key?: string;
  custom_ai_model?: string;
  clear_telegram?: boolean;
  clear_line?: boolean;
  clear_openai?: boolean;
  clear_gemini?: boolean;
  clear_anthropic?: boolean;
  clear_ollama?: boolean;
  clear_openrouter?: boolean;
  clear_custom?: boolean;
}

export interface BotConnectionTestResult {
  ok: boolean;
  bot_name?: string;
  bot_username?: string;
  basic_id?: string;
  detail?: string;
  models?: string[];
  error?: string;
}

export function maskSecret(raw: string): string {
  const v = raw.trim();
  if (!v) return "";
  if (v.length <= 8) return "****";
  return `${v.slice(0, 4)}****${v.slice(-4)}`;
}

function readBotProfile<T>(platform: BotPlatform): T | null {
  const row = db
    .prepare("SELECT value FROM system_settings WHERE key = ?")
    .get(PROFILE_KEYS[platform]) as { value: string } | undefined;
  if (!row?.value) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

export function saveBotProfile(
  platform: BotPlatform,
  profile: TelegramBotProfile | LineBotProfile,
): void {
  const now = ts();
  db.prepare(
    `INSERT INTO system_settings (key, value, updated_by, updated_at)
     VALUES (?, ?, NULL, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ).run(PROFILE_KEYS[platform], JSON.stringify(profile), now);
}

export function clearBotProfile(platform: BotPlatform): void {
  db.prepare("DELETE FROM system_settings WHERE key = ?").run(PROFILE_KEYS[platform]);
}

export function getBotChannelsStatus(): BotChannelsStatus {
  const tgConfigured = Boolean(getChannelAdapter("telegram")?.isConfigured());
  const lineConfigured = Boolean(getChannelAdapter("line")?.isConfigured());
  const tgProfile = tgConfigured ? readBotProfile<TelegramBotProfile>("telegram") : null;
  const lineProfile = lineConfigured ? readBotProfile<LineBotProfile>("line") : null;

  return {
    telegram: {
      configured: tgConfigured,
      bot_name: tgProfile?.name ?? null,
      bot_username: tgProfile?.username ?? null,
    },
    line: {
      configured: lineConfigured,
      bot_name: lineProfile?.name ?? null,
      basic_id: lineProfile?.basic_id ?? null,
    },
  };
}

export async function refreshBotProfilesIfMissing(): Promise<void> {
  if (process.env.NODE_ENV === "test") return;
  const status = getBotChannelsStatus();
  if (status.telegram.configured && !status.telegram.bot_username && !status.telegram.bot_name) {
    await testBotSettingsConnection("telegram").catch(() => {});
  }
  if (status.line.configured && !status.line.basic_id && !status.line.bot_name) {
    await testBotSettingsConnection("line").catch(() => {});
  }
}

export function syncBotEnvFromDb(): void {
  const rows = db
    .prepare(`SELECT key, value FROM system_settings WHERE key IN (${PLACEHOLDERS})`)
    .all(...ALL_SETTING_KEYS) as Array<{ key: string; value: string }>;

  const map = new Map(rows.map((r) => [r.key, r.value]));
  for (const envName of Object.keys(INITIAL_ENV) as EnvKey[]) {
    const dbVal = map.get(SETTING_KEYS[envName]);
    const nextVal = dbVal !== undefined ? dbVal : INITIAL_ENV[envName];
    if (nextVal && nextVal.trim()) process.env[envName] = nextVal.trim();
    else delete process.env[envName];
  }
}

function buildFieldStatus(envName: EnvKey, row: SettingDbRow | undefined): BotSecretFieldStatus {
  const dbVal = row?.value?.trim() ?? "";
  if (dbVal) {
    return { configured: true, source: "db", masked_value: maskSecret(dbVal), updated_at: row?.updated_at ?? null, updated_by_name: row?.updated_by_name ?? null };
  }
  const envVal = INITIAL_ENV[envName].trim();
  if (envVal) {
    return { configured: true, source: "env", masked_value: maskSecret(envVal), updated_at: null, updated_by_name: null };
  }
  return { configured: false, source: "none", masked_value: null, updated_at: null, updated_by_name: null };
}

function buildUrlStatus(envName: EnvKey, row: SettingDbRow | undefined): BotUrlFieldStatus {
  const dbVal = row?.value?.trim() ?? "";
  if (dbVal) {
    return { configured: true, source: "db", value: dbVal, updated_at: row?.updated_at ?? null, updated_by_name: row?.updated_by_name ?? null };
  }
  const envVal = INITIAL_ENV[envName].trim();
  if (envVal) {
    return { configured: true, source: "env", value: envVal, updated_at: null, updated_by_name: null };
  }
  return { configured: false, source: "none", value: null, updated_at: null, updated_by_name: null };
}

export function getAdminBotSettings(): AdminBotSettingsData {
  const rows = db
    .prepare(
      `SELECT s.key, s.value, s.updated_at, u.display_name AS updated_by_name
       FROM system_settings s
       LEFT JOIN users u ON u.id = s.updated_by
       WHERE s.key IN (${PLACEHOLDERS})`,
    )
    .all(...ALL_SETTING_KEYS) as unknown as SettingDbRow[];

  const map = new Map(rows.map((r) => [r.key, r]));
  const botToken = buildFieldStatus("TELEGRAM_BOT_TOKEN", map.get(SETTING_KEYS.TELEGRAM_BOT_TOKEN));
  const lineToken = buildFieldStatus("LINE_CHANNEL_ACCESS_TOKEN", map.get(SETTING_KEYS.LINE_CHANNEL_ACCESS_TOKEN));
  const lineSecret = buildFieldStatus("LINE_CHANNEL_SECRET", map.get(SETTING_KEYS.LINE_CHANNEL_SECRET));
  const customBaseUrl = buildUrlStatus("CUSTOM_AI_BASE_URL", map.get(SETTING_KEYS.CUSTOM_AI_BASE_URL));
  const customApiKey = buildFieldStatus("CUSTOM_AI_API_KEY", map.get(SETTING_KEYS.CUSTOM_AI_API_KEY));
  const customModel = map.get(SETTING_KEYS.CUSTOM_AI_MODEL)?.value?.trim() || INITIAL_ENV.CUSTOM_AI_MODEL.trim() || null;
  const ollamaBaseUrl = buildUrlStatus("OLLAMA_BASE_URL", map.get(SETTING_KEYS.OLLAMA_BASE_URL));
  const ollamaApiKey = buildFieldStatus("OLLAMA_API_KEY", map.get(SETTING_KEYS.OLLAMA_API_KEY));
  const ollamaModel = map.get(SETTING_KEYS.OLLAMA_MODEL)?.value?.trim() || INITIAL_ENV.OLLAMA_MODEL.trim() || null;

  const readModel = (envName: EnvKey) =>
    map.get(SETTING_KEYS[envName])?.value?.trim() || INITIAL_ENV[envName].trim() || null;

  return {
    telegram: {
      configured: botToken.configured,
      bot_token: botToken,
      bot_profile: botToken.configured ? readBotProfile<TelegramBotProfile>("telegram") : null,
    },
    line: {
      configured: lineToken.configured && lineSecret.configured,
      channel_access_token: lineToken,
      channel_secret: lineSecret,
      bot_profile: lineToken.configured && lineSecret.configured ? readBotProfile<LineBotProfile>("line") : null,
    },
    ai: {
      openai: { ...buildFieldStatus("OPENAI_API_KEY", map.get(SETTING_KEYS.OPENAI_API_KEY)), model: readModel("OPENAI_MODEL") },
      gemini: { ...buildFieldStatus("GEMINI_API_KEY", map.get(SETTING_KEYS.GEMINI_API_KEY)), model: readModel("GEMINI_MODEL") },
      anthropic: { ...buildFieldStatus("ANTHROPIC_API_KEY", map.get(SETTING_KEYS.ANTHROPIC_API_KEY)), model: readModel("ANTHROPIC_MODEL") },
      ollama: { configured: ollamaBaseUrl.configured, base_url: ollamaBaseUrl, api_key: ollamaApiKey, model: ollamaModel },
      openrouter: { ...buildFieldStatus("OPENROUTER_API_KEY", map.get(SETTING_KEYS.OPENROUTER_API_KEY)), model: readModel("OPENROUTER_MODEL") },
      custom: { configured: customBaseUrl.configured, base_url: customBaseUrl, api_key: customApiKey, model: customModel },
    },
  };
}

function validateUrl(raw: string, label: string): string {
  const cleaned = raw.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(cleaned)) {
    throw new AppError(422, "validation_failed", `${label} 須以 http:// 或 https:// 開頭`);
  }
  return cleaned;
}

export function updateAdminBotSettings(
  actorId: string,
  input: UpdateBotSettingsInput,
): AdminBotSettingsData {
  const now = ts();
  const upsert = db.prepare(
    `INSERT INTO system_settings (key, value, updated_by, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
  );
  const del = db.prepare("DELETE FROM system_settings WHERE key = ?");

  const saveOrClear = (key: SettingKey, value: string | undefined, clear: boolean | undefined, auditAction: string) => {
    if (clear) {
      del.run(key);
      audit(actorId, "system_setting", key, auditAction, null, "cleared", null);
    } else if (typeof value === "string" && value.trim()) {
      upsert.run(key, value.trim(), actorId, now);
      audit(actorId, "system_setting", key, auditAction, null, "updated", null);
    }
  };

  let tgUpdated = false;
  let lineUpdated = false;

  withTx(() => {
    if (input.clear_telegram) {
      del.run(SETTING_KEYS.TELEGRAM_BOT_TOKEN);
      clearBotProfile("telegram");
      audit(actorId, "system_setting", SETTING_KEYS.TELEGRAM_BOT_TOKEN, "bot_setting_updated", null, "cleared", null);
    } else if (typeof input.telegram_bot_token === "string" && input.telegram_bot_token.trim()) {
      upsert.run(SETTING_KEYS.TELEGRAM_BOT_TOKEN, input.telegram_bot_token.trim(), actorId, now);
      clearBotProfile("telegram");
      audit(actorId, "system_setting", SETTING_KEYS.TELEGRAM_BOT_TOKEN, "bot_setting_updated", null, "updated", null);
      tgUpdated = true;
    }

    if (input.clear_line) {
      del.run(SETTING_KEYS.LINE_CHANNEL_ACCESS_TOKEN);
      del.run(SETTING_KEYS.LINE_CHANNEL_SECRET);
      clearBotProfile("line");
      audit(actorId, "system_setting", SETTING_KEYS.LINE_CHANNEL_ACCESS_TOKEN, "bot_setting_updated", null, "cleared", null);
      audit(actorId, "system_setting", SETTING_KEYS.LINE_CHANNEL_SECRET, "bot_setting_updated", null, "cleared", null);
    } else {
      if (typeof input.line_channel_access_token === "string" && input.line_channel_access_token.trim()) {
        upsert.run(SETTING_KEYS.LINE_CHANNEL_ACCESS_TOKEN, input.line_channel_access_token.trim(), actorId, now);
        clearBotProfile("line");
        audit(actorId, "system_setting", SETTING_KEYS.LINE_CHANNEL_ACCESS_TOKEN, "bot_setting_updated", null, "updated", null);
        lineUpdated = true;
      }
      if (typeof input.line_channel_secret === "string" && input.line_channel_secret.trim()) {
        upsert.run(SETTING_KEYS.LINE_CHANNEL_SECRET, input.line_channel_secret.trim(), actorId, now);
        clearBotProfile("line");
        audit(actorId, "system_setting", SETTING_KEYS.LINE_CHANNEL_SECRET, "bot_setting_updated", null, "updated", null);
        lineUpdated = true;
      }
    }

    const saveModel = (key: SettingKey, val: string | undefined, clear: boolean | undefined) => {
      if (clear) del.run(key);
      else if (typeof val === "string") {
        const m = val.trim();
        if (m) upsert.run(key, m, actorId, now);
        else del.run(key);
      }
    };

    saveOrClear(SETTING_KEYS.OPENAI_API_KEY, input.openai_api_key, input.clear_openai, "api_key_updated");
    saveModel(SETTING_KEYS.OPENAI_MODEL, input.openai_model, input.clear_openai);
    saveOrClear(SETTING_KEYS.GEMINI_API_KEY, input.gemini_api_key, input.clear_gemini, "api_key_updated");
    saveModel(SETTING_KEYS.GEMINI_MODEL, input.gemini_model, input.clear_gemini);
    saveOrClear(SETTING_KEYS.ANTHROPIC_API_KEY, input.anthropic_api_key, input.clear_anthropic, "api_key_updated");
    saveModel(SETTING_KEYS.ANTHROPIC_MODEL, input.anthropic_model, input.clear_anthropic);
    saveOrClear(SETTING_KEYS.OPENROUTER_API_KEY, input.openrouter_api_key, input.clear_openrouter, "api_key_updated");
    saveModel(SETTING_KEYS.OPENROUTER_MODEL, input.openrouter_model, input.clear_openrouter);

    if (input.clear_ollama) {
      del.run(SETTING_KEYS.OLLAMA_BASE_URL);
      del.run(SETTING_KEYS.OLLAMA_API_KEY);
      del.run(SETTING_KEYS.OLLAMA_MODEL);
      audit(actorId, "system_setting", SETTING_KEYS.OLLAMA_BASE_URL, "api_key_updated", null, "cleared", null);
      audit(actorId, "system_setting", SETTING_KEYS.OLLAMA_API_KEY, "api_key_updated", null, "cleared", null);
    } else {
      if (typeof input.ollama_base_url === "string" && input.ollama_base_url.trim()) {
        upsert.run(SETTING_KEYS.OLLAMA_BASE_URL, validateUrl(input.ollama_base_url, "Ollama Base URL"), actorId, now);
        audit(actorId, "system_setting", SETTING_KEYS.OLLAMA_BASE_URL, "api_key_updated", null, "updated", null);
      }
      saveOrClear(SETTING_KEYS.OLLAMA_API_KEY, input.ollama_api_key, false, "api_key_updated");
      if (typeof input.ollama_model === "string") {
        const model = input.ollama_model.trim();
        if (model) upsert.run(SETTING_KEYS.OLLAMA_MODEL, model, actorId, now);
        else del.run(SETTING_KEYS.OLLAMA_MODEL);
      }
    }

    if (input.clear_custom) {
      del.run(SETTING_KEYS.CUSTOM_AI_BASE_URL);
      del.run(SETTING_KEYS.CUSTOM_AI_API_KEY);
      del.run(SETTING_KEYS.CUSTOM_AI_MODEL);
      audit(actorId, "system_setting", SETTING_KEYS.CUSTOM_AI_BASE_URL, "api_key_updated", null, "cleared", null);
      audit(actorId, "system_setting", SETTING_KEYS.CUSTOM_AI_API_KEY, "api_key_updated", null, "cleared", null);
    } else {
      if (typeof input.custom_ai_base_url === "string" && input.custom_ai_base_url.trim()) {
        upsert.run(SETTING_KEYS.CUSTOM_AI_BASE_URL, validateUrl(input.custom_ai_base_url, "自訂 AI Base URL"), actorId, now);
        audit(actorId, "system_setting", SETTING_KEYS.CUSTOM_AI_BASE_URL, "api_key_updated", null, "updated", null);
      }
      saveOrClear(SETTING_KEYS.CUSTOM_AI_API_KEY, input.custom_ai_api_key, false, "api_key_updated");
      if (typeof input.custom_ai_model === "string") {
        const model = input.custom_ai_model.trim();
        if (model) upsert.run(SETTING_KEYS.CUSTOM_AI_MODEL, model, actorId, now);
        else del.run(SETTING_KEYS.CUSTOM_AI_MODEL);
      }
    }
  });

  syncBotEnvFromDb();

  if (process.env.NODE_ENV !== "test") {
    stopTelegramPolling();
    const tg = getChannelAdapter("telegram");
    if (tg?.isConfigured()) startTelegramPolling(tg, processIncomingBotEvents);
    if (tgUpdated) void testBotSettingsConnection("telegram").catch(() => {});
    if (lineUpdated) void testBotSettingsConnection("line").catch(() => {});
  }

  return getAdminBotSettings();
}

export type AiModelProvider = "openai" | "gemini" | "anthropic" | "openrouter" | "ollama" | "custom";

export async function fetchProviderModels(
  rawProvider: unknown,
  opts: { base_url?: string; api_key?: string } = {},
): Promise<{ ok: boolean; models: string[]; error?: string }> {
  const allowed: AiModelProvider[] = ["openai", "gemini", "anthropic", "openrouter", "ollama", "custom"];
  const provider = allowed.includes(rawProvider as AiModelProvider) ? (rawProvider as AiModelProvider) : null;
  if (!provider) return { ok: false, models: [], error: "不支援的 AI 供應商" };

  const signal = AbortSignal.timeout(6000);
  try {
    if (provider === "ollama") {
      const candidate = (opts.base_url?.trim() || process.env.OLLAMA_BASE_URL || "http://localhost:11434").trim().replace(/\/+$/, "");
      if (!/^https?:\/\//i.test(candidate)) return { ok: false, models: [], error: "Ollama Base URL 須以 http:// 或 https:// 開頭" };
      const apiKey = (opts.api_key?.trim() || process.env.OLLAMA_API_KEY || "").trim();
      const res = await fetch(`${candidate}/api/tags`, { headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {}, signal });
      const data = (await res.json().catch(() => ({}))) as { models?: Array<{ name?: string; model?: string }>; error?: string };
      if (!res.ok) return { ok: false, models: [], error: data.error ?? `HTTP ${res.status}` };
      const models = Array.isArray(data.models) ? [...new Set(data.models.map((m) => (m?.name ?? m?.model ?? "").trim()).filter(Boolean))].sort() : [];
      return { ok: true, models };
    }

    if (provider === "custom") {
      const candidate = (opts.base_url?.trim() || process.env.CUSTOM_AI_BASE_URL || "").trim().replace(/\/+$/, "");
      if (!candidate) return { ok: false, models: [], error: "尚未設定自訂 AI Base URL" };
      if (!/^https?:\/\//i.test(candidate)) return { ok: false, models: [], error: "自訂 AI Base URL 須以 http:// 或 https:// 開頭" };
      const apiKey = (opts.api_key?.trim() || process.env.CUSTOM_AI_API_KEY || "").trim();
      const res = await fetch(`${candidate}/models`, { headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {}, signal });
      const data = (await res.json().catch(() => ({}))) as { data?: Array<{ id?: string }>; error?: { message?: string } };
      if (!res.ok) return { ok: false, models: [], error: data.error?.message ?? `HTTP ${res.status}` };
      const models = Array.isArray(data.data) ? [...new Set(data.data.map((m) => (m?.id ?? "").trim()).filter(Boolean))].sort() : [];
      return { ok: true, models };
    }

    if (provider === "gemini") {
      const key = (opts.api_key?.trim() || process.env.GEMINI_API_KEY || "").trim();
      if (!key) return { ok: false, models: [], error: "尚未設定 Google Gemini API Key" };
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${encodeURIComponent(key)}`, { signal });
      const data = (await res.json().catch(() => ({}))) as { models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>; error?: { message?: string } };
      if (!res.ok) return { ok: false, models: [], error: data.error?.message ?? `HTTP ${res.status}` };
      const models = Array.isArray(data.models)
        ? [...new Set(data.models
            .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes("generateContent"))
            .map((m) => (m?.name ?? "").replace(/^models\//, "").trim())
            .filter(Boolean))].sort()
        : [];
      return { ok: true, models };
    }

    if (provider === "anthropic") {
      const key = (opts.api_key?.trim() || process.env.ANTHROPIC_API_KEY || "").trim();
      if (!key) return { ok: false, models: [], error: "尚未設定 Anthropic Claude API Key" };
      const res = await fetch("https://api.anthropic.com/v1/models", { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" }, signal });
      const data = (await res.json().catch(() => ({}))) as { data?: Array<{ id?: string }>; error?: { message?: string } };
      if (!res.ok) return { ok: false, models: [], error: data.error?.message ?? `HTTP ${res.status}` };
      const models = Array.isArray(data.data) ? [...new Set(data.data.map((m) => (m?.id ?? "").trim()).filter(Boolean))].sort() : [];
      return { ok: true, models };
    }

    const isOr = provider === "openrouter";
    const key = (opts.api_key?.trim() || (isOr ? process.env.OPENROUTER_API_KEY : process.env.OPENAI_API_KEY) || "").trim();
    if (!key) return { ok: false, models: [], error: `尚未設定 ${isOr ? "OpenRouter" : "OpenAI"} API Key` };
    const url = isOr ? "https://openrouter.ai/api/v1/models" : "https://api.openai.com/v1/models";
    const res = await fetch(url, { headers: { Authorization: `Bearer ${key}` }, signal });
    const data = (await res.json().catch(() => ({}))) as { data?: Array<{ id?: string }>; error?: { message?: string } };
    if (!res.ok) return { ok: false, models: [], error: data.error?.message ?? `HTTP ${res.status}` };
    const models = Array.isArray(data.data) ? [...new Set(data.data.map((m) => (m?.id ?? "").trim()).filter(Boolean))].sort() : [];
    return { ok: true, models };
  } catch (err) {
    return { ok: false, models: [], error: err instanceof Error ? err.message : "連線失敗" };
  }
}

export async function fetchOllamaModels(
  rawBaseUrl?: string,
  rawApiKey?: string,
): Promise<{ ok: boolean; models: string[]; error?: string }> {
  return fetchProviderModels("ollama", { base_url: rawBaseUrl, api_key: rawApiKey });
}

export async function testBotSettingsConnection(rawPlatform: unknown): Promise<BotConnectionTestResult> {
  const allowed: KeyProvider[] = ["telegram", "line", "openai", "gemini", "anthropic", "ollama", "openrouter", "custom"];
  const platform = allowed.includes(rawPlatform as KeyProvider) ? (rawPlatform as KeyProvider) : null;
  if (!platform) throw new AppError(422, "validation_failed", "不支援的金鑰平台");

  try {
    if (platform === "telegram") {
      const token = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
      if (!token) return { ok: false, error: "尚未設定 Telegram Bot Token" };
      const res = await fetch(`https://api.telegram.org/bot${token}/getMe`);
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: { first_name?: string; username?: string }; description?: string };
      if (!res.ok || !data.ok) return { ok: false, error: data.description ?? `HTTP ${res.status}` };
      saveBotProfile("telegram", { name: data.result?.first_name ?? null, username: data.result?.username ?? null });
      return { ok: true, bot_name: data.result?.first_name, bot_username: data.result?.username };
    }

    if (platform === "line") {
      const token = (process.env.LINE_CHANNEL_ACCESS_TOKEN ?? "").trim();
      const secret = (process.env.LINE_CHANNEL_SECRET ?? "").trim();
      if (!token || !secret) return { ok: false, error: "請同時設定 LINE Channel Access Token 與 Channel Secret" };
      const res = await fetch("https://api.line.me/v2/bot/info", { headers: { Authorization: `Bearer ${token}` } });
      const data = (await res.json().catch(() => ({}))) as { displayName?: string; basicId?: string; message?: string };
      if (!res.ok) return { ok: false, error: data.message ?? `HTTP ${res.status}` };
      saveBotProfile("line", { name: data.displayName ?? null, basic_id: data.basicId ?? null });
      return { ok: true, bot_name: data.displayName, basic_id: data.basicId };
    }

    const res = await fetchProviderModels(platform);
    if (!res.ok) return { ok: false, error: res.error ?? "連線失敗" };
    return { ok: true, detail: `已連線（共 ${res.models.length} 個模型）。`, models: res.models };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "連線失敗" };
  }
}
