import { useState } from "react";
import {
  updateAdminBotSettings,
  type AdminBotSettingsData,
  type AdminBotSettingsUpdateInput,
} from "../api";
import type { AiProvider } from "./AiProviderIcon";
import { AiProviderKeyCard, type AiProviderCardConfig } from "./AiProviderKeyCard";
import { ConfirmDialog } from "./ConfirmDialog";

interface AdminAiKeysSectionProps {
  settings: AdminBotSettingsData;
  onUpdated: (data: AdminBotSettingsData) => void;
  onToast: (toast: { tone: "success" | "error"; title: string; message: string }) => void;
  onError: (msg: string | null) => void;
}

const DEFAULT_OLLAMA_URL = "http://localhost:11434";

const CLEAR_PAYLOADS: Record<AiProvider, AdminBotSettingsUpdateInput> = {
  openai: { clear_openai: true },
  gemini: { clear_gemini: true },
  anthropic: { clear_anthropic: true },
  openrouter: { clear_openrouter: true },
  ollama: { clear_ollama: true },
  custom: { clear_custom: true },
};

export function AdminAiKeysSection({
  settings,
  onUpdated,
  onToast,
  onError,
}: AdminAiKeysSectionProps) {
  const [clearTarget, setClearTarget] = useState<{ provider: AiProvider; title: string } | null>(null);

  const cards: AiProviderCardConfig[] = [
    {
      provider: "openai",
      title: "OpenAI",
      desc: "GPT / Whisper / Vision API 金鑰",
      configured: settings.ai.openai.configured,
      hasDb: settings.ai.openai.source === "db" || Boolean(settings.ai.openai.model),
      apiKey: settings.ai.openai,
      apiKeyEnvName: "OPENAI_API_KEY",
      apiKeyPlaceholder: "sk-...",
      savedModel: settings.ai.openai.model,
      modelPlaceholder: "gpt-4o-mini",
      buildSavePayload: ({ apiKey, model, modelChanged }) => ({
        ...(apiKey ? { openai_api_key: apiKey } : {}),
        ...(modelChanged ? { openai_model: model } : {}),
      }),
    },
    {
      provider: "gemini",
      title: "Google Gemini",
      desc: "Gemini 多模態推理 API 金鑰",
      configured: settings.ai.gemini.configured,
      hasDb: settings.ai.gemini.source === "db" || Boolean(settings.ai.gemini.model),
      apiKey: settings.ai.gemini,
      apiKeyEnvName: "GEMINI_API_KEY",
      apiKeyPlaceholder: "AIza...",
      savedModel: settings.ai.gemini.model,
      modelPlaceholder: "gemini-2.5-flash",
      buildSavePayload: ({ apiKey, model, modelChanged }) => ({
        ...(apiKey ? { gemini_api_key: apiKey } : {}),
        ...(modelChanged ? { gemini_model: model } : {}),
      }),
    },
    {
      provider: "anthropic",
      title: "Anthropic Claude",
      desc: "Claude 長文本與工具呼叫 API 金鑰",
      configured: settings.ai.anthropic.configured,
      hasDb: settings.ai.anthropic.source === "db" || Boolean(settings.ai.anthropic.model),
      apiKey: settings.ai.anthropic,
      apiKeyEnvName: "ANTHROPIC_API_KEY",
      apiKeyPlaceholder: "sk-ant-...",
      savedModel: settings.ai.anthropic.model,
      modelPlaceholder: "claude-sonnet-4-5",
      buildSavePayload: ({ apiKey, model, modelChanged }) => ({
        ...(apiKey ? { anthropic_api_key: apiKey } : {}),
        ...(modelChanged ? { anthropic_model: model } : {}),
      }),
    },
    {
      provider: "openrouter",
      title: "OpenRouter",
      desc: "單一金鑰聚合多廠牌模型（OpenCode 常用）",
      configured: settings.ai.openrouter.configured,
      hasDb: settings.ai.openrouter.source === "db" || Boolean(settings.ai.openrouter.model),
      apiKey: settings.ai.openrouter,
      apiKeyEnvName: "OPENROUTER_API_KEY",
      apiKeyPlaceholder: "sk-or-v1-...",
      savedModel: settings.ai.openrouter.model,
      modelPlaceholder: "anthropic/claude-sonnet-4",
      buildSavePayload: ({ apiKey, model, modelChanged }) => ({
        ...(apiKey ? { openrouter_api_key: apiKey } : {}),
        ...(modelChanged ? { openrouter_model: model } : {}),
      }),
    },
    {
      provider: "ollama",
      title: "Ollama",
      desc: "地端或自架 LLM 推理服務",
      configured: settings.ai.ollama.configured,
      hasDb:
        settings.ai.ollama.base_url.source === "db" ||
        settings.ai.ollama.api_key.source === "db" ||
        Boolean(settings.ai.ollama.model),
      baseUrl: settings.ai.ollama.base_url,
      baseUrlEnvName: "OLLAMA_BASE_URL",
      baseUrlPlaceholder: DEFAULT_OLLAMA_URL,
      defaultBaseUrl: DEFAULT_OLLAMA_URL,
      apiKey: settings.ai.ollama.api_key,
      apiKeyOptional: true,
      apiKeyPlaceholder: "反向代理驗證用（選填）",
      savedModel: settings.ai.ollama.model,
      modelPlaceholder: "llama3.2 / qwen2.5",
      autoLoadOnMount: true,
      buildSavePayload: ({ baseUrl, apiKey, model, modelChanged }) => ({
        ...(baseUrl ? { ollama_base_url: baseUrl } : {}),
        ...(apiKey ? { ollama_api_key: apiKey } : {}),
        ...(modelChanged ? { ollama_model: model } : {}),
      }),
    },
    {
      provider: "custom",
      title: "通用 OpenAI 相容端點",
      desc: "支援 OpenCode / DeepSeek / Groq / LiteLLM / vLLM",
      configured: settings.ai.custom.configured,
      hasDb:
        settings.ai.custom.base_url.source === "db" ||
        settings.ai.custom.api_key.source === "db" ||
        Boolean(settings.ai.custom.model),
      baseUrl: settings.ai.custom.base_url,
      baseUrlEnvName: "CUSTOM_AI_BASE_URL",
      baseUrlPlaceholder: "https://api.example.com/v1",
      apiKey: settings.ai.custom.api_key,
      apiKeyOptional: true,
      apiKeyPlaceholder: "sk-...",
      savedModel: settings.ai.custom.model,
      modelPlaceholder: "gpt-4o-mini",
      buildSavePayload: ({ baseUrl, apiKey, model, modelChanged }) => ({
        ...(baseUrl ? { custom_ai_base_url: baseUrl } : {}),
        ...(apiKey ? { custom_ai_api_key: apiKey } : {}),
        ...(modelChanged ? { custom_ai_model: model } : {}),
      }),
    },
  ];

  const confirmClear = async () => {
    if (!clearTarget) return;
    const { provider, title } = clearTarget;
    setClearTarget(null);
    onError(null);
    try {
      onUpdated(await updateAdminBotSettings(CLEAR_PAYLOADS[provider]));
      onToast({ tone: "success", title: "已清除設定", message: `已清除資料庫中的 ${title} 設定。` });
    } catch (err) {
      onError(err instanceof Error ? err.message : `清除 ${title} 設定失敗`);
    }
  };

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {cards.map((config) => (
          <AiProviderKeyCard
            key={config.provider}
            config={config}
            onUpdated={onUpdated}
            onToast={onToast}
            onError={onError}
            onRequestClear={(provider, title) => setClearTarget({ provider, title })}
          />
        ))}
      </div>

      <ConfirmDialog
        open={Boolean(clearTarget)}
        title="確認清除資料庫設定？"
        description={
          clearTarget
            ? `清除後將移除資料庫中儲存的 ${clearTarget.title} 設定（若伺服器有設定環境變數則會回退使用）。`
            : ""
        }
        confirmLabel="確認清除"
        danger
        onCancel={() => setClearTarget(null)}
        onConfirm={() => void confirmClear()}
      />
    </>
  );
}
