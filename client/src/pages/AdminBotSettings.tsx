import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import {
  getAdminBotSettings,
  testAdminBotSettings,
  updateAdminBotSettings,
  type AdminBotSettingsData,
  type BotPlatform,
  type BotSecretFieldStatus,
} from "../api";
import { AdminAiKeysSection } from "../components/AdminAiKeysSection";
import { AlertToast } from "../components/AlertToast";
import { BotPlatformIcon } from "../components/BotPlatformIcon";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { RefreshButton } from "../components/RefreshButton";

function sourceLabel(source: BotSecretFieldStatus["source"]): string {
  if (source === "db") return "資料庫";
  if (source === "env") return "環境變數";
  return "未設定";
}

function formatTime(iso: string | null): string {
  return iso ? iso.slice(0, 16).replace("T", " ") : "—";
}

export default function AdminBotSettings() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [settings, setSettings] = useState<AdminBotSettingsData | null>(null);
  const activeTab = searchParams.get("tab") === "ai" ? "ai" : "bot";
  const setTab = (tab: "bot" | "ai") => {
    const next = new URLSearchParams(searchParams);
    if (tab === "bot") next.delete("tab");
    else next.set("tab", "ai");
    setSearchParams(next, { replace: true });
  };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: "success" | "error"; title: string; message: string } | null>(null);

  const [tgToken, setTgToken] = useState("");
  const [showTgToken, setShowTgToken] = useState(false);
  const [lineToken, setLineToken] = useState("");
  const [showLineToken, setShowLineToken] = useState(false);
  const [lineSecret, setLineSecret] = useState("");
  const [showLineSecret, setShowLineSecret] = useState(false);

  const [savingPlatform, setSavingPlatform] = useState<BotPlatform | null>(null);
  const [testingPlatform, setTestingPlatform] = useState<BotPlatform | null>(null);
  const [clearTarget, setClearTarget] = useState<BotPlatform | null>(null);
  const [webhookCopied, setWebhookCopied] = useState(false);

  const load = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    setError(null);
    try {
      setSettings(await getAdminBotSettings());
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "載入 Bot 金鑰設定失敗");
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveTelegram = async (e: FormEvent) => {
    e.preventDefault();
    if (!tgToken.trim() || savingPlatform) return;
    setSavingPlatform("telegram");
    setError(null);
    try {
      const updated = await updateAdminBotSettings({ telegram_bot_token: tgToken.trim() });
      setSettings(updated);
      setTgToken("");
      setToast({ tone: "success", title: "已儲存設定", message: "Telegram Bot Token 已更新並即時套用。" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "儲存 Telegram 金鑰失敗");
    } finally {
      setSavingPlatform(null);
    }
  };

  const handleSaveLine = async (e: FormEvent) => {
    e.preventDefault();
    if ((!lineToken.trim() && !lineSecret.trim()) || savingPlatform) return;
    setSavingPlatform("line");
    setError(null);
    try {
      const updated = await updateAdminBotSettings({
        ...(lineToken.trim() ? { line_channel_access_token: lineToken.trim() } : {}),
        ...(lineSecret.trim() ? { line_channel_secret: lineSecret.trim() } : {}),
      });
      setSettings(updated);
      setLineToken("");
      setLineSecret("");
      setToast({ tone: "success", title: "已儲存設定", message: "LINE Bot 金鑰已更新並即時套用。" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "儲存 LINE 金鑰失敗");
    } finally {
      setSavingPlatform(null);
    }
  };

  const handleTest = async (platform: BotPlatform) => {
    if (testingPlatform) return;
    setTestingPlatform(platform);
    setError(null);
    const label = platform === "telegram" ? "Telegram" : "LINE";
    try {
      const res = await testAdminBotSettings(platform);
      if (res.ok) {
        if (platform === "telegram" || platform === "line") {
          setSettings(await getAdminBotSettings());
        }
        const identity = res.bot_username
          ? `@${res.bot_username}`
          : res.basic_id || res.bot_name || "";
        setToast({
          tone: "success",
          title: `${label} 連線成功`,
          message: identity ? `Bot 身分：${identity}` : "API 驗證通過。",
        });
      } else {
        setToast({
          tone: "error",
          title: `${label} 連線失敗`,
          message: res.error ?? "無法驗證金鑰",
        });
      }
    } catch (err) {
      setToast({
        tone: "error",
        title: `${label} 連線失敗`,
        message: err instanceof Error ? err.message : "請求失敗",
      });
    } finally {
      setTestingPlatform(null);
    }
  };

  const confirmClear = async () => {
    if (!clearTarget) return;
    const target = clearTarget;
    setClearTarget(null);
    setSavingPlatform(target);
    setError(null);
    const label = target === "telegram" ? "Telegram" : "LINE";
    try {
      const updated = await updateAdminBotSettings(
        target === "telegram" ? { clear_telegram: true } : { clear_line: true },
      );
      setSettings(updated);
      setToast({ tone: "success", title: "已清除金鑰", message: `已清除資料庫中的 ${label} 金鑰設定。` });
    } catch (err) {
      setError(err instanceof Error ? err.message : `清除 ${label} 金鑰失敗`);
    } finally {
      setSavingPlatform(null);
    }
  };

  const webhookUrl = `${window.location.origin}/api/notifications/webhooks/line`;

  const copyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setWebhookCopied(true);
      window.setTimeout(() => setWebhookCopied(false), 2000);
    } catch {
      setWebhookCopied(false);
    }
  };

  const renderMeta = (field: BotSecretFieldStatus | undefined) => {
    if (!field || !field.configured) {
      return <span className="text-[11px] text-ink-muted">尚未設定金鑰</span>;
    }
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-muted font-mono-num">
        <span>{field.masked_value}</span>
        <span>· 來源：{sourceLabel(field.source)}</span>
        {field.updated_at && <span>· {formatTime(field.updated_at)}</span>}
        {field.updated_by_name && <span>（{field.updated_by_name}）</span>}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.022em] text-ink">金鑰設定</h1>
          <p className="text-sm text-ink-muted">
            集中管理通知 Bot 與主流 AI 模型 API 金鑰。金鑰僅以遮罩顯示，儲存後立即生效並記錄稽核軌跡。
          </p>
        </div>
        <RefreshButton onRefresh={load} />
      </div>

      <div className="inline-flex flex-wrap items-center gap-1 bg-surface-muted p-1 rounded-2xl">
        <button
          type="button"
          onClick={() => setTab("bot")}
          className={`px-4 py-2 text-sm rounded-xl transition-[background-color,color,transform] apple-ease ${
            activeTab === "bot"
              ? "bg-surface text-ink font-semibold apple-shadow-card"
              : "text-ink-muted font-medium hover:text-ink"
          }`}
        >
          Bot 通知金鑰
          {settings ? (
            <span className="font-mono-num">
              （{[settings.telegram.configured, settings.line.configured].filter(Boolean).length}/2）
            </span>
          ) : ""}
        </button>
        <button
          type="button"
          onClick={() => setTab("ai")}
          className={`px-4 py-2 text-sm rounded-xl transition-[background-color,color,transform] apple-ease ${
            activeTab === "ai"
              ? "bg-surface text-ink font-semibold apple-shadow-card"
              : "text-ink-muted font-medium hover:text-ink"
          }`}
        >
          AI 模型金鑰
          {settings ? (
            <span className="font-mono-num">
              （{[settings.ai.openai.configured, settings.ai.gemini.configured, settings.ai.anthropic.configured, settings.ai.ollama.configured, settings.ai.openrouter.configured, settings.ai.custom.configured].filter(Boolean).length}/6）
            </span>
          ) : ""}
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-danger-border bg-danger-bg text-danger text-sm px-4 py-3">
          {error}
        </div>
      )}

      {loading && !settings ? (
        <div className="p-10 text-center text-sm text-ink-muted">載入設定中...</div>
      ) : activeTab === "ai" && settings ? (
        <AdminAiKeysSection
          settings={settings}
          onUpdated={setSettings}
          onToast={setToast}
          onError={setError}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Telegram Card */}
          <form
            autoComplete="off"
            onSubmit={(e) => void handleSaveTelegram(e)}
            className="bg-surface border border-border/80 apple-shadow-card rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-6"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-border">
                <div className="flex items-center gap-2.5">
                  <BotPlatformIcon platform="telegram" size={24} muted={!settings?.telegram.configured} />
                  <div>
                    <h2 className="text-base font-bold tracking-[-0.015em] text-ink">Telegram Bot</h2>
                    <div className="text-xs text-ink-muted">長輪詢即時接收與推播通知</div>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                    settings?.telegram.configured
                      ? "bg-success-bg text-success"
                      : "bg-surface-muted text-ink-muted"
                  }`}
                >
                  {settings?.telegram.configured ? "已就緒" : "未設定"}
                </span>
              </div>

              {settings?.telegram.configured && (settings.telegram.bot_profile?.name || settings.telegram.bot_profile?.username) && (
                <div className="rounded-2xl border border-border bg-surface-muted/50 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink-muted">對應 Bot</span>
                  <div className="font-medium text-ink truncate">
                    {settings.telegram.bot_profile.username ? (
                      <a
                        href={`https://t.me/${settings.telegram.bot_profile.username}`}
                        target="_blank"
                        rel="noreferrer"
                        className="font-mono-num text-primary hover:underline"
                      >
                        @{settings.telegram.bot_profile.username}
                      </a>
                    ) : (
                      <span>{settings.telegram.bot_profile.name}</span>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-ink">Bot Token</label>
                {renderMeta(settings?.telegram.bot_token)}
                <div className="relative">
                  <input
                    type={showTgToken ? "text" : "password"}
                    value={tgToken}
                    onChange={(e) => setTgToken(e.target.value)}
                    placeholder="輸入新的 Bot Token（留空不變更）"
                    autoComplete="new-password"
                    spellCheck={false}
                    data-1p-ignore="true"
                    data-lpignore="true"
                    data-form-type="other"
                    className="w-full h-10 rounded-xl border border-border bg-surface text-ink placeholder:text-ink-muted/70 pl-3 pr-10 text-sm font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() => setShowTgToken((v) => !v)}
                    aria-label={showTgToken ? "隱藏金鑰" : "顯示金鑰"}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {showTgToken ? "visibility_off" : "visibility"}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!settings?.telegram.configured || testingPlatform === "telegram"}
                  onClick={() => void handleTest("telegram")}
                  className="px-3 py-2 rounded-2xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink transition-colors disabled:opacity-40"
                >
                  {testingPlatform === "telegram" ? "測試中..." : "測試連線"}
                </button>
                {settings?.telegram.bot_token.source === "db" && (
                  <button
                    type="button"
                    onClick={() => setClearTarget("telegram")}
                    className="px-3 py-2 rounded-2xl border border-danger-border text-xs font-semibold text-danger hover:bg-danger-bg transition-colors"
                  >
                    清除金鑰
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={!tgToken.trim() || savingPlatform === "telegram"}
                className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-40"
              >
                {savingPlatform === "telegram" ? "儲存中..." : "儲存設定"}
              </button>
            </div>
          </form>

          {/* LINE Card */}
          <form
            autoComplete="off"
            onSubmit={(e) => void handleSaveLine(e)}
            className="bg-surface border border-border/80 apple-shadow-card rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-6"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-border">
                <div className="flex items-center gap-2.5">
                  <BotPlatformIcon platform="line" size={24} muted={!settings?.line.configured} />
                  <div>
                    <h2 className="text-base font-bold tracking-[-0.015em] text-ink">LINE Messaging API</h2>
                    <div className="text-xs text-ink-muted">Webhook HMAC-SHA256 驗證與推播</div>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                    settings?.line.configured
                      ? "bg-success-bg text-success"
                      : "bg-surface-muted text-ink-muted"
                  }`}
                >
                  {settings?.line.configured ? "已就緒" : "未設定"}
                </span>
              </div>

              {settings?.line.configured && (settings.line.bot_profile?.name || settings.line.bot_profile?.basic_id) && (
                <div className="rounded-2xl border border-border bg-surface-muted/50 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink-muted">對應 Bot</span>
                  <div className="font-medium text-ink truncate">
                    {settings.line.bot_profile.name && <span>{settings.line.bot_profile.name} </span>}
                    {settings.line.bot_profile.basic_id && (
                      <span className="font-mono-num text-ink-muted">({settings.line.bot_profile.basic_id})</span>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-ink">Channel Access Token</label>
                {renderMeta(settings?.line.channel_access_token)}
                <div className="relative">
                  <input
                    type={showLineToken ? "text" : "password"}
                    value={lineToken}
                    onChange={(e) => setLineToken(e.target.value)}
                    placeholder="輸入新的 Channel Access Token（留空不變更）"
                    autoComplete="new-password"
                    spellCheck={false}
                    data-1p-ignore="true"
                    data-lpignore="true"
                    data-form-type="other"
                    className="w-full h-10 rounded-xl border border-border bg-surface text-ink placeholder:text-ink-muted/70 pl-3 pr-10 text-sm font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLineToken((v) => !v)}
                    aria-label={showLineToken ? "隱藏金鑰" : "顯示金鑰"}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {showLineToken ? "visibility_off" : "visibility"}
                    </span>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-ink">Channel Secret</label>
                {renderMeta(settings?.line.channel_secret)}
                <div className="relative">
                  <input
                    type={showLineSecret ? "text" : "password"}
                    value={lineSecret}
                    onChange={(e) => setLineSecret(e.target.value)}
                    placeholder="輸入新的 Channel Secret（留空不變更）"
                    autoComplete="new-password"
                    spellCheck={false}
                    data-1p-ignore="true"
                    data-lpignore="true"
                    data-form-type="other"
                    className="w-full h-10 rounded-xl border border-border bg-surface text-ink placeholder:text-ink-muted/70 pl-3 pr-10 text-sm font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLineSecret((v) => !v)}
                    aria-label={showLineSecret ? "隱藏金鑰" : "顯示金鑰"}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {showLineSecret ? "visibility_off" : "visibility"}
                    </span>
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-surface-muted/50 px-3 py-2 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-ink-muted">Webhook URL</div>
                  <div className="text-xs font-mono-num text-ink truncate">{webhookUrl}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void copyWebhook()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border border-border bg-surface text-[11px] font-medium text-ink hover:text-primary transition-colors shrink-0"
                >
                  <span className="material-symbols-outlined text-[14px]">
                    {webhookCopied ? "check" : "content_copy"}
                  </span>
                  <span>{webhookCopied ? "已複製" : "複製"}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!settings?.line.configured || testingPlatform === "line"}
                  onClick={() => void handleTest("line")}
                  className="px-3 py-2 rounded-2xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink transition-colors disabled:opacity-40"
                >
                  {testingPlatform === "line" ? "測試中..." : "測試連線"}
                </button>
                {(settings?.line.channel_access_token.source === "db" ||
                  settings?.line.channel_secret.source === "db") && (
                  <button
                    type="button"
                    onClick={() => setClearTarget("line")}
                    className="px-3 py-2 rounded-2xl border border-danger-border text-xs font-semibold text-danger hover:bg-danger-bg transition-colors"
                  >
                    清除金鑰
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={(!lineToken.trim() && !lineSecret.trim()) || savingPlatform === "line"}
                className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-40"
              >
                {savingPlatform === "line" ? "儲存中..." : "儲存設定"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(clearTarget)}
        title="確認清除資料庫金鑰？"
        description={
          clearTarget
            ? `清除後將移除資料庫中儲存的 ${clearTarget === "telegram" ? "Telegram" : "LINE"} 金鑰設定（若伺服器有設定環境變數則會回退使用）。`
            : ""
        }
        confirmLabel="確認清除"
        danger
        onCancel={() => setClearTarget(null)}
        onConfirm={() => void confirmClear()}
      />

      <AlertToast
        open={Boolean(toast)}
        title={toast?.title ?? ""}
        message={toast?.message ?? ""}
        tone={toast?.tone ?? "success"}
        position="top-right"
        onClose={() => setToast(null)}
      />
    </div>
  );
}
