import { lazy, Suspense, useEffect, useState, type ReactElement } from "react";
import { Routes, Route, Navigate, matchPath, useLocation, useParams } from "react-router-dom";
import {
  getCachedAvatarConfig,
  getMe,
  getRole,
  isExternalUser,
  logout,
  saveCachedAvatarConfig,
  type UserRole,
} from "./api";
import type { AvatarConfig } from "./config/avatarCatalog";
import { MobileBottomNav, MobileHeader } from "./components/AppMobileNav";
import { Sidebar } from "./components/AppSidebar";
import type { AvatarToastPayload } from "./components/AvatarPickerModal";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { AlertToast } from "./components/AlertToast";
import { FeedbackModal } from "./components/FeedbackModal";
import { OfflineDraftBanner } from "./components/OfflineDraftBanner";
import { ProfileModal } from "./components/profile/ProfileModal";
import { RoleFlowDrawer } from "./components/RoleFlowDrawer";
import { homeForRole } from "./constants/navigation";
import { useI18n } from "./i18n";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const CaseList = lazy(() => import("./pages/CaseList"));
const HandoversPage = lazy(() => import("./pages/HandoversPage"));
const CaseDetail = lazy(() => import("./pages/CaseDetail"));
const MyTasks = lazy(() => import("./pages/MyTasks"));
const QuickReport = lazy(() => import("./pages/QuickReport"));
const SubmitVerification = lazy(() => import("./pages/SubmitVerification"));
const EngineerDashboard = lazy(() => import("./pages/EngineerDashboard"));
const Login = lazy(() => import("./pages/Login"));
const AdminSettings = lazy(() => import("./pages/AdminSettings"));
const AdminBotSettings = lazy(() => import("./pages/AdminBotSettings"));
const AdminAutomationSettings = lazy(() => import("./pages/AdminAutomationSettings"));
const ContractorManagement = lazy(() => import("./pages/ContractorManagement"));
const ThirdPartyPortal = lazy(() => import("./pages/ThirdPartyPortal"));
const FloorplanOverview = lazy(() => import("./pages/FloorplanOverview"));
const LocationSync = lazy(() => import("./pages/LocationSync"));
const AdminFeedback = lazy(() => import("./pages/AdminFeedback"));
const ExperimentalMcpLlm = lazy(() => import("./pages/ExperimentalMcpLlm"));
const McpProposalPage = lazy(() => import("./pages/McpProposalPage"));

const PageFallback = <div className="p-8 text-center text-sm text-ink-muted">載入中...</div>;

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

