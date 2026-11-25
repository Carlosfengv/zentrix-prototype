// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WorkspaceTabSearch } from "../src/features/workspace/workspace-tab-search";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(window, "matchMedia", { configurable: true, value: vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function TabSearch() {
  const tabs = [
    { id: "models", label: "模型", productLabel: "Connect", icon: null, pinned: false },
    { id: "mcp", label: "MCP", productLabel: "Connect", icon: null, pinned: false },
  ];
  return <WorkspaceTabSearch tabs={tabs} activeId="models" overflow={false}
    onSelect={() => {}} onClose={() => {}} onAction={() => {}}
    getActiveTrigger={() => null} />;
}

async function openRowActions() {
  fireEvent.click(screen.getByRole("button", { name: "搜索标签" }));
  fireEvent.click(await screen.findByRole("button", { name: "模型 的标签操作" }));
  return screen.findByRole("menu", { name: /标签操作/ });
}

it("keeps the tab list open while opening More and switching between row menus", async () => {
  render(<TabSearch />);
  const menu = await openRowActions();
  expect(screen.getByRole("textbox", { name: "搜索已打开的标签" })).toBeTruthy();
  expect(within(screen.getByRole("list", { name: "已打开的标签" })).getAllByRole("listitem")).toHaveLength(2);
  expect(within(menu).getByRole("menuitem", { name: "固定" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "MCP 的标签操作" }));
  await screen.findByRole("menu", { name: "MCP 的标签操作" });
  expect(screen.queryByRole("menu", { name: "模型 的标签操作" })).toBeNull();
  expect(screen.getByRole("textbox", { name: "搜索已打开的标签" })).toBeTruthy();
});

it("dismisses only the row actions on Escape and returns focus to More", async () => {
  render(<TabSearch />);
  const menu = await openRowActions();
  fireEvent.keyDown(menu, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  expect(screen.getByRole("textbox", { name: "搜索已打开的标签" })).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "模型 的标签操作" })));
});
