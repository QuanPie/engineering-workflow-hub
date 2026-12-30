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
    <header className="md:hidden apple-material border-b border-border/70 px-4 pb-2.5 pt-[calc(0.625rem_+_env(safe-area-inset-top))] flex items-center justify-between sticky top-0 z-50 shrink-0 gap-2">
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

const SHEET_ROW_BASE_CLASS =
  "w-full min-h-[48px] px-4 py-3 rounded-2xl flex items-center justify-between gap-3 text-sm font-semibold transition-colors";
const SHEET_ROW_STANDARD_CLASS = `${SHEET_ROW_BASE_CLASS} bg-surface-muted/60 hover:bg-surface-muted text-ink`;
const SHEET_ROW_DANGER_CLASS = `${SHEET_ROW_BASE_CLASS} bg-danger-bg/40 hover:bg-danger-bg/70 text-danger`;
const SHEET_ROW_PRIMARY_CLASS = `${SHEET_ROW_BASE_CLASS} bg-primary-light/60 hover:bg-primary-light text-primary`;
const SHEET_SECTION_LABEL_CLASS = "text-xs font-semibold text-ink-muted px-2 pt-2 pb-0.5";

function SheetHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2 pb-1">
      <h3 className="text-sm font-bold text-ink px-1">{title}</h3>
      <button
        type="button"
        onClick={onClose}
        aria-label="關閉"
        className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors shrink-0"
      >
        <span className="material-symbols-outlined text-[20px]">close</span>
      </button>
    </div>
  );
}

