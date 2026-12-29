import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  getAdminBindingsOverview,
  getAutomationSettings,
  listUsers,
  type AdminBindingsOverview,
  type AutomationSettingsData,
} from "../api";
import { AiRoutingSettingsTab } from "../components/admin/AiRoutingSettingsTab";
import { AiSkillsTab } from "../components/admin/AiSkillsTab";
import { BotDigestSettingsTab } from "../components/admin/BotDigestSettingsTab";
import { AlertToast } from "../components/AlertToast";
import { RefreshButton } from "../components/RefreshButton";
import { toUserRecord, type UserRecord } from "../constants/adminSettings";
import { useI18n } from "../i18n";

type AutomationTab = "bot" | "ai" | "skills";

function parseTab(raw: string | null): AutomationTab {
  if (raw === "ai") return "ai";
  if (raw === "skills") return "skills";
  return "bot";
}

export default function AdminAutomationSettings() {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseTab(searchParams.get("tab"));

  const setTab = (tab: AutomationTab) => {
    const next = new URLSearchParams(searchParams);
    if (tab === "bot") next.delete("tab");
    else next.set("tab", tab);
    setSearchParams(next, { replace: true });
  };

  const [data, setData] = useState<AutomationSettingsData | null>(null);
  const [bindings, setBindings] = useState<AdminBindingsOverview | null>(null);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: "success" | "error"; title: string; message: string } | null>(null);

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

  const tabs: Array<{ id: AutomationTab; label: string }> = [
    { id: "bot", label: t("automation.tabBot") },
    { id: "ai", label: t("automation.tabAi") },
    { id: "skills", label: t("automation.tabSkills") },
  ];

  return (
    <div className="space-y-5 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.022em] text-ink">{t("automation.title")}</h1>
          <p className="text-sm text-ink-muted">{t("automation.desc")}</p>
        </div>
        <RefreshButton onRefresh={load} />
      </div>

      <div className="inline-flex flex-wrap items-center gap-1 bg-surface-muted p-1 rounded-2xl">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setTab(tab.id)}
            className={`px-4 py-2 text-sm rounded-xl transition-[background-color,color,transform] apple-ease ${
              activeTab === tab.id
                ? "bg-surface text-ink font-semibold apple-shadow-card"
                : "text-ink-muted font-medium hover:text-ink"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-2xl border border-danger-border bg-danger-bg text-danger text-sm px-4 py-3">
          {error}
        </div>
      )}

      {activeTab === "skills" ? (
        <AiSkillsTab onToast={setToast} />
      ) : loading && !data ? (
        <div className="p-10 text-center text-sm text-ink-muted">載入設定中...</div>
      ) : activeTab === "bot" && data ? (
        <BotDigestSettingsTab
          data={data}
          bindings={bindings}
          users={users}
          loading={loading}
          onDataUpdated={setData}
          onReloadBindings={reloadBindings}
          onError={setError}
          onToast={setToast}
        />
      ) : activeTab === "ai" && data ? (
        <AiRoutingSettingsTab
          data={data}
          onDataUpdated={setData}
          onError={setError}
          onToast={setToast}
        />
      ) : null}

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
