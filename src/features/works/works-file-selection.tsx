"use client";

import { useLayoutEffect, useState, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import type { WorksFileView } from "./works-file-display";

export const fileItemSelector = '[role="row"], button[role="gridcell"], button[role="option"]';

export function worksFileItemId(element: Element | null) {
  return element?.querySelector<HTMLElement>("[data-works-file-item]")?.dataset.worksFileItem;
}

export function useWorksFileListHeader(root: RefObject<HTMLDivElement | null>, enabled: boolean, view: WorksFileView) {
  const [header, setHeader] = useState<HTMLElement>();
  const [expanded, setExpanded] = useState(() => new Set<string>());

  // Match the mounted list's expansion state and remember rows outside the virtual viewport.
  useLayoutEffect(() => setExpanded(new Set()), [view]);
  useLayoutEffect(() => {
    const tree = enabled ? root.current?.querySelector('[role="treegrid"]') : null;
    setHeader(tree?.querySelector<HTMLElement>(":scope > div:first-child") ?? undefined);
    if (!tree) return;

    const syncExpanded = () => {
      const rows = Array.from(tree.querySelectorAll('[role="row"][aria-expanded]'), (row) => ({
        id: worksFileItemId(row), open: row.getAttribute("aria-expanded") === "true",
      }));
      setExpanded((current) => {
        const next = new Set(current);
        for (const { id, open } of rows) {
          if (!id) continue;
          if (open) next.add(id);
          else next.delete(id);
        }
        return next.size === current.size && [...next].every((id) => current.has(id)) ? current : next;
      });
    };

    syncExpanded();
    const observer = new MutationObserver(syncExpanded);
    observer.observe(tree, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-expanded"] });
    return () => observer.disconnect();
  }, [enabled, root, view]);

  return { header, expanded };
}

export function WorksFileSelectAll({ header, checked, disabled, onCheckedChange }: {
  header: HTMLElement;
  checked: boolean | "indeterminate";
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return createPortal(<span className="absolute start-3 top-1/2 z-content flex size-5 -translate-y-1/2 items-center">
    <Checkbox aria-label="全选" title="全选当前列表" checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
  </span>, header);
}

export function handleWorksFileBrowseKey(event: KeyboardEvent<HTMLDivElement>, open: (id: string) => void) {
  if (!(event.target instanceof HTMLElement)) return;
  const target = event.target;
  const browser = target.closest('[role="treegrid"], [role="grid"]');
  const grid = browser?.getAttribute("role") === "grid";
  const itemSelector = grid ? 'button[role="gridcell"]' : '[role="row"]';
  const item = target.matches(itemSelector) ? target : null;
  if (!browser || (!item && target !== browser && target !== browser.children[1])) return;

  if (event.key === "Enter") {
    event.preventDefault();
    event.stopPropagation();
    const id = worksFileItemId(item);
    if (id) open(id);
    return;
  }

  const keys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
  if (!keys.includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
  const forward = event.key === "ArrowDown" || event.key === "ArrowRight";
  if (!grid && horizontal && item) {
    if (item.getAttribute("aria-expanded") === String(!forward)) item.querySelector<HTMLElement>('[role="button"]')?.click();
    return;
  }
  if (grid && !horizontal && item?.parentElement) {
    const row = item.parentElement;
    const column = [...row.querySelectorAll(itemSelector)].indexOf(item);
    const adjacent = forward ? row.nextElementSibling : row.previousElementSibling;
    const cells = adjacent?.querySelectorAll<HTMLElement>(itemSelector);
    if (cells?.length) cells[Math.min(column, cells.length - 1)]?.focus();
    return;
  }
  const items = [...browser.querySelectorAll<HTMLElement>(itemSelector)];
  const index = item ? items.indexOf(item) + (forward ? 1 : -1) : 0;
  items[index]?.focus();
}

export function WorksFileSelectionCheckbox({ id, name, view, checked, revealed, disabled, onCheckedChange }: {
  id: string;
  name: string;
  view: "list" | "icon";
  checked: boolean;
  revealed: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const [placement, setPlacement] = useState<{ container: HTMLElement; column?: number }>();

  // The icon slot is hidden from assistive technology. Place the control in
  // the name cell or beside the grid button so it has its own focus and role.
  function placeCheckbox(anchor: HTMLSpanElement | null) {
    const item = anchor?.closest<HTMLElement>(view === "list" ? '[role="row"]' : 'button[role="gridcell"]');
    if (!item) return;
    const container = view === "list" ? item.querySelector<HTMLElement>(':scope > [role="gridcell"]') : item.parentElement;
    if (!container) return;
    const column = view === "icon" ? Array.from(container.children).filter((child) => child.matches('button[role="gridcell"]')).indexOf(item) + 1 : undefined;
    if (placement?.container !== container || placement.column !== column) setPlacement({ container, column });
  }

  return <>
    <span ref={placeCheckbox} className="contents" />
    {placement && createPortal(<span className={cn("pointer-events-none absolute z-content flex size-5", view === "list" ? "start-3 top-1/2 -translate-y-1/2 items-center" : "start-2 top-2")}
      style={placement.column ? { gridColumn: `${placement.column} / span 1`, gridRow: "1 / span 1" } : undefined}
      onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}>
      <Checkbox aria-label={`选择 ${name}`} checked={checked} disabled={disabled} data-works-file-checkbox={id} onCheckedChange={onCheckedChange}
        className={cn("pointer-events-none bg-surface-floating opacity-0 motion-reduce:transition-none",
          "data-checked:pointer-events-auto data-checked:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100",
          revealed && "pointer-events-auto opacity-100")} />
    </span>, placement.container)}
  </>;
}
