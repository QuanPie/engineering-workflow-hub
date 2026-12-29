import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useI18n } from "./i18n";

export type ThemeMode = "light" | "dark";

export const THEME_MODE_KEY = "eng_theme_mode";

interface ThemeContextValue {
  mode: ThemeMode;
  resolvedTheme: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function getCurrentActor(): string {
  try {
    return (localStorage.getItem("eng_actor") || "").trim();
  } catch {
    return "";
  }
}

function getActorThemeKey(actor: string): string {
  return `${THEME_MODE_KEY}:${actor}`;
}

function readStoredMode(): ThemeMode {
  try {
    const actor = getCurrentActor();
    const stored = actor
      ? localStorage.getItem(getActorThemeKey(actor))
      : localStorage.getItem(THEME_MODE_KEY);
    return stored === "dark" ? "dark" : "light";
  } catch { /* ignore */ }
  return "light";
}

function applyThemeToDocument(mode: ThemeMode) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", mode === "dark");
  delete root.dataset.darkTone;
  root.style.colorScheme = mode;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readStoredMode);

  useEffect(() => {
    applyThemeToDocument(mode);
  }, [mode]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_MODE_KEY || e.key === "eng_actor" || e.key?.startsWith(`${THEME_MODE_KEY}:`)) {
        setModeState(readStoredMode());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setMode = (next: ThemeMode) => {
    setModeState(next);
    try {
      const actor = getCurrentActor();
      if (actor) localStorage.setItem(getActorThemeKey(actor), next);
      localStorage.setItem(THEME_MODE_KEY, next);
    } catch { /* ignore */ }
  };

  return (
    <ThemeContext.Provider value={{ mode, resolvedTheme: mode, setMode }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}

export function ThemeSwitcher({ variant = "sidebar" }: { variant?: "sidebar" | "sheet" | "icon" }) {
  const { mode, setMode } = useTheme();
  const { t } = useI18n();
  const isSheet = variant === "sheet";
  const isIcon = variant === "icon";
  const isDark = mode === "dark";
  const iconLabel = isDark ? t("theme.switchToLight") : t("theme.switchToDark");

  return (
    <button
      type="button"
      aria-pressed={isDark}
      aria-label={isIcon ? iconLabel : undefined}
      onClick={() => setMode(isDark ? "light" : "dark")}
      className={
        isIcon
          ? "w-11 h-11 md:w-9 md:h-9 min-h-11 min-w-11 md:min-h-0 md:min-w-0 shrink-0 rounded-2xl md:rounded-xl flex items-center justify-center text-ink-muted hover:bg-surface-muted hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 transition-colors cursor-pointer"
          : isSheet
            ? "w-full flex items-center gap-3 px-3 py-3 rounded-2xl hover:bg-surface-muted text-sm font-medium text-ink text-left cursor-pointer transition-colors"
            : "w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors text-left cursor-pointer"
      }
    >
      <span
        className={`material-symbols-outlined ${isSheet || isIcon ? "text-[20px]" : "text-[18px]"} ${isSheet ? "text-primary" : ""}`}
      >
        {isDark ? "dark_mode" : "light_mode"}
      </span>
      {!isIcon && <span>{isDark ? "Dark Mode" : "Light Mode"}</span>}
    </button>
  );
}
