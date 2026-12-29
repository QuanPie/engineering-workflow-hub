import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  fetchAdminAiModels,
  testAdminBotSettings,
  updateAdminBotSettings,
  type AdminBotSettingsData,
  type AdminBotSettingsUpdateInput,
  type BotSecretFieldStatus,
  type BotUrlFieldStatus,
} from "../api";
import { AiProviderIcon, type AiProvider } from "./AiProviderIcon";
import { StitchSelect } from "./StitchSelect";

export interface AiProviderCardConfig {
  provider: AiProvider;
  title: string;
  desc: string;
  configured: boolean;
  hasDb: boolean;
  apiKey: BotSecretFieldStatus;
  apiKeyEnvName?: string;
  apiKeyOptional?: boolean;
  apiKeyPlaceholder: string;
  baseUrl?: BotUrlFieldStatus;
  baseUrlEnvName?: string;
  baseUrlPlaceholder?: string;
  defaultBaseUrl?: string;
  savedModel: string | null;
  modelPlaceholder: string;
  autoLoadOnMount?: boolean;
  buildSavePayload: (vals: { baseUrl: string; apiKey: string; model: string; modelChanged: boolean }) => AdminBotSettingsUpdateInput;
}

interface AiProviderKeyCardProps {
  config: AiProviderCardConfig;
  onUpdated: (data: AdminBotSettingsData) => void;
  onToast: (toast: { tone: "success" | "error"; title: string; message: string }) => void;
  onError: (msg: string | null) => void;
  onRequestClear: (provider: AiProvider, title: string) => void;
}

const sourceLabel = (s: BotSecretFieldStatus["source"]) =>
  s === "db" ? "資料庫" : s === "env" ? "環境變數" : "未設定";

const formatTime = (iso: string | null) => (iso ? iso.slice(0, 16).replace("T", " ") : "—");

