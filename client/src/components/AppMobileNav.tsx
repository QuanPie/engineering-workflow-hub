import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { isExternalUser, type UserRole } from "../api";
import type { AvatarConfig } from "../config/avatarCatalog";
import {
  getAdminSubItems,
  getExperimentalSubItems,
  homeForRole,
  NAV_ITEMS,
} from "../constants/navigation";
import { LanguageSwitcher, useI18n } from "../i18n";
import { ThemeSwitcher } from "../theme";
import { Dialog } from "./Dialog";
import { UserAvatar } from "./UserAvatar";

export function MobileHeader({
  actor,
  displayName,
  role,
  avatarConfig,
  onOpenProfile,
}: {
  actor: string;
  displayName?: string | null;
  role: UserRole | null;
  avatarConfig?: AvatarConfig | null;
  onOpenProfile: () => void;
}) {
  const { t } = useI18n();
  return (
    <header className="md:hidden bg-surface border-b border-border px-4 pb-2.5 pt-[calc(0.625rem_+_env(safe-area-inset-top))] flex items-center justify-between sticky top-0 z-50 shrink-0 gap-2">
      <Link to={homeForRole(role)} className="flex items-center gap-2 font-bold text-primary text-sm min-w-0">
        <span className="material-symbols-outlined text-[20px] shrink-0">apartment</span>
        <span className="truncate">{t("app.shortTitle")}</span>
      </Link>
      <div className="flex items-center gap-1.5 shrink-0">
        <ThemeSwitcher variant="icon" />
        <LanguageSwitcher compact />
        {actor && (
          <button
            type="button"
            onClick={onOpenProfile}
            aria-label={t("avatar.editTriggerAria")}
            className="rounded-[8px] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <UserAvatar avatarConfig={avatarConfig} name={displayName} actorId={actor} size="sm" />
          </button>
        )}
      </div>
    </header>
  );
}

