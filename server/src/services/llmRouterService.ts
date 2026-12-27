import { randomUUID } from "node:crypto";
import { db } from "../db.js";
import { ts } from "../lib/activity.js";
import { AppError } from "../lib/appError.js";
import { isRetryableUpstreamStatus, sanitizeErrorMessage } from "../lib/aiSafety.js";
import type { AiModelProvider } from "./botSettingsService.js";

export type AiCallFeature = "photo_prefill" | "case_field_assist" | "mcp_tool" | "sandbox";
export type RoutableAiFeature = "photo_prefill" | "case_field_assist";
export const ROUTABLE_AI_FEATURES: readonly RoutableAiFeature[] = ["photo_prefill", "case_field_assist"];
export type AiCallStatus = "ok" | "error" | "blocked" | "aborted";

export interface FeatureRouteOverride {
  provider?: AiModelProvider | "";
  model?: string;
}

export type AiFeatureRoutes = Partial<Record<RoutableAiFeature, FeatureRouteOverride>>;

const ALL_PROVIDERS: AiModelProvider[] = ["openai", "gemini", "anthropic", "openrouter", "ollama", "custom"];
export const LOCAL_PROVIDERS = new Set<AiModelProvider>(["ollama", "custom"]);

// Minimal 16x16 solid blue PNG used for photo_prefill Vision connectivity checks
const TEST_VISION_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAGElEQVQokWOQ8+8iCTGMavAfDSW54Zo0AOUn9wGlFueQAAAAAElFTkSuQmCC";

const DEFAULT_MODELS: Record<AiModelProvider, string> = {
  openai: "gpt-4o-mini",
  gemini: "gemini-3.5-flash-lite",
  anthropic: "claude-3-5-haiku-latest",
  openrouter: "openai/gpt-4o-mini",
  ollama: "llama3.2",
  custom: "default",
};

export interface AiCallLogInput {
  actorId: string;
  feature: AiCallFeature;
  provider?: string | null;
  model?: string | null;
  toolName?: string | null;
  argsHash?: string | null;
  resultBytes?: number | null;
  truncated?: boolean;
  status: AiCallStatus;
  latencyMs: number;
  promptTokens?: number | null;
  completionTokens?: number | null;
  errorMessage?: string | null;
  tokenId?: string | null;
}