function SheetRowContent({ icon, label }: { icon: string; label: string }) {
  return (
    <>
      <span className="flex items-center gap-3 min-w-0">
        <span className="material-symbols-outlined text-[20px] shrink-0">{icon}</span>
        <span className="truncate">{label}</span>
      </span>
      <span className="material-symbols-outlined text-[18px] opacity-70 shrink-0">
        chevron_right
      </span>
    </>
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
  const sheetOpen = moreOpen || adminMenuOpen;

  const closeAdminMenu = () => {
    setAdminMenuOpen(false);
    setNavHidden(false);
  };

  const closeMoreMenu = () => {
    setMoreOpen(false);
    setNavHidden(false);
  };

  useEffect(() => {
    setNavHidden(false);
  }, [loc.pathname]);

  // Hide bottom nav on scroll down, reveal on scroll up. Ignore inner
  // scrollable panels/tables so only document/window/<main> drive visibility.
  // Pause tracking while a bottom sheet is open so closing a sheet never snaps
  // the bar away before the user scrolls again.
  useEffect(() => {
    if (hideBottomNav || sheetOpen) return;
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
  }, [hideBottomNav, sheetOpen]);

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

  const navVisible = !navHidden || sheetOpen;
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
        className={`md:hidden fixed left-3 right-3 bottom-[calc(0.5rem_+_env(safe-area-inset-bottom))] z-[48] rounded-3xl apple-material apple-hairline apple-shadow-float flex justify-around items-stretch gap-1.5 px-2 py-2 transition-transform duration-300 apple-ease motion-reduce:transition-none ${navVisible ? "" : "pointer-events-none"} ${navHideClass}`}
      >
        {primaryItems.map((item) => {
          const active =
            item.to === "/admin"
              ? item.match(loc.pathname) && !loc.pathname.startsWith("/admin/areas") && !loc.pathname.startsWith("/admin/experimental")
              : item.match(loc.pathname);
          if (item.to === "/admin") {
            const isSelected = active || adminMenuOpen;
            return (
              <button
                key={item.to}
                type="button"
                aria-expanded={adminMenuOpen}
                onClick={() => { setMoreOpen(false); setNavHidden(false); setAdminMenuOpen((v) => !v); }}
                className={`flex-1 min-w-0 flex flex-col items-center justify-center rounded-2xl px-1.5 min-h-[44px] h-11 transition-[background-color,color,transform] duration-150 apple-ease active:scale-[0.98] ${
                  isSelected ? "bg-primary-light text-primary font-semibold" : "text-ink-muted hover:text-ink hover:bg-surface-muted/80 active:bg-surface-muted font-medium"
                }`}
              >
                <span className="material-symbols-outlined text-[20px] leading-none shrink-0" style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}>{item.icon}</span>
                <span className="text-xs leading-tight mt-0.5 w-full text-center line-clamp-1 truncate">{t(item.labelKey)}</span>
              </button>
            );
          }
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? "page" : undefined}
              onClick={() => { setMoreOpen(false); setAdminMenuOpen(false); setNavHidden(false); }}
              className={`flex-1 min-w-0 flex flex-col items-center justify-center rounded-2xl px-1.5 min-h-[44px] h-11 transition-[background-color,color,transform] duration-150 apple-ease active:scale-[0.98] ${
                active ? "bg-primary-light text-primary font-semibold" : "text-ink-muted hover:text-ink hover:bg-surface-muted/80 active:bg-surface-muted font-medium"
              }`}
            >
              <span className="material-symbols-outlined text-[20px] leading-none shrink-0" style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}>{item.icon}</span>
              <span className="text-xs leading-tight mt-0.5 w-full text-center line-clamp-1 truncate">{t(item.labelKey)}</span>
            </Link>
          );
        })}

        <button
          type="button"
          aria-expanded={moreOpen}
          onClick={() => { setAdminMenuOpen(false); setNavHidden(false); setMoreOpen((v) => !v); }}
          className={`flex-1 min-w-0 flex flex-col items-center justify-center rounded-2xl px-1.5 min-h-[44px] h-11 transition-[background-color,color,transform] duration-150 apple-ease active:scale-[0.98] ${
            moreOpen ? "bg-primary-light text-primary font-semibold" : "text-ink-muted hover:text-ink hover:bg-surface-muted/80 active:bg-surface-muted font-medium"
          }`}
        >
          <span className="material-symbols-outlined text-[20px] leading-none shrink-0">more_horiz</span>
          <span className="text-xs leading-tight mt-0.5 w-full text-center line-clamp-1 truncate">{t("nav.more")}</span>
        </button>
      </nav>

      <Dialog
        open={adminMenuOpen}
        onClose={closeAdminMenu}
        variant="sheet-bottom"
        zIndexClass="z-[45]"
        backdropClassName="md:hidden bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
        panelClassName="w-[calc(100%-1.5rem)] mx-auto max-h-[70dvh] overflow-y-auto mb-[calc(4.75rem_+_env(safe-area-inset-bottom))] bg-surface border border-border/80 rounded-3xl p-4 apple-shadow-float space-y-2"
        ariaLabel={t("nav.sectionAdmin")}
      >
        <SheetHeader title={t("nav.sectionAdmin")} onClose={closeAdminMenu} />
        <div className="flex flex-col gap-2">
          {adminSubItems.map((sub) => (
            <Link
              key={sub.to}
              to={sub.to}
              onClick={closeAdminMenu}
              className={SHEET_ROW_STANDARD_CLASS}
            >
              <SheetRowContent icon={sub.icon} label={sub.label} />
            </Link>
          ))}
        </div>
      </Dialog>

      <Dialog
        open={moreOpen}
        onClose={closeMoreMenu}
        variant="sheet-bottom"
        zIndexClass="z-[45]"
        backdropClassName="md:hidden bg-black/35 dark:bg-black/60 backdrop-blur-[4px]"
        panelClassName="w-[calc(100%-1.5rem)] mx-auto max-h-[70dvh] overflow-y-auto mb-[calc(4.75rem_+_env(safe-area-inset-bottom))] bg-surface border border-border/80 rounded-3xl p-4 apple-shadow-float space-y-2"
        ariaLabel={t("nav.moreAria")}
      >
        <SheetHeader title={t("nav.more")} onClose={closeMoreMenu} />
        {(role === "pm" || role === "admin") && (
          <div className="flex flex-col gap-2">
            <div className={SHEET_SECTION_LABEL_CLASS}>{t("nav.sectionMenu")}</div>
            <Link to="/handovers" onClick={closeMoreMenu} className={SHEET_ROW_STANDARD_CLASS}>
              <SheetRowContent icon="inventory_2" label={t("nav.handovers")} />
            </Link>
            <div className={SHEET_SECTION_LABEL_CLASS}>{t("nav.admin")}</div>
            {adminSubItems.map((sub) => (
              <Link
                key={sub.to}
                to={sub.to}
                onClick={closeMoreMenu}
                className={SHEET_ROW_STANDARD_CLASS}
              >
                <SheetRowContent icon={sub.icon} label={sub.label} />
              </Link>
            ))}
          </div>
        )}
        {role === "admin" && (
          <div className="flex flex-col gap-2">
            <div className={SHEET_SECTION_LABEL_CLASS}>{t("nav.experimentalGroup")}</div>
            {experimentalSubItems.map((sub) => (
              <Link
                key={sub.to}
                to={sub.to}
                onClick={closeMoreMenu}
                className={SHEET_ROW_STANDARD_CLASS}
              >
                <SheetRowContent icon={sub.icon} label={sub.label} />
              </Link>
            ))}
          </div>
        )}
        <div className="flex flex-col gap-2">
          <div className={SHEET_SECTION_LABEL_CLASS}>{t("nav.sectionOther")}</div>
          {actor && (
            <button
              type="button"
              onClick={() => { closeMoreMenu(); onOpenProfile(); }}
              className={SHEET_ROW_STANDARD_CLASS}
            >
              <UserAvatar avatarConfig={avatarConfig} name={displayName} actorId={actor} size="xs" />
              <span className="truncate">{`個人資料（${displayName || actor}）`}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => { closeMoreMenu(); onOpenFeedback(); }}
            className={SHEET_ROW_STANDARD_CLASS}
          >
            <SheetRowContent icon="feedback" label={t("nav.feedback")} />
          </button>
          <button
            type="button"
            onClick={() => { closeMoreMenu(); onOpenFlow(); }}
            className={SHEET_ROW_STANDARD_CLASS}
          >
            <SheetRowContent icon="help" label={t("nav.flowHelp")} />
          </button>
          {actor ? (
            <button
              type="button"
              onClick={() => { closeMoreMenu(); onRequestLogout(); }}
              className={SHEET_ROW_DANGER_CLASS}
            >
              <SheetRowContent icon="logout" label={t("auth.logout")} />
            </button>
          ) : (
            <Link
              to="/login"
              onClick={closeMoreMenu}
              className={SHEET_ROW_PRIMARY_CLASS}
            >
              <SheetRowContent icon="login" label={t("auth.login")} />
            </Link>
          )}
        </div>
      </Dialog>
    </>
  );
}
