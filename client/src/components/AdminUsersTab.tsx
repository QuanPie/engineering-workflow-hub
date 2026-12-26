import React, { useState } from "react";
import { createUser, updateUser } from "../api";
import { PROFILE_OPTIONS, ROLE_TO_API, type RoleType, type UiProfile, type UserRecord } from "../constants/adminSettings";
import { ConfirmDialog } from "./ConfirmDialog";
import { Dialog } from "./Dialog";
import { StitchSelect } from "./StitchSelect";
import { useDirtyExitGuard } from "../hooks/useDirtyExitGuard";

interface AdminUsersTabProps {
  users: UserRecord[];
  userError: string | null;
  setUserError: (v: string | null) => void;
  runUserAction: (action: () => Promise<unknown>, successMsg?: string) => Promise<boolean>;
}

export function AdminUsersTab({ users, userError, setUserError, runUserAction }: AdminUsersTabProps) {
  const [roleFilter, setRoleFilter] = useState<string>("全部");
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

  useDirtyExitGuard(Boolean(newName.trim() || newAccount.trim() || newPassword.trim()));


  const filteredUsers = roleFilter === "全部" ? users : users.filter((u) => u.role === roleFilter);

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
      <form onSubmit={addUser} className="bg-surface rounded-xl border border-border p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold text-ink mb-1">姓名 *</label>
          <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="例如：李工程" className="w-full min-h-[44px] rounded-lg border border-slate-400 dark:border-slate-500 bg-surface text-ink px-3 text-base md:text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-ink mb-1">登入帳號 *</label>
          <input type="text" value={newAccount} onChange={(e) => setNewAccount(e.target.value)} placeholder="name@site.local" className="w-full min-h-[44px] rounded-lg border border-slate-400 dark:border-slate-500 bg-surface text-ink px-3 text-base md:text-sm" />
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
          <input type="text" value={newOrg} onChange={(e) => setNewOrg(e.target.value)} className="w-full min-h-[44px] rounded-lg border border-slate-400 dark:border-slate-500 bg-surface text-ink px-3 text-base md:text-sm" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-ink mb-1">初始密碼 *（至少 6 碼）</label>
          <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full min-h-[44px] rounded-lg border border-slate-400 dark:border-slate-500 bg-surface text-ink px-3 text-base md:text-sm" />
        </div>
        {newRole === "第三方" && (
          <div>
            <label className="block text-xs font-semibold text-ink mb-1">第三方介面</label>
            <StitchSelect ariaLabel="第三方介面" value={newProfile} onChange={(v) => setNewProfile(v as UiProfile)} buttonClassName="h-11 px-3 text-sm" options={PROFILE_OPTIONS} />
          </div>
        )}
        <button type="submit" disabled={!newName.trim() || !newAccount.trim() || newPassword.length < 6} className="min-h-[44px] rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold px-4 disabled:opacity-40">＋ 新增帳號</button>
      </form>
      {userError && <div className="rounded-lg border border-red-300 dark:border-red-400/35 bg-red-50 dark:bg-red-500/15 text-danger text-sm px-3 py-2">{userError}</div>}

      <div className="bg-surface rounded-xl border border-border overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2 bg-canvas">
          <div className="flex flex-wrap gap-1.5">
            {["全部", "管理員", "工程主管", "工程師", "第三方", "乙方承攬商"].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold border ${roleFilter === r ? "bg-primary text-white border-primary" : "bg-surface text-ink-muted border-border hover:bg-surface-muted"}`}
              >
                {r}
              </button>
            ))}
          </div>
          <span className="text-xs text-ink-muted">帳號不提供真刪除，僅支援「停用／啟用」（保留稽核軌跡）</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-surface-muted/60 border-b border-border text-xs text-ink-muted">
              <tr>
                <th className="px-4 py-3">姓名</th>
                <th className="px-4 py-3">登入帳號</th>
                <th className="px-4 py-3">角色</th>
                <th className="px-4 py-3">所屬單位</th>
                <th className="px-4 py-3">狀態</th>
                <th className="px-4 py-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filteredUsers.map((u) => (
                <tr key={u.id} className="hover:bg-surface-muted/40">
                  <td className="px-4 py-3 font-semibold text-ink">{u.name}</td>
                  <td className="px-4 py-3 font-mono-num text-ink-muted">{u.account}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-primary-light text-primary border border-primary/20">{u.role}</span>
                    {u.role === "第三方" && <span className="ml-1.5 text-xs text-ink-muted">{u.uiProfile === "engineer" ? "工程師介面" : "受限入口"}</span>}
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{u.org}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold whitespace-nowrap ${u.active ? "bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-400/30" : "bg-neutral-100 text-neutral-600 border border-neutral-300 dark:bg-neutral-800/80 dark:text-neutral-300 dark:border-neutral-600"}`}>
                        {u.active ? "✓ 啟用中" : "✕ 已停用"}
                      </span>
                      {u.boundChannels.map((ch) => (
                        <span
                          key={ch}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium bg-primary-light text-primary border border-primary/20 whitespace-nowrap"
                        >
                          {ch === "telegram" ? "Telegram" : ch === "line" ? "LINE" : ch}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditUserTarget(u); setEditUserName(u.name); setEditUserAccount(u.account);
                          setEditUserRole(u.role); setEditUserOrg(u.org); setEditUserProfile(u.uiProfile);
                          setUserError(null); setEditUserPassword("");
                        }}
                        className="px-3 py-1.5 rounded-md text-xs font-semibold border border-border bg-surface hover:bg-surface-muted text-ink whitespace-nowrap"
                      >
                        編輯
                      </button>
                      <button
                        type="button"
                        onClick={() => setToggleTarget(u)}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold border whitespace-nowrap ${u.active ? "border-red-300 dark:border-red-400/35 text-danger hover:bg-red-50 dark:hover:bg-red-500/15" : "border-emerald-300 dark:border-emerald-400/35 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-500/15"}`}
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
            (editUserName !== editUserTarget.name ||
              editUserOrg !== editUserTarget.org ||
              editUserRole !== editUserTarget.role ||
              editUserProfile !== editUserTarget.uiProfile ||
              editUserPassword.trim()),
        )}
        backdropClassName="bg-black/40 backdrop-blur-sm"
        panelClassName="w-full max-w-md bg-surface border border-border rounded-2xl p-6 shadow-lg"
      >
        {({ requestClose }) => editUserTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!editUserName.trim() || !editUserAccount.trim()) return;
              void runUserAction(
                () => updateUser(editUserTarget.id, { display_name: editUserName.trim(), org: editUserOrg.trim(), role: ROLE_TO_API[editUserRole], ui_profile: editUserRole === "第三方" ? editUserProfile : "default", ...(editUserPassword ? { password: editUserPassword } : {}) }),
                editUserPassword ? `已更新「${editUserName.trim()}」帳號資訊並重設密碼` : `已更新「${editUserName.trim()}」帳號資訊`,
              ).then((ok) => { if (ok) setEditUserTarget(null); });
            }}
            className="space-y-4"
          >
            <h3 className="text-lg font-bold text-ink">編輯帳號 — {editUserTarget.name}</h3>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">姓名 *</label>
                <input type="text" required value={editUserName} onChange={(e) => setEditUserName(e.target.value)} className="w-full h-10 rounded-lg border border-slate-400 dark:border-slate-500 bg-surface text-ink px-3 text-base md:text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1">登入帳號 *</label>
                <input type="text" required readOnly value={editUserAccount} onChange={(e) => setEditUserAccount(e.target.value)} className="w-full h-10 rounded-lg border border-slate-400 dark:border-slate-500 bg-surface-muted/50 text-ink px-3 text-base md:text-sm font-mono-num" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">角色</label>
                  <StitchSelect ariaLabel="編輯角色" value={editUserRole} onChange={(v) => setEditUserRole(v as RoleType)} options={[{ value: "管理員", label: "管理員" }, { value: "工程主管", label: "工程主管" }, { value: "工程師", label: "工程師" }, { value: "第三方", label: "第三方" }, { value: "乙方承攬商", label: "乙方承攬商" }]} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink mb-1">所屬單位</label>
                  <input type="text" value={editUserOrg} onChange={(e) => setEditUserOrg(e.target.value)} className="w-full h-10 rounded-lg border border-slate-400 dark:border-slate-500 bg-surface text-ink px-3 text-base md:text-sm" />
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
                <input type="password" value={editUserPassword} onChange={(e) => setEditUserPassword(e.target.value)} placeholder="輸入新密碼以重設..." className="w-full h-10 rounded-lg border border-slate-400 dark:border-slate-500 bg-surface text-ink px-3 text-base md:text-sm" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={requestClose} className="px-4 py-2 rounded-lg border border-border text-sm text-ink hover:bg-surface-muted">取消</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-primary hover:bg-primary-hover text-white text-sm font-semibold">儲存變更</button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}