export function logAiCall(entry: AiCallLogInput): void {
  try {
    db.prepare(
      `INSERT INTO ai_call_logs (
        id, tenant_id, actor_id, feature, provider, model, tool_name, args_hash,
        result_bytes, truncated, status, latency_ms, prompt_tokens, completion_tokens,
        error_message, token_id, created_at
      ) VALUES (?, 't_demo', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      `acl_${randomUUID().replace(/-/g, "").slice(0, 16)}`,
      entry.actorId,
      entry.feature,
      entry.provider ?? null,
      entry.model ?? null,
      entry.toolName ?? null,
      entry.argsHash ?? null,
      entry.resultBytes ?? null,
      entry.truncated ? 1 : 0,
      entry.status,
      Math.max(0, Math.round(entry.latencyMs)),
      entry.promptTokens ?? null,
      entry.completionTokens ?? null,
      entry.errorMessage ? sanitizeErrorMessage(entry.errorMessage) : null,
      entry.tokenId ?? null,
      ts(),
    );
  } catch (err) {
    console.error("[ai_call_logs write failed]", sanitizeErrorMessage(err));
  }
}

function readSetting(key: string): string {
  const row = db.prepare("SELECT value FROM system_settings WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value?.trim() ?? "";
}

export function isLocalOnlyEnabled(): boolean {
  return readSetting("ai_local_only") === "true";
}

export function isProviderConfigured(p: AiModelProvider): boolean {
  switch (p) {
    case "openai": return Boolean(process.env.OPENAI_API_KEY?.trim());
    case "gemini": return Boolean(process.env.GEMINI_API_KEY?.trim());
    case "anthropic": return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
    case "openrouter": return Boolean(process.env.OPENROUTER_API_KEY?.trim());
    case "ollama": return Boolean(process.env.OLLAMA_BASE_URL?.trim());
    case "custom": return Boolean(process.env.CUSTOM_AI_BASE_URL?.trim());
  }
}

export function readFeatureRoutes(): AiFeatureRoutes {
  const raw = readSetting("ai_feature_routes_json");
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: AiFeatureRoutes = {};
    for (const f of ROUTABLE_AI_FEATURES) {
      const entry = (parsed as Record<string, unknown>)[f];
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const e = entry as { provider?: unknown; model?: unknown };
      const p = typeof e.provider === "string" ? e.provider.trim() : "";
      const m = typeof e.model === "string" ? e.model.trim() : "";
      const validProvider = p && ALL_PROVIDERS.includes(p as AiModelProvider) ? (p as AiModelProvider) : "";
      if (validProvider || m) {
        out[f] = {
          ...(validProvider ? { provider: validProvider } : {}),
          ...(m ? { model: m } : {}),
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export interface ResolvedAiRoute {
  provider: AiModelProvider;
  model: string;
  source: "override" | "feature_route" | "global" | "default";
}

export function resolveRoute(
  feature: AiCallFeature,
  explicitOverride?: { provider?: AiModelProvider; model?: string },
): ResolvedAiRoute {
  if (explicitOverride?.provider) {
    return {
      provider: explicitOverride.provider,
      model: resolveModel(explicitOverride.provider, explicitOverride.model),
      source: "override",
    };
  }

  if (feature === "photo_prefill" || feature === "case_field_assist") {
    const routes = readFeatureRoutes();
    const entry = routes[feature];
    if (entry?.provider) {
      return {
        provider: entry.provider,
        model: resolveModel(entry.provider, entry.model || explicitOverride?.model),
        source: "feature_route",
      };
    }
    if (entry?.model) {
      const globalProvider = resolveActiveProvider();
      return {
        provider: globalProvider,
        model: entry.model,
        source: "feature_route",
      };
    }
  }

  const configuredGlobal = readSetting("ai_active_provider") as AiModelProvider | "";
  if (configuredGlobal && ALL_PROVIDERS.includes(configuredGlobal)) {
    return {
      provider: configuredGlobal,
      model: resolveModel(configuredGlobal, explicitOverride?.model),
      source: "global",
    };
  }

  const fallbackProvider = resolveActiveProvider();
  return {
    provider: fallbackProvider,
    model: resolveModel(fallbackProvider, explicitOverride?.model),
    source: "default",
  };
}

function resolveModel(provider: AiModelProvider, override?: string): string {
  if (override?.trim()) return override.trim();
  const savedActiveProvider = readSetting("ai_active_provider");
  const savedActiveModel = readSetting("ai_active_model");
  if (savedActiveProvider === provider && savedActiveModel) return savedActiveModel;
  const envMap: Record<AiModelProvider, string | undefined> = {
    openai: process.env.OPENAI_MODEL,
    gemini: process.env.GEMINI_MODEL,
    anthropic: process.env.ANTHROPIC_MODEL,
    openrouter: process.env.OPENROUTER_MODEL,
    ollama: process.env.OLLAMA_MODEL,
    custom: process.env.CUSTOM_AI_MODEL,
  };
  return envMap[provider]?.trim() || DEFAULT_MODELS[provider];
}

export function resolveActiveProvider(override?: AiModelProvider): AiModelProvider {
  if (override) return override;
  const configured = readSetting("ai_active_provider") as AiModelProvider | "";
  if (configured && ALL_PROVIDERS.includes(configured)) return configured;
  const localOnly = isLocalOnlyEnabled();
  const order = localOnly ? ALL_PROVIDERS.filter((p) => LOCAL_PROVIDERS.has(p)) : ALL_PROVIDERS;
  const found = order.find((p) => isProviderConfigured(p));
  if (found) return found;
  if (localOnly && ALL_PROVIDERS.some((p) => !LOCAL_PROVIDERS.has(p) && isProviderConfigured(p))) {
    return ALL_PROVIDERS.find((p) => !LOCAL_PROVIDERS.has(p) && isProviderConfigured(p))!;
  }
  throw new AppError(422, "ai_not_configured", "尚未設定可用的 AI 模型金鑰或端點");
}

export interface SingleShotInput {
  actorId: string;
  feature: Exclude<AiCallFeature, "mcp_tool">;
  systemPrompt: string;
  userPrompt: string;
  image?: { mimeType: string; base64: string };
  jsonMode?: boolean;
  providerOverride?: AiModelProvider;
  modelOverride?: string;
  truncated?: boolean;
  signal?: AbortSignal;
}

export interface SingleShotResult {
  text: string;
  provider: AiModelProvider;
  model: string;
  promptTokens: number | null;
  completionTokens: number | null;
  latencyMs: number;
}

interface ProviderRawResult {
  text: string;
  promptTokens: number | null;
  completionTokens: number | null;
}

function buildCombinedSignal(timeoutMs: number, callerSignal?: AbortSignal): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return callerSignal ? AbortSignal.any([callerSignal, timeoutSignal]) : timeoutSignal;
}

class UpstreamHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function callProviderOnce(
  provider: AiModelProvider,
  model: string,
  input: SingleShotInput,
  signal: AbortSignal,
): Promise<ProviderRawResult> {
  if (provider === "openai" || provider === "openrouter" || provider === "custom") {
    const baseUrl =
      provider === "openai"
        ? "https://api.openai.com/v1"
        : provider === "openrouter"
          ? "https://openrouter.ai/api/v1"
          : (process.env.CUSTOM_AI_BASE_URL ?? "").trim().replace(/\/+$/, "");
    const apiKey =
      provider === "openai"
        ? (process.env.OPENAI_API_KEY ?? "").trim()
        : provider === "openrouter"
          ? (process.env.OPENROUTER_API_KEY ?? "").trim()
          : (process.env.CUSTOM_AI_API_KEY ?? "").trim();
    if (!baseUrl) throw new AppError(422, "ai_not_configured", "尚未設定 AI Base URL");
    if (provider !== "custom" && !apiKey) throw new AppError(422, "ai_not_configured", `尚未設定 ${provider} API Key`);

    const userContent = input.image
      ? [
          { type: "text", text: input.userPrompt },
          { type: "image_url", image_url: { url: `data:${input.image.mimeType};base64,${input.image.base64}` } },
        ]
      : input.userPrompt;
    const body: Record<string, unknown> = {
      model,
      messages: [
        { role: "system", content: input.systemPrompt },
        { role: "user", content: userContent },
      ],
      temperature: 0.2,
    };
    if (input.jsonMode) body.response_format = { type: "json_object" };

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      signal,
    });
    const data = (await res.json().catch(() => ({}))) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
      error?: { message?: string };
    };
    if (!res.ok) throw new UpstreamHttpError(res.status, data.error?.message ?? `HTTP ${res.status}`);
    return {
      text: data.choices?.[0]?.message?.content ?? "",
      promptTokens: data.usage?.prompt_tokens ?? null,
      completionTokens: data.usage?.completion_tokens ?? null,
    };
  }

  if (provider === "gemini") {
    const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();
    if (!apiKey) throw new AppError(422, "ai_not_configured", "尚未設定 Gemini API Key");
    const parts: Array<Record<string, unknown>> = [{ text: input.userPrompt }];
    if (input.image) parts.push({ inline_data: { mime_type: input.image.mimeType, data: input.image.base64 } });
    const body: Record<string, unknown> = {
      system_instruction: { parts: [{ text: input.systemPrompt }] },
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0.2,
        ...(input.jsonMode ? { responseMimeType: "application/json" } : {}),
      },
    };
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal },
    );
    const data = (await res.json().catch(() => ({}))) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
      error?: { message?: string };
    };
    if (!res.ok) throw new UpstreamHttpError(res.status, data.error?.message ?? `HTTP ${res.status}`);
    const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
    return {
      text,
      promptTokens: data.usageMetadata?.promptTokenCount ?? null,
      completionTokens: data.usageMetadata?.candidatesTokenCount ?? null,
    };
  }

  if (provider === "anthropic") {
    const apiKey = (process.env.ANTHROPIC_API_KEY ?? "").trim();
    if (!apiKey) throw new AppError(422, "ai_not_configured", "尚未設定 Anthropic API Key");
    const userContent = input.image
      ? [
          { type: "image", source: { type: "base64", media_type: input.image.mimeType, data: input.image.base64 } },
          { type: "text", text: input.userPrompt },
        ]
      : input.userPrompt;
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, max_tokens: 1024, system: input.systemPrompt, messages: [{ role: "user", content: userContent }] }),
      signal,
    });
    const data = (await res.json().catch(() => ({}))) as {
      content?: Array<{ type?: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
      error?: { message?: string };
    };
    if (!res.ok) throw new UpstreamHttpError(res.status, data.error?.message ?? `HTTP ${res.status}`);
    const text = (data.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
    return { text, promptTokens: data.usage?.input_tokens ?? null, completionTokens: data.usage?.output_tokens ?? null };
  }

  const baseUrl = (process.env.OLLAMA_BASE_URL ?? "http://localhost:11434").trim().replace(/\/+$/, "");
  const apiKey = (process.env.OLLAMA_API_KEY ?? "").trim();
  const res = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
    body: JSON.stringify({
      model,
      stream: false,
      ...(input.jsonMode ? { format: "json" } : {}),
      messages: [
        { role: "system", content: input.systemPrompt },
        { role: "user", content: input.userPrompt, ...(input.image ? { images: [input.image.base64] } : {}) },
      ],
    }),
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as {
    message?: { content?: string };
    prompt_eval_count?: number;
    eval_count?: number;
    error?: string;
  };
  if (!res.ok) throw new UpstreamHttpError(res.status, data.error ?? `HTTP ${res.status}`);
  return {
    text: data.message?.content ?? "",
    promptTokens: data.prompt_eval_count ?? null,
    completionTokens: data.eval_count ?? null,
  };
}

export async function completeSingleShot(input: SingleShotInput): Promise<SingleShotResult> {
  const startMs = Date.now();
  const route = resolveRoute(input.feature, {
    provider: input.providerOverride,
    model: input.modelOverride,
  });
  const provider = route.provider;
  const model = route.model;

  if (isLocalOnlyEnabled() && !LOCAL_PROVIDERS.has(provider)) {
    logAiCall({
      actorId: input.actorId,
      feature: input.feature,
      provider,
      model,
      truncated: Boolean(input.truncated),
      status: "blocked",
      latencyMs: Date.now() - startMs,
      errorMessage: "local_only_blocked",
    });
    throw new AppError(403, "local_only_blocked", "地端隔離模式已啟用，禁止呼叫雲端 AI 模型");
  }

  if ((route.source === "feature_route" || route.source === "override" || route.source === "global") && !isProviderConfigured(provider)) {
    const msg = `供應商 ${provider.toUpperCase()} 尚未設定 API 金鑰或端點，請先至金鑰設定補齊`;
    logAiCall({
      actorId: input.actorId,
      feature: input.feature,
      provider,
      model,
      truncated: Boolean(input.truncated),
      status: "error",
      latencyMs: Date.now() - startMs,
      errorMessage: `ai_provider_not_configured: ${provider}`,
    });
    throw new AppError(400, "ai_provider_not_configured", msg);
  }

  const timeoutMs = provider === "ollama" ? 25_000 : 15_000;
  let lastErr: unknown;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (input.signal?.aborted) {
      logAiCall({
        actorId: input.actorId,
        feature: input.feature,
        provider,
        model,
        status: "aborted",
        latencyMs: Date.now() - startMs,
        errorMessage: "client_aborted",
      });
      throw new AppError(499, "client_aborted", "請求已中止");
    }

    const signal = buildCombinedSignal(timeoutMs, input.signal);
    try {
      const result = await callProviderOnce(provider, model, input, signal);
      const latencyMs = Date.now() - startMs;
      logAiCall({
        actorId: input.actorId,
        feature: input.feature,
        provider,
        model,
        truncated: Boolean(input.truncated),
        status: "ok",
        latencyMs,
        resultBytes: Buffer.byteLength(result.text, "utf8"),
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
      });
      return { ...result, provider, model, latencyMs };
    } catch (err) {
      lastErr = err;
      if (input.signal?.aborted) {
        logAiCall({
          actorId: input.actorId,
          feature: input.feature,
          provider,
          model,
          status: "aborted",
          latencyMs: Date.now() - startMs,
          errorMessage: "client_aborted",
        });
        throw new AppError(499, "client_aborted", "請求已中止");
      }
      const isTimeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      const retryable = isTimeout || (err instanceof UpstreamHttpError && isRetryableUpstreamStatus(err.status));
      if (attempt === 0 && retryable) continue;
      break;
    }
  }

  const latencyMs = Date.now() - startMs;
  const errMsg = sanitizeErrorMessage(lastErr);
  logAiCall({
    actorId: input.actorId,
    feature: input.feature,
    provider,
    model,
    status: "error",
    latencyMs,
    errorMessage: errMsg,
  });
  if (lastErr instanceof AppError) throw lastErr;
  throw new AppError(502, "ai_upstream_error", `AI 模型呼叫失敗：${errMsg}`);
}

export async function testFeatureRoute(
  actorId: string,
  input: { feature: RoutableAiFeature; provider?: AiModelProvider | ""; model?: string },
): Promise<{ ok: true; provider: AiModelProvider; model: string; latency_ms: number }> {
  const explicitProvider = input.provider ? input.provider : undefined;
  const explicitModel = input.model?.trim() || undefined;
  const resolved = resolveRoute(input.feature, { provider: explicitProvider, model: explicitModel });

  const isVision = input.feature === "photo_prefill";
  const result = await completeSingleShot({
    actorId,
    feature: "sandbox",
    systemPrompt: "Reply with OK only.",
    userPrompt: isVision ? "Confirm you can see this image and reply OK." : "Reply OK.",
    ...(isVision ? { image: { mimeType: "image/png", base64: TEST_VISION_PNG_BASE64 } } : {}),
    providerOverride: resolved.provider,
    modelOverride: resolved.model,
  });

  return {
    ok: true,
    provider: result.provider,
    model: result.model,
    latency_ms: result.latencyMs,
  };
}
