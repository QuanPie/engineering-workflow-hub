import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import {
  getAdminBindingsOverview,
  listUsers,
  type AdminBindingsOverview,
} from "../api";
import { getToastStackContainer } from "../lib/toastStack";
import { AdminAreasTab } from "../components/AdminAreasTab";
import { AdminGroupBindingsTab } from "../components/AdminGroupBindingsTab";
import { AdminPermissionsTab } from "../components/AdminPermissionsTab";
import { AdminUsersTab } from "../components/AdminUsersTab";
import { BotPlatformIcon } from "../components/BotPlatformIcon";
import { toUserRecord, type UserRecord } from "../constants/adminSettings";

const SECTION_TITLE: Record<"users" | "areas" | "permissions", { title: string; desc: string }> = {
  users: {
    title: "使用者與帳號管理",
    desc: "新增系統帳號、管理角色與登入權限，並維護個人與群組 Bot 通知綁定。",
  },
  areas: { title: "區域編號與 PDF/CAD 同步", desc: "上傳 PDF / CAD 平面圖並維護專案正式區域編號主檔。" },
  permissions: { title: "頁面與操作權限管控", desc: "設定各角色的預設基礎權限（Base），並可點選單一帳號進行個別微調。" },
};

export default function AdminSettings({
  section = "users",
}: {
  section?: "users" | "areas" | "permissions";
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [permToast, setPermToast] = useState<string | null>(null);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [userError, setUserError] = useState<string | null>(null);
  const [bindingsOverview, setBindingsOverview] = useState<AdminBindingsOverview | null>(null);
  const [bindingsLoading, setBindingsLoading] = useState(false);

  const activeUsersTab = searchParams.get("tab") === "groups" ? "groups" : "accounts";

  const setUsersTab = (tab: "accounts" | "groups") => {
    const next = new URLSearchParams(searchParams);
    if (tab === "accounts") next.delete("tab");
    else next.set("tab", "groups");
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (!permToast) return;
    const t = window.setTimeout(() => setPermToast(null), 30000);
    return () => window.clearTimeout(t);
  }, [permToast]);

  const reloadUsers = useCallback(async () => {
    try {
      setUsers((await listUsers()).map(toUserRecord));
    } catch (e) {
      setUserError(String((e as Error)?.message ?? e));
    }
  }, []);

  const reloadBindings = useCallback(async () => {
    setBindingsLoading(true);
    try {
      setBindingsOverview(await getAdminBindingsOverview());
    } catch (e) {
      setUserError(String((e as Error)?.message ?? e));
    } finally {
      setBindingsLoading(false);
    }
  }, []);

  useEffect(() => {
    void reloadUsers();
  }, [reloadUsers]);

  useEffect(() => {
    if (section === "users") {
      void reloadBindings();
    }
  }, [section, reloadBindings]);

  const runUserAction = async (action: () => Promise<unknown>, successMsg?: string) => {
    setUserError(null);
    try {
      await action();
      await reloadUsers();
      if (successMsg) setPermToast(successMsg);
      return true;
    } catch (e) {
      setUserError(String((e as Error)?.message ?? e));
      return false;
    }
  };

  const handleBindingChanged = (msg?: string) => {
    void reloadUsers();
    void reloadBindings();
    if (msg) setPermToast(msg);
  };

  return (
    <div className="space-y-5 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.022em] text-ink">{SECTION_TITLE[section].title}</h1>
          <p className="text-sm text-ink-muted">{SECTION_TITLE[section].desc}</p>
        </div>

        {section === "users" && bindingsOverview && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(
              [
                {
                  platform: "telegram" as const,
                  configured: bindingsOverview.channels_status.telegram.configured,
                  readyLabel: "Telegram Bot 已就緒",
                  missingLabel: "Telegram Bot 尚未設定金鑰",
                },
                {
                  platform: "line" as const,
                  configured: bindingsOverview.channels_status.line.configured,
                  readyLabel: "LINE Bot 已就緒",
                  missingLabel: "LINE Bot 尚未設定金鑰",
                },
              ]
            ).map(({ platform, configured, readyLabel, missingLabel }) => (
              <span
                key={platform}
                title={configured ? readyLabel : missingLabel}
                aria-label={configured ? readyLabel : missingLabel}
                className="relative inline-flex items-center justify-center shrink-0"
              >
                <BotPlatformIcon platform={platform} size={24} muted={!configured} />
                <span
                  aria-hidden="true"
                  className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-surface ${
                    configured ? "bg-success" : "bg-warning"
                  }`}
                />
              </span>
            ))}
            <span className="inline-flex items-center px-2.5 py-1 rounded-full font-medium font-mono-num bg-surface border border-border text-ink-muted">
              已綁定帳號 {bindingsOverview.summary.bound_users} 人 · 啟用群組 {bindingsOverview.summary.active_groups} 組
            </span>
          </div>
        )}
      </div>

      {section === "users" && (
        <div className="space-y-4">
          <div className="inline-flex flex-wrap items-center gap-1 bg-surface-muted p-1 rounded-2xl">
            <button
              type="button"
              onClick={() => setUsersTab("accounts")}
              className={`px-4 py-2 text-sm rounded-xl transition-[background-color,color,transform] apple-ease ${
                activeUsersTab === "accounts"
                  ? "bg-surface text-ink font-semibold apple-shadow-card"
                  : "text-ink-muted font-medium hover:text-ink"
              }`}
            >
              帳號與個人綁定
            </button>
            <button
              type="button"
              onClick={() => setUsersTab("groups")}
              className={`px-4 py-2 text-sm rounded-xl transition-[background-color,color,transform] apple-ease ${
                activeUsersTab === "groups"
                  ? "bg-surface text-ink font-semibold apple-shadow-card"
                  : "text-ink-muted font-medium hover:text-ink"
              }`}
            >
              Bot 群組綁定
              {bindingsOverview ? (
                <span className="font-mono-num">（{bindingsOverview.summary.total_groups}）</span>
              ) : ""}
            </button>
          </div>

          {activeUsersTab === "accounts" ? (
            <AdminUsersTab
              users={users}
              userError={userError}
              setUserError={setUserError}
              runUserAction={runUserAction}
              channelsStatus={bindingsOverview?.channels_status}
              onBindingChanged={handleBindingChanged}
            />
          ) : (
            <AdminGroupBindingsTab
              groups={bindingsOverview?.group_bindings ?? []}
              users={users}
              loading={bindingsLoading}
              onReload={reloadBindings}
              onToast={(msg) => setPermToast(msg)}
            />
          )}
        </div>
      )}
      {section === "areas" && <AdminAreasTab />}
      {section === "permissions" && <AdminPermissionsTab users={users} setPermToast={setPermToast} />}

      {permToast &&
        (() => {
          const toast = (
            <div role="status" className="pointer-events-auto max-w-sm apple-material apple-hairline apple-shadow-float rounded-2xl px-4 py-3 text-sm text-ink flex items-center justify-between gap-3">
              <span>{permToast}</span>
              <button type="button" onClick={() => setPermToast(null)} className="text-xs text-ink-muted hover:text-ink">關閉</button>
            </div>
          );
          const stack = getToastStackContainer("top-right");
          return stack ? createPortal(toast, stack) : toast;
        })()}
    </div>
  );
}
