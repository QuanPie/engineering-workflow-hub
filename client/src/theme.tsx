import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useI18n } from "./i18n";

export type ThemeMode = "system" | "light" | "dark";
export type DarkTone = "slate" | "zinc";
export type ResolvedTheme = "light" | "dark";

export const THEME_MODE_KEY = "eng_theme_mode";
export const DARK_TONE_KEY = "eng_dark_tone";

interface ThemeContextValue {
  mode: ThemeMode;
  darkTone: DarkTone;
  resolvedTheme: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
  setDarkTone: (tone: DarkTone) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readStoredMode(): ThemeMode {
  try {
    const value = localStorage.getItem(THEME_MODE_KEY);
    if (value === "light" || value === "dark" || value === "system") return value;
  } catch { /* ignore */ }
  return "system";
}

function readStoredDarkTone(): DarkTone {
  try {
    const value = localStorage.getItem(DARK_TONE_KEY);
    if (value === "slate" || value === "zinc") return value;
  } catch { /* ignore */ }
  return "slate";
}

function getSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function applyThemeToDocument(resolvedTheme: ResolvedTheme, darkTone: DarkTone) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", resolvedTheme === "dark");
  root.dataset.darkTone = darkTone;
  root.style.colorScheme = resolvedTheme;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readStoredMode);
  const [darkTone, setDarkToneState] = useState<DarkTone>(readStoredDarkTone);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(getSystemPrefersDark);

  const resolvedTheme: ResolvedTheme = mode === "system" ? (systemPrefersDark ? "dark" : "light") : mode;

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    setSystemPrefersDark(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    applyThemeToDocument(resolvedTheme, darkTone);
  }, [resolvedTheme, darkTone]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_MODE_KEY) setModeState(readStoredMode());
      if (e.key === DARK_TONE_KEY) setDarkToneState(readStoredDarkTone());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setMode = (next: ThemeMode) => {
    setModeState(next);
    try { localStorage.setItem(THEME_MODE_KEY, next); } catch { /* ignore */ }
  };

  const setDarkTone = (next: DarkTone) => {
    setDarkToneState(next);
    try { localStorage.setItem(DARK_TONE_KEY, next); } catch { /* ignore */ }
  };

  return (
    <ThemeContext.Provider value={{ mode, darkTone, resolvedTheme, setMode, setDarkTone }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}

const MODE_OPTIONS: { value: ThemeMode; icon: string; labelKey: string }[] = [
  { value: "system", icon: "desktop_windows", labelKey: "theme.system" },
  { value: "light", icon: "light_mode", labelKey: "theme.light" },
  { value: "dark", icon: "dark_mode", labelKey: "theme.dark" },
];

const TONE_OPTIONS: { value: DarkTone; dotClass: string; labelKey: string }[] = [
  { value: "slate", dotClass: "bg-[#131C2E] border-blue-400/60", labelKey: "theme.toneSlate" },
  { value: "zinc", dotClass: "bg-[#141417] border-zinc-400/60", labelKey: "theme.toneZinc" },
];

export function ThemeSwitcher({ variant = "sidebar" }: { variant?: "sidebar" | "sheet" }) {
  const { mode, darkTone, resolvedTheme, setMode, setDarkTone } = useTheme();
  const { t } = useI18n();
  const isSheet = variant === "sheet";
  const headerIcon = mode === "system" ? "contrast" : resolvedTheme === "dark" ? "dark_mode" : "light_mode";

  return (
    <div className={isSheet ? "px-3 py-2.5 rounded-xl bg-surface-muted/50 border border-border/70 space-y-2" : "px-3 py-2 rounded-lg bg-surface-muted/40 border border-border/60 space-y-2"}>
      <div className="flex items-center gap-2 text-xs font-medium text-ink-muted">
        <span className={`material-symbols-outlined ${isSheet ? "text-[18px] text-primary" : "text-[16px]"}`}>{headerIcon}</span>
        <span>{t("theme.label")}</span>
      </div>
      <div role="group" aria-label={t("theme.label")} className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-canvas border border-border">
        {MODE_OPTIONS.map((opt) => {
          const active = mode === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => setMode(opt.value)}
              className={`flex items-center justify-center gap-1 rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer ${
                isSheet ? "min-h-[36px] px-2" : "min-h-[30px] px-1.5"
              } ${
                active
                  ? "bg-primary text-white shadow-xs"
                  : "text-ink-muted hover:text-ink hover:bg-surface-muted"
              }`}
            >
              <span className="material-symbols-outlined text-[14px] leading-none shrink-0">{opt.icon}</span>
              <span className="truncate">{t(opt.labelKey)}</span>
            </button>
          );
        })}
      </div>
      {resolvedTheme === "dark" && (
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-xs text-ink-muted shrink-0">{t("theme.darkTone")}</span>
          <div role="group" aria-label={t("theme.darkTone")} className="flex items-center gap-1">
            {TONE_OPTIONS.map((opt) => {
              const active = darkTone === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDarkTone(opt.value)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer ${
                    isSheet ? "min-h-[32px]" : "min-h-[26px]"
                  } ${
                    active
                      ? "bg-primary-light border-primary/60 text-primary font-semibold"
                      : "bg-surface border-border text-ink-muted hover:text-ink hover:bg-surface-muted"
                  }`}
                >
                  <span aria-hidden="true" className={`w-2.5 h-2.5 rounded-full border shrink-0 ${opt.dotClass}`} />
                  <span className="truncate">{t(opt.labelKey)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
