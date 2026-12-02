"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import { classicDarkTheme, isDarkTheme, isTheme, themeStorageKey, type Theme } from "./theme-preferences";

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function useThemeContext() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useThemeContext must be used within a ThemeProvider");
  return ctx;
}

function ThemeProvider({
  children,
  defaultTheme = "system",
}: {
  children: ReactNode;
  defaultTheme?: Theme;
}) {
  const [theme, setThemeState] = useState<Theme>(defaultTheme);
  // Defer reading browser storage until after hydration so the server and
  // client render the same initial markup. DOM updates wait for this read,
  // which also avoids an unnecessary transition when restoring a choice.
  const [isThemeReady, setIsThemeReady] = useState(false);
  const transitionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Skip the `.transitioning` guard on mount — only user-triggered theme
  // changes should suppress/retime transitions.
  const hasAppliedRef = useRef(false);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
  }, []);

  useEffect(() => {
    try {
      const savedTheme = window.localStorage.getItem(themeStorageKey);
      if (isTheme(savedTheme)) setThemeState(savedTheme);
    } catch {
      // Theme switching should still work when storage is unavailable, such as
      // in a privacy-restricted browser context.
    } finally {
      setIsThemeReady(true);
    }
  }, []);

  // Always resolve system mode to a root class so tokens, icons and native
  // controls use the same theme, including when the OS changes at runtime.
  useEffect(() => {
    if (!isThemeReady) return;

    const root = document.documentElement;
    const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const dark = theme === "system" ? systemTheme.matches : isDarkTheme(theme);
      const resolvedTheme = dark ? "dark" : "light";
      const classic = theme === classicDarkTheme;
      const animate = hasAppliedRef.current;
      hasAppliedRef.current = true;
      if (root.classList.contains(resolvedTheme) && root.classList.contains(classicDarkTheme) === classic) return;

      if (animate) {
        root.classList.add("transitioning");
        void root.offsetHeight;
      }
      root.classList.remove("light", "dark");
      root.classList.add(resolvedTheme);
      root.classList.toggle(classicDarkTheme, classic);
      if (animate) {
        if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current);
        transitionTimeoutRef.current = setTimeout(
          () => root.classList.remove("transitioning"),
          200
        );
      }
    };

    applyTheme();
    if (theme === "system") systemTheme.addEventListener("change", applyTheme);
    return () => {
      systemTheme.removeEventListener("change", applyTheme);
      if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current);
      root.classList.remove("transitioning");
    };
  }, [isThemeReady, theme]);

  // Write from the state effect so every theme change persists across refreshes.
  useEffect(() => {
    if (!isThemeReady) return;

    try {
      window.localStorage.setItem(themeStorageKey, theme);
    } catch {
      // Storage is optional; the in-session theme remains functional.
    }
  }, [isThemeReady, theme]);

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export { ThemeProvider, useThemeContext };
export type { Theme };
