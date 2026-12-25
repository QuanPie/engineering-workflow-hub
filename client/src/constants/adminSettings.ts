import type { AccountUser, UserRole } from "../api";

export type RoleType = "管理員" | "工程主管" | "工程師" | "第三方" | "乙方承攬商";

export interface PermissionRow {
  id: string;
  page: string;
  action: string;
  roles: Record<RoleType, boolean>;
}

export const PERM_STORAGE_KEY = "eng_role_permissions_v1";
export const USER_PERM_OVERRIDE_KEY = "eng_user_permission_overrides_v1";

export type UserPermOverrides = Record<string, Record<string, boolean>>;

export const DEFAULT_PERMISSIONS: PermissionRow[] = [
  { id: "dash_view", page: "工程主管儀表板（/）", action: "檢視全場統計、逾期與卡關總覽", roles: { 管理員: true, 工程主管: true, 工程師: false, 第三方: false, 乙方承攬商: false } },
  { id: "cases_list", page: "Case 清單（/cases）", action: "檢視與篩選全部案件、批次選取", roles: { 管理員: true, 工程主管: true, 工程師: true, 第三方: false, 乙方承攬商: false } },
  { id: "case_edit_info", page: "案件詳情（/cases/:id）", action: "編輯「位置與區域」及「問題與處置說明」（關卡 1～3）", roles: { 管理員: true, 工程主管: true, 工程師: true, 第三方: false, 乙方承攬商: false } },
  { id: "case_gate1", page: "案件詳情（/cases/:id）", action: "關卡 1 確認簽核派工、退回補件、作廢、判定重複", roles: { 管理員: true, 工程主管: true, 工程師: false, 第三方: false, 乙方承攬商: false } },
  { id: "case_gate2", page: "案件詳情（/cases/:id）", action: "關卡 2 上傳／標註照片、登記與結束卡關", roles: { 管理員: true, 工程主管: true, 工程師: true, 第三方: false, 乙方承攬商: true } },
  { id: "case_gate3", page: "案件詳情（/cases/:id）", action: "關卡 3 內部驗證結案、退回重工（Rework）", roles: { 管理員: true, 工程主管: true, 工程師: false, 第三方: false, 乙方承攬商: false } },
  { id: "case_gate4", page: "案件詳情（/cases/:id）", action: "關卡 4 外部點交通過／未過登記", roles: { 管理員: true, 工程主管: true, 工程師: false, 第三方: false, 乙方承攬商: false } },
  { id: "quick_report", page: "快速回報（/report）", action: "新增缺失通報與照片標註", roles: { 管理員: true, 工程主管: true, 工程師: true, 第三方: true, 乙方承攬商: false } },
  { id: "my_tasks", page: "我的任務（/tasks & /submit）", action: "檢視個人待辦並提交內部驗證", roles: { 管理員: false, 工程主管: false, 工程師: true, 第三方: false, 乙方承攬商: true } },
  { id: "floorplan_map", page: "平面圖總覽（/map）", action: "檢視各樓層與區域進度分布", roles: { 管理員: true, 工程主管: true, 工程師: false, 第三方: false, 乙方承攬商: false } },
  { id: "admin_locations", page: "區域同步（/admin/locations）", action: "新增正式區域與綁定未對應案件", roles: { 管理員: true, 工程主管: true, 工程師: false, 第三方: false, 乙方承攬商: false } },
  { id: "admin_settings", page: "管理員設定（/admin）", action: "帳號角色管理與頁面權限管控", roles: { 管理員: true, 工程主管: false, 工程師: false, 第三方: false, 乙方承攬商: false } },
  { id: "third_party_portal", page: "第三方入口（/portal）", action: "檢視授權共享範圍案件進度", roles: { 管理員: false, 工程主管: false, 工程師: false, 第三方: true, 乙方承攬商: false } },
];

export type UiProfile = AccountUser["ui_profile"];

export interface UserRecord {
  id: string;
  name: string;
  account: string;
  role: RoleType;
  org: string;
  active: boolean;
  uiProfile: UiProfile;
  boundChannels: string[];
}

export const ROLE_TO_API: Record<RoleType, UserRole> = {
  管理員: "admin",
  工程主管: "pm",
  工程師: "engineer",
  第三方: "third_party",
  乙方承攬商: "contractor",
};

export const ROLE_FROM_API: Record<UserRole, RoleType> = {
  admin: "管理員",
  pm: "工程主管",
  engineer: "工程師",
  third_party: "第三方",
  contractor: "乙方承攬商",
};

export const toUserRecord = (u: AccountUser): UserRecord => ({
  id: u.id,
  name: u.display_name ?? u.login_id,
  account: u.login_id,
  role: ROLE_FROM_API[u.role],
  org: u.org ?? "未指定",
  active: u.status === "active",
  uiProfile: u.ui_profile,
  boundChannels: u.bound_channels ?? [],
});

export const PROFILE_OPTIONS = [
  { value: "restricted", label: "受限第三方入口" },
  { value: "engineer", label: "工程師介面（僅限派給自己的案件）" },
];

export interface AreaRecord {
  code: string;
  name: string;
  mapped: boolean;
}

export const INITIAL_AREAS: AreaRecord[] = [
  { code: "A-01", name: "一樓大廳東側", mapped: true },
  { code: "A-02", name: "一樓電梯廳", mapped: true },
  { code: "B-01", name: "地下室機房區", mapped: true },
  { code: "C-01", name: "二樓西側走廊", mapped: false },
];
