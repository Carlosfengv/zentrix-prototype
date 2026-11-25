import { describe, expect, it } from "vitest";
import { formatWorkspaceTabLabels, layoutWorkspaceTabs, reorderWorkspaceTabs, toggleWorkspaceTabPin, visibleWorkspaceTabs, workspaceTabStrip } from "../src/features/workspace/workspace-tab-layout";

describe("workspace tab sizing", () => {
  it("caps preferred width and divides constrained space evenly", () => {
    expect(layoutWorkspaceTabs(0, 640)).toEqual([]);
    expect(layoutWorkspaceTabs(2, 700)).toEqual([232, 232]);
    expect(layoutWorkspaceTabs(3, 364)).toEqual([120, 120, 120]);
    expect(layoutWorkspaceTabs(3, 366)).toEqual([121, 121, 120]);
  });

  it("keeps every tab at or above the minimum", () => {
    expect(layoutWorkspaceTabs(2, 200)).toEqual([120, 120]);
    expect(layoutWorkspaceTabs(1, 119)).toEqual([120]);
  });

  it("shows whole tabs and keeps a selected overflow tab in view", () => {
    expect(visibleWorkspaceTabs(5, 3, 242)).toEqual({ start: 2, end: 4 });
    expect(visibleWorkspaceTabs(5, -1, 241)).toEqual({ start: 0, end: 1 });
    expect(visibleWorkspaceTabs(5, 0, 119)).toEqual({ start: 0, end: 0 });
    expect(visibleWorkspaceTabs(2, 1, 800)).toEqual({ start: 0, end: 2 });
  });

  it("keeps the same overflow window when a reorder moves selection earlier within it", () => {
    expect(visibleWorkspaceTabs(6, 3, 364, 3)).toEqual({ start: 3, end: 6 });
    expect(visibleWorkspaceTabs(6, 2, 364, 3)).toEqual({ start: 0, end: 3 });
  });
});

describe("workspace tab order", () => {
  it("moves one tab to the target slot and preserves the tab objects", () => {
    const tabs = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
    const right = reorderWorkspaceTabs(tabs, "b", "d");
    expect(right.map(({ id }) => id)).toEqual(["a", "c", "d", "b", "e"]);
    expect(right[3]).toBe(tabs[1]);
    expect(reorderWorkspaceTabs(right, "b", "c")).toEqual(tabs);
    expect(reorderWorkspaceTabs(tabs, "b", "home")).toBe(tabs);
  });

  it("moves pinned tabs to the leading group and keeps drag reordering within each group", () => {
    const tabs = [{ id: "a" }, { id: "b", pinned: true }, { id: "c" }];
    const pinned = toggleWorkspaceTabPin([tabs[1], tabs[0], tabs[2]], "c");
    expect(pinned.map(({ id }) => id)).toEqual(["b", "c", "a"]);
    expect(reorderWorkspaceTabs(pinned, "a", "b")).toBe(pinned);
    expect(reorderWorkspaceTabs(pinned, "b", "c").map(({ id }) => id)).toEqual(["c", "b", "a"]);
    expect(toggleWorkspaceTabPin(pinned, "b").map(({ id }) => id)).toEqual(["c", "b", "a"]);
  });

  it("keeps the active tab visible when pinned and regular tabs compete for room", () => {
    const tabs = [{ id: "a", pinned: true }, { id: "b", pinned: true }, { id: "c" }, { id: "d" }];
    expect(workspaceTabStrip(tabs, 3, 242)).toMatchObject({
      pinnedStart: 0, visiblePinnedCount: 1, regular: { start: 1, end: 2 },
    });
    expect(workspaceTabStrip(tabs, 1, 120)).toMatchObject({
      pinnedStart: 1, visiblePinnedCount: 1, regular: { start: 0, end: 0 },
    });
  });

  it("disambiguates duplicate cross-product tab titles while keeping unique labels concise", () => {
    const railNames: Record<string, string> = { connect: "Connect", eval: "Eval" };
    const single = [{ id: "1", label: "模型", product: "connect" }];
    expect(formatWorkspaceTabLabels(single, (tab) => tab.label, (p) => railNames[p]).get("1")).toBe("模型");

    const colliding = [
      { id: "1", label: "模型", product: "connect" },
      { id: "2", label: "模型", product: "eval" },
      { id: "3", label: "Trace", product: "eval" },
    ];
    const labels = formatWorkspaceTabLabels(colliding, (tab) => tab.label, (p) => railNames[p]);
    expect(labels.get("1")).toBe("模型 · Connect");
    expect(labels.get("2")).toBe("模型 · Eval");
    expect(labels.get("3")).toBe("Trace");
  });
});
