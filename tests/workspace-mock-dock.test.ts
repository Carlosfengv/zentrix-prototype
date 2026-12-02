import { describe, expect, it } from "vitest";
import { constrainDockPoint, findDockPosition, pointOnDock, type DockLayout } from "../src/features/workspace/workspace-mock-dock";

const layout: DockLayout = {
  range: { left: 12, top: 12, right: 700, bottom: 550 },
  button: { width: 100, height: 44 },
  obstacles: [],
};

describe("Mock button docking", () => {
  it.each([
    { drop: { x: 370, y: 49 }, edge: "top", point: { x: 370, y: 12 } },
    { drop: { x: 625, y: 276 }, edge: "right", point: { x: 700, y: 276 } },
    { drop: { x: 360, y: 495 }, edge: "bottom", point: { x: 360, y: 550 } },
    { drop: { x: 49, y: 300 }, edge: "left", point: { x: 12, y: 300 } },
  ])("snaps to the nearest free $edge edge", ({ drop, edge, point }) => {
    expect(findDockPosition(layout, drop)).toMatchObject({ edge, point });
  });

  it("moves along the edge to clear an input area near the drop point", () => {
    const withComposer = { ...layout, obstacles: [{ left: 200, top: 490, right: 640, bottom: 610 }] };
    expect(findDockPosition(withComposer, { x: 610, y: 530 })).toMatchObject({ edge: "bottom", point: { x: 648, y: 550 } });
  });

  it("keeps a saved edge when a narrow login form leaves a gap along it", () => {
    const mobile = { ...layout, range: { left: 12, top: 12, right: 208, bottom: 550 }, obstacles: [
      { left: 16, top: 110, right: 304, bottom: 480 },
    ] };
    const saved = { edge: "left", offset: 0.5 } as const;
    expect(findDockPosition(mobile, pointOnDock(saved, mobile.range), saved.edge)).toMatchObject({ edge: "left", point: { x: 12, y: 488 } });
  });

  it("uses another edge when the requested edge is blocked across its length", () => {
    const withWideComposer = { ...layout, obstacles: [{ left: 0, top: 486, right: 820, bottom: 610 }] };
    expect(findDockPosition(withWideComposer, { x: 640, y: 550 }, "bottom")).toMatchObject({ edge: "right", point: { x: 700, y: 434 } });
    const filled = { ...layout, obstacles: [{ left: 0, top: 0, right: 820, bottom: 610 }] };
    expect(findDockPosition(filled, { x: 640, y: 550 })).toBeUndefined();
  });

  it("constrains a dragged button and projects relative offsets on resize", () => {
    expect(constrainDockPoint({ x: -5, y: 630 }, layout.range)).toEqual({ x: 12, y: 550 });
    const saved = findDockPosition(layout, { x: 356, y: 525 });
    expect(saved).toMatchObject({ edge: "bottom", offset: 0.5 });
    expect(pointOnDock(saved!, { left: 12, top: 12, right: 208, bottom: 710 })).toEqual({ x: 110, y: 710 });
  });
});
