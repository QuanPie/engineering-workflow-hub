import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { listUsers } from "../api";
import { getToastStackContainer } from "../lib/toastStack";
import { AdminAreasTab } from "../components/AdminAreasTab";
import { AdminPermissionsTab } from "../components/AdminPermissionsTab";
import { AdminUsersTab } from "../components/AdminUsersTab";
import { toUserRecord, type UserRecord } from "../constants/adminSettings";

const SECTION_TITLE: Record<"users" | "areas" | "permissions", { title: string; desc: string }> = {
  users: { title: "使用者與帳號管理", desc: "新增系統帳號、指派角色與啟用／停用登入權限。" },
  areas: { title: "區域編號與 PDF/CAD 同步", desc: "上傳 PDF / CAD 平面圖並維護專案正式區域編號主檔。" },
  permissions: { title: "頁面與操作權限管控", desc: "設定各角色的預設基礎權限（Base），並可點選單一帳號進行個別微調。" },
};

export default function AdminSettings({
  section = "users",
}: {
  section?: "users" | "areas" | "permissions";
}) {
  const [permToast, setPermToast] = useState<string | null>(null);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [userError, setUserError] = useState<string | null>(null);

  useEffect(() => {
    if (!permToast) return;
    const t = window.setTimeout(() => setPermToast(null), 30000);
    return () => window.clearTimeout(t);
  }, [permToast]);

  const reloadUsers = async () => {
    try {
      setUsers((await listUsers()).map(toUserRecord));
    } catch (e) {
      setUserError(String((e as Error)?.message ?? e));
    }
  };

  useEffect(() => {
    void reloadUsers();
  }, []);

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

  return (
    <div className="space-y-5 pb-12">
      <div>
        <h1 className="text-2xl font-bold text-ink">{SECTION_TITLE[section].title}</h1>
        <p className="text-sm text-ink-muted">{SECTION_TITLE[section].desc}</p>
      </div>

      {section === "users" && (
        <AdminUsersTab users={users} userError={userError} setUserError={setUserError} runUserAction={runUserAction} />
      )}
      {section === "areas" && <AdminAreasTab />}
      {section === "permissions" && <AdminPermissionsTab users={users} setPermToast={setPermToast} />}

      {permToast &&
        (() => {
          const toast = (
            <div role="status" className="pointer-events-auto max-w-sm bg-surface/95 border border-border backdrop-blur-md shadow-lg rounded-2xl px-4 py-3 text-sm text-ink flex items-center justify-between gap-3">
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
