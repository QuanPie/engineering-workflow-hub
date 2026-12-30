import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { isExternalUser, type UserRole } from "../api";
import type { AvatarConfig } from "../config/avatarCatalog";
import {
  getAdminSubItems,
  getExperimentalSubItems,
  NAV_ITEMS,
  ROLE_KEY,
  type SubNavItem,
} from "../constants/navigation";
import { LanguageSwitcher, useI18n } from "../i18n";
import { ThemeSwitcher } from "../theme";
import { UserAvatar } from "./UserAvatar";

const SIDEBAR_WIDTH_KEY = "eng_sidebar_width_v3";
const SIDEBAR_COLLAPSED_KEY = "eng_sidebar_collapsed";
/** Calibrated to 90% desktop root scale (280px × 0.9 = 252px). */
const SIDEBAR_DEFAULT_WIDTH = 252;
const SIDEBAR_MIN_WIDTH = 180;
const SIDEBAR_MAX_WIDTH = 378;
/** Collapsed width calibrated to 90% desktop root scale (80px × 0.9 = 72px). */
const SIDEBAR_COLLAPSED_WIDTH = 72;

function clampSidebarWidth(value: number): number {
  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, Math.round(value)));
}

function loadSidebarWidth(): number {
  try {
    const raw = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    const parsed = raw === null ? NaN : Number(raw);
    if (!Number.isFinite(parsed)) return SIDEBAR_DEFAULT_WIDTH;
    return clampSidebarWidth(parsed);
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
  subItems: SubNavItem[];
}) {
  const [open, setOpen] = useState(active);
  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm transition-[background-color,color,transform] duration-150 apple-ease active:scale-[0.98] ${
          active ? "bg-primary-light text-primary font-bold" : "text-ink-muted hover:bg-surface-muted/80 hover:text-ink font-medium"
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
                className={`flex items-center gap-2 px-2.5 py-2 rounded-xl text-sm transition-colors ${
                  subActive ? "bg-primary-light/80 text-primary font-bold" : "text-ink-muted hover:bg-surface-muted hover:text-ink font-medium"
                }`}
              >
                <span className="material-symbols-outlined text-[20px]">{sub.icon}</span>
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
  avatarConfig,
  onLogout,
  onOpenFlow,
  onOpenFeedback,
  onOpenProfile,
}: {
  actor: string;
  displayName?: string;
  role: UserRole | null;
  avatarConfig?: AvatarConfig | null;
  onLogout: () => void;
  onOpenFlow: () => void;
  onOpenFeedback: () => void;
  onOpenProfile: () => void;
}) {
  const loc = useLocation();
  const { t } = useI18n();
  const external = isExternalUser();
  const visibleItems = role ? NAV_ITEMS.filter((item) => item.roles.includes(role) && (!external || item.externalOk)) : [];

  const [width, setWidth] = useState(loadSidebarWidth);
  const [collapsed, setCollapsed] = useState(loadSidebarCollapsed);
  const [resizing, setResizing] = useState(false);
  const resizeCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => () => {
    resizeCleanupRef.current?.();
  }, []);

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
    resizeCleanupRef.current?.();
    const startX = e.clientX;
    const startWidth = width;
    setResizing(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const onMove = (ev: PointerEvent) => {
      setWidth(clampSidebarWidth(startWidth + ev.clientX - startX));
    };
    const teardown = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", teardown);
      window.removeEventListener("pointercancel", teardown);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      setResizing(false);
      resizeCleanupRef.current = null;
    };
    resizeCleanupRef.current = teardown;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", teardown);
    window.addEventListener("pointercancel", teardown);
  };

  return (
    <aside
      style={{ width: collapsed ? SIDEBAR_COLLAPSED_WIDTH : width }}
      className={`hidden md:block shrink-0 h-full p-4 relative ${resizing ? "" : "transition-[width] duration-200 ease-linear"}`}
    >
      {collapsed ? (
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-expanded={false}
          aria-label={t("nav.sidebarExpand")}
          title={t("nav.sidebarExpand")}
          className="w-12 h-12 rounded-2xl bg-surface border border-border apple-shadow-float flex items-center justify-center text-ink hover:bg-surface-muted/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 transition-[background-color,color,transform] duration-150 apple-ease active:scale-[0.98]"
        >
          <span className="material-symbols-outlined text-[24px]">menu</span>
        </button>
      ) : (
      <div className="relative h-full flex flex-col rounded-3xl bg-surface border border-border apple-shadow-float py-4 px-3">
      <div className="flex items-center gap-3 px-3 pb-4 mb-3 border-b border-border/70">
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
            aria-label={t("nav.sidebarCollapse")}
            title={t("nav.sidebarCollapse")}
            className="w-9 h-9 rounded-xl text-ink-muted hover:bg-surface-muted/80 hover:text-ink flex items-center justify-center shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 transition-[background-color,color,transform] duration-150 apple-ease active:scale-[0.98]"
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
                  <div className="px-3 pb-1 pt-4 text-xs font-semibold text-ink-muted">{t("nav.sectionAdmin")}</div>
                  <SidebarAdminDropdown active={isAdminSettingsActive} pathname={loc.pathname} label={t(item.labelKey)} subItems={adminSubItems} />
                </div>
              );
            }
            return (
              <div key={item.to} className="space-y-1">
                {idx === 0 && (
                  <div className="px-3 pb-1 pt-1 text-xs font-semibold text-ink-muted">{t("nav.sectionMenu")}</div>
                )}
                <Link
                  to={item.to}
                  className={`flex items-center gap-3 px-3 py-2 rounded-xl text-sm transition-[background-color,color,transform] duration-150 apple-ease active:scale-[0.98] ${
                    active ? "bg-primary-light text-primary font-bold" : "text-ink-muted hover:bg-surface-muted/80 hover:text-ink font-medium"
                  }`}
                >
                  <span className="material-symbols-outlined text-[20px] shrink-0" style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}>{item.icon}</span>
                  <span className="truncate">{item.to === "/engineer" && (external || role === "third_party") ? t("nav.thirdPartyWorkbench") : t(item.labelKey)}</span>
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
          <LanguageSwitcher compact placement="top" />
        </div>
        {actor && (
          <button type="button" onClick={onOpenProfile} className="w-full flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors text-left">
            <UserAvatar avatarConfig={avatarConfig} name={displayName} actorId={actor} size="xs" />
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
            <button onClick={onLogout} className="w-full h-8 px-2.5 flex items-center justify-center rounded-xl text-xs font-medium border border-border/80 bg-surface/80 hover:bg-surface-muted text-ink transition-[background-color,color,transform] duration-150 apple-ease active:scale-[0.98]">
              {t("auth.logout")}
            </button>
          </div>
        ) : (
          <Link to="/login" className="flex items-center justify-center gap-2 w-full py-2.5 rounded-2xl text-sm font-semibold bg-primary hover:bg-primary-hover text-white transition-[background-color,transform] duration-150 apple-ease active:scale-[0.98]">
            <span className="material-symbols-outlined text-[18px]">login</span>
            <span>{t("auth.login")}</span>
          </Link>
        )}
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("nav.sidebarResizeAria")}
        aria-valuemin={SIDEBAR_MIN_WIDTH}
        aria-valuemax={SIDEBAR_MAX_WIDTH}
        aria-valuenow={width}
        tabIndex={0}
        title={t("nav.sidebarResizeTitle")}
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
