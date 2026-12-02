export const themeStorageKey = "zentrix-prototype.theme";
export const classicDarkTheme = "dark-classic";

export const themeOptions = [
  { value: "system", label: "跟随系统" },
  { value: "light", label: "浅色" },
  { value: "dark", label: "冷灰深色" },
  { value: classicDarkTheme, label: "经典深色" },
] as const;

export type Theme = (typeof themeOptions)[number]["value"];

export function isTheme(value: string | null): value is Theme {
  return themeOptions.some((option) => option.value === value);
}

export function isDarkTheme(theme: Theme): boolean {
  return theme === "dark" || theme === classicDarkTheme;
}
