import React, { useState } from "react";
import { createUser, updateUser, type AdminBindingsOverview } from "../api";
import { PROFILE_OPTIONS, ROLE_TO_API, type RoleType, type UiProfile, type UserRecord } from "../constants/adminSettings";
import { BotPlatformIcon } from "./BotPlatformIcon";
import { ChannelBindingPanel } from "./ChannelBindingPanel";
import { ConfirmDialog } from "./ConfirmDialog";
import { Dialog } from "./Dialog";
import { StitchSelect } from "./StitchSelect";
import { useDirtyExitGuard } from "../hooks/useDirtyExitGuard";
import { SortableTh } from "./SortableTh";
import { sortRows, useTableSort } from "../hooks/useTableSort";

type UserSortKey = "name" | "account" | "role" | "org" | "active" | "boundChannels";

interface AdminUsersTabProps {
  users: UserRecord[];
  userError: string | null;
  setUserError: (v: string | null) => void;
  runUserAction: (action: () => Promise<unknown>, successMsg?: string) => Promise<boolean>;
  channelsStatus?: AdminBindingsOverview["channels_status"];
  onBindingChanged?: (msg?: string) => void;
}

export function AdminUsersTab({
  users,
  userError,
  setUserError,
  runUserAction,
  channelsStatus,
  onBindingChanged,
}: AdminUsersTabProps) {
  const [roleFilter, setRoleFilter] = useState<string>("全部");
  const [bindFilter, setBindFilter] = useState<"all" | "bound" | "unbound">("all");
  const [editTab, setEditTab] = useState<"profile" | "bot">("profile");
  const [newName, setNewName] = useState("");
  const [newAccount, setNewAccount] = useState("");
  const [newRole, setNewRole] = useState<RoleType>("工程師");
  const [newOrg, setNewOrg] = useState("我方工務組");
  const [newPassword, setNewPassword] = useState("");
  const [newProfile, setNewProfile] = useState<UiProfile>("restricted");
  const [toggleTarget, setToggleTarget] = useState<UserRecord | null>(null);
  const [editUserTarget, setEditUserTarget] = useState<UserRecord | null>(null);
  const [editUserName, setEditUserName] = useState("");
  const [editUserAccount, setEditUserAccount] = useState("");
  const [editUserRole, setEditUserRole] = useState<RoleType>("工程師");
  const [editUserOrg, setEditUserOrg] = useState("");
  const [editUserProfile, setEditUserProfile] = useState<UiProfile>("default");
  const [editUserPassword, setEditUserPassword] = useState("");
  const [editUserBusy, setEditUserBusy] = useState(false);
  const [editUserError, setEditUserError] = useState<string | null>(null);
  const { sortKey, sortDir, toggleSort } = useTableSort<UserSortKey>();

  useDirtyExitGuard(Boolean(newName.trim() || newAccount.trim() || newPassword.trim()));


  const filteredUsers = users.filter((u) => {
    if (roleFilter !== "全部" && u.role !== roleFilter) return false;
    if (bindFilter === "bound" && u.boundChannels.length === 0) return false;
    if (bindFilter === "unbound" && u.boundChannels.length > 0) return false;
    return true;
  });

  const sortedUsers = sortRows(filteredUsers, sortKey, sortDir, (u, key) => {
    switch (key) {
      case "name": return u.name;
      case "account": return u.account;
      case "role": return u.role;
      case "org": return u.org;
      case "active": return u.active ? 1 : 0;
      case "boundChannels": return u.boundChannels.join(",");
    }
  });

  const addUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newAccount.trim()) return;
    const ok = await runUserAction(
      () =>
        createUser({
          display_name: newName.trim(),
          login_id: newAccount.trim(),
          role: ROLE_TO_API[newRole],
          org: newOrg.trim(),
          ui_profile: newRole === "第三方" ? newProfile : "default",
          password: newPassword,
        }),
      `已新增帳號「${newName.trim()}」`,
    );
    if (ok) {
      setNewName("");
      setNewAccount("");
      setNewPassword("");
    }
  };

  return (
    <div className="space-y-5">
      <form onSubmit={addUser} className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold text-ink mb-1">姓名 *</label>
          <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="例如：李工程" className="w-full min-h-[44px] rounded-xl border border-border bg-surface text-ink px-3 text-base md:text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-ink mb-1">登入帳號 *</label>
          <input type="text" value={newAccount} onChange={(e) => setNewAccount(e.target.value)} placeholder="name@site.local" className="w-full min-h-[44px] rounded-xl border border-border bg-surface text-ink px-3 text-base md:text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-ink mb-1">角色</label>
          <StitchSelect
            ariaLabel="角色"
            value={newRole}
            onChange={(v) => setNewRole(v as RoleType)}
            buttonClassName="h-11 px-3 text-sm"
            options={[{ value: "管理員", label: "管理員" }, { value: "工程主管", label: "工程主管" }, { value: "工程師", label: "工程師" }, { value: "第三方", label: "第三方" }, { value: "乙方承攬商", label: "乙方承攬商" }]}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-ink mb-1">所屬單位</label>
          <input type="text" value={newOrg} onChange={(e) => setNewOrg(e.target.value)} className="w-full min-h-[44px] rounded-xl border border-border bg-surface text-ink px-3 text-base md:text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-ink mb-1">初始密碼 *（至少 6 碼）</label>
          <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full min-h-[44px] rounded-xl border border-border bg-surface text-ink px-3 text-base md:text-sm" />
        </div>
        {newRole === "第三方" && (
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">第三方介面</label>
            <StitchSelect ariaLabel="第三方介面" value={newProfile} onChange={(v) => setNewProfile(v as UiProfile)} buttonClassName="h-11 px-3 text-sm" options={PROFILE_OPTIONS} />
          </div>
        )}
        <button type="submit" disabled={!newName.trim() || !newAccount.trim() || newPassword.length < 6} className="inline-flex items-center justify-center gap-1 min-h-[44px] rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold px-4 transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-40">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
          <span>新增帳號</span>
        </button>
      </form>
      {userError && <div className="rounded-2xl border border-danger-border bg-danger-bg text-danger text-sm px-3 py-2">{userError}</div>}

      <div className="bg-surface rounded-3xl border border-border/80 apple-shadow-card overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2 bg-canvas">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap gap-1.5">
              {["全部", "管理員", "工程主管", "工程師", "第三方", "乙方承攬商"].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${roleFilter === r ? "bg-primary text-white border-primary" : "bg-surface text-ink-muted border-border hover:bg-surface-muted"}`}
                >
                  {r}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5 pl-2 border-l border-border">
              {([
                { value: "all", label: "全部綁定" },
                { value: "bound", label: "已綁定 Bot" },
                { value: "unbound", label: "未綁定" },
              ] as const).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setBindFilter(opt.value)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${bindFilter === opt.value ? "bg-success text-white border-success" : "bg-surface text-ink-muted border-border hover:bg-surface-muted"}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <span className="text-xs text-ink-muted">帳號不提供真刪除，僅支援「停用／啟用」（保留稽核軌跡）</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-surface-muted/60 border-b border-border text-xs text-ink-muted">
              <tr>
                <SortableTh sortKey="name" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="姓名" className="px-4 py-3 whitespace-nowrap" />
                <SortableTh sortKey="account" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="登入帳號" className="px-4 py-3 whitespace-nowrap" />
                <SortableTh sortKey="role" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="角色" className="px-4 py-3 whitespace-nowrap" />
                <SortableTh sortKey="org" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="所屬單位" className="px-4 py-3 whitespace-nowrap" />
                <SortableTh sortKey="active" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="狀態" className="px-4 py-3 whitespace-nowrap" />
                <SortableTh sortKey="boundChannels" activeKey={sortKey} sortDir={sortDir} onToggle={toggleSort} label="Bot 綁定" className="px-4 py-3 whitespace-nowrap" />
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {sortedUsers.map((u) => (
                <tr key={u.id} className="hover:bg-surface-muted/40">
                  <td className="px-4 py-3 font-semibold text-ink">{u.name}</td>
                  <td className="px-4 py-3 font-mono-num text-ink-muted">{u.account}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-xl text-xs font-semibold bg-primary-light text-primary border border-primary/20">{u.role}</span>
                    {u.role === "第三方" && <span className="ml-1.5 text-xs text-ink-muted">{u.uiProfile === "engineer" ? "工程師介面" : "受限入口"}</span>}
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{u.org}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-xl text-xs font-semibold border whitespace-nowrap ${
                        u.active
                          ? "bg-success-bg text-success border-success/25"
                          : "bg-surface-muted text-ink-muted border-border"
                      }`}
                    >
                      {u.active ? "啟用中" : "已停用"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {u.boundChannels.length === 0 ? (
                      <span className="text-xs text-ink-muted">—</span>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        {u.boundChannels.map((ch) => {
                          const isTg = ch === "telegram";
                          const isLine = ch === "line";
                          const label = isTg ? "已綁定 Telegram" : isLine ? "已綁定 LINE" : `已綁定 ${ch}`;
                          return (
                            <span
                              key={ch}
                              title={label}
                              aria-label={label}
                              className="inline-flex items-center justify-center shrink-0"
                            >
                              {isTg || isLine ? (
                                <BotPlatformIcon platform={isTg ? "telegram" : "line"} size={20} />
                              ) : (
                                <span className="material-symbols-outlined text-[18px] text-primary">
                                  notifications
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditUserTarget(u); setEditUserName(u.name); setEditUserAccount(u.account);
                          setEditUserRole(u.role); setEditUserOrg(u.org); setEditUserProfile(u.uiProfile);
                          setUserError(null); setEditUserError(null); setEditUserPassword(""); setEditTab("profile");
                        }}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-border bg-surface hover:bg-surface-muted text-ink whitespace-nowrap transition-colors"
                      >
                        編輯
                      </button>
                      <button
                        type="button"
                        onClick={() => setToggleTarget(u)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors ${u.active ? "border-danger-border text-danger hover:bg-danger-bg" : "border-success-border text-success hover:bg-success-bg"}`}
                      >
                        {u.active ? "停用帳號" : "重新啟用"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.active ? "確認停用此帳號？" : "確認重新啟用此帳號？"}
        description={toggleTarget?.active ? `停用「${toggleTarget.name}（${toggleTarget.account}）」後，該使用者將無法登入，但歷史紀錄與稽核軌跡會完整保留。` : `確定要重新啟用「${toggleTarget?.name}」的登入權限？`}
        confirmLabel={toggleTarget?.active ? "確認停用" : "確認啟用"}
        danger={Boolean(toggleTarget?.active)}
        onConfirm={() => {
          if (!toggleTarget) return;
          void runUserAction(() => updateUser(toggleTarget.id, { status: toggleTarget.active ? "disabled" : "active" }));
          setToggleTarget(null);
        }}
        onCancel={() => setToggleTarget(null)}
      />

      <Dialog
        open={Boolean(editUserTarget)}
        onClose={() => setEditUserTarget(null)}
        dirty={Boolean(
          editUserTarget &&
            !editUserBusy &&
            (editUserName !== editUserTarget.name ||
              editUserOrg !== editUserTarget.org ||
              editUserRole !== editUserTarget.role ||
              editUserProfile !== editUserTarget.uiProfile ||
              editUserPassword.trim()),
        )}
        closeOnBackdropClick={!editUserBusy}
        closeOnEscape={!editUserBusy}
        ariaLabelledBy="admin-edit-user-title"
        backdropClassName="bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
        panelClassName="w-full max-w-lg bg-surface border border-border/80 rounded-3xl p-6 apple-shadow-float space-y-4"
      >
        {({ requestClose }) => editUserTarget && (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <h3 id="admin-edit-user-title" className="text-lg font-bold tracking-[-0.015em] text-ink">編輯帳號 — {editUserTarget.name}</h3>
                <span className="px-2 py-0.5 rounded-xl bg-surface-muted text-xs font-mono-num text-ink-muted">
                  {editUserTarget.account}
                </span>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-xl text-xs font-semibold border whitespace-nowrap ${
                    editUserTarget.active
                      ? "bg-success-bg text-success border-success/25"
                      : "bg-surface-muted text-ink-muted border-border"
                  }`}
                >
                  {editUserTarget.active ? "啟用中" : "已停用"}
                </span>
              </div>
              <button type="button" onClick={requestClose} aria-label="關閉" className="text-ink-muted hover:text-ink shrink-0">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="inline-flex items-center gap-1 bg-surface-muted p-1 rounded-2xl">
              <button
                type="button"
                onClick={() => setEditTab("profile")}
                className={`px-3 py-1.5 text-xs rounded-xl transition-[background-color,color,transform] apple-ease ${
                  editTab === "profile"
                    ? "bg-surface text-ink font-semibold apple-shadow-card"
                    : "text-ink-muted font-medium hover:text-ink"
                }`}
              >
                基本資料
              </button>
              <button
                type="button"
                onClick={() => setEditTab("bot")}
                className={`px-3 py-1.5 text-xs rounded-xl transition-[background-color,color,transform] apple-ease ${
                  editTab === "bot"
                    ? "bg-surface text-ink font-semibold apple-shadow-card"
                    : "text-ink-muted font-medium hover:text-ink"
                }`}
              >
                Bot 通知綁定
              </button>
            </div>

            {editTab === "profile" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!editUserName.trim() || !editUserAccount.trim()) return;
                  setEditUserBusy(true);
                  setEditUserError(null);
                  void runUserAction(
                    () => updateUser(editUserTarget.id, { display_name: editUserName.trim(), org: editUserOrg.trim(), role: ROLE_TO_API[editUserRole], ui_profile: editUserRole === "第三方" ? editUserProfile : "default", ...(editUserPassword ? { password: editUserPassword } : {}) }),
                    editUserPassword ? `已更新「${editUserName.trim()}」帳號資訊並重設密碼` : `已更新「${editUserName.trim()}」帳號資訊`,
                  )
                    .then((ok) => {
                      if (ok) setEditUserTarget(null);
                      else setEditUserError("更新帳號失敗，請確認欄位內容後再試");
                    })
                    .finally(() => setEditUserBusy(false));
                }}
                className="space-y-4"
              >
                {editUserError && (
                  <div className="rounded-2xl border border-danger-border bg-danger-bg text-danger text-xs px-3 py-2">
                    {editUserError}
                  </div>
                )}
                <div className="space-y-3 text-sm">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">姓名 *</label>
                      <input type="text" required value={editUserName} onChange={(e) => setEditUserName(e.target.value)} className="w-full h-10 rounded-xl border border-border bg-surface text-ink px-3 text-base md:text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">登入帳號 *</label>
                      <input type="text" required readOnly value={editUserAccount} onChange={(e) => setEditUserAccount(e.target.value)} className="w-full h-10 rounded-xl border border-border bg-surface-muted/50 text-ink px-3 text-base md:text-sm font-mono-num" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">角色</label>
                      <StitchSelect ariaLabel="編輯角色" value={editUserRole} onChange={(v) => setEditUserRole(v as RoleType)} options={[{ value: "管理員", label: "管理員" }, { value: "工程主管", label: "工程主管" }, { value: "工程師", label: "工程師" }, { value: "第三方", label: "第三方" }, { value: "乙方承攬商", label: "乙方承攬商" }]} />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">所屬單位</label>
                      <input type="text" value={editUserOrg} onChange={(e) => setEditUserOrg(e.target.value)} className="w-full h-10 rounded-xl border border-border bg-surface text-ink px-3 text-base md:text-sm" />
                    </div>
                  </div>
                  {editUserRole === "第三方" && (
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">第三方介面</label>
                      <StitchSelect ariaLabel="編輯第三方介面" value={editUserProfile === "default" ? "restricted" : editUserProfile} onChange={(v) => setEditUserProfile(v as UiProfile)} options={PROFILE_OPTIONS} />
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">重設密碼（選填，留空則不變更）</label>
                    <input type="password" value={editUserPassword} onChange={(e) => setEditUserPassword(e.target.value)} placeholder="輸入新密碼以重設..." className="w-full h-10 rounded-xl border border-border bg-surface text-ink px-3 text-base md:text-sm" />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" disabled={editUserBusy} onClick={requestClose} className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted transition-colors disabled:opacity-50">取消</button>
                  <button type="submit" disabled={editUserBusy} className="px-4 py-2 rounded-2xl bg-primary hover:bg-primary-hover text-white text-sm font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] disabled:opacity-50">{editUserBusy ? "儲存中..." : "儲存變更"}</button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <ChannelBindingPanel
                  mode="admin"
                  userId={editUserTarget.id}
                  userName={editUserTarget.name}
                  userActive={editUserTarget.active}
                  channelsStatus={channelsStatus}
                  onChanged={(msg) => onBindingChanged?.(msg)}
                />
                <div className="flex justify-end pt-1">
                  <button type="button" onClick={requestClose} className="px-4 py-2 rounded-2xl border border-border text-sm text-ink hover:bg-surface-muted transition-colors">關閉</button>
                </div>
              </div>
            )}
          </>
        )}
      </Dialog>
    </div>
  );
}
