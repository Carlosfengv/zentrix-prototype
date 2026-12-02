"use client";

import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger, type PopoverSide } from "@/components/ui/popover";
import { useIcon } from "@/lib/icon-context";
import { constrainDockPoint, dockEdges, findDockPosition, pointOnDock, type DockEdge, type DockLayout, type DockPoint, type DockPosition } from "./workspace-mock-dock";
import styles from "./workspace-mock-popover.module.css";

const storageKey = "zentrix.mock-dock";
const titleSelector = '[data-slot="page-content-header"], [data-slot="page-header"]';
const obstacleSelector = `${titleSelector}, [data-slot="chat-thread-composer"], [data-slot="auth-layout-content"]`;
const inwardSide: Record<DockEdge, PopoverSide> = { left: "right", right: "left", top: "bottom", bottom: "top" };
const arrowEdge = new Map<string, DockEdge>([["ArrowLeft", "left"], ["ArrowRight", "right"], ["ArrowUp", "top"], ["ArrowDown", "bottom"]]);
const bottomRight: DockPosition = { edge: "bottom", offset: 1 };
const aboveComposerRight: DockPosition = { edge: "right", offset: 0.12 };

type Layout = DockLayout & { frame: DOMRect; base: DockPoint };
type DragGesture = { pointerId: number; start: DockPoint; origin: DockPoint; moved: boolean };

function readSavedPosition(): DockPosition | null {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? "null") as DockPosition | null;
    if (value && dockEdges.includes(value.edge) && Number.isFinite(value.offset) && value.offset >= 0 && value.offset <= 1) return value;
  } catch {
    // The button can still dock when storage is unavailable.
  }
  return null;
}

function readLayout(frame: DOMRect, handle: HTMLElement, content: DOMRect | undefined, protectedElements: readonly Element[]): Layout | null {
  const button = { width: handle.offsetWidth, height: handle.offsetHeight };
  const obstacles = protectedElements.flatMap((element) => {
    if (element.closest("[inert], [hidden]")) return [];
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 ? [{ rect, isTitle: element.matches(titleSelector) }] : [];
  });
  const area = content ?? frame;
  const top = obstacles.reduce((limit, { rect, isTitle }) =>
    content && isTitle && rect.top <= content.top + 12 && rect.width >= content.width * 0.9 ? Math.max(limit, rect.bottom) : limit,
  area.top);
  const range = {
    left: Math.max(frame.left, area.left + (content ? 8 : 0)),
    top: Math.max(frame.top, top + (content ? 8 : 0)),
    right: Math.min(frame.right, area.right - (content ? 8 : 0)) - button.width,
    bottom: Math.min(frame.bottom, area.bottom - (content ? 8 : 0)) - button.height,
  };
  if (range.right < range.left || range.bottom < range.top) return null;
  return {
    frame, range, button,
    base: { x: frame.right - button.width, y: frame.bottom - button.height },
    obstacles: obstacles.map(({ rect }) => rect),
  };
}

function moveButton(handle: HTMLElement, { x, y }: DockPoint, { base }: Layout, snap: boolean) {
  handle.dataset.snapping = String(snap);
  handle.style.translate = `${x - base.x}px ${y - base.y}px`;
}

function popoverSide({ frame, button }: Layout, { edge, point }: { edge: DockEdge; point: DockPoint }): PopoverSide {
  const availableWidth = edge === "left" ? frame.right - point.x - button.width : point.x - frame.left;
  if ((edge === "left" || edge === "right") && availableWidth < 344) {
    return point.y + button.height / 2 < (frame.top + frame.bottom) / 2 ? "bottom" : "top";
  }
  return inwardSide[edge];
}

