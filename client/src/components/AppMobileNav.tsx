import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { isExternalUser, type UserRole } from "../api";
import { homeForRole, NAV_ITEMS } from "../constants/navigation";
import { LanguageSwitcher, useI18n } from "../i18n";
import { ThemeSwitcher } from "../theme";
import { Dialog } from "./Dialog";

export function MobileHeader({ role }: { actor: string; role: UserRole | null }) {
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

export function MobileBottomNav({
  role,
  actor,
  displayName,
  onOpenFlow,
  onOpenFeedback,
  onOpenProfile,
  onRequestLogout,
}: {
  role: UserRole | null;
  actor: string;
  displayName?: string | null;
  onOpenFlow: () => void;
  onOpenFeedback: () => void;
  onOpenProfile: () => void;
  onRequestLogout: () => void;
}) {
  const loc = useLocation();
  const { t } = useI18n();
  const [moreOpen, setMoreOpen] = useState(false);
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  if (!role) return null;

  const primaryItems = NAV_ITEMS.filter((item) => {
    if (!item.roles.includes(role)) return false;
    if (isExternalUser() && !item.externalOk) return false;
    if (item.to === "/handovers") return false;
    if (role === "admin" && item.to === "/report") return false;
    return true;
  }).slice(0, 3);

  return (
    <>
      <nav aria-label="主導覽列" className="md:hidden fixed bottom-0 left-0 right-0 z-[48] bg-surface border-t border-border shadow-md flex justify-around items-stretch gap-1 px-2 py-1.5">
        {primaryItems.map((item) => {
          const active =
            item.to === "/admin"
              ? item.match(loc.pathname) && !loc.pathname.startsWith("/admin/areas") && !loc.pathname.startsWith("/admin/experimental")
              : item.match(loc.pathname);
          if (item.to === "/admin") {
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => { setMoreOpen(false); setAdminMenuOpen((v) => !v); }}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center rounded-lg px-1.5 py-2 min-h-[60px] transition-colors ${
                  active || adminMenuOpen ? "bg-primary-light text-primary font-semibold" : "text-ink-muted hover:bg-surface-muted"
                }`}
              >
                <span className="material-symbols-outlined text-[22px] leading-none shrink-0" style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}>{item.icon}</span>
                <span className="text-[11px] leading-[1.25] font-medium mt-1 w-full text-center line-clamp-2 break-words">{t(item.labelKey)}</span>
              </button>
            );
          }
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? "page" : undefined}
              onClick={() => { setMoreOpen(false); setAdminMenuOpen(false); }}
              className={`flex-1 min-w-0 flex flex-col items-center justify-center rounded-lg px-1.5 py-2 min-h-[60px] transition-colors ${
                active ? "bg-primary-light text-primary font-semibold" : "text-ink-muted hover:bg-surface-muted"
              }`}
            >
              <span className="material-symbols-outlined text-[22px] leading-none shrink-0" style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}>{item.icon}</span>
              <span className="text-[11px] leading-[1.25] font-medium mt-1 w-full text-center line-clamp-2 break-words">{t(item.labelKey)}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => { setAdminMenuOpen(false); setMoreOpen((v) => !v); }}
          className="flex-1 min-w-0 flex flex-col items-center justify-center rounded-lg px-1.5 py-2 min-h-[60px] transition-colors text-ink-muted hover:bg-surface-muted active:bg-surface-muted"
        >
          <span className="material-symbols-outlined text-[22px] leading-none shrink-0">more_horiz</span>
          <span className="text-[11px] leading-[1.25] font-medium mt-1 w-full text-center line-clamp-2 break-words">{t("nav.more")}</span>
        </button>
      </nav>

      <Dialog
        open={adminMenuOpen}
        onClose={() => setAdminMenuOpen(false)}
        variant="sheet-bottom"
        zIndexClass="z-[45]"
        backdropClassName="md:hidden bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm"
        panelClassName="w-full bg-surface border-t border-border rounded-t-2xl p-4 pb-20 space-y-2 shadow-xl"
        ariaLabel="後台設定"
      >
            <div className="text-xs font-semibold text-ink-muted px-2 pb-1">後台設定</div>
            <Link to="/admin/users" onClick={() => setAdminMenuOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
              <span className="material-symbols-outlined text-[20px] text-primary">group</span>
              <span>使用者與帳號管理</span>
            </Link>
            <Link to="/admin/permissions" onClick={() => setAdminMenuOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
              <span className="material-symbols-outlined text-[20px] text-primary">admin_panel_settings</span>
              <span>頁面與操作權限</span>
            </Link>
            <Link to="/admin/locations" onClick={() => setAdminMenuOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
              <span className="material-symbols-outlined text-[20px] text-primary">location_on</span>
              <span>區域主檔與位置管理</span>
            </Link>
            <Link to="/admin/contractors" onClick={() => setAdminMenuOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
              <span className="material-symbols-outlined text-[20px] text-primary">engineering</span>
              <span>承包商管理與維護</span>
            </Link>
            {role === "admin" && (
              <>
                <Link to="/admin/keys" onClick={() => setAdminMenuOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
                  <span className="material-symbols-outlined text-[20px] text-primary">key</span>
                  <span>金鑰設定</span>
                </Link>
                <Link to="/admin/automation" onClick={() => setAdminMenuOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
                  <span className="material-symbols-outlined text-[20px] text-primary">schedule_send</span>
                  <span>{t("nav.adminAutomation")}</span>
                </Link>
              </>
            )}
      </Dialog>

      <Dialog
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        variant="sheet-bottom"
        zIndexClass="z-[45]"
        backdropClassName="md:hidden bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm"
        panelClassName="w-full bg-surface border-t border-border rounded-t-2xl p-4 pb-20 space-y-2 shadow-xl"
        ariaLabel="其他功能"
      >
            <div className="text-xs font-semibold text-ink-muted px-2 pb-1">其他功能</div>
            {(role === "pm" || role === "admin") && (
              <>
                <Link to="/handovers" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
                  <span className="material-symbols-outlined text-[20px] text-primary">inventory_2</span>
                  <span>{t("nav.handovers")}</span>
                </Link>
                <Link to="/admin/locations" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
                  <span className="material-symbols-outlined text-[20px] text-primary">location_on</span>
                  <span>區域主檔與位置管理</span>
                </Link>
                <Link to="/admin/contractors" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
                  <span className="material-symbols-outlined text-[20px] text-primary">engineering</span>
                  <span>承包商管理與維護</span>
                </Link>
              </>
            )}
            {role === "admin" && (
              <>
                <Link to="/admin/users" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
                  <span className="material-symbols-outlined text-[20px] text-primary">group</span>
                  <span>使用者與帳號管理</span>
                </Link>
                <Link to="/admin/permissions" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
                  <span className="material-symbols-outlined text-[20px] text-primary">admin_panel_settings</span>
                  <span>頁面與操作權限</span>
                </Link>
                <Link to="/admin/keys" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
                  <span className="material-symbols-outlined text-[20px] text-primary">key</span>
                  <span>金鑰設定</span>
                </Link>
                <Link to="/admin/automation" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
                  <span className="material-symbols-outlined text-[20px] text-primary">schedule_send</span>
                  <span>{t("nav.adminAutomation")}</span>
                </Link>
                <Link to="/admin/areas" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
                  <span className="material-symbols-outlined text-[20px] text-primary">science</span>
                  <span>{t("experimental.badge")}：{t("nav.adminAreas")}</span>
                </Link>
                <Link to="/admin/experimental/mcp-llm" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
                  <span className="material-symbols-outlined text-[20px] text-primary">smart_toy</span>
                  <span>{t("experimental.badge")}：{t("nav.experimentalMcpLlm")}</span>
                </Link>
              </>
            )}
            {actor && (
              <button type="button" onClick={() => { setMoreOpen(false); onOpenProfile(); }} className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink text-left">
                <span className="material-symbols-outlined text-[20px] text-primary">account_circle</span>
                <span className="truncate">{`個人資料（${displayName || actor}）`}</span>
              </button>
            )}
            <button type="button" onClick={() => { setMoreOpen(false); onOpenFeedback(); }} className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink text-left">
              <span className="material-symbols-outlined text-[20px] text-primary">feedback</span>
              <span>{t("nav.feedback")}</span>
            </button>
            <button type="button" onClick={() => { setMoreOpen(false); onOpenFlow(); }} className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink text-left">
              <span className="material-symbols-outlined text-[20px] text-primary">help</span>
              <span>{t("nav.flowHelp")}</span>
            </button>
            <ThemeSwitcher variant="sheet" />
            {actor ? (
              <button type="button" onClick={() => { setMoreOpen(false); onRequestLogout(); }} className="w-full flex items-center gap-3 px-3 py-3 border-t border-border/60 mt-1 hover:bg-danger-bg/40 text-sm font-semibold text-danger text-left">
                <span className="material-symbols-outlined text-[20px]">logout</span>
                <span>{t("auth.logout")}</span>
              </button>
            ) : (
              <Link to="/login" onClick={() => setMoreOpen(false)} className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-semibold text-primary border-t border-border/60 mt-1 pt-3">
                <span className="material-symbols-outlined text-[20px]">login</span>
                <span>{t("auth.signIn")}</span>
              </Link>
            )}
      </Dialog>
    </>
  );
}
