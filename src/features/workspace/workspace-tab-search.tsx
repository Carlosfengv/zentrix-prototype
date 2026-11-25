"use client";

import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { useIcons } from "@/lib/icon-context";
import { AllTabsIcon } from "./workspace-tab-icons";
import { WorkspaceTabActions, type WorkspaceTabAction } from "./workspace-tab-actions";

type WorkspaceTabEntry = { id: string; label: string; icon: ReactNode; productLabel?: string; pinned?: boolean };

export function WorkspaceTabSearch({ tabs, overflow, activeId, onSelect, onClose, onAction, getActiveTrigger }: {
  tabs: readonly WorkspaceTabEntry[];
  overflow: boolean;
  activeId: string;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onAction: (id: string, action: WorkspaceTabAction) => void;
  getActiveTrigger: () => HTMLButtonElement | null;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [actionTabId, setActionTabId] = useState<string | null>(null);
  const [menuContainer, setMenuContainer] = useState<HTMLDivElement | null>(null);
  const actions = useRef<NonNullable<ComponentProps<typeof Popover>["actionsRef"]>["current"]>(null);
  const input = useRef<HTMLInputElement>(null);
  const returnToTab = useRef(false);
  const openedByHover = useRef(false);
  const { x: CloseIcon, check: CheckIcon, ellipsis: ActionsIcon } = useIcons();
  const triggerLabel = overflow ? "全部标签" : "搜索标签";
  const term = query.trim().toLowerCase();
  const matches = tabs.filter(({ label, productLabel }) => `${label} ${productLabel ?? ""}`.toLowerCase().includes(term));

  function selectTab(id: string) {
    returnToTab.current = true;
    onSelect(id);
    actions.current?.close();
  }

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || !event.shiftKey || event.altKey || event.key.toLowerCase() !== "a") return;
      event.preventDefault();
      setQuery("");
      returnToTab.current = false;
      openedByHover.current = false;
      if (open) actions.current?.close();
      else setOpen(true);
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [open]);

  return (
    <Popover actionsRef={actions} open={open} closeDelay={180} onOpenChange={(next, details) => {
      if (next) {
        setQuery("");
        returnToTab.current = false;
        openedByHover.current = details.reason === "trigger-hover";
      }
      if (!next) setActionTabId(null);
      setOpen(next);
    }}>
      <PopoverTrigger openOnHover={overflow} delay={120} render={<Button data-workspace-tab-search="" aria-label={triggerLabel} aria-keyshortcuts="Control+Shift+A Meta+Shift+A" title={triggerLabel} iconOnly size="sm" variant="ghost"><AllTabsIcon aria-hidden /></Button>} />
      <PopoverContent ref={setMenuContainer} align="start" sideOffset={4} className="w-80 max-w-[calc(100vw-24px)] p-2"
        initialFocus={(interaction) => openedByHover.current || interaction === "touch" ? false : input.current}
        finalFocus={() => returnToTab.current ? getActiveTrigger() ?? true : true}>
        <PopoverTitle className="sr-only">全部标签</PopoverTitle>
        <Input ref={input} aria-label="搜索已打开的标签" placeholder="搜索已打开的标签…" value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing && matches[0]) selectTab(matches[0].id);
          }} />
        {matches.length ? (
          <ul aria-label="已打开的标签" className="mt-2 max-h-80 overflow-y-auto">
            {matches.map(({ id, label, icon, productLabel, pinned }) => (
                <li key={id} className="flex min-w-0 items-center rounded-lg hover:bg-hover focus-within:bg-hover">
                  <button type="button" aria-current={id === activeId ? "true" : undefined} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-start focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-focus-ring" onClick={() => selectTab(id)}>
                    {icon}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body" title={label}>{label}</span>
                      {(pinned || (productLabel && productLabel !== label)) && <span className="block truncate text-label text-fg-muted">
                        {[pinned ? "已固定" : null, productLabel !== label ? productLabel : null].filter(Boolean).join(" · ")}
                      </span>}
                    </span>
                    {id === activeId && <CheckIcon aria-hidden size={16} className="shrink-0" />}
                  </button>
                  <WorkspaceTabActions
                    trigger={<Button aria-label={`${label} 的标签操作`} iconOnly size="xs" variant="ghost"><ActionsIcon aria-hidden /></Button>}
                    container={menuContainer}
                    open={actionTabId === id}
                    pinned={Boolean(pinned)}
                    hasOtherTabs={tabs.some((tab) => tab.id !== id && !tab.pinned)}
                    onOpen={() => setActionTabId(id)}
                    onDismiss={() => setActionTabId((current) => current === id ? null : current)}
                    onAction={(action) => { setActionTabId(null); onAction(id, action); }}
                    fallbackFocus={() => input.current ?? false}
                  />
                  <Button aria-label={`关闭 ${label}`} iconOnly size="xs" variant="ghost" onClick={() => {
                    onClose(id);
                    input.current?.focus();
                  }}><CloseIcon aria-hidden /></Button>
                </li>
            ))}
          </ul>
        ) : <p className="p-2 text-body text-fg-muted" role="status">{tabs.length ? "没有匹配的标签。" : "暂无打开的标签。"}</p>}
      </PopoverContent>
    </Popover>
  );
}
