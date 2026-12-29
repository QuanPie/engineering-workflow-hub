import { useState, type FormEvent } from "react";
import {
  runDigestNow,
  updateAutomationSettings,
  type AdminBindingsOverview,
  type AutomationSettingsData,
  type DispatchNotifyMode,
} from "../../api";
import { AdminGroupBindingsTab } from "../AdminGroupBindingsTab";
import { StitchSelect } from "../StitchSelect";
import type { UserRecord } from "../../constants/adminSettings";

const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"];

interface Props {
  data: AutomationSettingsData;
  bindings: AdminBindingsOverview | null;
  users: UserRecord[];
  loading: boolean;
  onDataUpdated: (updated: AutomationSettingsData) => void;
  onReloadBindings: () => Promise<void>;
  onError: (msg: string | null) => void;
  onToast: (t: { tone: "success" | "error"; title: string; message: string }) => void;
}

export function BotDigestSettingsTab({
  data,
  bindings,
  users,
  loading,
  onDataUpdated,
  onReloadBindings,
  onError,
  onToast,
}: Props) {
  const [saving, setSaving] = useState(false);
  const [testingDigest, setTestingDigest] = useState(false);
  const [botEnabled, setBotEnabled] = useState(data.bot_digest_enabled);
  const [botMode, setBotMode] = useState<DispatchNotifyMode>(data.bot_dispatch_notify_mode);
  const [botTimes, setBotTimes] = useState<string[]>(data.bot_digest_times.length > 0 ? data.bot_digest_times : ["08:30"]);
  const [botWeekdays, setBotWeekdays] = useState<number[]>(data.bot_digest_weekdays);
  const [emergencyInstant, setEmergencyInstant] = useState(data.bot_emergency_instant_push);

  const toggleWeekday = (day: number) => {
    setBotWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b),
    );
  };

  const updateTimeSlot = (idx: number, val: string) => {
    setBotTimes((prev) => prev.map((tItem, i) => (i === idx ? val : tItem)));
  };

  const handleSaveBot = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    onError(null);
    try {
      const updated = await updateAutomationSettings({
        bot_digest_enabled: botEnabled,
        bot_dispatch_notify_mode: botMode,
        bot_digest_times: botTimes,
        bot_digest_weekdays: botWeekdays,
        bot_emergency_instant_push: emergencyInstant,
      });
      onDataUpdated(updated);
      onToast({ tone: "success", title: "已儲存推播排程", message: "排程設定已立即生效。" });
    } catch (err) {
      onError(err instanceof Error ? err.message : "儲存推播排程失敗");
    } finally {
      setSaving(false);
    }
  };

  const handleRunDigestNow = async () => {
    setTestingDigest(true);
    onError(null);
    try {
      const res = await runDigestNow();
      onToast({
        tone: "success",
        title: "已執行彙整推播測試",
        message: `處理 ${res.processed_users} 人，實際推播 ${res.pushed_users} 人，零雜訊略過 ${res.skipped_zero_noise} 人。`,
      });
    } catch (err) {
      onToast({ tone: "error", title: "測試發送失敗", message: err instanceof Error ? err.message : "未知錯誤" });
    } finally {
      setTestingDigest(false);
    }
  };

  return (
    <div className="space-y-5">
      <form onSubmit={(e) => void handleSaveBot(e)} className="bg-surface border border-border/80 apple-shadow-card rounded-3xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div>
            <h2 className="text-base font-bold tracking-[-0.015em] text-ink">防疲勞推播排程（Asia/Taipei）</h2>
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
              <button type="button" onClick={() => setBotTimes(["08:30"])} className="px-2.5 py-1 rounded-xl border border-border bg-surface-muted text-xs text-ink hover:text-primary transition-colors">
                每日一次 08:30
              </button>
              <button type="button" onClick={() => setBotTimes(["08:30", "16:30"])} className="px-2.5 py-1 rounded-xl border border-border bg-surface-muted text-xs text-ink hover:text-primary transition-colors">
                每日兩次 08:30 &amp; 16:30
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {botTimes.map((slot, idx) => (
              <div key={idx} className="inline-flex items-center gap-1 rounded-xl border border-border bg-canvas px-2 py-1">
                <input type="time" value={slot} onChange={(e) => updateTimeSlot(idx, e.target.value)} className="bg-transparent text-sm text-ink font-mono-num" />
                {botTimes.length > 1 && (
                  <button type="button" onClick={() => setBotTimes((p) => (p.length <= 1 ? p : p.filter((_, i) => i !== idx)))} aria-label="移除時段" className="text-ink-muted hover:text-danger transition-colors">
                    <span className="material-symbols-outlined !text-[16px]">close</span>
                  </button>
                )}
              </div>
            ))}
            {botTimes.length < 3 && (
              <button type="button" onClick={() => setBotTimes((p) => (p.length >= 3 ? p : [...p, "12:00"]))} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-dashed border-border text-xs font-semibold text-primary hover:bg-primary-light transition-colors">
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">add</span>
                <span>新增時段</span>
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
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                    active ? "bg-primary text-white border-primary hover:bg-primary-hover" : "bg-surface text-ink-muted border-border hover:text-ink hover:bg-surface-muted"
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
            <span>下次推播：{data.next_scheduled_slot ?? "無排程"}</span>
            <span>上次執行：{data.bot_last_digest_slot || "尚未執行"}</span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" disabled={testingDigest} onClick={() => void handleRunDigestNow()} className="px-3.5 py-2 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink transition-colors disabled:opacity-50">
              {testingDigest ? "發送中..." : "立即測試發送彙整"}
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-50">
              {saving ? "儲存中..." : "儲存排程"}
            </button>
          </div>
        </div>
      </form>

      {bindings && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
            <span>已綁定用戶：<strong className="font-mono-num text-ink">{bindings.summary.bound_users}</strong></span>
            <span>Telegram：<strong className="font-mono-num text-ink">{bindings.summary.telegram_bound}</strong></span>
            <span>LINE：<strong className="font-mono-num text-ink">{bindings.summary.line_bound}</strong></span>
            <span>啟用群組：<strong className="font-mono-num text-ink">{bindings.summary.active_groups}/{bindings.summary.total_groups}</strong></span>
          </div>
          <AdminGroupBindingsTab
            groups={bindings.group_bindings}
            users={users}
            loading={loading}
            onReload={onReloadBindings}
            onToast={(msg) => onToast({ tone: "success", title: "群組綁定已更新", message: msg })}
          />
        </div>
      )}
    </div>
  );
}
