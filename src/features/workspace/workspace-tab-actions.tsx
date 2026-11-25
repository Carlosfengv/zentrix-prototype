import { useMemo, useRef, type ReactElement } from "react";
import { Menu } from "@base-ui/react/menu";
import { Elevated } from "@/lib/elevated";
import { usePortalContainer } from "@/lib/portal-container-context";
import { CopyTabIcon, PinTabIcon, RefreshTabIcon, UnpinTabIcon } from "./workspace-tab-icons";

export type WorkspaceTabAction = "duplicate" | "pin" | "reload" | "close" | "close-others" | "close-all";

export function WorkspaceTabActions({ anchor = null, trigger, container, open, pinned, hasOtherTabs, onOpen, onDismiss, onAction, getFinalFocus, fallbackFocus }: {
  anchor?: { x: number; y: number } | null;
  /** A real trigger keeps row actions nested inside their parent popover. */
  trigger?: ReactElement;
  container?: HTMLElement | null;
  open: boolean;
  pinned: boolean;
  hasOtherTabs: boolean;
  onOpen?: () => void;
  onDismiss: () => void;
  onAction: (action: WorkspaceTabAction) => void;
  getFinalFocus?: () => HTMLElement | boolean;
  fallbackFocus?: () => HTMLElement | false;
}) {
  const portal = usePortalContainer();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const PinActionIcon = pinned ? UnpinTabIcon : PinTabIcon;
  const position = useMemo(() => ({
    getBoundingClientRect: () => DOMRect.fromRect({ x: anchor?.x ?? 0, y: anchor?.y ?? 0 }),
  }), [anchor?.x, anchor?.y]);
  function focusTrigger() {
    triggerRef.current?.focus({ preventScroll: true });
  }
  function runAction(action: WorkspaceTabAction) {
    // Move focus before removing the child popup so its parent keeps focus on the row.
    if (trigger) focusTrigger();
    onAction(action);
  }
  const itemClassName = "flex h-control-md cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg px-2 text-body text-fg-default outline-none data-highlighted:bg-hover data-disabled:cursor-default data-disabled:opacity-50";
  return (
    <Menu.Root open={open} modal={false} onOpenChange={(next, details) => {
      if (next) onOpen?.();
      else {
        if (trigger && details.reason === "escape-key") focusTrigger();
        onDismiss();
      }
    }}>
      {trigger && <Menu.Trigger ref={triggerRef} render={trigger} />}
      <Menu.Portal container={container ?? portal ?? undefined}>
        <Menu.Positioner anchor={trigger ? undefined : position} positionMethod={trigger ? "absolute" : "fixed"} side={trigger ? "right" : "bottom"} align="start" sideOffset={trigger ? 4 : 0} className="z-popover">
          <Menu.Popup aria-label="标签操作" finalFocus={getFinalFocus ?? (() => triggerRef.current?.isConnected ? triggerRef.current : fallbackFocus?.() ?? false)}
            render={<Elevated className="max-h-[var(--available-height)] min-w-44 overflow-y-auto rounded-xl p-1 outline-none" />}>
            <Menu.Item className={itemClassName} onClick={() => runAction("reload")}>
              <RefreshTabIcon aria-hidden size={16} className="shrink-0" />
              刷新
            </Menu.Item>
            <Menu.Item className={itemClassName} onClick={() => runAction("duplicate")}>
              <CopyTabIcon aria-hidden size={16} className="shrink-0" />
              复制标签页
            </Menu.Item>
            <Menu.Item className={itemClassName} onClick={() => runAction("pin")}>
              <PinActionIcon aria-hidden size={16} className="shrink-0" />
              {pinned ? "取消固定" : "固定"}
            </Menu.Item>
            <Menu.Separator className="my-1 border-t border-border-subtle" />
            <Menu.Item className={itemClassName} onClick={() => runAction("close")}>关闭当前标签页</Menu.Item>
            <Menu.Item className={itemClassName} disabled={!hasOtherTabs} onClick={() => runAction("close-others")}>关闭其他标签页</Menu.Item>
            <Menu.Item className={itemClassName} onClick={() => runAction("close-all")}>关闭所有标签页</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
