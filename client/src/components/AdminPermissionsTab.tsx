import { useState } from "react";
import {
  DEFAULT_PERMISSIONS,
  PERM_STORAGE_KEY,
  USER_PERM_OVERRIDE_KEY,
  type PermissionRow,
  type RoleType,
  type UserPermOverrides,
  type UserRecord,
} from "../constants/adminSettings";
import { ConfirmDialog } from "./ConfirmDialog";
import { StitchSelect } from "./StitchSelect";

interface AdminPermissionsTabProps {
  users: UserRecord[];
  setPermToast: (msg: string | null) => void;
}

export function AdminPermissionsTab({ users, setPermToast }: AdminPermissionsTabProps) {
  const [selectedUserId, setSelectedUserId] = useState<string>("eng_1");
  const [userOverrides, setUserOverrides] = useState<UserPermOverrides>(() => {
    try {
      const saved = localStorage.getItem(USER_PERM_OVERRIDE_KEY);
      if (saved) return JSON.parse(saved);
    } catch { /* noop */ }
    return {};
  });
  const [permissions, setPermissions] = useState<PermissionRow[]>(() => {
    try {
      const saved = localStorage.getItem(PERM_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch { /* noop */ }
    return DEFAULT_PERMISSIONS;
  });
  const [editingOverride, setEditingOverride] = useState(false);
  const [draftOverride, setDraftOverride] = useState<Record<string, boolean> | null>(null);
  const [confirmResetPerm, setConfirmResetPerm] = useState(false);

  const targetUser = users.find((u) => u.id === selectedUserId) ?? users[0];
  const currentOverrides = targetUser ? userOverrides[targetUser.id] ?? {} : {};

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-[#C3C6D1] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#121C2A]">各頁面與操作權限管控矩陣</h2>
          <p className="text-xs text-[#424750] mt-0.5">依角色勾選各頁面與關卡的操作權限，設定後點擊「儲存權限設定」立即生效。</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setConfirmResetPerm(true)} className="h-10 px-3.5 rounded-lg border border-[#C3C6D1] bg-white hover:bg-slate-50 text-xs font-semibold text-[#121C2A] cursor-pointer">重設預設</button>
          <button
            type="button"
            onClick={() => {
              localStorage.setItem(PERM_STORAGE_KEY, JSON.stringify(permissions));
              setPermToast("已儲存頁面與操作權限設定");
            }}
            className="h-10 px-4 rounded-lg bg-[#1E4F8A] hover:bg-[#163C6B] text-white text-xs font-semibold"
          >
            儲存權限設定
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-[#C3C6D1] overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-[#EFF4FF] text-[#424750] text-xs border-b border-[#C3C6D1]">
            <tr>
              <th className="px-4 py-3 font-semibold whitespace-nowrap">頁面 / 路由</th>
              <th className="px-4 py-3 font-semibold min-w-[220px]">操作權限項目</th>
              {(["管理員", "工程主管", "工程師", "第三方"] as RoleType[]).map((r) => (
                <th key={r} className="px-4 py-3 font-semibold text-center whitespace-nowrap">{r}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#C3C6D1]/50">
            {permissions.map((row) => (
              <tr key={row.id} className="hover:bg-[#F8F9FF]">
                <td className="px-4 py-3 font-semibold text-[#121C2A] whitespace-nowrap">{row.page}</td>
                <td className="px-4 py-3 text-xs text-[#424750]">{row.action}</td>
                {(["管理員", "工程主管", "工程師", "第三方"] as RoleType[]).map((roleKey) => {
                  const locked = row.id === "admin_settings" && roleKey === "管理員";
                  return (
                    <td key={roleKey} className="px-4 py-3 text-center">
                      <input
                        type="checkbox"
                        disabled={locked}
                        checked={row.roles[roleKey]}
                        onChange={() => {
                          setPermissions((prev) =>
                            prev.map((item) =>
                              item.id === row.id ? { ...item, roles: { ...item.roles, [roleKey]: !item.roles[roleKey] } } : item,
                            ),
                          );
                        }}
                        className="w-4 h-4 rounded border-[#C3C6D1] text-[#1E4F8A] focus:ring-[#1E4F8A] cursor-pointer disabled:opacity-50"
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-xl border border-[#C3C6D1] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#121C2A]">單一帳號權限微調（覆寫角色預設 Base）</h2>
            <p className="text-xs text-[#424750] mt-0.5">點選下方使用者帳號，可針對該帳號個別開啟或關閉特定頁面操作權限。</p>
          </div>
          <div className="flex items-center gap-2">
            {!editingOverride ? (
              <button
                type="button"
                onClick={() => {
                  setDraftOverride({ ...(userOverrides[targetUser?.id ?? ""] ?? {}) });
                  setEditingOverride(true);
                }}
                className="h-9 px-4 rounded-lg border border-[#C3C6D1] bg-white hover:bg-slate-50 text-xs font-semibold text-[#121C2A] cursor-pointer"
              >
                編輯微調
              </button>
            ) : (
              <>
                {targetUser && Object.keys(draftOverride ?? {}).length > 0 && (
                  <button type="button" onClick={() => setDraftOverride({})} className="h-9 px-3 rounded-lg border border-[#C3C6D1] bg-white hover:bg-slate-50 text-xs font-semibold text-[#424750] cursor-pointer">恢復角色預設</button>
                )}
                <button type="button" onClick={() => { setEditingOverride(false); setDraftOverride(null); }} className="h-9 px-3 rounded-lg border border-[#C3C6D1] bg-white hover:bg-slate-50 text-xs font-semibold text-[#424750] cursor-pointer">取消</button>
                <button
                  type="button"
                  onClick={() => {
                    if (!targetUser) return;
                    const nextOverrides = { ...userOverrides };
                    if (draftOverride && Object.keys(draftOverride).length > 0) nextOverrides[targetUser.id] = draftOverride;
                    else delete nextOverrides[targetUser.id];
                    setUserOverrides(nextOverrides);
                    localStorage.setItem(USER_PERM_OVERRIDE_KEY, JSON.stringify(nextOverrides));
                    setEditingOverride(false);
                    setDraftOverride(null);
                    setPermToast(`已儲存「${targetUser.name}」的個人權限微調`);
                  }}
                  className="h-9 px-4 rounded-lg bg-[#1E4F8A] hover:bg-[#163C6B] text-white text-xs font-semibold cursor-pointer"
                >
                  儲存帳號微調
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold text-[#424750]">選擇帳號：</span>
          <StitchSelect
            ariaLabel="選擇微調權限帳號"
            value={targetUser?.id ?? ""}
            onChange={(nextUserId) => { setSelectedUserId(nextUserId); setEditingOverride(false); setDraftOverride(null); }}
            className="w-72"
            buttonClassName="h-9 px-3 text-xs"
            options={users.map((u) => {
              const count = Object.keys(userOverrides[u.id] ?? {}).length;
              return { value: u.id, label: `${u.name}（${u.role}）${count > 0 ? ` · +${count} 微調` : ""}` };
            })}
          />
        </div>

        {targetUser && (
          <div className="border border-[#C3C6D1] rounded-lg overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F8F9FF] text-[#424750] text-xs border-b border-[#C3C6D1]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">頁面 / 路由</th>
                  <th className="px-4 py-2.5 font-semibold">操作權限項目</th>
                  <th className="px-4 py-2.5 font-semibold text-center whitespace-nowrap">角色預設 ({targetUser.role})</th>
                  <th className="px-4 py-2.5 font-semibold text-center whitespace-nowrap">此帳號實際權限</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C3C6D1]/50">
                {permissions.map((row) => {
                  const baseAllowed = row.roles[targetUser.role];
                  const activeMap = editingOverride ? (draftOverride ?? {}) : currentOverrides;
                  const hasOverride = Object.prototype.hasOwnProperty.call(activeMap, row.id);
                  const effective = hasOverride ? activeMap[row.id] : baseAllowed;
                  return (
                    <tr key={row.id} className="hover:bg-[#F8F9FF]">
                      <td className="px-4 py-2.5 font-semibold text-[#121C2A] whitespace-nowrap">{row.page}</td>
                      <td className="px-4 py-2.5 text-xs text-[#424750]">{row.action}</td>
                      <td className="px-4 py-2.5 text-center">
                        <input type="checkbox" checked={baseAllowed} disabled aria-label={`角色預設 ${targetUser.role}`} className="h-4 w-4 rounded border-[#C3C6D1] accent-[#1E4F8A] opacity-60 cursor-not-allowed" />
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <label className={`inline-flex items-center gap-2 ${editingOverride ? "cursor-pointer" : "cursor-not-allowed opacity-70"}`}>
                          <input
                            type="checkbox"
                            checked={effective}
                            disabled={!editingOverride}
                            onChange={() => {
                              if (!editingOverride) return;
                              const nextVal = !effective;
                              setDraftOverride((prev) => {
                                const userMap = { ...(prev ?? {}) };
                                if (nextVal === baseAllowed) delete userMap[row.id];
                                else userMap[row.id] = nextVal;
                                return userMap;
                              });
                            }}
                            className="w-4 h-4 rounded border-[#C3C6D1] text-[#1E4F8A] focus:ring-[#1E4F8A]"
                          />
                          {hasOverride && <span className="text-[11px] font-semibold text-[#1E4F8A]">已微調</span>}
                        </label>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmResetPerm}
        title="確認重設預設權限"
        description="確定要將所有角色的頁面與操作權限重設為系統預設值嗎？目前自訂的權限矩陣設定將會被覆蓋。"
        confirmLabel="確認重設"
        danger
        onConfirm={() => {
          setPermissions(DEFAULT_PERMISSIONS);
          localStorage.setItem(PERM_STORAGE_KEY, JSON.stringify(DEFAULT_PERMISSIONS));
          setConfirmResetPerm(false);
          setPermToast("已重設為系統預設權限矩陣");
        }}
        onCancel={() => setConfirmResetPerm(false)}
      />
    </div>
  );
}
