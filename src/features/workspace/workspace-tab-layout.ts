// Chrome's 232 DIP tab interior, adapted to the workspace's non-overlapping tabs.
export const preferredTabWidth = 232;
export const minimumTabWidth = 120;
export const tabGap = 2;

type TabOrderEntry = { id: string; pinned?: boolean };

export function layoutWorkspaceTabs(count: number, available: number) {
  if (count === 0) return [];
  const space = Math.floor(available) - (count - 1) * tabGap;
  const width = Math.max(minimumTabWidth, Math.min(preferredTabWidth, Math.floor(space / count)));
  const extra = width < preferredTabWidth ? space - width * count : 0;
  return Array.from({ length: count }, (_, index) => width + (index < extra ? 1 : 0));
}

export function visibleWorkspaceTabs(count: number, activeIndex: number, available: number, previousStart?: number) {
  const capacity = Math.min(count, Math.max(0, Math.floor((available + tabGap) / (minimumTabWidth + tabGap))));
  if (capacity === 0) return { start: 0, end: 0 };
  if (previousStart !== undefined) {
    const start = Math.min(previousStart, count - capacity);
    if (activeIndex >= start && activeIndex < start + capacity) return { start, end: start + capacity };
  }
  const start = Math.max(0, activeIndex - capacity + 1);
  return { start, end: start + capacity };
}

export function workspaceTabStrip(tabs: readonly TabOrderEntry[], activeIndex: number, available: number, previousStart?: number) {
  const pinnedCount = tabs.filter(({ pinned }) => pinned).length;
  const reserve = activeIndex >= pinnedCount && available >= minimumTabWidth ? minimumTabWidth : 0;
  const visiblePinnedCount = Math.min(pinnedCount, Math.max(0, Math.floor((available - reserve + (reserve ? 0 : tabGap)) / (minimumTabWidth + tabGap))));
  const pinnedStart = activeIndex < pinnedCount ? Math.max(0, activeIndex - visiblePinnedCount + 1) : 0;
  const availableRegular = Math.max(0, available - visiblePinnedCount * (minimumTabWidth + tabGap));
  const regular = visibleWorkspaceTabs(tabs.length - pinnedCount, activeIndex - pinnedCount, availableRegular, previousStart);
  return { pinnedCount, pinnedStart, visiblePinnedCount, regular };
}

export function toggleWorkspaceTabPin<T extends TabOrderEntry>(tabs: T[], id: string): T[] {
  const tab = tabs.find((item) => item.id === id);
  if (!tab) return tabs;
  const next = tabs.filter((item) => item.id !== id);
  const boundary = next.filter(({ pinned }) => pinned).length;
  next.splice(boundary, 0, { ...tab, pinned: !tab.pinned });
  return next;
}

export function reorderWorkspaceTabs<T extends TabOrderEntry>(tabs: T[], sourceId: string, targetId: string): T[] {
  if (sourceId === targetId) return tabs;
  const sourceIndex = tabs.findIndex(({ id }) => id === sourceId);
  const targetIndex = tabs.findIndex(({ id }) => id === targetId);
  if (sourceIndex < 0 || targetIndex < 0 || !!tabs[sourceIndex].pinned !== !!tabs[targetIndex].pinned) return tabs;
  const next = [...tabs];
  next.splice(sourceIndex, 1);
  next.splice(targetIndex, 0, tabs[sourceIndex]);
  return next;
}

export function formatWorkspaceTabLabels<T extends { id: string; product?: string | null }>(
  tabs: readonly T[],
  getBaseLabel: (tab: T) => string,
  getProductSuffix: (product: string) => string | undefined,
): ReadonlyMap<string, string> {
  const counts = new Map<string, number>();
  const baseLabels = new Map<string, string>();
  for (const tab of tabs) {
    const base = getBaseLabel(tab);
    baseLabels.set(tab.id, base);
    counts.set(base, (counts.get(base) ?? 0) + 1);
  }

  const resolved = new Map<string, string>();
  for (const tab of tabs) {
    const base = baseLabels.get(tab.id) ?? "";
    const duplicate = (counts.get(base) ?? 0) > 1;
    const suffix = duplicate && tab.product ? getProductSuffix(tab.product) : undefined;
    resolved.set(tab.id, suffix && suffix !== base ? `${base} · ${suffix}` : base);
  }
  return resolved;
}
