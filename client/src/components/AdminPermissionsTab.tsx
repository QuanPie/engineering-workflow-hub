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
import { SortableTh } from "./SortableTh";
import { sortRows, useTableSort } from "../hooks/useTableSort";

type MatrixSortKey = "page" | "action" | RoleType;
type OverrideSortKey = "page" | "action" | "base" | "effective";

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
  const matrixSort = useTableSort<MatrixSortKey>();
  const overrideSort = useTableSort<OverrideSortKey>();

  const targetUser = users.find((u) => u.id === selectedUserId) ?? users[0];
  const currentOverrides = targetUser ? userOverrides[targetUser.id] ?? {} : {};
  const activeOverrideMap = editingOverride ? (draftOverride ?? {}) : currentOverrides;

  const sortedMatrix = sortRows(permissions, matrixSort.sortKey, matrixSort.sortDir, (row, key) => {
    if (key === "page") return row.page;
    if (key === "action") return row.action;
    return row.roles[key] ? 1 : 0;
  });

  const sortedOverrideRows = targetUser
    ? sortRows(permissions, overrideSort.sortKey, overrideSort.sortDir, (row, key) => {
        if (key === "page") return row.page;
        if (key === "action") return row.action;
        const baseAllowed = row.roles[targetUser.role];
        if (key === "base") return baseAllowed ? 1 : 0;
        const hasOverride = Object.prototype.hasOwnProperty.call(activeOverrideMap, row.id);
        return (hasOverride ? activeOverrideMap[row.id] : baseAllowed) ? 1 : 0;
      })
    : [];

  return (
    <div className="space-y-4">
      <div className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold tracking-[-0.015em] text-ink">各頁面與操作權限管控矩陣</h2>
          <p className="text-xs text-ink-muted mt-0.5">依角色勾選各頁面與關卡的操作權限，設定後點擊「儲存權限設定」立即生效。</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setConfirmResetPerm(true)} className="h-10 px-3.5 rounded-2xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink transition-colors cursor-pointer">重設預設</button>
          <button
            type="button"
            onClick={() => {
              localStorage.setItem(PERM_STORAGE_KEY, JSON.stringify(permissions));
              setPermToast("已儲存頁面與操作權限設定");
            }}
            className="h-10 px-4 rounded-2xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98]"
          >
            儲存權限設定
          </button>
        </div>
      </div>

      <div className="bg-surface rounded-3xl border border-border/80 apple-shadow-card overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-surface-muted text-ink-muted text-xs border-b border-border">
            <tr>
              <SortableTh sortKey="page" activeKey={matrixSort.sortKey} sortDir={matrixSort.sortDir} onToggle={matrixSort.toggleSort} label="頁面 / 路由" className="px-4 py-3 font-semibold whitespace-nowrap" />
              <SortableTh sortKey="action" activeKey={matrixSort.sortKey} sortDir={matrixSort.sortDir} onToggle={matrixSort.toggleSort} label="操作權限項目" className="px-4 py-3 font-semibold min-w-[220px] whitespace-nowrap" />
              {(["管理員", "工程主管", "工程師", "第三方"] as RoleType[]).map((r) => (
                <SortableTh key={r} sortKey={r} activeKey={matrixSort.sortKey} sortDir={matrixSort.sortDir} onToggle={matrixSort.toggleSort} label={r} align="center" className="px-4 py-3 font-semibold text-center whitespace-nowrap" />
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {sortedMatrix.map((row) => (
              <tr key={row.id} className="hover:bg-surface-muted/40">
                <td className="px-4 py-3 font-semibold text-ink whitespace-nowrap">{row.page}</td>
                <td className="px-4 py-3 text-xs text-ink-muted">{row.action}</td>
                {(["管理員", "工程主管", "工程師", "第三方"] as RoleType[]).map((roleKey) => {
                  const locked = row.id === "admin_settings" && roleKey === "管理員";
                  return (
                    <td key={roleKey} className="px-4 py-3 text-center align-middle">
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
                        className="block mx-auto w-4 h-4 rounded-xl border-border accent-primary focus:ring-primary cursor-pointer disabled:opacity-50"
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-surface rounded-3xl border border-border/80 apple-shadow-card p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold tracking-[-0.015em] text-ink">單一帳號權限微調（覆寫角色預設 Base）</h2>
            <p className="text-xs text-ink-muted mt-0.5">點選下方使用者帳號，可針對該帳號個別開啟或關閉特定頁面操作權限。</p>
          </div>
          <div className="flex items-center gap-2">
            {!editingOverride ? (
              <button
                type="button"
                onClick={() => {
                  setDraftOverride({ ...(userOverrides[targetUser?.id ?? ""] ?? {}) });
                  setEditingOverride(true);
                }}
                className="h-9 px-4 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink transition-colors cursor-pointer"
              >
                編輯微調
              </button>
            ) : (
              <>
                {targetUser && Object.keys(draftOverride ?? {}).length > 0 && (
                  <button type="button" onClick={() => setDraftOverride({})} className="h-9 px-3 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink-muted transition-colors cursor-pointer">恢復角色預設</button>
                )}
                <button type="button" onClick={() => { setEditingOverride(false); setDraftOverride(null); }} className="h-9 px-3 rounded-xl border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-ink-muted transition-colors cursor-pointer">取消</button>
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
                  className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white text-xs font-semibold transition-[background-color,transform] apple-ease active:scale-[0.98] cursor-pointer"
                >
                  儲存帳號微調
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold text-ink-muted">選擇帳號：</span>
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
          <div className="border border-border rounded-2xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-canvas text-ink-muted text-xs border-b border-border">
                <tr>
                  <SortableTh sortKey="page" activeKey={overrideSort.sortKey} sortDir={overrideSort.sortDir} onToggle={overrideSort.toggleSort} label="頁面 / 路由" className="px-4 py-2.5 font-semibold whitespace-nowrap" />
                  <SortableTh sortKey="action" activeKey={overrideSort.sortKey} sortDir={overrideSort.sortDir} onToggle={overrideSort.toggleSort} label="操作權限項目" className="px-4 py-2.5 font-semibold whitespace-nowrap" />
                  <SortableTh sortKey="base" activeKey={overrideSort.sortKey} sortDir={overrideSort.sortDir} onToggle={overrideSort.toggleSort} label={`角色預設 (${targetUser.role})`} align="center" className="px-4 py-2.5 font-semibold text-center whitespace-nowrap" />
                  <SortableTh sortKey="effective" activeKey={overrideSort.sortKey} sortDir={overrideSort.sortDir} onToggle={overrideSort.toggleSort} label="此帳號實際權限" align="center" className="px-4 py-2.5 font-semibold text-center whitespace-nowrap" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {sortedOverrideRows.map((row) => {
                  const baseAllowed = row.roles[targetUser.role];
                  const activeMap = activeOverrideMap;
                  const hasOverride = Object.prototype.hasOwnProperty.call(activeMap, row.id);
                  const effective = hasOverride ? activeMap[row.id] : baseAllowed;
                  return (
                    <tr key={row.id} className="hover:bg-surface-muted/40">
                      <td className="px-4 py-2.5 font-semibold text-ink whitespace-nowrap">{row.page}</td>
                      <td className="px-4 py-2.5 text-xs text-ink-muted">{row.action}</td>
                      <td className="px-4 py-2.5 text-center align-middle">
                        <input type="checkbox" checked={baseAllowed} disabled aria-label={`角色預設 ${targetUser.role}`} className="block mx-auto h-4 w-4 rounded-xl border-border accent-primary opacity-60 cursor-not-allowed" />
                      </td>
                      <td className="px-4 py-2.5 text-center align-middle">
                        <label className={`inline-flex items-center justify-center gap-2 ${editingOverride ? "cursor-pointer" : "cursor-not-allowed opacity-70"}`}>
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
                            className="w-4 h-4 rounded-xl border-border accent-primary focus:ring-primary"
                          />
                          {hasOverride && <span className="text-[11px] font-semibold text-primary">已微調</span>}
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
