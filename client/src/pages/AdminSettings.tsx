import React, { useEffect, useState } from "react";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { StitchSelect } from "../components/StitchSelect";
import { useEscapeKey } from "../hooks/useEscapeKey";
import { createUser, listUsers, updateUser, type AccountUser, type UserRole } from "../api";

type RoleType = "管理員" | "工程主管" | "工程師" | "第三方";

interface PermissionRow {
  id: string;
  page: string;
  action: string;
  roles: Record<RoleType, boolean>;
}

const PERM_STORAGE_KEY = "eng_role_permissions_v1";
const USER_PERM_OVERRIDE_KEY = "eng_user_permission_overrides_v1";

type UserPermOverrides = Record<string, Record<string, boolean>>;

const DEFAULT_PERMISSIONS: PermissionRow[] = [
  {
    id: "dash_view",
    page: "工程主管儀表板（/）",
    action: "檢視全場統計、逾期與卡關總覽",
    roles: { 管理員: true, 工程主管: true, 工程師: false, 第三方: false },
  },
  {
    id: "cases_list",
    page: "Case 清單（/cases）",
    action: "檢視與篩選全部案件、批次選取",
    roles: { 管理員: true, 工程主管: true, 工程師: true, 第三方: false },
  },
  {
    id: "case_edit_info",
    page: "案件詳情（/cases/:id）",
    action: "編輯「位置與區域」及「問題與處置說明」（關卡 1～3）",
    roles: { 管理員: true, 工程主管: true, 工程師: true, 第三方: false },
  },
  {
    id: "case_gate1",
    page: "案件詳情（/cases/:id）",
    action: "關卡 1 確認簽核派工、退回補件、作廢、判定重複",
    roles: { 管理員: true, 工程主管: true, 工程師: false, 第三方: false },
  },
  {
    id: "case_gate2",
    page: "案件詳情（/cases/:id）",
    action: "關卡 2 上傳／標註照片、登記與結束卡關",
    roles: { 管理員: true, 工程主管: true, 工程師: true, 第三方: false },
  },
  {
    id: "case_gate3",
    page: "案件詳情（/cases/:id）",
    action: "關卡 3 內部驗證結案、退回重工（Rework）",
    roles: { 管理員: true, 工程主管: true, 工程師: false, 第三方: false },
  },
  {
    id: "case_gate4",
    page: "案件詳情（/cases/:id）",
    action: "關卡 4 外部點交通過／未過登記",
    roles: { 管理員: true, 工程主管: true, 工程師: false, 第三方: false },
  },
  {
    id: "quick_report",
    page: "快速回報（/report）",
    action: "新增缺失通報與照片標註",
    roles: { 管理員: true, 工程主管: true, 工程師: true, 第三方: true },
  },
  {
    id: "my_tasks",
    page: "我的任務（/tasks & /submit）",
    action: "檢視個人待辦並提交內部驗證",
    roles: { 管理員: false, 工程主管: false, 工程師: true, 第三方: false },
  },
  {
    id: "floorplan_map",
    page: "平面圖總覽（/map）",
    action: "檢視各樓層與區域進度分布",
    roles: { 管理員: true, 工程主管: true, 工程師: false, 第三方: false },
  },
  {
    id: "admin_locations",
    page: "區域同步（/admin/locations）",
    action: "新增正式區域與綁定未對應案件",
    roles: { 管理員: true, 工程主管: true, 工程師: false, 第三方: false },
  },
  {
    id: "admin_settings",
    page: "管理員設定（/admin）",
    action: "帳號角色管理與頁面權限管控",
    roles: { 管理員: true, 工程主管: false, 工程師: false, 第三方: false },
  },
  {
    id: "third_party_portal",
    page: "第三方入口（/portal）",
    action: "檢視授權共享範圍案件進度",
    roles: { 管理員: false, 工程主管: false, 工程師: false, 第三方: true },
  },
];

type UiProfile = AccountUser["ui_profile"];

interface UserRecord {
  id: string;
  name: string;
  account: string;
  role: RoleType;
  org: string;
  active: boolean;
  uiProfile: UiProfile;
}

