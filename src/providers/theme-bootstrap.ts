// Restore the saved choice before either root layout paints. ThemeProvider
// remains responsible for changes after hydration and system-mode selection.
export const themeBootstrapScript = `(() => {
  let theme;
  try {
    theme = window.localStorage.getItem("zentrix-prototype.theme");
  } catch {}
  const resolvedTheme = theme === "light" || theme === "dark"
    ? theme
    : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.classList.remove("light", "dark");
  document.documentElement.classList.add(resolvedTheme);
})();`;
