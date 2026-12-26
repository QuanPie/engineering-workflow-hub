import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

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

export function ThemeSwitcher({ variant = "sidebar" }: { variant?: "sidebar" | "sheet" }) {
  const { mode, setMode } = useTheme();
  const isSheet = variant === "sheet";
  const isDark = mode === "dark";

  return (
    <button
      type="button"
      aria-pressed={isDark}
      onClick={() => setMode(isDark ? "light" : "dark")}
      className={
        isSheet
          ? "w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-surface-muted text-sm font-medium text-ink text-left cursor-pointer transition-colors"
          : "w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors text-left cursor-pointer"
      }
    >
      <span
        className={`material-symbols-outlined ${isSheet ? "text-[20px] text-primary" : "text-[18px]"}`}
      >
        {isDark ? "dark_mode" : "light_mode"}
      </span>
      <span>{isDark ? "Dark Mode" : "Light Mode"}</span>
    </button>
  );
}