export function AiProviderKeyCard({
  config,
  onUpdated,
  onToast,
  onError,
  onRequestClear,
}: AiProviderKeyCardProps) {
  const hasUrlField = Boolean(config.baseUrl);
  const initialUrl = config.baseUrl?.value ?? config.defaultBaseUrl ?? "";

  const [urlDraft, setUrlDraft] = useState(initialUrl);
  const [keyDraft, setKeyDraft] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [modelDraft, setModelDraft] = useState(config.savedModel ?? "");
  const [models, setModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    setModelDraft(config.savedModel ?? "");
  }, [config.savedModel]);

  useEffect(() => {
    if (hasUrlField) {
      setUrlDraft(config.baseUrl?.value ?? config.defaultBaseUrl ?? "");
    }
  }, [hasUrlField, config.baseUrl?.value, config.defaultBaseUrl]);

  const loadModels = useCallback(
    async (notify = false) => {
      setLoadingModels(true);
      try {
        const res = await fetchAdminAiModels({
          provider: config.provider,
          base_url: hasUrlField ? (urlDraft.trim() || config.defaultBaseUrl || undefined) : undefined,
          api_key: keyDraft.trim() || undefined,
        });
        if (res.ok) {
          setModels(res.models);
          if (notify) {
            onToast({
              tone: "success",
              title: `已更新 ${config.title} 模型清單`,
              message: `偵測到 ${res.models.length} 個可用模型。`,
            });
          }
        } else if (notify) {
          onToast({ tone: "error", title: "讀取模型失敗", message: res.error ?? "無法讀取模型" });
        }
      } catch (err) {
        if (notify) {
          onToast({ tone: "error", title: "讀取模型失敗", message: err instanceof Error ? err.message : "無法連線" });
        }
      } finally {
        setLoadingModels(false);
      }
    },
    [config.provider, config.title, config.defaultBaseUrl, hasUrlField, urlDraft, keyDraft, onToast],
  );

  useEffect(() => {
    if (config.configured || config.autoLoadOnMount) {
      void loadModels(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const modelChanged = modelDraft.trim() !== (config.savedModel ?? "");
  const urlChanged = hasUrlField && Boolean(urlDraft.trim()) && urlDraft.trim() !== (config.baseUrl?.value ?? "");
  const canSave = urlChanged || Boolean(keyDraft.trim()) || modelChanged;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    onError(null);
    try {
      const payload = config.buildSavePayload({
        baseUrl: urlDraft.trim(),
        apiKey: keyDraft.trim(),
        model: modelDraft.trim(),
        modelChanged,
      });
      const updated = await updateAdminBotSettings(payload);
      onUpdated(updated);
      setKeyDraft("");
      onToast({ tone: "success", title: "已儲存設定", message: `${config.title} 設定已更新並即時套用。` });
    } catch (err) {
      onError(err instanceof Error ? err.message : `儲存 ${config.title} 設定失敗`);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (testing) return;
    setTesting(true);
    onError(null);
    try {
      const res = await testAdminBotSettings(config.provider);
      if (res.ok && Array.isArray(res.models)) {
        setModels(res.models);
      }
      onToast(
        res.ok
          ? { tone: "success", title: `${config.title} 連線成功`, message: res.detail ?? "連線驗證通過。" }
          : { tone: "error", title: `${config.title} 連線失敗`, message: res.error ?? "無法驗證設定" },
      );
    } catch (err) {
      onToast({ tone: "error", title: `${config.title} 連線失敗`, message: err instanceof Error ? err.message : "請求失敗" });
    } finally {
      setTesting(false);
    }
  };

  const modelOptions = [
    { value: "", label: "不指定預設模型" },
    ...[...new Set([...(modelDraft ? [modelDraft] : []), ...models])].map((m) => ({ value: m, label: m })),
  ];

  const keyInputPlaceholder = config.apiKey.configured
    ? (config.apiKey.masked_value ?? "****")
    : config.apiKeyPlaceholder;

  return (
    <form
      autoComplete="off"
      onSubmit={(e) => void handleSave(e)}
      className="bg-surface border border-border/80 apple-shadow-card rounded-3xl p-5 flex flex-col justify-between gap-5"
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-border">
          <div className="flex items-center gap-2.5 min-w-0">
            <AiProviderIcon provider={config.provider} size={24} muted={!config.configured} />
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-[-0.015em] text-ink truncate">{config.title}</h2>
              <div className="text-[11px] text-ink-muted truncate">{config.desc}</div>
            </div>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-xs font-semibold shrink-0 ${
              config.configured ? "bg-success-bg text-success" : "bg-surface-muted text-ink-muted"
            }`}
          >
            {config.configured ? "已就緒" : "未設定"}
          </span>
        </div>

        {hasUrlField && config.baseUrl && (
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-ink">
              Base URL{" "}
              {config.baseUrlEnvName && (
                <span className="font-normal font-mono-num text-ink-muted">({config.baseUrlEnvName})</span>
              )}
            </label>
            {config.baseUrl.configured && (
              <div className="text-[11px] text-ink-muted font-mono-num truncate">
                {config.baseUrl.value} · 來源：{sourceLabel(config.baseUrl.source)}
              </div>
            )}
            <input
              type="text"
              inputMode="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder={config.baseUrlPlaceholder}
              autoComplete="off"
              spellCheck={false}
              data-1p-ignore="true"
              data-lpignore="true"
              data-form-type="other"
              className="w-full h-10 rounded-xl border border-border bg-surface text-ink placeholder:text-ink-muted/70 px-3 text-sm font-mono-num"
            />
          </div>
        )}

        <div className="grid grid-cols-1 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-ink">
              API Key{" "}
              <span className="font-normal font-mono-num text-ink-muted">
                {config.apiKeyOptional ? "(選填)" : config.apiKeyEnvName ? `(${config.apiKeyEnvName})` : ""}
              </span>
            </label>
            {config.apiKey.configured && (
              <div className="text-[11px] text-ink-muted font-mono-num truncate">
                {config.apiKey.masked_value} · {sourceLabel(config.apiKey.source)}
                {config.apiKey.updated_at ? ` · ${formatTime(config.apiKey.updated_at)}` : ""}
              </div>
            )}
            <div className="relative">
              <input
                type={showKey ? "text" : "password"}
                value={keyDraft}
                onChange={(e) => setKeyDraft(e.target.value)}
                placeholder={keyInputPlaceholder}
                autoComplete="new-password"
                spellCheck={false}
                data-1p-ignore="true"
                data-lpignore="true"
                data-form-type="other"
                className="w-full h-10 rounded-xl border border-border bg-surface text-ink placeholder:text-ink-muted/70 pl-3 pr-9 text-sm font-mono-num"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? "隱藏金鑰" : "顯示金鑰"}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
              >
                <span className="material-symbols-outlined text-[18px]">
                  {showKey ? "visibility_off" : "visibility"}
                </span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-ink">預設模型</label>
              <button
                type="button"
                disabled={loadingModels || (!config.configured && !keyDraft.trim() && !config.autoLoadOnMount && !urlDraft.trim())}
                onClick={() => void loadModels(true)}
                className="text-[11px] font-medium text-primary hover:underline disabled:opacity-50"
              >
                {loadingModels ? "讀取中..." : "讀取模型"}
              </button>
            </div>
            {models.length > 0 ? (
              <StitchSelect
                ariaLabel={`${config.title} 預設模型`}
                value={modelDraft}
                onChange={setModelDraft}
                options={modelOptions}
                buttonClassName="h-10 px-3 text-sm font-mono-num"
              />
            ) : (
              <input
                type="text"
                value={modelDraft}
                onChange={(e) => setModelDraft(e.target.value)}
                placeholder={config.modelPlaceholder}
                autoComplete="off"
                spellCheck={false}
                data-1p-ignore="true"
                className="w-full h-10 rounded-xl border border-border bg-surface text-ink placeholder:text-ink-muted/70 px-3 text-sm font-mono-num"
              />
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!config.configured || testing}
            onClick={() => void handleTest()}
            className="px-3 py-2 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink transition-colors disabled:opacity-40"
          >
            {testing ? "測試中..." : "測試連線"}
          </button>
          {config.hasDb && (
            <button
              type="button"
              onClick={() => onRequestClear(config.provider, config.title)}
              className="px-3 py-2 rounded-xl border border-danger-border text-xs font-semibold text-danger hover:bg-danger-bg transition-colors"
            >
              清除設定
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={!canSave || saving}
          className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-40"
        >
          {saving ? "儲存中..." : "儲存設定"}
        </button>
      </div>
    </form>
  );
}
