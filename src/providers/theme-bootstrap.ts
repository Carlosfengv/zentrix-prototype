import { classicDarkTheme, themeStorageKey } from "./theme-preferences";

// Restore the saved choice before either root layout paints. ThemeProvider
// remains responsible for changes after hydration and system-mode selection.
export const themeBootstrapScript = `(() => {
  let theme;
  try {
    theme = window.localStorage.getItem(${JSON.stringify(themeStorageKey)});
  } catch {}
  const classic = theme === ${JSON.stringify(classicDarkTheme)};
  const dark = classic || theme === "dark" || (theme !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(dark ? "dark" : "light");
  root.classList.toggle(${JSON.stringify(classicDarkTheme)}, classic);
})();`;
