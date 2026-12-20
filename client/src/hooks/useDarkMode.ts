import { useState, useEffect, useCallback } from "react";

export type AppTheme = "light" | "dark" | "warm";

export interface AppThemeOption {
  id: AppTheme;
  label: string;
  desc: string;
  isDark: boolean;
  /** Preview swatch hexes: [background, card, primary] */
  swatch: [string, string, string];
}

export const APP_THEMES: AppThemeOption[] = [
  { id: "light", label: "Sáng", desc: "Rõ nét, hợp ban ngày", isDark: false, swatch: ["#f4f4f5", "#ffffff", "#0070e0"] },
  { id: "dark", label: "Tối", desc: "Tương phản cao cho ban đêm", isDark: true, swatch: ["#111113", "#1b1b1d", "#4da3fa"] },
  { id: "warm", label: "Giấy ấm", desc: "Lọc ánh sáng xanh, êm mắt", isDark: false, swatch: ["#f4efe6", "#fbf9f4", "#1761ab"] },
];

const THEME_ORDER: readonly AppTheme[] = ["light", "dark", "warm"];
const THEME_KEY = "codeclass.theme";
const THEME_EVENT = "codeclass:theme-change";

function normalizeTheme(v: string | null): AppTheme | null {
  if (v === "light" || v === "dark" || v === "warm") return v;
  if (v === "dim") return "dark";
  return null;
}

export function nextAppTheme(theme: AppTheme): AppTheme {
  const idx = THEME_ORDER.indexOf(theme);
  return THEME_ORDER[(idx + 1) % THEME_ORDER.length];
}

export function isDarkAppTheme(theme: AppTheme): boolean {
  return theme === "dark";
}

export function readInitialTheme(): AppTheme {
  if (typeof window === "undefined") return "light";
  const attr = normalizeTheme(document.documentElement.getAttribute("data-theme"));
  if (attr) return attr;
  try {
    const saved = normalizeTheme(localStorage.getItem(THEME_KEY));
    if (saved) return saved;
    const legacy = localStorage.getItem("darkMode");
    if (legacy === "true") return "dark";
    if (legacy === "false") return "light";
  } catch {
    /* ignore */
  }
  if (document.documentElement.classList.contains("dark")) return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyAppTheme(theme: AppTheme, disableTransitions = false) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const dark = isDarkAppTheme(theme);
  if (disableTransitions) {
    root.classList.add("theme-switching");
  }
  root.setAttribute("data-theme", theme);
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
  try {
    localStorage.setItem(THEME_KEY, theme);
    localStorage.setItem("darkMode", String(dark));
  } catch {
    /* ignore */
  }
  if (disableTransitions) {
    // Force reflow so the new theme paints cleanly before re-enabling transitions.
    void root.offsetHeight;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        root.classList.remove("theme-switching");
      });
    });
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState<AppTheme>(readInitialTheme);

  useEffect(() => {
    applyAppTheme(theme);
  }, [theme]);

  useEffect(() => {
    const onEvent = (ev: Event) => {
      const next = normalizeTheme((ev as CustomEvent<string>).detail ?? null);
      if (next) setThemeState(next);
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === THEME_KEY) {
        const next = normalizeTheme(ev.newValue);
        if (next) setThemeState(next);
      }
    };
    window.addEventListener(THEME_EVENT, onEvent);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(THEME_EVENT, onEvent);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setTheme = useCallback((next: AppTheme) => {
    applyAppTheme(next, true);
    setThemeState(next);
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: next }));
  }, []);

  /** Cycles sequentially through light -> dark -> warm -> light. */
  const cycleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next = nextAppTheme(prev);
      applyAppTheme(next, true);
      window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: next }));
      return next;
    });
  }, []);

  return {
    theme,
    dark: isDarkAppTheme(theme),
    setTheme,
    toggle: cycleTheme,
    cycleTheme,
  };
}

/** Backward-compatible hook used across the app (`{ dark, toggle }` plus `{ theme, setTheme, cycleTheme }`). */
export function useDarkMode() {
  return useTheme();
}