export default function App() {
  const loc = useLocation();
  const [actor] = useState<string>(() => localStorage.getItem("eng_actor") ?? "");
  const [displayName] = useState<string>(() => localStorage.getItem("eng_display_name") ?? "");
  const [role] = useState<UserRole | null>(() => getRole());
  const [avatarConfig, setAvatarConfig] = useState<AvatarConfig | null>(() =>
    getCachedAvatarConfig(),
  );
  const { t } = useI18n();
  const [flowOpen, setFlowOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [botToast, setBotToast] = useState<string | null>(null);
  const [avatarToast, setAvatarToast] = useState<AvatarToastPayload | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  useEffect(() => {
    if (!actor || loc.pathname === "/login") return;
    let active = true;
    getMe()
      .then((res) => {
        if (!active) return;
        const next = res.data.avatar_config ?? null;
        setAvatarConfig(next);
        saveCachedAvatarConfig(next);
      })
      .catch(() => {
        /* ignore background hydration failure */
      });
    return () => {
      active = false;
    };
  }, [actor, loc.pathname]);

  const handleAvatarChange = (next: AvatarConfig | null) => {
    setAvatarConfig(next);
    saveCachedAvatarConfig(next);
  };

  const doLogout = async () => {
    try { await logout(); } catch { /* noop */ }
    window.location.href = "/login";
  };

  if (loc.pathname === "/login") {
    return (
      <div className="min-h-[100dvh] bg-canvas text-ink">
        <Suspense fallback={PageFallback}>
          <Routes>
            <Route path="/login" element={<Login />} />
          </Routes>
        </Suspense>
      </div>
    );
  }

  if (loc.pathname === "/third-party") {
    return <Navigate to="/portal" replace />;
  }

  if (loc.pathname === "/portal") {
    if (!role) return <Navigate to="/login" replace />;
    return (
      <div className="min-h-[100dvh] bg-canvas text-ink">
        <Suspense fallback={PageFallback}>
          <Routes>
            <Route path="/portal" element={<ThirdPartyPortal />} />
          </Routes>
        </Suspense>
      </div>
    );
  }

  if (role === "third_party") {
    if (loc.pathname === "/report") {
      return (
        <div className="min-h-[100dvh] bg-canvas text-ink">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 pb-12 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold border bg-warning-bg text-warning border-warning-border">
                  角色：第三方（通報將送交工程主管審核）
                </span>
                <button type="button" onClick={doLogout} className="px-3 py-1.5 rounded-xl text-xs font-medium border border-border bg-surface hover:bg-surface-muted text-ink transition-colors">
                  登出
                </button>
              </div>
            </div>
            <OfflineDraftBanner />
            <Suspense fallback={PageFallback}>
              <QuickReport />
            </Suspense>
          </div>
        </div>
      );
    }
    return <Navigate to="/portal" replace />;
  }

  if (!role) {
    return <Navigate to="/login" replace />;
  }

  const hideMobileBottomNav = Boolean(matchPath("/cases/:id", loc.pathname));

  return (
    <div className="min-h-[100dvh] md:h-[100dvh] md:overflow-hidden bg-canvas text-ink flex flex-col md:flex-row">
      <Sidebar
        actor={actor}
        displayName={displayName}
        role={role}
        avatarConfig={avatarConfig}
        onLogout={() => setLogoutConfirmOpen(true)}
        onOpenFlow={() => setFlowOpen(true)}
        onOpenFeedback={() => setFeedbackOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
      />
      <MobileHeader
        actor={actor}
        displayName={displayName}
        role={role}
        avatarConfig={avatarConfig}
        onOpenProfile={() => setProfileOpen(true)}
      />
      <main className="flex-1 min-w-0 overflow-y-auto">
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6 pb-24 md:pb-10">
          <OfflineDraftBanner />
          <Suspense fallback={PageFallback}>
            <Routes>
              <Route path="/" element={<RequireRole role={role} allowed={["pm", "admin"]}><Dashboard /></RequireRole>} />
              <Route path="/map" element={<RequireRole role={role} allowed={["pm", "admin"]}><FloorplanOverview /></RequireRole>} />
              <Route path="/cases" element={<RequireRole role={role} allowed={["pm", "admin"]}><CaseList /></RequireRole>} />
              <Route path="/handovers" element={<RequireRole role={role} allowed={["pm", "admin"]}><HandoversPage /></RequireRole>} />
              <Route path="/cases/:id" element={<RequireRole role={role} allowed={["pm", "admin", "engineer", "contractor"]} internalOnly><CaseDetail /></RequireRole>} />
              <Route path="/cases/:id/pm" element={<RedirectToCaseDetail />} />
              <Route path="/cases/:id/submit" element={<RequireRole role={role} allowed={["pm", "admin", "engineer", "contractor"]} internalOnly><SubmitVerification /></RequireRole>} />
              <Route path="/tasks" element={<RequireRole role={role} allowed={["engineer", "pm", "admin", "contractor"]} internalOnly><MyTasks /></RequireRole>} />
              <Route path="/engineer" element={<RequireRole role={role} allowed={["engineer", "pm", "admin"]}><EngineerDashboard /></RequireRole>} />
              <Route path="/admin" element={<RequireRole role={role} allowed={["admin"]}><Navigate to="/admin/users" replace /></RequireRole>} />
              <Route path="/admin/users" element={<RequireRole role={role} allowed={["admin"]}><AdminSettings section="users" /></RequireRole>} />
              <Route path="/admin/areas" element={<RequireRole role={role} allowed={["admin"]}><AdminSettings section="areas" /></RequireRole>} />
              <Route path="/admin/permissions" element={<RequireRole role={role} allowed={["admin"]}><AdminSettings section="permissions" /></RequireRole>} />
              <Route path="/admin/contractors" element={<RequireRole role={role} allowed={["admin", "pm"]}><ContractorManagement /></RequireRole>} />
              <Route path="/admin/locations" element={<RequireRole role={role} allowed={["pm", "admin"]}><LocationSync /></RequireRole>} />
              <Route path="/admin/feedback" element={<RequireRole role={role} allowed={["admin"]}><AdminFeedback /></RequireRole>} />
              <Route path="/admin/keys" element={<RequireRole role={role} allowed={["admin"]}><AdminBotSettings /></RequireRole>} />
              <Route path="/admin/automation" element={<RequireRole role={role} allowed={["admin"]}><AdminAutomationSettings /></RequireRole>} />
              <Route path="/admin/bot-settings" element={<Navigate to="/admin/keys" replace />} />
              <Route path="/report" element={<RequireRole role={role} allowed={["pm", "admin", "engineer"]}><QuickReport /></RequireRole>} />
              <Route path="/admin/experimental/mcp-llm" element={<RequireRole role={role} allowed={["admin"]}><ExperimentalMcpLlm /></RequireRole>} />
              <Route path="/mcp/proposals/:id" element={<RequireRole role={role} allowed={["admin", "pm", "engineer"]} internalOnly><McpProposalPage /></RequireRole>} />
              <Route path="*" element={<Navigate to={homeForRole(role)} replace />} />
            </Routes>
          </Suspense>
        </div>
      </main>
      <MobileBottomNav
        role={role}
        actor={actor}
        displayName={displayName}
        hideBottomNav={hideMobileBottomNav}
        avatarConfig={avatarConfig}
        onOpenFlow={() => setFlowOpen(true)}
        onOpenFeedback={() => setFeedbackOpen(true)}
        onOpenProfile={() => setProfileOpen(true)}
        onRequestLogout={() => setLogoutConfirmOpen(true)}
      />
      <RoleFlowDrawer open={flowOpen} onClose={() => setFlowOpen(false)} />
      <ProfileModal
        open={profileOpen}
        actor={actor}
        displayName={displayName}
        role={role}
        avatarConfig={avatarConfig}
        onAvatarChange={handleAvatarChange}
        onAvatarToast={setAvatarToast}
        onClose={() => setProfileOpen(false)}
        onBound={(platform) => {
          const label = platform === "telegram" ? "Telegram" : "LINE";
          setBotToast(`${label} — ${t("bot.boundSuccessMsg")}`);
        }}
      />
      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
      <AlertToast
        open={Boolean(botToast)}
        title={t("bot.boundSuccessTitle")}
        message={botToast ?? ""}
        tone="success"
        position="top-right"
        onClose={() => setBotToast(null)}
      />
      <AlertToast
        open={Boolean(avatarToast)}
        message={avatarToast?.message ?? ""}
        tone={avatarToast?.tone ?? "success"}
        position="top-right"
        onClose={() => setAvatarToast(null)}
      />
      <ConfirmDialog
        open={logoutConfirmOpen}
        title="確認登出系統？"
        description="登出後需重新選擇或登入帳號才能繼續操作。"
        confirmLabel="確認登出"
        danger
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={() => { setLogoutConfirmOpen(false); doLogout(); }}
      />
    </div>
  );
}