export function MobileBottomNav({
  role,
  actor,
  displayName,
  hideBottomNav = false,
  avatarConfig,
  onOpenFlow,
  onOpenFeedback,
  onOpenProfile,
  onRequestLogout,
}: {
  role: UserRole | null;
  actor: string;
  displayName?: string | null;
  hideBottomNav?: boolean;
  avatarConfig?: AvatarConfig | null;
  onOpenFlow: () => void;
  onOpenFeedback: () => void;
  onOpenProfile: () => void;
  onRequestLogout: () => void;
}) {
  const loc = useLocation();
  const { t } = useI18n();
  const [moreOpen, setMoreOpen] = useState(false);
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [navHidden, setNavHidden] = useState(false);

  useEffect(() => {
    setNavHidden(false);
  }, [loc.pathname]);

  // Hide bottom nav on scroll down, reveal on scroll up. Ignore inner
  // scrollable panels/tables so only document/window/<main> drive visibility.
  useEffect(() => {
    if (hideBottomNav) return;
    let lastTop = 0;
    let lastTarget: EventTarget | null = null;
    let rafId = 0;
    let pendingTarget: EventTarget | null = null;

    const flush = () => {
      rafId = 0;
      const target = pendingTarget;
      pendingTarget = null;
      if (!target) return;
      const top =
        target === document || target === window
          ? window.scrollY
          : (target as HTMLElement).scrollTop;
      if (target !== lastTarget) {
        lastTarget = target;
        lastTop = top;
        return;
      }
      const delta = top - lastTop;
      if (delta > 4 && top > 96) setNavHidden(true);
      else if (delta < -4) setNavHidden(false);
      else return;
      lastTop = top;
    };

    const onScroll = (e: Event) => {
      const target = e.target;
      const isMainScroll =
        target === document ||
        target === window ||
        (target instanceof HTMLElement && target.tagName === "MAIN");
      if (!isMainScroll) return;
      pendingTarget = target;
      if (!rafId) rafId = requestAnimationFrame(flush);
    };

    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [hideBottomNav]);

  if (!role || hideBottomNav) return null;

  const adminSubItems = getAdminSubItems(role, t);
  const experimentalSubItems = getExperimentalSubItems(t);

  const primaryItems = NAV_ITEMS.filter((item) => {
    if (!item.roles.includes(role)) return false;
    if (isExternalUser() && !item.externalOk) return false;
    if (item.to === "/handovers") return false;
    if (role === "admin" && item.to === "/report") return false;
    return true;
  }).slice(0, 3);

  const navVisible = !navHidden || moreOpen || adminMenuOpen;
  const navHideClass = navVisible
    ? "translate-y-0"
    : "translate-y-[calc(100%+0.5rem+env(safe-area-inset-bottom))]";

  return (
    <>
      <div
        aria-hidden="true"
        className={`md:hidden pointer-events-none fixed inset-x-0 bottom-0 z-[47] h-28 bg-gradient-to-t from-surface via-surface/55 to-transparent [mask-image:linear-gradient(to_top,black_65%,transparent_100%)] transition-transform duration-300 ease-out motion-reduce:transition-none ${navHideClass}`}
      />
      <nav
        aria-label={t("nav.mainNavAria")}
        aria-hidden={!navVisible}
        ref={(el) => {
          if (el) (el as HTMLElement & { inert: boolean }).inert = !navVisible;
        }}
        className={`md:hidden fixed left-3 right-3 bottom-[calc(0.5rem_+_env(safe-area-inset-bottom))] z-[48] rounded-3xl border border-border bg-surface shadow-lg flex justify-around items-stretch gap-1 px-2 py-1.5 transition-transform duration-300 ease-out motion-reduce:transition-none ${navVisible ? "" : "pointer-events-none"} ${navHideClass}`}
      >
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
                aria-expanded={adminMenuOpen}
                onClick={() => { setMoreOpen(false); setAdminMenuOpen((v) => !v); }}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center rounded-2xl px-1.5 py-1.5 min-h-14 transition-colors ${
                  active || adminMenuOpen ? "bg-primary-light text-primary font-semibold" : "text-ink-muted hover:bg-surface-muted"
                }`}
              >
                <span className="material-symbols-outlined text-[22px] leading-none shrink-0" style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}>{item.icon}</span>
                <span className="text-xs leading-[1.25] font-medium mt-1 w-full text-center line-clamp-2 break-words">{t(item.labelKey)}</span>
              </button>
            );
          }
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? "page" : undefined}
              onClick={() => { setMoreOpen(false); setAdminMenuOpen(false); }}
              className={`flex-1 min-w-0 flex flex-col items-center justify-center rounded-2xl px-1.5 py-1.5 min-h-14 transition-colors ${
                active ? "bg-primary-light text-primary font-semibold" : "text-ink-muted hover:bg-surface-muted"
              }`}
            >
              <span className="material-symbols-outlined text-[22px] leading-none shrink-0" style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}>{item.icon}</span>
              <span className="text-xs leading-[1.25] font-medium mt-1 w-full text-center line-clamp-2 break-words">{t(item.labelKey)}</span>
            </Link>
          );
        })}

        <button
          type="button"
          aria-expanded={moreOpen}
          onClick={() => { setAdminMenuOpen(false); setMoreOpen((v) => !v); }}
          className="flex-1 min-w-0 flex flex-col items-center justify-center rounded-2xl px-1.5 py-1.5 min-h-14 transition-colors text-ink-muted hover:bg-surface-muted active:bg-surface-muted"
        >
          <span className="material-symbols-outlined text-[22px] leading-none shrink-0">more_horiz</span>
          <span className="text-xs leading-[1.25] font-medium mt-1 w-full text-center line-clamp-2 break-words">{t("nav.more")}</span>
        </button>
      </nav>

      <Dialog
        open={adminMenuOpen}
        onClose={() => setAdminMenuOpen(false)}
        variant="sheet-bottom"
        zIndexClass="z-[45]"
        backdropClassName="md:hidden bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm"
        panelClassName="w-[calc(100%-1.5rem)] mx-auto max-h-[70dvh] overflow-y-auto mb-[calc(5.25rem_+_env(safe-area-inset-bottom))] bg-surface border border-border rounded-3xl p-4 space-y-2 shadow-xl"
        ariaLabel={t("nav.sectionAdmin")}
      >
        <div className="text-xs font-semibold text-ink-muted px-2 pb-1">{t("nav.sectionAdmin")}</div>
        <div className="px-3 pt-1 pb-1 text-xs font-semibold text-ink-muted">{t("nav.admin")}</div>
        {adminSubItems.map((sub) => (
          <Link
            key={sub.to}
            to={sub.to}
            onClick={() => setAdminMenuOpen(false)}
            className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink"
          >
            <span className="material-symbols-outlined text-[20px] text-primary">{sub.icon}</span>
            <span>{sub.label}</span>
          </Link>
        ))}
      </Dialog>

      <Dialog
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        variant="sheet-bottom"
        zIndexClass="z-[45]"
        backdropClassName="md:hidden bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm"
        panelClassName="w-[calc(100%-1.5rem)] mx-auto max-h-[70dvh] overflow-y-auto mb-[calc(5.25rem_+_env(safe-area-inset-bottom))] bg-surface border border-border rounded-3xl p-4 space-y-2 shadow-xl"
        ariaLabel={t("nav.moreAria")}
      >
        {(role === "pm" || role === "admin") && (
          <>
            <div className="px-3 pt-1 pb-1 text-xs font-semibold text-ink-muted">{t("nav.sectionMenu")}</div>
            <Link to="/handovers" onClick={() => setMoreOpen(false)} className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink">
              <span className="material-symbols-outlined text-[20px] text-primary">inventory_2</span>
              <span>{t("nav.handovers")}</span>
            </Link>
            <div className="px-3 pt-3 pb-1 text-xs font-semibold text-ink-muted">{t("nav.admin")}</div>
            {adminSubItems.map((sub) => (
              <Link
                key={sub.to}
                to={sub.to}
                onClick={() => setMoreOpen(false)}
                className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink"
              >
                <span className="material-symbols-outlined text-[20px] text-primary">{sub.icon}</span>
                <span>{sub.label}</span>
              </Link>
            ))}
          </>
        )}
        {role === "admin" && (
          <>
            <div className="px-3 pt-3 pb-1 text-xs font-semibold text-ink-muted">{t("nav.experimentalGroup")}</div>
            {experimentalSubItems.map((sub) => (
              <Link
                key={sub.to}
                to={sub.to}
                onClick={() => setMoreOpen(false)}
                className="flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink"
              >
                <span className="material-symbols-outlined text-[20px] text-primary">{sub.icon}</span>
                <span>{sub.label}</span>
              </Link>
            ))}
          </>
        )}
        <div className="px-3 pt-3 pb-1 text-xs font-semibold text-ink-muted">{t("nav.sectionOther")}</div>
        {actor && (
          <button type="button" onClick={() => { setMoreOpen(false); onOpenProfile(); }} className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink text-left">
            <UserAvatar avatarConfig={avatarConfig} name={displayName} actorId={actor} size="xs" />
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
        {actor ? (
          <button type="button" onClick={() => { setMoreOpen(false); onRequestLogout(); }} className="w-full flex items-center gap-3 px-3 py-3 border-t border-border/60 mt-1 hover:bg-danger-bg/40 text-sm font-semibold text-danger text-left">
            <span className="material-symbols-outlined text-[20px]">logout</span>
            <span>{t("auth.logout")}</span>
          </button>
        ) : (
          <Link to="/login" onClick={() => setMoreOpen(false)} className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-semibold text-primary border-t border-border/60 mt-1 pt-3">
            <span className="material-symbols-outlined text-[20px]">login</span>
            <span>{t("auth.login")}</span>
          </Link>
        )}
      </Dialog>
    </>
  );
}
