import { useEffect, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { isExternalUser, type UserRole } from "../api";
import { NAV_ITEMS, ROLE_KEY } from "../constants/navigation";
import { LanguageSwitcher, useI18n } from "../i18n";
import { ThemeSwitcher } from "../theme";

const SIDEBAR_WIDTH_KEY = "eng_sidebar_width";
const SIDEBAR_COLLAPSED_KEY = "eng_sidebar_collapsed";
/** Calibrated so 100% zoom matches the preferred 256px at 110% browser zoom. */
const SIDEBAR_DEFAULT_WIDTH = 280;
const SIDEBAR_MIN_WIDTH = 200;
const SIDEBAR_MAX_WIDTH = 420;
/** Collapsed rail: 56px content column + card padding (16px) + floating inset (32px). */
const SIDEBAR_COLLAPSED_WIDTH = 104;

interface RailItem {
  to: string;
  label: string;
  icon: string;
  active: boolean;
}

function getAdminSubItems(role: UserRole | null, t: (key: string) => string) {
  return role === "admin"
    ? [
        { to: "/admin/users", label: "使用者與帳號管理", icon: "group" },
        { to: "/admin/permissions", label: "頁面與操作權限", icon: "admin_panel_settings" },
        { to: "/admin/locations", label: "區域主檔與位置管理", icon: "location_on" },
        { to: "/admin/contractors", label: "承包商管理與維護", icon: "engineering" },
        { to: "/admin/feedback", label: "意見回報紀錄", icon: "feedback" },
        { to: "/admin/keys", label: "金鑰設定", icon: "key" },
        { to: "/admin/automation", label: t("nav.adminAutomation"), icon: "schedule_send" },
      ]
    : [
        { to: "/admin/locations", label: "區域主檔與位置管理", icon: "location_on" },
        { to: "/admin/contractors", label: "承包商管理與維護", icon: "engineering" },
      ];
}

function getExperimentalSubItems(t: (key: string) => string) {
  return [
    { to: "/admin/areas", label: t("nav.adminAreas"), icon: "architecture" },
    { to: "/admin/experimental/mcp-llm", label: t("nav.experimentalMcpLlm"), icon: "smart_toy" },
  ];
}

function clampSidebarWidth(value: number): number {
  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, Math.round(value)));
}

function loadSidebarWidth(): number {
  try {
    const raw = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    const parsed = raw === null ? NaN : Number(raw);
    if (!Number.isFinite(parsed)) return SIDEBAR_DEFAULT_WIDTH;
    // Migrate untouched old default (256) to the 110%-calibrated default.
    return clampSidebarWidth(parsed === 256 ? SIDEBAR_DEFAULT_WIDTH : parsed);
  } catch {
    return SIDEBAR_DEFAULT_WIDTH;
  }
}

function loadSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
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
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm transition-colors duration-150 ${
          active ? "bg-primary-light text-primary font-bold" : "text-ink-muted hover:bg-surface-muted hover:text-ink font-medium"
        }`}
      >
        <span className="flex items-center gap-3">
          <span className="material-symbols-outlined text-[20px]" style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}>{icon}</span>
          <span>{label}</span>
        </span>
        <span className="material-symbols-outlined text-[18px]">{open ? "expand_less" : "expand_more"}</span>
      </button>
      {open && (
        <div className="pl-6 space-y-1">
          {subItems.map((sub) => {
            const subActive = pathname === sub.to;
            return (
              <Link
                key={sub.to}
                to={sub.to}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                  subActive ? "bg-primary-light/80 text-primary font-bold" : "text-ink-muted hover:bg-surface-muted hover:text-ink font-medium"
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

export function Sidebar({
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
  const visibleItems = role ? NAV_ITEMS.filter((item) => item.roles.includes(role) && (!external || item.externalOk)) : [];

  const mainRailItems: RailItem[] = visibleItems
    .filter((item) => item.to !== "/admin")
    .map((item) => ({
      to: item.to,
      icon: item.icon,
      label:
        item.to === "/engineer" && (external || role === "third_party") ? "點交工作台" : t(item.labelKey),
      active: item.match(loc.pathname),
    }));
  const settingsRailItems: RailItem[] = [
    ...visibleItems
      .filter((item) => item.to === "/admin")
      .map((item) => ({
        to: item.to,
        icon: item.icon,
        label: t(item.labelKey),
        active: loc.pathname === "/admin",
      })),
    ...(visibleItems.some((item) => item.to === "/admin")
      ? getAdminSubItems(role, t).map((sub) => ({ ...sub, active: loc.pathname === sub.to }))
      : []),
  ];
  const labRailItems: RailItem[] =
    role === "admin"
      ? getExperimentalSubItems(t).map((sub) => ({ ...sub, active: loc.pathname === sub.to }))
      : [];

  const renderRailLink = (item: RailItem) => (
    <Link
      key={item.to}
      to={item.to}
      aria-label={item.label}
      aria-current={item.active ? "page" : undefined}
      className={`w-11 h-11 shrink-0 rounded-xl flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
        item.active ? "bg-primary-light text-primary" : "text-ink-muted hover:bg-surface-muted hover:text-ink"
      }`}
    >
      <span
        className="material-symbols-outlined text-[22px]"
        style={item.active ? { fontVariationSettings: "'FILL' 1" } : undefined}
      >
        {item.icon}
      </span>
    </Link>
  );

  const [width, setWidth] = useState(loadSidebarWidth);
  const [collapsed, setCollapsed] = useState(loadSidebarCollapsed);
  const [resizing, setResizing] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(width));
    } catch {
      // storage unavailable; width still applies for this session
    }
  }, [width]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0");
    } catch {
      // storage unavailable; collapse still applies for this session
    }
  }, [collapsed]);

  // Cmd/Ctrl+B toggles collapse (shadcn sidebar convention); never hijack typing fields.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      if (e.key.toLowerCase() !== "b") return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      e.preventDefault();
      setCollapsed((v) => !v);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const startResize = (e: ReactPointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    setResizing(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const onMove = (ev: PointerEvent) => {
      setWidth(clampSidebarWidth(startWidth + ev.clientX - startX));
    };
    const onUp = () => {
      setResizing(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", onMove);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp, { once: true });
  };

  return (
    <aside
      style={{ width: collapsed ? SIDEBAR_COLLAPSED_WIDTH : width }}
      className={`hidden md:block shrink-0 h-full p-4 relative ${resizing ? "" : "transition-[width] duration-200 ease-linear"}`}
    >
      {collapsed ? (
        <div className="h-full flex flex-col items-center rounded-3xl border border-border bg-surface shadow-lg px-2 py-3 overflow-hidden">
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            aria-expanded={false}
            aria-label={t("展開側邊欄")}
            title={t("展開側邊欄")}
            className="w-12 h-12 shrink-0 rounded-xl bg-surface border border-border shadow-md flex items-center justify-center text-ink hover:bg-surface-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 transition-colors"
          >
            <span className="material-symbols-outlined text-[24px]">menu</span>
          </button>
          <div className="flex-1 min-h-0 w-full overflow-y-auto flex flex-col items-center gap-1 pt-2">
            {mainRailItems.length > 0 && (
              <>
                <div className="w-full text-center text-xs font-semibold text-ink-muted leading-tight pb-1">
                  {t("功能選單")}
                </div>
                {mainRailItems.map(renderRailLink)}
              </>
            )}
            {settingsRailItems.length > 0 && (
              <>
                <div className="w-full text-center text-xs font-semibold text-ink-muted leading-tight pt-3 pb-1">
                  {t("nav.admin")}
                </div>
                {settingsRailItems.map(renderRailLink)}
              </>
            )}
            {labRailItems.length > 0 && (
              <>
                <div className="w-full text-center text-xs font-semibold text-ink-muted leading-tight pt-3 pb-1">
                  {t("nav.experimentalGroup")}
                </div>
                {labRailItems.map(renderRailLink)}
              </>
            )}
          </div>
          <div className="flex flex-col items-center gap-1 pt-2 border-t border-border/60 w-full">
            <ThemeSwitcher variant="icon" />
            {actor && (
              <button
                type="button"
                onClick={onOpenProfile}
                aria-label={`個人資料（${displayName || actor}）`}
                className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-ink-muted hover:bg-surface-muted hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 transition-colors"
              >
                <span className="material-symbols-outlined text-[22px]">account_circle</span>
              </button>
            )}
          </div>
        </div>
      ) : (
      <div className="relative h-full flex flex-col rounded-3xl border border-border bg-surface shadow-lg py-4 px-3">
      <div className="flex items-center gap-3 px-3 pb-4 mb-3 border-b border-border">
        <div className="w-9 h-9 rounded-xl bg-primary text-white flex items-center justify-center shrink-0">
          <span className="material-symbols-outlined text-[20px]">apartment</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-ink truncate">{t("app.title")}</div>
          <div className="text-xs text-ink-muted truncate">{external || role === "third_party" ? "第三方／協力單位" : role ? t(ROLE_KEY[role]) : ""}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <ThemeSwitcher variant="icon" />
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-expanded={true}
            aria-label={t("收合側邊欄")}
            title={t("收合側邊欄")}
            className="w-9 h-9 rounded-xl text-ink-muted hover:bg-surface-muted hover:text-ink flex items-center justify-center shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 transition-colors"
          >
            <span className="material-symbols-outlined text-[20px]">dock_to_left</span>
          </button>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto">
        {visibleItems
          .map((item, idx) => {
            const active = item.match(loc.pathname);
            if (item.to === "/admin") {
              const adminSubItems = getAdminSubItems(role, t);
              const isAdminSettingsActive = active && !loc.pathname.startsWith("/admin/areas") && !loc.pathname.startsWith("/admin/experimental");
              return (
                <div key={item.to} className="space-y-1">
                  <div className="px-3 pb-1 pt-4 text-xs font-semibold text-ink-muted">{t("系統管理")}</div>
                  <SidebarAdminDropdown active={isAdminSettingsActive} pathname={loc.pathname} label={t(item.labelKey)} subItems={adminSubItems} />
                </div>
              );
            }
            return (
              <div key={item.to} className="space-y-1">
                {idx === 0 && (
                  <div className="px-3 pb-1 pt-1 text-xs font-semibold text-ink-muted">{t("功能選單")}</div>
                )}
                <Link
                  to={item.to}
                  className={`flex items-center gap-3 px-3 py-2 rounded-xl text-sm transition-colors duration-150 ${
                    active ? "bg-primary-light text-primary font-bold" : "text-ink-muted hover:bg-surface-muted hover:text-ink font-medium"
                  }`}
                >
                  <span className="material-symbols-outlined text-[20px] shrink-0" style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}>{item.icon}</span>
                  <span className="truncate">{item.to === "/engineer" && (external || role === "third_party") ? "點交工作台" : t(item.labelKey)}</span>
                </Link>
              </div>
            );
          })}
        {role === "admin" && (
          <SidebarAdminDropdown
            active={loc.pathname.startsWith("/admin/areas") || loc.pathname.startsWith("/admin/experimental")}
            pathname={loc.pathname}
            label={t("nav.experimentalGroup")}
            icon="science"
            subItems={getExperimentalSubItems(t)}
          />
        )}
      </nav>

      <div className="pt-2 px-2 space-y-1">
        <div className="flex items-center justify-between px-1 pb-2.5 border-b border-border">
          <span className="text-xs text-ink-muted">{t("common.language")}</span>
          <LanguageSwitcher compact />
        </div>
        {actor && (
          <button type="button" onClick={onOpenProfile} className="w-full flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors text-left">
            <span className="material-symbols-outlined text-[18px]">account_circle</span>
            <span className="truncate">{`個人資料（${displayName || actor}）`}</span>
          </button>
        )}
        <button type="button" onClick={onOpenFeedback} className="w-full flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors text-left">
          <span className="material-symbols-outlined text-[18px]">feedback</span>
          <span>{t("nav.feedback")}</span>
        </button>
        <button type="button" onClick={onOpenFlow} className="w-full flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors">
          <span className="material-symbols-outlined text-[18px]">help</span>
          <span>{t("nav.flowHelp")}</span>
        </button>
        {actor ? (
          <div className="px-1 pt-2.5 mt-1 border-t border-border/60">
            <button onClick={onLogout} className="w-full h-8 px-2.5 flex items-center justify-center rounded-xl text-xs font-medium border border-border bg-surface hover:bg-surface-muted text-ink transition-colors">
              {t("auth.logout")}
            </button>
          </div>
        ) : (
          <Link to="/login" className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl text-sm font-semibold bg-primary hover:bg-primary-hover text-white transition-colors">
            <span className="material-symbols-outlined text-[18px]">login</span>
            <span>{t("auth.login")}</span>
          </Link>
        )}
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("調整側邊欄寬度")}
        aria-valuemin={SIDEBAR_MIN_WIDTH}
        aria-valuemax={SIDEBAR_MAX_WIDTH}
        aria-valuenow={width}
        tabIndex={0}
        title="拖曳調整寬度，雙擊還原預設"
        onPointerDown={startResize}
        onDoubleClick={() => setWidth(SIDEBAR_DEFAULT_WIDTH)}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 24 : 8;
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            setWidth((w) => clampSidebarWidth(w - step));
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            setWidth((w) => clampSidebarWidth(w + step));
          } else if (e.key === "Home") {
            e.preventDefault();
            setWidth(SIDEBAR_MIN_WIDTH);
          } else if (e.key === "End") {
            e.preventDefault();
            setWidth(SIDEBAR_MAX_WIDTH);
          }
        }}
        className="group absolute inset-y-0 -right-2 w-4 z-10 cursor-col-resize touch-none focus:outline-none"
      >
        <span className="absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 bg-primary opacity-0 group-hover:opacity-60 group-focus-visible:opacity-80 transition-opacity" />
      </div>
      </div>
      )}
    </aside>
  );
}
