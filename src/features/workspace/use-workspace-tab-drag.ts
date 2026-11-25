import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";
import { tabGap } from "./workspace-tab-layout";

type DragTab = { id: string; wrapper: HTMLElement; left: number; right: number; width: number };
type TabDrag = {
  pointerId: number;
  startX: number;
  startY: number;
  trigger: HTMLElement;
  list: HTMLElement;
  tabs: DragTab[];
  source: number;
  target: number;
  dragging: boolean;
};

const dragThreshold = 5;
const offsetProperty = "--workspace-tab-offset";

export function useWorkspaceTabDrag(onReorder: (source: string, target: string) => void) {
  const currentDrag = useRef<TabDrag | null>(null);
  const suppressClick = useRef(false);

  function resetDrag(drag: TabDrag) {
    currentDrag.current = null;
    if (drag.dragging) {
      delete drag.list.dataset.workspaceTabsDragging;
      for (const { wrapper } of drag.tabs) wrapper.style.removeProperty(offsetProperty);
      delete drag.tabs[drag.source].wrapper.dataset.workspaceTabDragged;
    }
    if (drag.trigger.hasPointerCapture(drag.pointerId)) drag.trigger.releasePointerCapture(drag.pointerId);
  }

  useEffect(() => {
    function cancelDrag(event: Event) {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      const drag = currentDrag.current;
      if (!drag) return;
      suppressClick.current = true;
      resetDrag(drag);
    }
    window.addEventListener("keydown", cancelDrag);
    window.addEventListener("resize", cancelDrag);
    return () => {
      window.removeEventListener("keydown", cancelDrag);
      window.removeEventListener("resize", cancelDrag);
    };
  }, []);

  return {
    onPointerDownCapture(event: PointerEvent<HTMLDivElement>) {
      if (!event.isPrimary || event.button !== 0) return;
      suppressClick.current = false;
      const trigger = (event.target as Element).closest<HTMLElement>("[data-workspace-tab-id]");
      if (!trigger) return;
      const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-workspace-tab-id]")).filter(
        (tab) => tab.dataset.pinned === trigger.dataset.pinned,
      ).map((tab) => {
        const wrapper = tab.parentElement!;
        const { left, right, width } = wrapper.getBoundingClientRect();
        return { id: tab.dataset.workspaceTabId!, wrapper, left, right, width };
      }).sort((a, b) => a.left - b.left);
      if (tabs.length < 2) return;
      const source = tabs.findIndex(({ id }) => id === trigger.dataset.workspaceTabId);
      // A press can still select via click, while a drag keeps the current tab active.
      if (event.pointerType === "mouse") event.preventDefault();
      trigger.setPointerCapture(event.pointerId);
      currentDrag.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, trigger, list: event.currentTarget, tabs, source, target: source, dragging: false };
    },
    onPointerMove(event: PointerEvent<HTMLDivElement>) {
      const drag = currentDrag.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const delta = event.clientX - drag.startX;
      const { tabs, source } = drag;
      const moved = tabs[source];
      if (!drag.dragging) {
        const vertical = Math.abs(event.clientY - drag.startY);
        if (vertical >= dragThreshold && vertical > Math.abs(delta)) {
          suppressClick.current = true;
          resetDrag(drag);
          return;
        }
        if (Math.abs(delta) < dragThreshold) return;
        drag.dragging = true;
        suppressClick.current = true;
        drag.list.dataset.workspaceTabsDragging = "";
        moved.wrapper.dataset.workspaceTabDragged = "";
      }

      const offset = Math.max(tabs[0].left - moved.left, Math.min(delta, tabs[tabs.length - 1].right - moved.right));
      const center = moved.left + moved.width / 2 + delta;
      const displacement = moved.width + tabGap;
      let target = source;
      tabs.forEach(({ left, width, wrapper }, index) => {
        const midpoint = left + width / 2;
        if (index === source) {
          wrapper.style.setProperty(offsetProperty, `${offset}px`);
        } else if (index < source && center <= midpoint) {
          wrapper.style.setProperty(offsetProperty, `${displacement}px`);
          target = Math.min(target, index);
        } else if (index > source && center >= midpoint) {
          wrapper.style.setProperty(offsetProperty, `${-displacement}px`);
          target = index;
        } else {
          wrapper.style.removeProperty(offsetProperty);
        }
      });
      drag.target = target;
    },
    onPointerUp(event: PointerEvent<HTMLDivElement>) {
      const drag = currentDrag.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (!drag.dragging && event.pointerType === "mouse") drag.trigger.focus({ preventScroll: true });
      resetDrag(drag);
      if (drag.target !== drag.source) onReorder(drag.tabs[drag.source].id, drag.tabs[drag.target].id);
    },
    onLostPointerCapture(event: PointerEvent<HTMLDivElement>) {
      const drag = currentDrag.current;
      if (drag?.pointerId === event.pointerId) resetDrag(drag);
    },
    onClickCapture(event: MouseEvent<HTMLDivElement>) {
      if (!suppressClick.current || event.detail === 0) return;
      suppressClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