const ROLE_TO_API: Record<RoleType, UserRole> = {
  管理員: "admin",
  工程主管: "pm",
  工程師: "engineer",
  第三方: "third_party",
};
const ROLE_FROM_API: Record<UserRole, RoleType> = {
  admin: "管理員",
  pm: "工程主管",
  engineer: "工程師",
  third_party: "第三方",
};

const toUserRecord = (u: AccountUser): UserRecord => ({
  id: u.id,
  name: u.display_name ?? u.login_id,
  account: u.login_id,
  role: ROLE_FROM_API[u.role],
  org: u.org ?? "未指定",
  active: u.status === "active",
  uiProfile: u.ui_profile,
});

const PROFILE_OPTIONS = [
  { value: "restricted", label: "受限第三方入口" },
  { value: "engineer", label: "工程師介面（僅限派給自己的案件）" },
];

interface AreaRecord {
  code: string;
  name: string;
  mapped: boolean;
}

const INITIAL_AREAS: AreaRecord[] = [
  { code: "A-01", name: "一樓大廳東側", mapped: true },
  { code: "A-02", name: "一樓電梯廳", mapped: true },
  { code: "B-01", name: "地下室機房區", mapped: true },
  { code: "C-01", name: "二樓西側走廊", mapped: false },
];

export default function AdminSettings({
  section = "users",
}: {
  section?: "users" | "areas" | "permissions";
}) {
  const tab = section;
  const [selectedUserId, setSelectedUserId] = useState<string>("eng_1");
  const [userOverrides, setUserOverrides] = useState<UserPermOverrides>(() => {
    try {
      const saved = localStorage.getItem(USER_PERM_OVERRIDE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      /* noop */
    }
    return {};
  });
  const [permissions, setPermissions] = useState<PermissionRow[]>(() => {
    try {
      const saved = localStorage.getItem(PERM_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      /* noop */
    }
    return DEFAULT_PERMISSIONS;
  });
  const [permToast, setPermToast] = useState<string | null>(null);

  useEffect(() => {
    if (!permToast) return;
    const t = window.setTimeout(() => setPermToast(null), 30000);
    return () => window.clearTimeout(t);
  }, [permToast]);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [newPassword, setNewPassword] = useState("");
  const [newProfile, setNewProfile] = useState<UiProfile>("restricted");
  const [editUserProfile, setEditUserProfile] = useState<UiProfile>("default");
  const [userError, setUserError] = useState<string | null>(null);

  const reloadUsers = async () => {
    try {
      setUsers((await listUsers()).map(toUserRecord));
    } catch (e: any) {
      setUserError(String(e?.message ?? e));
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
    } catch (e: any) {
      setUserError(String(e?.message ?? e));
      return false;
    }
  };
  const [roleFilter, setRoleFilter] = useState<string>("全部");
  const [newName, setNewName] = useState("");
  const [newAccount, setNewAccount] = useState("");
  const [newRole, setNewRole] = useState<RoleType>("工程師");
  const [newOrg, setNewOrg] = useState("我方工務組");
  const [toggleTarget, setToggleTarget] = useState<UserRecord | null>(null);
  const [editUserTarget, setEditUserTarget] = useState<UserRecord | null>(null);
  const [editUserName, setEditUserName] = useState("");
  const [editUserAccount, setEditUserAccount] = useState("");
  const [editUserRole, setEditUserRole] = useState<RoleType>("工程師");
  const [editUserOrg, setEditUserOrg] = useState("");
  const [editUserPassword, setEditUserPassword] = useState("");

  useEscapeKey(Boolean(editUserTarget), () => setEditUserTarget(null));

  const [areas, setAreas] = useState<AreaRecord[]>(INITIAL_AREAS);
  const [newAreaCode, setNewAreaCode] = useState("");
  const [newAreaName, setNewAreaName] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);

  const filteredUsers =
    roleFilter === "全部" ? users : users.filter((u) => u.role === roleFilter);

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

  const addArea = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAreaCode.trim() || !newAreaName.trim()) return;
    setAreas((prev) => [
      ...prev,
      { code: newAreaCode.trim(), name: newAreaName.trim(), mapped: false },
    ]);
    setNewAreaCode("");
    setNewAreaName("");
  };

  const SECTION_TITLE: Record<"users" | "areas" | "permissions", { title: string; desc: string }> = {
    users: {
      title: "使用者與帳號管理",
      desc: "新增系統帳號、指派角色與啟用／停用登入權限。",
    },
    areas: {
      title: "區域編號與 PDF/CAD 同步",
      desc: "上傳 PDF / CAD 平面圖並維護專案正式區域編號主檔。",
    },
    permissions: {
      title: "頁面與操作權限管控",
      desc: "設定各角色的預設基礎權限（Base），並可點選單一帳號進行個別微調。",
    },
  };

  const [editingOverride, setEditingOverride] = useState(false);
  const [draftOverride, setDraftOverride] = useState<Record<string, boolean> | null>(null);
  const [confirmResetPerm, setConfirmResetPerm] = useState(false);

  const handleSelectOverrideUser = (nextUserId: string) => {
    setSelectedUserId(nextUserId);
    setEditingOverride(false);
    setDraftOverride(null);
  };

  return (
    <div className="space-y-5 pb-12">
      <div>
        <h1 className="text-2xl font-bold text-[#121C2A]">{SECTION_TITLE[tab].title}</h1>
        <p className="text-sm text-[#424750]">{SECTION_TITLE[tab].desc}</p>
      </div>

      {tab === "users" ? (
        <div className="space-y-5">
          {/* 新增使用者表單 */}
          <form
            onSubmit={addUser}
            className="bg-white rounded-xl border border-[#C3C6D1] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-semibold text-[#121C2A] mb-1">姓名 *</label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="例如：李工程"
                className="w-full min-h-[44px] rounded-lg border border-[#C3C6D1] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#121C2A] mb-1">登入帳號 *</label>
              <input
                type="text"
                value={newAccount}
                onChange={(e) => setNewAccount(e.target.value)}
                placeholder="name@site.local"
                className="w-full min-h-[44px] rounded-lg border border-[#C3C6D1] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#121C2A] mb-1">角色</label>
              <StitchSelect
                ariaLabel="角色"
                value={newRole}
                onChange={(v) => setNewRole(v as RoleType)}
                buttonClassName="h-11 px-3 text-sm"
                options={[
                  { value: "管理員", label: "管理員" },
                  { value: "工程主管", label: "工程主管" },
                  { value: "工程師", label: "工程師" },
                  { value: "第三方", label: "第三方" },
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#121C2A] mb-1">所屬單位</label>
              <input
                type="text"
                value={newOrg}
                onChange={(e) => setNewOrg(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[#C3C6D1] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#121C2A] mb-1">初始密碼 *（至少 6 碼）</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[#C3C6D1] px-3 text-sm"
              />
            </div>
            {newRole === "第三方" && (
              <div>
                <label className="block text-xs font-semibold text-[#121C2A] mb-1">第三方介面</label>
                <StitchSelect
                  ariaLabel="第三方介面"
                  value={newProfile}
                  onChange={(v) => setNewProfile(v as UiProfile)}
                  buttonClassName="h-11 px-3 text-sm"
                  options={PROFILE_OPTIONS}
                />
              </div>
            )}
            <button
              type="submit"
              className="min-h-[44px] rounded-lg bg-[#1E4F8A] hover:bg-[#163C6B] text-white text-sm font-semibold px-4"
            >
              ＋ 新增帳號
            </button>
          </form>
          {userError && (
            <div className="rounded-lg border border-red-300 bg-red-50 text-[#BA1A1A] text-sm px-3 py-2">{userError}</div>
          )}

          {/* 角色篩選 + 帳號清單 */}
          <div className="bg-white rounded-xl border border-[#C3C6D1] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#C3C6D1] flex flex-wrap items-center justify-between gap-2 bg-[#F8F9FF]">
              <div className="flex flex-wrap gap-1.5">
                {["全部", "管理員", "工程主管", "工程師", "第三方"].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(r)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold border ${
                      roleFilter === r
                        ? "bg-[#1E4F8A] text-white border-[#1E4F8A]"
                        : "bg-white text-[#424750] border-[#C3C6D1]"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <span className="text-xs text-[#424750]">
                帳號不提供真刪除，僅支援「停用／啟用」（保留稽核軌跡）
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-[#C3C6D1] text-xs text-[#424750]">
                  <tr>
                    <th className="px-4 py-3">姓名</th>
                    <th className="px-4 py-3">登入帳號</th>
                    <th className="px-4 py-3">角色</th>
                    <th className="px-4 py-3">所屬單位</th>
                    <th className="px-4 py-3">狀態</th>
                    <th className="px-4 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-[#F8F9FF]">
                      <td className="px-4 py-3 font-semibold text-[#121C2A]">{u.name}</td>
                      <td className="px-4 py-3 font-mono-num text-[#424750]">{u.account}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold bg-[#EFF4FF] text-[#1E4F8A] border border-blue-200">
                          {u.role}
                        </span>
                        {u.role === "第三方" && (
                          <span className="ml-1.5 text-[11px] text-[#424750]">
                            {u.uiProfile === "engineer" ? "工程師介面" : "受限入口"}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#424750]">{u.org}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold ${
                            u.active
                              ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                              : "bg-neutral-100 text-neutral-500 border border-neutral-300"
                          }`}
                        >
                          {u.active ? "✓ 啟用中" : "✕ 已停用"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditUserTarget(u);
                              setEditUserName(u.name);
                              setEditUserAccount(u.account);
                              setEditUserRole(u.role);
                              setEditUserOrg(u.org);
                              setEditUserProfile(u.uiProfile);
                              setUserError(null);
                              setEditUserPassword("");
                            }}
                            className="px-3 py-1.5 rounded-md text-xs font-semibold border border-[#C3C6D1] bg-white hover:bg-slate-50 text-[#121C2A]"
                          >
                            編輯
                          </button>
                          <button
                            type="button"
                            onClick={() => setToggleTarget(u)}
                            className={`px-3 py-1.5 rounded-md text-xs font-semibold border ${
                              u.active
                                ? "border-red-300 text-[#BA1A1A] hover:bg-red-50"
                                : "border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                            }`}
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
        </div>
      ) : tab === "areas" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* 左側：區域編號與名稱清單 */}
          <div className="lg:col-span-5 bg-white rounded-xl border border-[#C3C6D1] p-4 space-y-4">
            <h2 className="text-base font-bold text-[#121C2A]">區域編號與名稱主檔</h2>
            <form onSubmit={addArea} className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={newAreaCode}
                onChange={(e) => setNewAreaCode(e.target.value)}
                placeholder="編號 (A-03)"
                className="min-h-[44px] rounded-lg border border-[#C3C6D1] px-2.5 text-sm font-mono-num"
              />
              <input
                type="text"
                value={newAreaName}
                onChange={(e) => setNewAreaName(e.target.value)}
                placeholder="區域名稱"
                className="min-h-[44px] rounded-lg border border-[#C3C6D1] px-2.5 text-sm"
              />
              <button
                type="submit"
                className="min-h-[44px] rounded-lg bg-[#1E4F8A] text-white text-sm font-semibold"
              >
                ＋ 新增
              </button>
            </form>

            <div className="divide-y divide-slate-100 border-t border-slate-100">
              {areas.map((a) => (
                <div key={a.code} className="py-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-mono-num font-bold text-[#1E4F8A] mr-2">{a.code}</span>
                    <span className="text-sm font-medium text-[#121C2A]">{a.name}</span>
                  </div>
                  <span
                    className={`text-xs px-2 py-0.5 rounded font-semibold ${
                      a.mapped
                        ? "bg-emerald-50 text-emerald-800"
                        : "bg-amber-50 text-amber-800"
                    }`}
                  >
                    {a.mapped ? "✓ 已標示圖面" : "○ 未標示"}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 右側：匯入 PDF / CAD 圖檔與漸層切片預覽 */}
          <div className="lg:col-span-7 bg-white rounded-xl border border-[#C3C6D1] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#121C2A]">
                  匯入 PDF / CAD 平面圖（自動漸層切片）
                </h2>
                <p className="text-xs text-[#424750]">
                  匯入後系統將建立軟邊界熱區，並支援微調中心點與範圍供工程主管總覽與工程師查找。
                </p>
              </div>
              <label className="min-h-[44px] px-4 rounded-lg bg-[#1E4F8A] hover:bg-[#163C6B] text-white text-sm font-semibold inline-flex items-center cursor-pointer">
                ＋ 匯入 PDF / CAD
                <input
                  type="file"
                  accept=".pdf,.dwg,.dxf,image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) setUploadedFileName(file.name);
                  }}
                />
              </label>
            </div>

            <div className="h-[320px] rounded-xl border-2 border-dashed border-[#C3C6D1] bg-[#F8F9FF] flex flex-col items-center justify-center p-6 text-center space-y-2">
              {uploadedFileName ? (
                <>
                  <div className="text-base font-bold text-[#1E4F8A]">
                    已載入圖檔：{uploadedFileName}
                  </div>
                  <p className="text-xs text-[#424750]">
                    已準備進行漸層區域切片同步，可前往「工程主管首頁 → 平面圖檢視」檢視即時熱區。
                  </p>
                </>
              ) : (
                <>
                  <div className="text-sm font-semibold text-[#121C2A]">
                    尚未匯入平面圖檔
                  </div>
                  <p className="text-xs text-[#424750]">
                    支援 PDF、DWG、DXF 或高解析度 PNG/JPG 底圖。
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.active ? "確認停用此帳號？" : "確認重新啟用此帳號？"}
        description={
          toggleTarget?.active
            ? `停用「${toggleTarget.name}（${toggleTarget.account}）」後，該使用者將無法登入，但歷史紀錄與稽核軌跡會完整保留。`
            : `確定要重新啟用「${toggleTarget?.name}」的登入權限？`
        }
        confirmLabel={toggleTarget?.active ? "確認停用" : "確認啟用"}
        danger={Boolean(toggleTarget?.active)}
        onConfirm={() => {
          if (!toggleTarget) return;
          void runUserAction(() =>
            updateUser(toggleTarget.id, { status: toggleTarget.active ? "disabled" : "active" }),
          );
          setToggleTarget(null);
        }}
        onCancel={() => setToggleTarget(null)}
      />

      {/* 編輯帳號 Pop-out 彈窗 */}
      {editUserTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditUserTarget(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (!editUserName.trim() || !editUserAccount.trim()) return;
              void runUserAction(
                () =>
                  updateUser(editUserTarget.id, {
                    display_name: editUserName.trim(),
                    org: editUserOrg.trim(),
                    role: ROLE_TO_API[editUserRole],
                    ui_profile: editUserRole === "第三方" ? editUserProfile : "default",
                    ...(editUserPassword ? { password: editUserPassword } : {}),
                  }),
                editUserPassword
                  ? `已更新「${editUserName.trim()}」帳號資訊並重設密碼`
                  : `已更新「${editUserName.trim()}」帳號資訊`,
              ).then((ok) => {
                if (ok) setEditUserTarget(null);
              });
            }}
            className="w-full max-w-md bg-white/90 backdrop-blur-md rounded-2xl p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-bold text-[#121C2A]">
              編輯帳號 — {editUserTarget.name}
            </h3>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-[#121C2A] mb-1">姓名 *</label>
                <input
                  type="text"
                  required
                  value={editUserName}
                  onChange={(e) => setEditUserName(e.target.value)}
                  className="w-full h-10 rounded-lg border border-[#C3C6D1] bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#121C2A] mb-1">登入帳號 *</label>
                <input
                  type="text"
                  required
                  readOnly
                  value={editUserAccount}
                  onChange={(e) => setEditUserAccount(e.target.value)}
                  className="w-full h-10 rounded-lg border border-[#C3C6D1] bg-white px-3 text-sm font-mono-num"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#121C2A] mb-1">角色</label>
                  <StitchSelect
                    ariaLabel="編輯角色"
                    value={editUserRole}
                    onChange={(v) => setEditUserRole(v as RoleType)}
                    options={[
                      { value: "管理員", label: "管理員" },
                      { value: "工程主管", label: "工程主管" },
                      { value: "工程師", label: "工程師" },
                      { value: "第三方", label: "第三方" },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#121C2A] mb-1">所屬單位</label>
                  <input
                    type="text"
                    value={editUserOrg}
                    onChange={(e) => setEditUserOrg(e.target.value)}
                    className="w-full h-10 rounded-lg border border-[#C3C6D1] bg-white px-3 text-sm"
                  />
                </div>
              </div>
              {editUserRole === "第三方" && (
                <div>
                  <label className="block text-xs font-semibold text-[#121C2A] mb-1">第三方介面</label>
                  <StitchSelect
                    ariaLabel="編輯第三方介面"
                    value={editUserProfile === "default" ? "restricted" : editUserProfile}
                    onChange={(v) => setEditUserProfile(v as UiProfile)}
                    options={PROFILE_OPTIONS}
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-[#121C2A] mb-1">
                  重設密碼（選填，留空則不變更）
                </label>
                <input
                  type="password"
                  value={editUserPassword}
                  onChange={(e) => setEditUserPassword(e.target.value)}
                  placeholder="輸入新密碼以重設..."
                  className="w-full h-10 rounded-lg border border-[#C3C6D1] bg-white px-3 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditUserTarget(null)}
                className="px-4 py-2 rounded-lg border border-[#C3C6D1] text-sm text-[#121C2A] hover:bg-slate-50"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#1E4F8A] hover:bg-[#163C6B] text-white text-sm font-semibold"
              >
                儲存變更
              </button>
            </div>
          </form>
        </div>
      )}

      {tab === "permissions" && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-[#C3C6D1] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#121C2A]">各頁面與操作權限管控矩陣</h2>
              <p className="text-xs text-[#424750] mt-0.5">
                依角色勾選各頁面與關卡的操作權限，設定後點擊「儲存權限設定」立即生效。
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetPerm(true)}
                className="h-10 px-3.5 rounded-lg border border-[#C3C6D1] bg-white hover:bg-slate-50 text-xs font-semibold text-[#121C2A] cursor-pointer"
              >
                重設預設
              </button>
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
                    <th key={r} className="px-4 py-3 font-semibold text-center whitespace-nowrap">
                      {r}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C3C6D1]/50">
                {permissions.map((row) => (
                  <tr key={row.id} className="hover:bg-[#F8F9FF]">
                    <td className="px-4 py-3 font-semibold text-[#121C2A] whitespace-nowrap">
                      {row.page}
                    </td>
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
                                  item.id === row.id
                                    ? {
                                        ...item,
                                        roles: {
                                          ...item.roles,
                                          [roleKey]: !item.roles[roleKey],
                                        },
                                      }
                                    : item,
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

          {/* 單一帳號權限微調（覆寫角色 Base） */}
          {(() => {
            const targetUser = users.find((u) => u.id === selectedUserId) ?? users[0];
            const currentOverrides = targetUser ? userOverrides[targetUser.id] ?? {} : {};
            const overrideCount = Object.keys(currentOverrides).length;
            return (
              <div className="bg-white rounded-xl border border-[#C3C6D1] p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#121C2A]">
                      單一帳號權限微調（覆寫角色預設 Base）
                    </h2>
                    <p className="text-xs text-[#424750] mt-0.5">
                      點選下方使用者帳號，可針對該帳號個別開啟或關閉特定頁面操作權限。
                    </p>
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
                          <button
                            type="button"
                            onClick={() => setDraftOverride({})}
                            className="h-9 px-3 rounded-lg border border-[#C3C6D1] bg-white hover:bg-slate-50 text-xs font-semibold text-[#424750] cursor-pointer"
                          >
                            恢復角色預設
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingOverride(false);
                            setDraftOverride(null);
                          }}
                          className="h-9 px-3 rounded-lg border border-[#C3C6D1] bg-white hover:bg-slate-50 text-xs font-semibold text-[#424750] cursor-pointer"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!targetUser) return;
                            const nextOverrides = { ...userOverrides };
                            if (draftOverride && Object.keys(draftOverride).length > 0) {
                              nextOverrides[targetUser.id] = draftOverride;
                            } else {
                              delete nextOverrides[targetUser.id];
                            }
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

                {/* 使用者選擇下拉選單 */}
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs font-semibold text-[#424750]">選擇帳號：</span>
                  <StitchSelect
                    ariaLabel="選擇微調權限帳號"
                    value={targetUser?.id ?? ""}
                    onChange={handleSelectOverrideUser}
                    className="w-72"
                    buttonClassName="h-9 px-3 text-xs"
                    options={users.map((u) => {
                      const count = Object.keys(userOverrides[u.id] ?? {}).length;
                      return {
                        value: u.id,
                        label: `${u.name}（${u.role}）${count > 0 ? ` · +${count} 微調` : ""}`,
                      };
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
                          <th className="px-4 py-2.5 font-semibold text-center whitespace-nowrap">
                            角色預設 ({targetUser.role})
                          </th>
                          <th className="px-4 py-2.5 font-semibold text-center whitespace-nowrap">
                            此帳號實際權限
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#C3C6D1]/50">
                        {permissions.map((row) => {
                          const baseAllowed = row.roles[targetUser.role];
                          const activeMap = editingOverride ? (draftOverride ?? {}) : currentOverrides;
                          const hasOverride = Object.prototype.hasOwnProperty.call(
                            activeMap,
                            row.id,
                          );
                          const effective = hasOverride ? activeMap[row.id] : baseAllowed;
                          return (
                            <tr key={row.id} className="hover:bg-[#F8F9FF]">
                              <td className="px-4 py-2.5 font-semibold text-[#121C2A] whitespace-nowrap">
                                {row.page}
                              </td>
                              <td className="px-4 py-2.5 text-xs text-[#424750]">{row.action}</td>
                              <td className="px-4 py-2.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={baseAllowed}
                                  disabled
                                  aria-label={`角色預設 ${targetUser.role}`}
                                  className="h-4 w-4 rounded border-[#C3C6D1] accent-[#1E4F8A] opacity-60 cursor-not-allowed"
                                />
                              </td>
                              <td className="px-4 py-2.5 text-center">
                                <label
                                  className={`inline-flex items-center gap-2 ${
                                    editingOverride ? "cursor-pointer" : "cursor-not-allowed opacity-70"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={effective}
                                    disabled={!editingOverride}
                                    onChange={() => {
                                      if (!editingOverride) return;
                                      const nextVal = !effective;
                                      setDraftOverride((prev) => {
                                        const userMap = { ...(prev ?? {}) };
                                        if (nextVal === baseAllowed) {
                                          delete userMap[row.id];
                                        } else {
                                          userMap[row.id] = nextVal;
                                        }
                                        return userMap;
                                      });
                                    }}
                                    className="w-4 h-4 rounded border-[#C3C6D1] text-[#1E4F8A] focus:ring-[#1E4F8A]"
                                  />
                                  {hasOverride && (
                                    <span className="text-[11px] font-semibold text-[#1E4F8A]">
                                      已微調
                                    </span>
                                  )}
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
            );
          })()}
        </div>
      )}

      {permToast && (
        <div
          role="status"
          className="fixed top-4 right-4 z-50 max-w-sm bg-white/90 backdrop-blur-md shadow-2xl rounded-2xl px-4 py-3 text-sm text-[#121C2A] flex items-center justify-between gap-3"
        >
          <span>{permToast}</span>
          <button
            type="button"
            onClick={() => setPermToast(null)}
            className="text-xs text-[#424750] hover:text-[#121C2A]"
          >
            關閉
          </button>
        </div>
      )}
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
