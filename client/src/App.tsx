import { useState, type ReactElement } from "react";
import { Routes, Route, Link, Navigate, useLocation, useParams } from "react-router-dom";
import { getRole, isExternalUser, logout, type UserRole } from "./api";
import Dashboard from "./pages/Dashboard";
import CaseList from "./pages/CaseList";
import CaseDetail from "./pages/CaseDetail";
import MyTasks from "./pages/MyTasks";
import QuickReport from "./pages/QuickReport";
import SubmitVerification from "./pages/SubmitVerification";
import EngineerDashboard from "./pages/EngineerDashboard";
import Login from "./pages/Login";
import AdminSettings from "./pages/AdminSettings";
import ContractorManagement from "./pages/ContractorManagement";
import ThirdPartyPortal from "./pages/ThirdPartyPortal";
import FloorplanOverview from "./pages/FloorplanOverview";
import LocationSync from "./pages/LocationSync";
import Feedback from "./pages/Feedback";
import ExperimentalMcpLlm from "./pages/ExperimentalMcpLlm";
import ExperimentalAiDispatch from "./pages/ExperimentalAiDispatch";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { FeedbackModal } from "./components/FeedbackModal";
import { RoleFlowDrawer } from "./components/RoleFlowDrawer";
import { useEscapeKey } from "./hooks/useEscapeKey";
import { LanguageSwitcher, useI18n } from "./i18n";

interface NavItem {
  to: string;
  icon: string;
  labelKey: string;
  roles: UserRole[];
  match: (p: string) => boolean;
  externalOk?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", icon: "home", labelKey: "nav.home", roles: ["pm", "admin"], match: (p) => p === "/" },
  { to: "/cases", icon: "assignment", labelKey: "nav.cases", roles: ["pm", "admin"], match: (p) => p.startsWith("/cases") },
  { to: "/map", icon: "map", labelKey: "nav.map", roles: ["pm", "admin"], match: (p) => p.startsWith("/map") },
  { to: "/engineer", icon: "engineering", labelKey: "nav.engineer", roles: ["engineer"], externalOk: true, match: (p) => p.startsWith("/engineer") },
  { to: "/tasks", icon: "task_alt", labelKey: "nav.tasks", roles: ["engineer"], match: (p) => p.startsWith("/tasks") },
  { to: "/report", icon: "add_circle", labelKey: "nav.report", roles: ["pm", "admin", "engineer"], externalOk: true, match: (p) => p.startsWith("/report") },
  { to: "/admin", icon: "settings", labelKey: "nav.admin", roles: ["admin", "pm"], match: (p) => p.startsWith("/admin") },
];

const ACTOR_DISPLAY_NAMES: Record<string, string> = {
  eng_1: "王大明",
  eng_2: "李小華",
  eng_3: "張志豪",
  eng_4: "陳建宏",
  eng_5: "林家豪",
  engineer: "王大明",
  pm_1: "陳專案",
  pm: "陳專案",
  admin_1: "系統管理員",
  admin: "系統管理員",
  third_party: "第三方單位",
};

function formatActorName(actor: string): string {
  return ACTOR_DISPLAY_NAMES[actor] ?? actor;
}

const ROLE_KEY: Record<UserRole, string> = {
  admin: "auth.role.admin",
  pm: "auth.role.pm",
  engineer: "auth.role.engineer",
  third_party: "auth.role.third_party",
};

function homeForRole(role: UserRole | null): string {
  if (!role) return "/login";
  if (role === "admin") return "/admin";
  if (role === "pm") return "/";
  if (role === "third_party") return "/portal";
  return "/engineer";
}

function RedirectToCaseDetail() {
  const { id } = useParams();
  return <Navigate to={id ? `/cases/${id}` : "/cases"} replace />;
}

function RequireRole({
  role,
  allowed,
  internalOnly = false,
  children,
}: {
  role: UserRole | null;
  allowed: UserRole[];
  internalOnly?: boolean;
  children: ReactElement;
}) {
  if (!role) return <Navigate to="/login" replace />;
  if (internalOnly && isExternalUser()) return <Navigate to={homeForRole(role)} replace />;
  if (!allowed.includes(role)) return <Navigate to={homeForRole(role)} replace />;
  return children;
}

