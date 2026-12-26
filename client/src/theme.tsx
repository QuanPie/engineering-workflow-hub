import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useI18n } from "./i18n";

export type ThemeMode = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_MODE_KEY = "eng_theme_mode";

interface ThemeContextValue {
  mode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readStoredMode(): ThemeMode {
  try {
    const value = localStorage.getItem(THEME_MODE_KEY);
    if (value === "light" || value === "dark" || value === "system") return value;
  } catch { /* ignore */ }
  return "system";
}

function getSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function applyThemeToDocument(resolvedTheme: ResolvedTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", resolvedTheme === "dark");
  delete root.dataset.darkTone;
  root.style.colorScheme = resolvedTheme;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readStoredMode);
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
    applyThemeToDocument(resolvedTheme);
  }, [resolvedTheme]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_MODE_KEY) setModeState(readStoredMode());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setMode = (next: ThemeMode) => {
    setModeState(next);
    try { localStorage.setItem(THEME_MODE_KEY, next); } catch { /* ignore */ }
  };

  return (
    <ThemeContext.Provider value={{ mode, resolvedTheme, setMode }}>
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

export function ThemeSwitcher({ variant = "sidebar" }: { variant?: "sidebar" | "sheet" }) {
  const { mode, setMode } = useTheme();
  const { t } = useI18n();
  const isSheet = variant === "sheet";

  return (
    <div
      className={
        isSheet
          ? "min-h-[48px] px-3 py-1.5 rounded-xl flex items-center justify-between gap-2 text-ink"
          : "h-9 px-3 rounded-lg flex items-center justify-between gap-2 text-ink-muted"
      }
    >
      <div className={`flex items-center shrink-0 ${isSheet ? "gap-3 text-ink" : "gap-2 text-ink-muted"}`}>
        <span
          className={`material-symbols-outlined ${isSheet ? "text-[20px] text-primary" : "text-[18px]"}`}
        >
          palette
        </span>
        <span className={isSheet ? "text-sm font-medium" : "text-xs font-medium"}>
          {t("theme.label")}
        </span>
      </div>

      <div
        role="group"
        aria-label={t("theme.label")}
        className={`inline-flex items-center rounded-lg border border-border bg-surface-muted/70 shrink-0 ${
          isSheet ? "p-1 gap-0.5" : "p-0.5 gap-0.5"
        }`}
      >
        {MODE_OPTIONS.map((opt) => {
          const active = mode === opt.value;
          const label = t(opt.labelKey);
          return (
            <button
              key={opt.value}
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={active}
              onClick={() => setMode(opt.value)}
              className={`flex items-center justify-center rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                isSheet ? "w-9 h-8" : "w-7 h-6"
              } ${
                active
                  ? "bg-surface text-primary dark:bg-primary dark:text-white shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <span
                className={`material-symbols-outlined leading-none ${isSheet ? "text-[18px]" : "text-[16px]"}`}
                style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}
              >
                {opt.icon}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