export function WorkspaceMockPopover({ aboveComposer = false, boundsRef, viewKey, open, onOpenChange, pending, children }: {
  aboveComposer?: boolean;
  boundsRef?: RefObject<HTMLDivElement | null>;
  viewKey?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pending: boolean;
  children: ReactNode;
}) {
  const Settings = useIcon("settings");
  const frameRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);
  const layoutRef = useRef<Layout | null>(null);
  const positionRef = useRef<DockPosition | null>(null);
  const gestureRef = useRef<DragGesture | null>(null);
  const suppressClickRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [side, setSide] = useState<PopoverSide | null>(aboveComposer ? "left" : "top");
  const defaultPosition = aboveComposer ? aboveComposerRight : bottomRight;

  const applyPosition = useCallback((layout: Layout | null, placement: ReturnType<typeof findDockPosition>, snap: boolean) => {
    const handle = handleRef.current;
    if (!layout || !placement || !handle) {
      setSide(null);
      onOpenChange(false);
      return;
    }
    moveButton(handle, placement.point, layout, snap);
    setSide(popoverSide(layout, placement));
  }, [onOpenChange]);

  useLayoutEffect(() => {
    const frame = frameRef.current;
    const handle = handleRef.current;
    const content = boundsRef?.current;
    const root = content ?? frame?.parentElement;
    if (!frame || !handle || !root) return;
    positionRef.current ??= readSavedPosition();

    let protectedElements = Array.from(root.querySelectorAll(obstacleSelector));
    let frameRequest = 0;
    const measure = () => {
      const layout = readLayout(frame.getBoundingClientRect(), handle, content?.getBoundingClientRect(), protectedElements);
      layoutRef.current = layout;
      if (gestureRef.current?.moved) return;
      const position = positionRef.current ?? defaultPosition;
      const placement = layout ? findDockPosition(layout, pointOnDock(position, layout.range), position.edge) : undefined;
      applyPosition(layout, placement, false);
    };
    function scheduleMeasure() {
      if (frameRequest) return;
      frameRequest = requestAnimationFrame(() => { frameRequest = 0; measure(); });
    }

    const resize = new ResizeObserver(scheduleMeasure);
    for (const element of [frame, handle, ...protectedElements]) resize.observe(element);
    if (content) resize.observe(content);
    const mutations = new MutationObserver((records) => {
      const changed = records.some(({ addedNodes, removedNodes }) => [...addedNodes, ...removedNodes].some((node) =>
        node instanceof Element && (node.matches(obstacleSelector) || node.querySelector(obstacleSelector))));
      if (!changed) return;
      for (const element of protectedElements) resize.unobserve(element);
      protectedElements = Array.from(root.querySelectorAll(obstacleSelector));
      for (const element of protectedElements) resize.observe(element);
      scheduleMeasure();
    });
    mutations.observe(root, { childList: true, subtree: true });
    window.addEventListener("resize", scheduleMeasure);
    window.addEventListener("scroll", scheduleMeasure, { passive: true });
    measure();
    return () => {
      cancelAnimationFrame(frameRequest);
      resize.disconnect();
      mutations.disconnect();
      window.removeEventListener("resize", scheduleMeasure);
      window.removeEventListener("scroll", scheduleMeasure);
    };
  }, [applyPosition, boundsRef, defaultPosition, viewKey]);

  function dock(layout: Layout, point: DockPoint, preferred?: DockEdge) {
    const placement = findDockPosition(layout, point, preferred);
    if (placement) {
      const position = { edge: placement.edge, offset: placement.offset };
      positionRef.current = position;
      try {
        localStorage.setItem(storageKey, JSON.stringify(position));
      } catch {
        // A layout preference does not need storage to work.
      }
    }
    applyPosition(layout, placement, true);
  }

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0 || gestureRef.current) return;
    suppressClickRef.current = false;
    if (!layoutRef.current) return;
    const { left, top } = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    gestureRef.current = {
      pointerId: event.pointerId, moved: false,
      start: { x: event.clientX, y: event.clientY }, origin: { x: left, y: top },
    };
  }

  function onPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const gesture = gestureRef.current;
    const layout = layoutRef.current;
    const handle = handleRef.current;
    if (!gesture || event.pointerId !== gesture.pointerId || !layout || !handle) return;
    const dx = event.clientX - gesture.start.x;
    const dy = event.clientY - gesture.start.y;
    if (!gesture.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      gesture.moved = true;
      setDragging(true);
      if (open) onOpenChange(false);
    }
    const point = constrainDockPoint({ x: gesture.origin.x + dx, y: gesture.origin.y + dy }, layout.range);
    moveButton(handle, point, layout, false);
  }

  function finishDrag(event: PointerEvent<HTMLButtonElement>, canceled = false) {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    if (!gesture.moved) return;
    suppressClickRef.current = true;
    setDragging(false);
    const layout = layoutRef.current;
    if (!layout) return applyPosition(null, undefined, false);
    if (canceled) {
      const stored = positionRef.current ?? defaultPosition;
      applyPosition(layout, findDockPosition(layout, pointOnDock(stored, layout.range), stored.edge), true);
      return;
    }
    dock(layout, { x: gesture.origin.x + event.clientX - gesture.start.x, y: gesture.origin.y + event.clientY - gesture.start.y });
  }

  function onClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (!suppressClickRef.current || !event.currentTarget.contains(event.target as Node)) return;
    suppressClickRef.current = false;
    if (event.detail === 0) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const edge = arrowEdge.get(event.key);
    const layout = layoutRef.current;
    if (!edge || !layout) return;
    event.preventDefault();
    if (open) onOpenChange(false);
    const { left, top } = event.currentTarget.getBoundingClientRect();
    dock(layout, { x: left, y: top }, edge);
  }

  return (
    <div ref={frameRef} className={styles.frame}>
      <div ref={handleRef} className={styles.handle} data-unavailable={side === null || undefined} onClickCapture={onClickCapture}>
        <Popover open={open && side !== null} onOpenChange={onOpenChange}>
          <PopoverTrigger disabled={pending} render={
            <Button variant="neutral" size="xl" className={styles.button} data-dragging={dragging || undefined}
              aria-label="Mock 调试" aria-description="拖动或使用方向键移动" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
              onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={finishDrag}
              onPointerCancel={(event) => finishDrag(event, true)} onLostPointerCapture={(event) => finishDrag(event, true)} onKeyDown={onKeyDown}>
              <span className="flex items-center gap-2"><Settings className={styles.icon} aria-hidden size={18} />Mock</span>
            </Button>
          } />
          <PopoverContent aria-label="Mock 调试" side={side ?? "top"} align={side === "left" || side === "right" ? "center" : "end"} sideOffset={8}
            className="w-[min(21rem,calc(100vw-1.5rem))]">
            <div className="max-h-[max(3rem,calc(var(--available-height)-2rem))] overflow-y-auto overscroll-contain">{children}</div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
