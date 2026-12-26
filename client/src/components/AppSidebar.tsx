import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { isExternalUser, type UserRole } from "../api";
import { NAV_ITEMS, ROLE_KEY } from "../constants/navigation";
import { LanguageSwitcher, useI18n } from "../i18n";
import { ThemeSwitcher } from "../theme";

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
                className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors ${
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

  return (
    <aside className="hidden md:flex bg-surface border-r border-border flex-col w-64 h-full py-4 px-3 shrink-0">
      <div className="flex items-center gap-3 px-3 pb-4 mb-3 border-b border-border">
        <div className="w-9 h-9 rounded-lg bg-primary text-white flex items-center justify-center shrink-0">
          <span className="material-symbols-outlined text-[20px]">apartment</span>
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-ink truncate">{t("app.title")}</div>
          <div className="text-xs text-ink-muted">{external || role === "third_party" ? "第三方／協力單位" : role ? t(ROLE_KEY[role]) : ""}</div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto">
        {visibleItems
          .map((item) => {
            const active = item.match(loc.pathname);
            if (item.to === "/admin") {
              const adminSubItems =
                role === "admin"
                  ? [
                      { to: "/admin/users", label: "使用者與帳號管理", icon: "group" },
                      { to: "/admin/permissions", label: "頁面與操作權限", icon: "admin_panel_settings" },
                      { to: "/admin/locations", label: "區域主檔與位置管理", icon: "location_on" },
                      { to: "/admin/contractors", label: "承包商管理與維護", icon: "engineering" },
                      { to: "/admin/feedback", label: "意見回報紀錄", icon: "feedback" },
                      { to: "/admin/keys", label: "金鑰設定", icon: "key" },
                    ]
                  : [
                      { to: "/admin/locations", label: "區域主檔與位置管理", icon: "location_on" },
                      { to: "/admin/contractors", label: "承包商管理與維護", icon: "engineering" },
                    ];
              const isAdminSettingsActive = active && !loc.pathname.startsWith("/admin/areas") && !loc.pathname.startsWith("/admin/experimental");
              return <SidebarAdminDropdown key={item.to} active={isAdminSettingsActive} pathname={loc.pathname} label={t(item.labelKey)} subItems={adminSubItems} />;
            }
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors duration-150 ${
                  active ? "bg-primary-light text-primary font-bold" : "text-ink-muted hover:bg-surface-muted hover:text-ink font-medium"
                }`}
              >
                <span className="material-symbols-outlined text-[20px]" style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}>{item.icon}</span>
                <span>{item.to === "/engineer" && (external || role === "third_party") ? "點交工作台" : t(item.labelKey)}</span>
              </Link>
            );
          })}
        {role === "admin" && (
          <SidebarAdminDropdown
            active={loc.pathname.startsWith("/admin/areas") || loc.pathname.startsWith("/admin/experimental")}
            pathname={loc.pathname}
            label={t("nav.experimentalGroup")}
            icon="science"
            subItems={[
              { to: "/admin/areas", label: t("nav.adminAreas"), icon: "architecture" },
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
          <button type="button" onClick={onOpenProfile} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors text-left">
            <span className="material-symbols-outlined text-[18px]">account_circle</span>
            <span className="truncate">{`個人資料（${displayName || actor}）`}</span>
          </button>
        )}
        <button type="button" onClick={onOpenFeedback} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors text-left">
          <span className="material-symbols-outlined text-[18px]">feedback</span>
          <span>{t("nav.feedback")}</span>
        </button>
        <button type="button" onClick={onOpenFlow} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors">
          <span className="material-symbols-outlined text-[18px]">help</span>
          <span>{t("nav.flowHelp")}</span>
        </button>
        <ThemeSwitcher variant="sidebar" />
        {actor ? (
          <div className="px-1 pt-2.5 mt-1 border-t border-border/60">
            <button onClick={onLogout} className="w-full h-8 px-2.5 flex items-center justify-center rounded-lg text-xs font-medium border border-border bg-surface hover:bg-surface-muted text-ink transition-colors">
              {t("auth.logout")}
            </button>
          </div>
        ) : (
          <Link to="/login" className="flex items-center justify-center gap-2 w-full py-2.5 rounded-lg text-sm font-semibold bg-primary hover:bg-primary-hover text-white transition-colors">
            <span className="material-symbols-outlined text-[18px]">login</span>
            <span>{t("auth.login")}</span>
          </Link>
        )}
      </div>
    </aside>
  );
}