function Sidebar({
  actor,
  displayName,
  role,
  onLogout,
  onOpenFlow,
  onOpenFeedback,
  onOpenProfile,
}: {
  actor: string;
  displayName?: string;
  role: UserRole | null;
  onLogout: () => void;
  onOpenFlow: () => void;
  onOpenFeedback: () => void;
  onOpenProfile: () => void;
}) {
  const loc = useLocation();
  const { t } = useI18n();
  const external = isExternalUser();
  const visibleItems = role
    ? NAV_ITEMS.filter((item) => item.roles.includes(role) && (!external || item.externalOk))
    : [];

  return (
    <aside className="hidden md:flex bg-surface border-r border-border flex-col w-64 h-full py-4 px-3 shrink-0">
      <div className="flex items-center gap-3 px-3 pb-4 mb-3 border-b border-border">
        <div className="w-9 h-9 rounded-lg bg-primary text-white flex items-center justify-center shrink-0">
          <span className="material-symbols-outlined text-[20px]">apartment</span>
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-ink truncate">{t("app.title")}</div>
          <div className="text-xs text-ink-muted">{role ? t(ROLE_KEY[role]) : ""}</div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto">
        {visibleItems
          .filter((item) => !(role === "admin" && item.to === "/map"))
          .map((item) => {
          const active = item.match(loc.pathname);
          if (item.to === "/admin") {
            const adminSubItems =
              role === "admin"
                ? [
                    { to: "/admin/users", label: "使用者與帳號管理", icon: "group" },
                    { to: "/admin/permissions", label: "頁面與操作權限", icon: "admin_panel_settings" },
                    { to: "/admin/contractors", label: "承包商管理與維護", icon: "engineering" },
                  ]
                : [{ to: "/admin/contractors", label: "承包商管理與維護", icon: "engineering" }];
            const isAdminSettingsActive =
              active && !loc.pathname.startsWith("/admin/areas") && !loc.pathname.startsWith("/admin/experimental");
            return (
              <SidebarAdminDropdown
                key={item.to}
                active={isAdminSettingsActive}
                pathname={loc.pathname}
                label={t(item.labelKey)}
                subItems={adminSubItems}
              />
            );
          }
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors duration-150 ${
                active
                  ? "bg-primary-light text-primary font-bold"
                  : "text-ink-muted hover:bg-surface-muted hover:text-ink font-medium"
              }`}
            >
              <span
                className="material-symbols-outlined text-[20px]"
                style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}
              >
                {item.icon}
              </span>
              <span>{t(item.labelKey)}</span>
            </Link>
          );
        })}
        {role === "admin" && (
          <SidebarAdminDropdown
            active={
              loc.pathname.startsWith("/admin/areas") ||
              loc.pathname.startsWith("/admin/experimental") ||
              loc.pathname.startsWith("/map")
            }
            pathname={loc.pathname}
            label={t("nav.experimentalGroup")}
            icon="science"
            subItems={[
              { to: "/admin/areas", label: t("nav.adminAreas"), icon: "architecture" },
              { to: "/map", label: t("nav.floorplanOverview"), icon: "map" },
              { to: "/admin/experimental/mcp-llm", label: t("nav.experimentalMcpLlm"), icon: "smart_toy" },
              { to: "/admin/experimental/ai-dispatch-assistant", label: t("nav.experimentalAiDispatch"), icon: "auto_awesome" },
            ]}
          />
        )}
      </nav>

      <div className="pt-2 px-2 space-y-2.5">
        <div className="flex items-center justify-between px-1 pb-2.5 border-b border-border">
          <span className="text-xs text-ink-muted">{t("common.language")}</span>
          <LanguageSwitcher compact />
        </div>
        {actor && (
          <button
            type="button"
            onClick={onOpenProfile}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors text-left"
          >
            <span className="material-symbols-outlined text-[18px]">account_circle</span>
            <span className="truncate">{`個人資料（${displayName || formatActorName(actor)}）`}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenFeedback}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors text-left"
        >
          <span className="material-symbols-outlined text-[18px]">feedback</span>
          <span>{t("nav.feedback")}</span>
        </button>
        <button
          type="button"
          onClick={onOpenFlow}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors"
        >
          <span className="material-symbols-outlined text-[18px]">help</span>
          <span>{t("nav.flowHelp")}</span>
        </button>
        {actor ? (
          <div className="px-1 pt-2.5 mt-1 border-t border-border/60">
            <button
              onClick={onLogout}
              className="w-full h-8 px-2.5 flex items-center justify-center rounded-lg text-xs font-medium border border-border bg-surface hover:bg-surface-muted text-ink transition-colors"
            >
              {t("auth.logout")}
            </button>
          </div>
        ) : (
          <Link
            to="/login"
            className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg text-sm font-semibold bg-primary hover:bg-primary-hover text-white transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]">login</span>
            <span>{t("auth.login")}</span>
          </Link>
        )}
      </div>
    </aside>
  );
}

function SidebarAdminDropdown({
  active,
  pathname,
  label,
  icon = "settings",
  subItems,
}: {
  active: boolean;
  pathname: string;
  label: string;
  icon?: string;
  subItems: { to: string; label: string; icon: string }[];
}) {
  const [open, setOpen] = useState(active);
  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm transition-colors duration-150 ${
          active
            ? "bg-primary-light text-primary font-bold"
            : "text-ink-muted hover:bg-surface-muted hover:text-ink font-medium"
        }`}
      >
        <span className="flex items-center gap-3">
          <span
            className="material-symbols-outlined text-[20px]"
            style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}
          >
            {icon}
          </span>
          <span>{label}</span>
        </span>
        <span className="material-symbols-outlined text-[18px]">
          {open ? "expand_less" : "expand_more"}
        </span>
      </button>
      {open && (
        <div className="pl-6 space-y-1">
          {subItems.map((sub) => {
            const subActive = pathname === sub.to;
            return (
              <Link
                key={sub.to}
                to={sub.to}
                className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors ${
                  subActive
                    ? "bg-primary-light/80 text-primary font-bold"
                    : "text-ink-muted hover:bg-surface-muted hover:text-ink font-medium"
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">{sub.icon}</span>
                <span className="truncate">{sub.label}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MobileHeader({
  actor,
  role,
}: {
  actor: string;
  role: UserRole | null;
}) {
  const { t } = useI18n();
  return (
    <header className="md:hidden bg-surface border-b border-border px-4 py-2.5 flex items-center justify-between sticky top-0 z-50 shrink-0 gap-2">
      <Link to={homeForRole(role)} className="flex items-center gap-2 font-bold text-primary text-sm min-w-0">
        <span className="material-symbols-outlined text-[20px] shrink-0">apartment</span>
        <span className="truncate">{t("app.shortTitle")}</span>
      </Link>
      <div className="flex items-center gap-1.5 shrink-0">
        <LanguageSwitcher compact />
      </div>
    </header>
  );
}

function MobileBottomNav({
  role,
  actor,
  onOpenFlow,
  onOpenFeedback,
  onOpenProfile,
  onRequestLogout,
}: {
  role: UserRole | null;
  actor: string;
  onOpenFlow: () => void;
  onOpenFeedback: () => void;
  onOpenProfile: () => void;
  onRequestLogout: () => void;
}) {
  const loc = useLocation();
  const { t } = useI18n();
  const [moreOpen, setMoreOpen] = useState(false);
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  useEscapeKey(moreOpen || adminMenuOpen, () => {
    setMoreOpen(false);
    setAdminMenuOpen(false);
  });
  if (!role) return null;

  // 手機底部導覽列最多 3 個主要項目 + 1 個「其他」擴充選單（PM 移除平面圖至「其他」）
  const primaryItems = NAV_ITEMS.filter((item) => {
    if (!item.roles.includes(role)) return false;
    if (isExternalUser() && !item.externalOk) return false;
    if (role === "pm" && item.to === "/map") return false;
    if (role === "admin" && (item.to === "/map" || item.to === "/report")) return false;
    return true;
  }).slice(0, 3);

  return (
    <>
      <nav
        aria-label="主導覽列"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface border-t border-border shadow-md flex justify-around items-stretch gap-1 px-2 py-1.5"
      >
        {primaryItems.map((item) => {
          const active =
            item.to === "/admin"
              ? item.match(loc.pathname) &&
                !loc.pathname.startsWith("/admin/areas") &&
                !loc.pathname.startsWith("/admin/experimental")
              : item.match(loc.pathname);
          if (item.to === "/admin") {
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setAdminMenuOpen((v) => !v);
                }}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center rounded-lg px-1.5 py-2 min-h-[60px] transition-colors ${
                  active || adminMenuOpen
                    ? "bg-primary-light text-primary font-semibold"
                    : "text-ink-muted hover:bg-surface-muted"
                }`}
              >
                <span
                  className="material-symbols-outlined text-[22px] leading-none shrink-0"
                  style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}
                >
                  {item.icon}
                </span>
                <span className="text-[11px] leading-[1.25] font-medium mt-1 w-full text-center line-clamp-2 break-words">
                  {t(item.labelKey)}
                </span>
              </button>
            );
          }
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? "page" : undefined}
              onClick={() => {
                setMoreOpen(false);
                setAdminMenuOpen(false);
              }}
              className={`flex-1 min-w-0 flex flex-col items-center justify-center rounded-lg px-1.5 py-2 min-h-[60px] transition-colors ${
                active
                  ? "bg-primary-light text-primary font-semibold"
                  : "text-ink-muted hover:bg-surface-muted"
              }`}
            >
              <span
                className="material-symbols-outlined text-[22px] leading-none shrink-0"
                style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}
              >
                {item.icon}
              </span>
              <span className="text-[11px] leading-[1.25] font-medium mt-1 w-full text-center line-clamp-2 break-words">
                {t(item.labelKey)}
              </span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => {
            setAdminMenuOpen(false);
            setMoreOpen((v) => !v);
          }}
          className="flex-1 min-w-0 flex flex-col items-center justify-center rounded-lg px-1.5 py-2 min-h-[60px] transition-colors text-ink-muted hover:bg-surface-muted active:bg-surface-muted"
        >
          <span className="material-symbols-outlined text-[22px] leading-none shrink-0">more_horiz</span>
          <span className="text-[11px] leading-[1.25] font-medium mt-1 w-full text-center line-clamp-2 break-words">
            {t("nav.more")}
          </span>
        </button>
      </nav>

      {adminMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-30 bg-ink/40 flex items-end"
          onClick={() => setAdminMenuOpen(false)}
        >
          <div
            className="w-full bg-surface border-t border-border rounded-t-2xl p-4 pb-20 space-y-2 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-xs font-semibold text-ink-muted px-2 pb-1">後台設定</div>
            <Link
              to="/admin/users"
              onClick={() => setAdminMenuOpen(false)}
              className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink"
            >
              <span className="material-symbols-outlined text-[20px] text-primary">group</span>
              <span>使用者與帳號管理</span>
            </Link>
            <Link
              to="/admin/permissions"
              onClick={() => setAdminMenuOpen(false)}
              className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink"
            >
              <span className="material-symbols-outlined text-[20px] text-primary">admin_panel_settings</span>
              <span>頁面與操作權限</span>
            </Link>
            <Link
              to="/admin/contractors"
              onClick={() => setAdminMenuOpen(false)}
              className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink"
            >
              <span className="material-symbols-outlined text-[20px] text-primary">engineering</span>
              <span>承包商管理與維護</span>
            </Link>
          </div>
        </div>
      )}

      {moreOpen && (
        <div
          className="md:hidden fixed inset-0 z-30 bg-ink/40 flex items-end"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full bg-surface border-t border-border rounded-t-2xl p-4 pb-20 space-y-2 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-xs font-semibold text-ink-muted px-2 pb-1">其他功能</div>
            {role === "pm" && (
              <Link
                to="/map"
                onClick={() => setMoreOpen(false)}
                className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink"
              >
                <span className="material-symbols-outlined text-[20px] text-primary">map</span>
                <span>平面圖總覽</span>
              </Link>
            )}
            {role === "pm" && (
              <Link
                to="/admin/contractors"
                onClick={() => setMoreOpen(false)}
                className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink"
              >
                <span className="material-symbols-outlined text-[20px] text-primary">engineering</span>
                <span>承包商管理與維護</span>
              </Link>
            )}
            {role === "admin" && (
              <>
                <Link
                  to="/admin/areas"
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink"
                >
                  <span className="material-symbols-outlined text-[20px] text-primary">science</span>
                  <span>{t("experimental.badge")}：{t("nav.adminAreas")}</span>
                </Link>
                <Link
                  to="/map"
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink"
                >
                  <span className="material-symbols-outlined text-[20px] text-primary">map</span>
                  <span>{t("experimental.badge")}：{t("nav.floorplanOverview")}</span>
                </Link>
                <Link
                  to="/admin/experimental/mcp-llm"
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink"
                >
                  <span className="material-symbols-outlined text-[20px] text-primary">smart_toy</span>
                  <span>{t("experimental.badge")}：{t("nav.experimentalMcpLlm")}</span>
                </Link>
                <Link
                  to="/admin/experimental/ai-dispatch-assistant"
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink"
                >
                  <span className="material-symbols-outlined text-[20px] text-primary">auto_awesome</span>
                  <span>{t("experimental.badge")}：{t("nav.experimentalAiDispatch")}</span>
                </Link>
              </>
            )}
            {actor && (
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenProfile();
                }}
                className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink text-left"
              >
                <span className="material-symbols-outlined text-[20px] text-primary">account_circle</span>
                <span className="truncate">{`個人資料（${formatActorName(actor)}）`}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onOpenFeedback();
              }}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink text-left"
            >
              <span className="material-symbols-outlined text-[20px] text-primary">feedback</span>
              <span>{t("nav.feedback")}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onOpenFlow();
              }}
              className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink text-left"
            >
              <span className="material-symbols-outlined text-[20px] text-primary">help</span>
              <span>{t("nav.flowHelp")}</span>
            </button>
            {actor ? (
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onRequestLogout();
                }}
                className="w-full flex items-center gap-3 px-3 py-3 border-t border-border/60 mt-1 hover:bg-danger-bg/40 text-sm font-semibold text-danger text-left"
              >
                <span className="material-symbols-outlined text-[20px]">logout</span>
                <span>{t("auth.logout")}</span>
              </button>
            ) : (
              <Link
                to="/login"
                onClick={() => setMoreOpen(false)}
                className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-semibold text-primary border-t border-border/60 mt-1 pt-3"
              >
                <span className="material-symbols-outlined text-[20px]">login</span>
                <span>{t("auth.signIn")}</span>
              </Link>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default function App() {
  const loc = useLocation();
  const [actor] = useState<string>(() => localStorage.getItem("eng_actor") ?? "");
  const [displayName] = useState<string>(() => localStorage.getItem("eng_display_name") ?? "");
  const [role] = useState<UserRole | null>(() => getRole());
  const { t } = useI18n();
  const [flowOpen, setFlowOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const doLogout = async () => {
    try { await logout(); } catch { /* noop */ }
    window.location.href = "/login";
  };

  if (loc.pathname === "/login") {
    return (
      <div className="min-h-screen bg-canvas text-ink">
        <Routes>
          <Route path="/login" element={<Login />} />
        </Routes>
      </div>
    );
  }

  if (loc.pathname === "/portal" || loc.pathname === "/third-party") {
    return (
      <div className="min-h-screen bg-canvas text-ink">
        <Routes>
          <Route path="/portal" element={<ThirdPartyPortal />} />
          <Route path="/third-party" element={<ThirdPartyPortal />} />
        </Routes>
      </div>
    );
  }

  // 第三方角色僅能進入 /portal、/third-party 與 /report（快速通報，不含內部側邊欄）
  if (role === "third_party") {
    if (loc.pathname === "/report") {
      return (
        <div className="min-h-screen bg-canvas text-ink">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 pb-12 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
                  角色：第三方（通報將送交工程主管審核）
                </span>
                <button
                  type="button"
                  onClick={doLogout}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-border bg-surface hover:bg-surface-muted text-ink transition-colors"
                >
                  登出
                </button>
              </div>
            </div>
            <QuickReport />
          </div>
        </div>
      );
    }
    return <Navigate to="/portal" replace />;
  }

  // 免登入的第三方受限入口：僅開放缺失通報
  if (!role && loc.pathname === "/report") {
    return (
      <div className="min-h-screen bg-canvas text-ink">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 pb-12 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="px-2.5 py-0.5 rounded-md text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
              訪客通報（將送交工程主管審核）
            </span>
          </div>
          <QuickReport />
        </div>
      </div>
    );
  }

  // 未登入一律導向登入頁
  if (!role) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="min-h-screen md:h-screen md:overflow-hidden bg-canvas text-ink flex flex-col md:flex-row">
      <Sidebar
        actor={actor}
        displayName={displayName}
        role={role}
        onLogout={() => setLogoutConfirmOpen(true)}
        onOpenFlow={() => setFlowOpen(true)}
        onOpenFeedback={() => setFeedbackOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
      />
      <MobileHeader actor={actor} role={role} />
      <main className="flex-1 min-w-0 overflow-y-auto">
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
          <Routes>
            <Route
              path="/"
              element={
                <RequireRole role={role} allowed={["pm", "admin"]}>
                  <Dashboard />
                </RequireRole>
              }
            />
            <Route
              path="/map"
              element={
                <RequireRole role={role} allowed={["pm", "admin"]}>
                  <FloorplanOverview />
                </RequireRole>
              }
            />
            <Route
              path="/cases"
              element={
                <RequireRole role={role} allowed={["pm", "admin"]}>
                  <CaseList />
                </RequireRole>
              }
            />
            <Route
              path="/handovers"
              element={<Navigate to="/cases" replace />}
            />
            <Route
              path="/cases/:id"
              element={
                <RequireRole role={role} allowed={["pm", "admin", "engineer"]} internalOnly>
                  <CaseDetail />
                </RequireRole>
              }
            />
            <Route
              path="/cases/:id/pm"
              element={<RedirectToCaseDetail />}
            />
            <Route
              path="/cases/:id/submit"
              element={
                <RequireRole role={role} allowed={["pm", "admin", "engineer"]} internalOnly>
                  <SubmitVerification />
                </RequireRole>
              }
            />
            <Route
              path="/tasks"
              element={
                <RequireRole role={role} allowed={["engineer", "pm", "admin"]} internalOnly>
                  <MyTasks />
                </RequireRole>
              }
            />
            <Route
              path="/engineer"
              element={
                <RequireRole role={role} allowed={["engineer", "pm", "admin"]}>
                  <EngineerDashboard />
                </RequireRole>
              }
            />
            <Route
              path="/admin"
              element={
                <RequireRole role={role} allowed={["admin"]}>
                  <Navigate to="/admin/users" replace />
                </RequireRole>
              }
            />
            <Route
              path="/admin/users"
              element={
                <RequireRole role={role} allowed={["admin"]}>
                  <AdminSettings section="users" />
                </RequireRole>
              }
            />
            <Route
              path="/admin/areas"
              element={
                <RequireRole role={role} allowed={["admin"]}>
                  <AdminSettings section="areas" />
                </RequireRole>
              }
            />
            <Route
              path="/admin/permissions"
              element={
                <RequireRole role={role} allowed={["admin"]}>
                  <AdminSettings section="permissions" />
                </RequireRole>
              }
            />
            <Route
              path="/admin/contractors"
              element={
                <RequireRole role={role} allowed={["admin", "pm"]}>
                  <ContractorManagement />
                </RequireRole>
              }
            />
            <Route
              path="/admin/locations"
              element={
                <RequireRole role={role} allowed={["pm", "admin"]}>
                  <LocationSync />
                </RequireRole>
              }
            />
            <Route
              path="/report"
              element={
                <RequireRole role={role} allowed={["pm", "admin", "engineer"]}>
                  <QuickReport />
                </RequireRole>
              }
            />
            <Route
              path="/feedback"
              element={
                <RequireRole role={role} allowed={["pm", "admin", "engineer"]} internalOnly>
                  <Feedback />
                </RequireRole>
              }
            />
            <Route
              path="/admin/experimental/mcp-llm"
              element={
                <RequireRole role={role} allowed={["admin"]}>
                  <ExperimentalMcpLlm />
                </RequireRole>
              }
            />
            <Route
              path="/admin/experimental/ai-dispatch-assistant"
              element={
                <RequireRole role={role} allowed={["admin"]}>
                  <ExperimentalAiDispatch />
                </RequireRole>
              }
            />
            <Route path="*" element={<Navigate to={homeForRole(role)} replace />} />
          </Routes>
        </div>
      </main>
      <MobileBottomNav
        role={role}
        actor={actor}
        onOpenFlow={() => setFlowOpen(true)}
        onOpenFeedback={() => setFeedbackOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
        onRequestLogout={() => setLogoutConfirmOpen(true)}
      />
      <RoleFlowDrawer open={flowOpen} onClose={() => setFlowOpen(false)} />
      {profileOpen && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setProfileOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="個人資料"
            className="bg-surface border border-border rounded-xl max-w-md w-full p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary">badge</span>
                <h2 className="text-base font-bold text-ink">個人資料</h2>
              </div>
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                aria-label="關閉"
                className="text-ink-muted hover:text-ink"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between py-1.5 border-b border-border/60">
                <span className="text-ink-muted">帳號</span>
                <span className="font-mono-num text-ink">
                  {actor.includes("@") ? actor : `${actor}@localhost.com`}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-border/60">
                <span className="text-ink-muted">使用者名稱</span>
                <span className="font-semibold text-ink">{formatActorName(actor)}</span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-ink-muted">角色類型</span>
                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-primary-light text-primary">
                  {role ? t(ROLE_KEY[role]) : "未指定"}
                </span>
              </div>
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                className="px-4 py-2 rounded-lg bg-primary text-white text-xs font-semibold hover:bg-primary-hover"
              >
                關閉
              </button>
            </div>
          </div>
        </div>
      )}
      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
      <ConfirmDialog
        open={logoutConfirmOpen}
        title="確認登出系統？"
        description="登出後需重新選擇或登入帳號才能繼續操作。"
        confirmLabel="確認登出"
        danger
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          doLogout();
        }}
      />
    </div>
  );
}
