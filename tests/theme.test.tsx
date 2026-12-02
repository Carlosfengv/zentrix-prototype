// @vitest-environment jsdom

import { runInNewContext } from "node:vm";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ThemeProvider, useThemeContext } from "../src/providers/theme";
import { themeBootstrapScript } from "../src/providers/theme-bootstrap";

let prefersDark = false;
const listeners = new Set<() => void>();

beforeEach(() => {
  prefersDark = false;
  listeners.clear();
  localStorage.clear();
  document.documentElement.className = "";
  vi.stubGlobal("matchMedia", vi.fn(() => ({
    get matches() { return prefersDark; },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  })));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function ThemeControls() {
  const { theme, setTheme } = useThemeContext();
  return <>
    <output>{theme}</output>
    <button onClick={() => setTheme("light")}>light</button>
    <button onClick={() => setTheme("dark")}>dark</button>
    <button onClick={() => setTheme("dark-classic")}>dark-classic</button>
    <button onClick={() => setTheme("system")}>system</button>
  </>;
}

function changeSystemTheme(dark: boolean) {
  act(() => {
    prefersDark = dark;
    listeners.forEach((listener) => listener());
  });
}

it("resolves system mode and follows OS changes without replacing the saved preference", () => {
  prefersDark = true;
  const { unmount } = render(<ThemeProvider><ThemeControls /></ThemeProvider>);
  expect(document.documentElement.classList.contains("dark")).toBe(true);
  expect(screen.getByRole("status").textContent).toBe("system");
  changeSystemTheme(false);
  expect(document.documentElement.classList.contains("light")).toBe(true);
  expect(localStorage.getItem("zentrix-prototype.theme")).toBe("system");
  unmount();
  expect(listeners.size).toBe(0);
});

it("keeps an explicit choice independent of the OS, then resumes following the OS", () => {
  prefersDark = true;
  render(<ThemeProvider><ThemeControls /></ThemeProvider>);
  fireEvent.click(screen.getByRole("button", { name: "light" }));
  expect(document.documentElement.classList.contains("light")).toBe(true);
  expect(listeners.size).toBe(0);
  changeSystemTheme(false);
  changeSystemTheme(true);
  expect(document.documentElement.classList.contains("light")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "system" }));
  expect(document.documentElement.classList.contains("dark")).toBe(true);
  expect(listeners.size).toBe(1);
});

it("switches between the two dark palettes and clears the classic palette in system mode", () => {
  const root = document.documentElement;
  render(<ThemeProvider defaultTheme="dark"><ThemeControls /></ThemeProvider>);
  fireEvent.click(screen.getByRole("button", { name: "dark-classic" }));
  expect(root.classList.contains("dark")).toBe(true);
  expect(root.classList.contains("dark-classic")).toBe(true);
  expect(localStorage.getItem("zentrix-prototype.theme")).toBe("dark-classic");
  changeSystemTheme(true);
  expect(root.classList.contains("dark-classic")).toBe(true);

  fireEvent.click(screen.getByRole("button", { name: "dark" }));
  expect(root.classList.contains("dark")).toBe(true);
  expect(root.classList.contains("dark-classic")).toBe(false);
  expect(localStorage.getItem("zentrix-prototype.theme")).toBe("dark");

  fireEvent.click(screen.getByRole("button", { name: "dark-classic" }));
  fireEvent.click(screen.getByRole("button", { name: "system" }));
  expect(root.classList.contains("dark")).toBe(true);
  expect(root.classList.contains("dark-classic")).toBe(false);
  expect(localStorage.getItem("zentrix-prototype.theme")).toBe("system");
});

it.each([
  { saved: null, dark: true, expected: "dark" },
  { saved: "system", dark: false, expected: "light" },
  { saved: "light", dark: true, expected: "light" },
  { saved: "dark", dark: false, expected: "dark" },
  { saved: "dark-classic", dark: false, expected: "dark dark-classic" },
])("restores $expected before first paint (saved: $saved, system dark: $dark)", ({ saved, dark, expected }) => {
  runInNewContext(themeBootstrapScript, {
    document,
    window: { localStorage: { getItem: () => saved }, matchMedia: () => ({ matches: dark }) },
  });
  expect(document.documentElement.className).toBe(expected);
});

it("still resolves the OS theme before first paint when storage is unavailable", () => {
  runInNewContext(themeBootstrapScript, {
    document,
    window: {
      localStorage: { getItem: () => { throw new Error("Storage unavailable"); } },
      matchMedia: () => ({ matches: true }),
    },
  });
  expect(document.documentElement.className).toBe("dark");
});
