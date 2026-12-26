import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import {
  getAdminBindingsOverview,
  getAutomationSettings,
  listUsers,
  runDigestNow,
  updateAutomationSettings,
  type AdminBindingsOverview,
  type AiModelProvider,
  type AutomationSettingsData,
  type DispatchNotifyMode,
  type UserRole,
} from "../api";
import { AdminGroupBindingsTab } from "../components/AdminGroupBindingsTab";
import { AlertToast } from "../components/AlertToast";
import { RefreshButton } from "../components/RefreshButton";
import { StitchSelect } from "../components/StitchSelect";
import { toUserRecord, type UserRecord } from "../constants/adminSettings";
import { useI18n } from "../i18n";

const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"];
const MCP_ROLE_OPTIONS: Array<{ role: UserRole; label: string; locked?: boolean }> = [
  { role: "admin", label: "系統管理員", locked: true },
  { role: "pm", label: "工程主管 (PM)" },
  { role: "engineer", label: "工程師" },
  { role: "third_party", label: "第三方" },
  { role: "contractor", label: "承攬商" },
];

export default function AdminAutomationSettings() {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") === "ai" ? "ai" : "bot";
  const setTab = (tab: "bot" | "ai") => {
    const next = new URLSearchParams(searchParams);
    if (tab === "bot") next.delete("tab");
    else next.set("tab", "ai");
    setSearchParams(next, { replace: true });
  };

  const [data, setData] = useState<AutomationSettingsData | null>(null);
  const [bindings, setBindings] = useState<AdminBindingsOverview | null>(null);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testingDigest, setTestingDigest] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: "success" | "error"; title: string; message: string } | null>(null);

  const [botEnabled, setBotEnabled] = useState(true);
  const [botMode, setBotMode] = useState<DispatchNotifyMode>("batched_digest");
  const [botTimes, setBotTimes] = useState<string[]>(["08:30", "16:30"]);
  const [botWeekdays, setBotWeekdays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [emergencyInstant, setEmergencyInstant] = useState(true);

  const [aiProvider, setAiProvider] = useState<AiModelProvider | "">("");
  const [aiModel, setAiModel] = useState("");
  const [aiVisionEnabled, setAiVisionEnabled] = useState(true);
  const [aiLocalOnly, setAiLocalOnly] = useState(false);
  const [aiSiteRules, setAiSiteRules] = useState("");
  const [mcpAllowedRoles, setMcpAllowedRoles] = useState<UserRole[]>(["admin", "pm"]);

  const syncForm = (d: AutomationSettingsData) => {
    setBotEnabled(d.bot_digest_enabled);
    setBotMode(d.bot_dispatch_notify_mode);
    setBotTimes(d.bot_digest_times.length > 0 ? d.bot_digest_times : ["08:30"]);
    setBotWeekdays(d.bot_digest_weekdays);
    setEmergencyInstant(d.bot_emergency_instant_push);
    setAiProvider(d.ai_active_provider);
    setAiModel(d.ai_active_model);
    setAiVisionEnabled(d.ai_vision_enabled);
    setAiLocalOnly(d.ai_local_only);
    setAiSiteRules(d.ai_site_rules_text);
    setMcpAllowedRoles(d.mcp_allowed_roles?.length ? d.mcp_allowed_roles : ["admin", "pm"]);
  };

  const load = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    setError(null);
    try {
      const [settings, ov, userList] = await Promise.all([
        getAutomationSettings(),
        getAdminBindingsOverview(),
        listUsers(),
      ]);
      setData(settings);
      syncForm(settings);
      setBindings(ov);
      setUsers(userList.map(toUserRecord));
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "載入自動化設定失敗");
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  const reloadBindings = useCallback(async () => {
    try {
      setBindings(await getAdminBindingsOverview());
    } catch (err) {
      setError(err instanceof Error ? err.message : "重新載入群組綁定失敗");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleWeekday = (day: number) => {
    setBotWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b),
    );
  };

  const updateTimeSlot = (idx: number, val: string) => {
    setBotTimes((prev) => prev.map((tItem, i) => (i === idx ? val : tItem)));
  };

  const addTimeSlot = () => {
    setBotTimes((prev) => (prev.length >= 3 ? prev : [...prev, "12:00"]));
  };

  const removeTimeSlot = (idx: number) => {
    setBotTimes((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const handleSaveBot = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const updated = await updateAutomationSettings({
        bot_digest_enabled: botEnabled,
        bot_dispatch_notify_mode: botMode,
        bot_digest_times: botTimes,
        bot_digest_weekdays: botWeekdays,
        bot_emergency_instant_push: emergencyInstant,
      });
      setData(updated);
      syncForm(updated);
      setToast({ tone: "success", title: "已儲存推播排程", message: "排程設定已立即生效。" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "儲存推播排程失敗");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAi = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const updated = await updateAutomationSettings({
        ai_active_provider: aiProvider,
        ai_active_model: aiModel,
        ai_vision_enabled: aiVisionEnabled,
        ai_local_only: aiLocalOnly,
        ai_site_rules_text: aiSiteRules,
        mcp_allowed_roles: mcpAllowedRoles,
      });
      setData(updated);
      syncForm(updated);
      setToast({ tone: "success", title: "已儲存 AI 與 MCP 設定", message: "規則與模型路由已更新。" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "儲存 AI 與 MCP 設定失敗");
    } finally {
      setSaving(false);
    }
  };

  const handleRunDigestNow = async () => {
    setTestingDigest(true);
    setError(null);
    try {
      const res = await runDigestNow();
      setToast({
        tone: "success",
        title: "已執行彙整推播測試",
        message: `處理 ${res.processed_users} 人，實際推播 ${res.pushed_users} 人，零雜訊略過 ${res.skipped_zero_noise} 人。`,
      });
    } catch (err) {
      setToast({ tone: "error", title: "測試發送失敗", message: err instanceof Error ? err.message : "未知錯誤" });
    } finally {
      setTestingDigest(false);
    }
  };

  return (
    <div className="space-y-5 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">{t("automation.title")}</h1>
          <p className="text-sm text-ink-muted">{t("automation.desc")}</p>
        </div>
        <RefreshButton onRefresh={load} />
      </div>

      <div className="flex items-center gap-2 border-b border-border">
        <button
          type="button"
          onClick={() => setTab("bot")}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === "bot" ? "border-primary text-primary" : "border-transparent text-ink-muted hover:text-ink"
          }`}
        >
          {t("automation.tabBot")}
        </button>
        <button
          type="button"
          onClick={() => setTab("ai")}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
            activeTab === "ai" ? "border-primary text-primary" : "border-transparent text-ink-muted hover:text-ink"
          }`}
        >
          {t("automation.tabAi")}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-danger-border bg-danger-bg text-danger text-sm px-4 py-3">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="p-10 text-center text-sm text-ink-muted">載入設定中...</div>
      ) : activeTab === "bot" ? (
        <div className="space-y-5">
          <form onSubmit={(e) => void handleSaveBot(e)} className="bg-surface border border-border rounded-2xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div>
                <h2 className="text-base font-bold text-ink">防疲勞推播排程（Asia/Taipei）</h2>
                <p className="text-xs text-ink-muted">零雜訊規則：0 件待辦自動略過；靜音自己：排除本人最後更新之異動。</p>
              </div>
              <label className="inline-flex items-center gap-2 text-sm font-semibold text-ink cursor-pointer">
                <input type="checkbox" checked={botEnabled} onChange={(e) => setBotEnabled(e.target.checked)} className="accent-primary" />
                <span>啟用定時彙整</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-ink">派工通知模式</label>
                <StitchSelect
                  ariaLabel="派工通知模式"
                  value={botMode}
                  onChange={(v) => setBotMode(v as DispatchNotifyMode)}
                  options={[
                    { value: "batched_digest", label: "定時彙整推播（推薦，防轟炸）" },
                    { value: "instant", label: "派工即時推播" },
                  ]}
                />
              </div>
              <div className="space-y-1.5 flex flex-col justify-end">
                <label className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer h-10">
                  <input type="checkbox" checked={emergencyInstant} onChange={(e) => setEmergencyInstant(e.target.checked)} className="accent-primary" />
                  <span>緊急案件（is_emergency）立即穿透推播</span>
                </label>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-ink">每日推播時段（1–3 組）</label>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setBotTimes(["08:30"])} className="px-2.5 py-1 rounded-md border border-border bg-surface-muted text-xs text-ink hover:text-primary">
                    每日一次 08:30
                  </button>
                  <button type="button" onClick={() => setBotTimes(["08:30", "16:30"])} className="px-2.5 py-1 rounded-md border border-border bg-surface-muted text-xs text-ink hover:text-primary">
                    每日兩次 08:30 &amp; 16:30
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {botTimes.map((slot, idx) => (
                  <div key={idx} className="inline-flex items-center gap-1 rounded-lg border border-border bg-canvas px-2 py-1">
                    <input type="time" value={slot} onChange={(e) => updateTimeSlot(idx, e.target.value)} className="bg-transparent text-sm text-ink font-mono-num" />
                    {botTimes.length > 1 && (
                      <button type="button" onClick={() => removeTimeSlot(idx)} aria-label="移除時段" className="text-ink-muted hover:text-danger">
                        <span className="material-symbols-outlined text-[16px]">close</span>
                      </button>
                    )}
                  </div>
                ))}
                {botTimes.length < 3 && (
                  <button type="button" onClick={addTimeSlot} className="px-3 py-1.5 rounded-lg border border-dashed border-border text-xs font-semibold text-primary hover:bg-primary-light">
                    ＋ 新增時段
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-ink">執行星期</label>
              <div className="flex flex-wrap gap-2">
                {WEEKDAY_LABELS.map((label, day) => {
                  const active = botWeekdays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => toggleWeekday(day)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        active ? "bg-primary text-white border-primary" : "bg-surface text-ink-muted border-border hover:text-ink"
                      }`}
                    >
                      週{label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border text-xs text-ink-muted">
              <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono-num">
                <span>下次推播：{data?.next_scheduled_slot ?? "無排程"}</span>
                <span>上次執行：{data?.bot_last_digest_slot || "尚未執行"}</span>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" disabled={testingDigest} onClick={() => void handleRunDigestNow()} className="px-3.5 py-2 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink disabled:opacity-50">
                  {testingDigest ? "發送中..." : "立即測試發送彙整"}
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold disabled:opacity-50">
                  {saving ? "儲存中..." : "儲存排程"}
                </button>
              </div>
            </div>
          </form>

          {bindings && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                <span>已綁定用戶：<strong className="text-ink">{bindings.summary.bound_users}</strong></span>
                <span>Telegram：<strong className="text-ink">{bindings.summary.telegram_bound}</strong></span>
                <span>LINE：<strong className="text-ink">{bindings.summary.line_bound}</strong></span>
                <span>啟用群組：<strong className="text-ink">{bindings.summary.active_groups}/{bindings.summary.total_groups}</strong></span>
              </div>
              <AdminGroupBindingsTab
                groups={bindings.group_bindings}
                users={users}
                loading={loading}
                onReload={reloadBindings}
                onToast={(msg) => setToast({ tone: "success", title: "群組綁定已更新", message: msg })}
              />
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={(e) => void handleSaveAi(e)} className="bg-surface border border-border rounded-2xl p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink">預設 Micro-AI 供應商</label>
              <StitchSelect
                ariaLabel="預設 Micro-AI 供應商"
                value={aiProvider}
                onChange={(v) => setAiProvider(v as AiModelProvider | "")}
                options={[
                  { value: "", label: "自動選擇第一個已設定供應商" },
                  ...(data?.configured_ai_providers ?? []).map((p) => ({
                    value: p.provider,
                    label: `${p.provider.toUpperCase()}${p.model ? ` (${p.model})` : ""}`,
                  })),
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink">預設模型覆寫（選填）</label>
              <input
                type="text"
                value={aiModel}
                onChange={(e) => setAiModel(e.target.value)}
                placeholder="留空則使用金鑰設定內的模型"
                className="w-full h-10 rounded-lg border border-border bg-surface text-ink px-3 text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="space-y-3 border-t border-border pt-4">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input type="checkbox" checked={aiVisionEnabled} onChange={(e) => setAiVisionEnabled(e.target.checked)} className="mt-0.5 accent-primary" />
              <div>
                <div className="text-sm font-semibold text-ink">啟用按需 Vision 照片分析</div>
                <div className="text-xs text-ink-muted">允許快速回報與 PM 建議使用單張照片分析；關閉時僅保留文字輔助。</div>
              </div>
            </label>
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input type="checkbox" checked={aiLocalOnly} onChange={(e) => setAiLocalOnly(e.target.checked)} className="mt-0.5 accent-primary" />
              <div>
                <div className="text-sm font-semibold text-ink">地端隔離模式（Local-Only Guard）</div>
                <div className="text-xs text-ink-muted">啟用後僅允許呼叫 Ollama 與 Custom 地端端點，任何雲端供應商請求均回傳 403 並寫入稽核紀錄。</div>
              </div>
            </label>
          </div>

          <div className="space-y-2 border-t border-border pt-4">
            <div>
              <div className="text-xs font-semibold text-ink">允許自助建立 MCP Token 的角色</div>
              <div className="text-[11px] text-ink-muted">預設僅開放系統管理員與工程主管（PM）。停用後該角色將無法在個人資料建立 Token 或呼叫 /api/mcp。</div>
            </div>
            <div className="flex flex-wrap gap-2">
              {MCP_ROLE_OPTIONS.map((opt) => {
                const active = opt.locked || mcpAllowedRoles.includes(opt.role);
                return (
                  <button
                    key={opt.role}
                    type="button"
                    disabled={opt.locked}
                    onClick={() => {
                      if (opt.locked) return;
                      setMcpAllowedRoles((prev) =>
                        prev.includes(opt.role) ? prev.filter((r) => r !== opt.role) : [...prev, opt.role],
                      );
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      active ? "bg-primary text-white border-primary" : "bg-surface text-ink-muted border-border hover:text-ink"
                    } ${opt.locked ? "opacity-80 cursor-not-allowed" : ""}`}
                  >
                    {opt.label}{opt.locked ? "（固定）" : ""}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5 border-t border-border pt-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-ink">工地規則（ai_site_rules_text）</label>
              <span className="text-xs font-mono-num text-ink-muted">{aiSiteRules.length} / 2000</span>
            </div>
            <textarea
              rows={5}
              maxLength={2000}
              value={aiSiteRules}
              onChange={(e) => setAiSiteRules(e.target.value)}
              placeholder="例：2F 潔淨室預設派陳工程師；空調承攬商週二、週四進場。此內容將附加於 Inline Micro-AI 與唯讀 MCP 工具 get_site_context_rules。"
              className="w-full rounded-lg border border-border bg-surface text-ink p-3 text-sm"
            />
          </div>

          <div className="flex justify-end pt-2 border-t border-border">
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-xs font-semibold disabled:opacity-50">
              {saving ? "儲存中..." : "儲存 AI 與 MCP 設定"}
            </button>
          </div>
        </form>
      )}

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
