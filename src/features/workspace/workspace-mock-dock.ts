export const dockEdges = ["bottom", "right", "top", "left"] as const;
export type DockEdge = (typeof dockEdges)[number];
export type DockPoint = { x: number; y: number };
export type DockRect = { left: number; top: number; right: number; bottom: number };
export type DockPosition = { edge: DockEdge; offset: number };
type DockPlacement = DockPosition & { point: DockPoint };
export type DockLayout = {
  range: DockRect;
  button: { width: number; height: number };
  obstacles: readonly DockRect[];
};

const clearance = 8;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function constrainDockPoint(point: DockPoint, range: DockRect): DockPoint {
  return { x: clamp(point.x, range.left, range.right), y: clamp(point.y, range.top, range.bottom) };
}

function isHorizontal(edge: DockEdge) {
  return edge === "top" || edge === "bottom";
}

export function pointOnDock(position: DockPosition, range: DockRect): DockPoint {
  const { edge, offset } = position;
  return isHorizontal(edge)
    ? { x: range.left + (range.right - range.left) * offset, y: range[edge] }
    : { x: range[edge], y: range.top + (range.bottom - range.top) * offset };
}

function nearestOnEdge({ range, button, obstacles }: DockLayout, point: DockPoint, edge: DockEdge) {
  const horizontal = isHorizontal(edge);
  const min = horizontal ? range.left : range.top;
  const max = horizontal ? range.right : range.bottom;
  const target = clamp(horizontal ? point.x : point.y, min, max);
  const crossAxis = range[edge];
  const length = horizontal ? button.width : button.height;
  const thickness = horizontal ? button.height : button.width;

  // Project protected rectangles onto the edge as intervals the button cannot occupy.
  const blocked = obstacles.flatMap((rect) => {
    const near = horizontal ? rect.top : rect.left;
    const far = horizontal ? rect.bottom : rect.right;
    if (crossAxis + thickness <= near - clearance || crossAxis >= far + clearance) return [];
    const start = (horizontal ? rect.left : rect.top) - length - clearance;
    const end = (horizontal ? rect.right : rect.bottom) + clearance;
    return [{ start, end }];
  });

  const offsets = [target, ...blocked.flatMap(({ start, end }) => [start, end])];
  const along = offsets
    .filter((value) => value >= min && value <= max && blocked.every(({ start, end }) => value <= start || value >= end))
    .sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0];
  if (along === undefined) return;

  return {
    edge,
    offset: max === min ? 0 : (along - min) / (max - min),
    point: horizontal ? { x: along, y: crossAxis } : { x: crossAxis, y: along },
  };
}

export function findDockPosition(layout: DockLayout, point: DockPoint, preferred?: DockEdge): DockPlacement | undefined {
  const distance = ({ x, y }: DockPoint) => (x - point.x) ** 2 + (y - point.y) ** 2;
  const placements = dockEdges.flatMap((edge) => nearestOnEdge(layout, point, edge) ?? []);
  return placements.find(({ edge }) => edge === preferred) ?? placements.sort((a, b) => distance(a.point) - distance(b.point))[0];
}
