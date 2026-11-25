"use client";

import { Fragment, memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { AiGatewaySessionItem } from "@/components/blocks/ai-gateway-session-list-01";
import { AppShell, AppShellHeader, AppShellMain } from "@/components/ui/app-shell";
import { Button } from "@/components/ui/button";
import { DropdownContent, DropdownLabel, DropdownMenu, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { MenuItem } from "@/components/ui/menu-item";
import { PageContent, PageLayout } from "@/components/ui/page-layout";
import { SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { TopNav, TopNavNavigation } from "@/components/ui/top-nav";
import { useIcons } from "@/lib/icon-context";
import { PortalContainerProvider } from "@/lib/portal-container-context";
import { cn } from "@/lib/utils";
import { useDirectoryDemo } from "../directory/directory-workspace";
import { ProductFeatureSidebar, ProductNavigation, type ProductSidebarSlotRenderer } from "./product-navigation";
import { ProductScopeSwitcher, type ProductScopeSwitcherProps } from "./product-scope-switcher";
import { useShieldDemo } from "../shield/shield-workspace";
import { TraceDrawer } from "../eval/workspace-diagnostics";
import { WorkspaceExtensionSettings } from "./workspace-extension-settings";
import { WorkspaceFeaturePage, type OpenWorkspaceRecord, type WorkspaceRecord, type WorkspaceView } from "./workspace-feature-pages";
import { workspaceIcons } from "./workspace-icons";
import { accessibleProductPages, canAccessWorkspacePage, connectMcpPage, connectModelsPage, marketProductsPage, productAccess, workspaceAreaIds, workspaceProducts, type WorkspaceArea, type WorkspaceDeployment, type WorkspacePage, type WorkspaceProduct } from "./workspace-products";
import { accessibleTenants, defaultWorkspaceScope, productScopeMode, resolveWorkspaceScope, type WorkspaceScope } from "./workspace-scope";
import { resolveWorkspaceSlots, type ExtensionId } from "./workspace-slots";
import { WorkspaceTabActions, type WorkspaceTabAction } from "./workspace-tab-actions";
import { PinTabIcon } from "./workspace-tab-icons";
import { formatWorkspaceTabLabels, layoutWorkspaceTabs, preferredTabWidth, reorderWorkspaceTabs, tabGap, toggleWorkspaceTabPin, workspaceTabStrip } from "./workspace-tab-layout";
import { WorkspaceTabSearch } from "./workspace-tab-search";
import { WorkspaceActivePanelProvider, WorkspaceTitleLeadingProvider } from "./workspace-title-bar";
import { useWorkspaceTabDrag } from "./use-workspace-tab-drag";
import { renderWorksSidebarSessions } from "../works/works-agent-detail";
import { useWorksSessions, type WorksSessionSummary } from "../works/use-works-session";
import { ZentrixLogo } from "./zentrix-logo";
import { WorkspaceHome, WorkspaceProductManagement } from "./zentrix-workspace-views";
import styles from "./zentrix-workspace.module.css";
import type { WorkspaceTrace } from "../eval/workspace-trace-data";
import { MockScopeProvider, useMockScope } from "@/lib/api/hooks";
import { useProductRuntime } from "./use-product-runtime";

type ConnectDetailPage = { id: string; label: string; icon: "model" | "mcp"; record: Extract<WorkspaceRecord, { kind: "model" | "mcp" }> };
type ProductPage = WorkspacePage | ConnectDetailPage;
type WorkspaceLocation = { tabId: string; page?: ProductPage };

type ProductTab = {
  id: string;
  product: WorkspaceArea;
  page: ProductPage;
  visited: ProductPage[];
};

type StandaloneTab = WorkspaceView & { source?: WorkspaceLocation; viewId?: string };
type WorkspaceTab = (ProductTab | StandaloneTab) & { pinned?: boolean; revision?: number };

type WorkspaceState = {
  tabs: WorkspaceTab[];
  activeId: string;
  tabWindowStart?: number;
};
type FeaturePageProps = Omit<ComponentProps<typeof WorkspaceFeaturePage>, "tab" | "product" | "scope" | "sourceLabel" | "onReturn">;

const homeId = "home";
const personalSettings: StandaloneTab = { id: "personal-settings", label: "个人设置", icon: "database", product: null };
const personalUsage: StandaloneTab = { id: "personal-usage", label: "个人用量", icon: "tasks", product: null };

const recordPage = { policy: "shield-policies", audit: "shield-audit", member: "members", model: "connect-models", mcp: "mcp" } as const;

function defaultProductPage(product: WorkspaceArea): WorkspacePage {
  return product === "market" ? marketProductsPage : workspaceProducts[product].overview;
}

function baseTabLabel(tab: WorkspaceTab) {
  const view = "page" in tab ? tab.page : tab;
  return view.label === "概览" && tab.product ? workspaceProducts[tab.product].label : view.label;
}

function tabIcon(tab: WorkspaceTab, active: boolean) {
  if (tab.product) {
    return <ZentrixLogo name={workspaceProducts[tab.product].logo} active={active} size={16} className="shrink-0" />;
  }
  const Icon = workspaceIcons[tab.icon];
  return <Icon aria-hidden />;
}

function selectedTrigger(list: HTMLDivElement | null) {
  return list?.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]') ?? null;
}

function activateTab(state: WorkspaceState, tab: WorkspaceTab): WorkspaceState {
  if (state.activeId === tab.id && state.tabs.some(({ id }) => id === tab.id)) return state;
  return {
    tabs: state.tabs.some(({ id }) => id === tab.id) ? state.tabs : [...state.tabs, tab],
    activeId: tab.id,
  };
}

function openResourceTab(state: WorkspaceState, tab: StandaloneTab): WorkspaceState {
  return {
    activeId: tab.id,
    tabs: state.tabs.some((item) => item.id === tab.id)
      ? state.tabs.map((item) => item.id === tab.id ? { ...tab, pinned: item.pinned, revision: item.revision } : item)
      : [...state.tabs, tab],
  };
}

function navigatePage(state: WorkspaceState, id: string, product: WorkspaceArea, page: ProductPage): WorkspaceState {
  const existing = state.tabs.find((tab) => tab.id === id);
  if (!existing) {
    return activateTab(state, { id, product, page, visited: [page] });
  }
  if (!("page" in existing) || existing.page.id === page.id) {
    return activateTab(state, existing);
  }
  // Keep lists mounted, while replacing previously visited inline resource details.
  const visited = existing.visited.filter((view) => !("record" in view) || view.id === page.id);
  const updated: WorkspaceTab = {
    ...existing,
    page,
    visited: visited.some((view) => view.id === page.id) ? visited : [...visited, page],
  };
  return {
    activeId: id,
    tabs: state.tabs.map((tab) => tab.id === id ? updated : tab),
  };
}

function CollapsedSidebarTitleLeading({ product, detail, scopeSwitcher, children }: {
  product: WorkspaceArea | null;
  detail: boolean;
  scopeSwitcher?: ProductScopeSwitcherProps;
  children: ReactNode;
}) {
  const { open, isMobile, setOpen } = useSidebar();
  const previousDetail = useRef(detail);
  useLayoutEffect(() => {
    const returningToList = previousDetail.current && !detail && product !== null;
    if (isMobile && (detail || returningToList)) setOpen(!detail);
    previousDetail.current = detail;
  }, [detail, product, isMobile, setOpen]);
  const showInlineControls = product !== null && !open;
  const leading = useMemo(() => {
    if (!showInlineControls) return null;
    return { full: (
      <div className="flex shrink-0 items-center gap-1.5">
        <SidebarTrigger label="打开产品功能导航" size="sm" />
        {scopeSwitcher && <ProductScopeSwitcher {...scopeSwitcher} variant="compact" />}
      </div>
    ), compact: <SidebarTrigger label="打开产品功能导航" size="sm" /> };
  }, [showInlineControls, scopeSwitcher]);

  return <WorkspaceTitleLeadingProvider value={leading}>{children}</WorkspaceTitleLeadingProvider>;
}

const WorkspaceTabContents = memo(function WorkspaceTabContents({ tab, scope, sourceTab, pageProps, exitingPageId, onReturn }: {
  tab: WorkspaceTab;
  scope?: WorkspaceScope;
  sourceTab?: WorkspaceTab;
  pageProps: FeaturePageProps;
  exitingPageId?: string;
  onReturn: (source: WorkspaceLocation, tab: WorkspaceTab) => void;
}) {
  if ("page" in tab) {
    return tab.visited.map((page) => (
      <div key={page.id} className={cn("h-full min-h-0", styles.featurePage)} hidden={tab.page.id !== page.id && page.id !== exitingPageId}
        inert={tab.page.id !== page.id} data-exiting={page.id === exitingPageId ? "" : undefined}>
        <MockScopeProvider value={scope}><WorkspaceFeaturePage {...pageProps} tab={page} product={tab.product} scope={scope} /></MockScopeProvider>
      </div>
    ));
  }

  const source = tab.source;
  const sourceLabel = sourceTab && (source?.page?.label ?? ("page" in sourceTab ? sourceTab.page.label : sourceTab.label));
  return <MockScopeProvider value={scope}><WorkspaceFeaturePage
    {...pageProps}
    tab={tab.viewId ? { ...tab, id: tab.viewId } : tab}
    product={tab.product}
    scope={scope}
    sourceLabel={sourceLabel}
    onReturn={source && sourceTab ? () => onReturn(source, sourceTab) : undefined}
  /></MockScopeProvider>;
});

export function ZentrixWorkspace({ deployment = "saas" }: { deployment?: WorkspaceDeployment }) {
  const { check: CheckIcon } = useIcons();
  const queryClient = useQueryClient();
  const mockScope = useMockScope();
  const { "add-tab": PlusIcon, home: HomeIcon } = workspaceIcons;
  const [portalContainer, setPortalContainer] = useState<HTMLDivElement | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceState>({
    tabs: [],
    activeId: homeId,
  });
  const [diagnostic, setDiagnostic] = useState<{ trace: WorkspaceTrace; source: WorkspaceLocation; open: boolean } | null>(null);
  const { trials, startTrial: activateTrial, extensionOverrides, setExtension } = useProductRuntime();
  const [selectedScope, setSelectedScope] = useState<WorkspaceScope>(defaultWorkspaceScope);
  const { enabled, available } = useMemo(() => productAccess(deployment, trials), [deployment, trials]);
  const areas = useMemo(() => [...enabled, "market"] as const, [enabled]);
  const slots = useMemo(() => resolveWorkspaceSlots(enabled, extensionOverrides), [enabled, extensionOverrides]);
  const shield = useShieldDemo(enabled.includes("shield"), selectedScope);
  const directory = useDirectoryDemo(enabled.includes("directory"), selectedScope);
  const { sessions: worksSessions, createSession: createWorksSession } = useWorksSessions(selectedScope);
  const traceEnabled = slots["global.context.slide_drawer"];
  const canOpenEval = enabled.includes("eval");
  const { activeId, tabs } = workspace;
  const activeTab = tabs.find((tab) => tab.id === activeId);
  const locationRef = useRef<WorkspaceLocation>({ tabId: homeId });
  const activeProductPage = activeTab && "page" in activeTab ? activeTab.page : undefined;
  useLayoutEffect(() => {
    locationRef.current = { tabId: activeId, page: activeProductPage };
  }, [activeId, activeProductPage]);
  const activeView = activeTab && ("page" in activeTab ? activeTab.page : activeTab);
  const detail = Boolean(activeView && (
    ("record" in activeView && activeView.record) || ("trace" in activeView && activeView.trace)
    || ("session" in activeView && activeView.session) || ("worksSession" in activeView && activeView.worksSession)
  ));
  const viewId = activeView?.id;
  const activeWorksSession = activeView && "worksSession" in activeView ? activeView.worksSession?.id : undefined;
  const product = activeId === homeId ? null : activeTab?.product ?? null;
  const scopeMode = productScopeMode(product);
  const tenants = useMemo(() => accessibleTenants(product), [product]);
  const scope = useMemo(() => resolveWorkspaceScope(tenants, selectedScope), [tenants, selectedScope]);
  if (scope && (scope.tenantId !== selectedScope.tenantId || scope.workspaceId !== selectedScope.workspaceId)) {
    setSelectedScope(scope);
  }

  const handleScopeChange = useCallback((nextScope: WorkspaceScope) => {
    setSelectedScope(nextScope);
    const active = tabs.find((tab) => tab.id === activeId);
    if (active && active.product && "page" in active && !active.pinned && !canAccessWorkspacePage(active.product, active.page, nextScope)) {
      const fallback = defaultProductPage(active.product);
      toast.info(`当前空间无「${active.page.label}」访问权限，已返回${fallback.label}。`);
      setWorkspace((current) => navigatePage(current, active.id, active.product, fallback));
    }
  }, [activeId, tabs]);

  const scopeSwitcher = useMemo<ProductScopeSwitcherProps | undefined>(
    () => (scopeMode !== "none" && scope && tenants.length > 0
      ? { tenants, scope, mode: scopeMode, onScopeChange: handleScopeChange }
      : undefined),
    [scopeMode, tenants, scope, handleScopeChange],
  );

  const pageGroups = useMemo(() => {
    let index = 0;
    return workspaceAreaIds
      .filter((area) => areas.includes(area))
      .map((owner) => {
        const ownerScope = resolveWorkspaceScope(accessibleTenants(owner), selectedScope);
        return {
          product: owner,
          pages: accessibleProductPages(owner, ownerScope).map((page) => ({ page, index: index++ })),
        };
      });
  }, [areas, selectedScope]);

  const displayLabels = useMemo(
    () => formatWorkspaceTabLabels(tabs, baseTabLabel, (owner) => workspaceProducts[owner as WorkspaceArea]?.railLabel),
    [tabs],
  );

  const [contentTransition, setContentTransition] = useState<{
    tabId: string;
    viewId?: string;
    exitingPageId?: string;
    phase: "enter" | "reenter" | null;
  }>(() => ({ tabId: activeId, viewId, phase: null }));
  if (contentTransition.tabId !== activeId || contentTransition.viewId !== viewId) {
    // Alternate animation names so the next fade can start on the same mounted content.
    setContentTransition({
      tabId: activeId,
      viewId,
      exitingPageId: contentTransition.tabId === activeId ? contentTransition.viewId : undefined,
      phase: contentTransition.phase === "enter" ? "reenter" : "enter",
    });
  }
  const activePage = activeView && "trace" in activeView && activeView.trace ? "agent-trace"
    : activeView && "session" in activeView && activeView.session ? "sessions"
    : activeView && "record" in activeView && activeView.record ? recordPage[activeView.record.kind]
    : activeTab && "record" in activeTab && activeTab.record ? activeTab.source?.page?.id ?? recordPage[activeTab.record.kind]
    : activeView?.id ?? marketProductsPage.id;
  const tabList = useRef<HTMLDivElement>(null);
  const homeTab = useRef<HTMLButtonElement>(null);
  const tabBar = useRef<HTMLDivElement>(null);
  const tabBarControls = useRef<HTMLDivElement>(null);
  const tabSearchControl = useRef<HTMLDivElement>(null);
  const [stripWidth, setStripWidth] = useState<number | null>(null);
  const [closeWidth, setCloseWidth] = useState<number | null>(null);
  const [tabOrderAnnouncement, setTabOrderAnnouncement] = useState("");
  const [tabMenu, setTabMenu] = useState<{ id: string; x: number; y: number; open: boolean }>();
  const focusAfterChange = useRef(false);
  const focusFromMenu = useRef(false);
  const traceTrigger = useRef<HTMLElement | null>(null);
  const activeIndex = tabs.findIndex(({ id }) => id === activeId);
  const availableWidth = stripWidth ?? tabs.length * (preferredTabWidth + tabGap);
  const { pinnedCount, pinnedStart, visiblePinnedCount, regular } = workspaceTabStrip(tabs, activeIndex, availableWidth, workspace.tabWindowStart);
  const visibleTabs = [
    ...tabs.slice(pinnedStart, pinnedStart + visiblePinnedCount),
    ...tabs.slice(pinnedCount + regular.start, pinnedCount + regular.end),
  ];
  const visibleCount = visibleTabs.length;
  const hasOverflow = visibleCount < tabs.length;
  const tabWidths = layoutWorkspaceTabs(visibleCount, closeWidth ?? availableWidth);
  const tabDragHandlers = useWorkspaceTabDrag(reorderTabs);

  function reorderTabs(sourceId: string, targetId: string) {
    const reordered = reorderWorkspaceTabs(tabs, sourceId, targetId);
    if (reordered === tabs) return;
    const position = reordered.findIndex((tab) => tab.id === sourceId);
    const movedLabel = displayLabels.get(reordered[position].id) ?? baseTabLabel(reordered[position]);
    setTabOrderAnnouncement(`${movedLabel}已移至第 ${position + 1} 个标签`);
    setWorkspace((current) => ({
      ...current,
      tabs: reorderWorkspaceTabs(current.tabs, sourceId, targetId),
      tabWindowStart: regular.start,
    }));
  }

  const getSelectedTrigger = useCallback(() => selectedTrigger(tabList.current), []);

  useLayoutEffect(() => {
    const bar = tabBar.current;
    const controls = tabBarControls.current;
    const search = tabSearchControl.current;
    if (!bar || !controls || !search) return;
    function measure() {
      if (!bar || !controls || !search) return;
      const homeWidth = homeTab.current ? Math.ceil(homeTab.current.getBoundingClientRect().width) + tabGap : 0;
      const available = Math.max(0, Math.floor(bar.getBoundingClientRect().width - controls.getBoundingClientRect().width - search.getBoundingClientRect().width - homeWidth - 2 * tabGap - 8));
      setStripWidth((current) => {
        if (current === available) return current;
        return available;
      });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    observer.observe(controls);
    observer.observe(search);
    if (homeTab.current) observer.observe(homeTab.current);
    measure();
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    setCloseWidth(null);
  }, [stripWidth]);

  useLayoutEffect(() => {
    if (focusAfterChange.current) {
      focusAfterChange.current = false;
      const trigger = getSelectedTrigger() ?? tabSearchControl.current?.querySelector<HTMLButtonElement>("[data-workspace-tab-search]");
      trigger?.focus({ preventScroll: true });
    }
  }, [activeId, workspace.tabs, visibleCount, getSelectedTrigger]);

  const changeProduct = useCallback((next: WorkspaceArea, moveFocus = false) => {
    if (!areas.includes(next)) return;
    setCloseWidth(null);
    const nextScope = resolveWorkspaceScope(accessibleTenants(next), selectedScope);
    setWorkspace((current) => {
      const existing = [...current.tabs].reverse().find((tab) => tab.product === next);
      if (existing) {
        focusAfterChange.current = moveFocus && locationRef.current.tabId !== existing.id;
        if ("page" in existing && !existing.pinned && !canAccessWorkspacePage(next, existing.page, nextScope)) {
          return navigatePage(current, existing.id, next, defaultProductPage(next));
        }
        return activateTab(current, existing);
      }
      focusAfterChange.current = moveFocus && locationRef.current.tabId !== `product:${next}`;
      return navigatePage(current, `product:${next}`, next, defaultProductPage(next));
    });
  }, [areas, selectedScope]);

  const openTab = useCallback((tab: WorkspaceTab, moveFocus = false) => {
    if (locationRef.current.tabId === tab.id) {
      if (moveFocus) getSelectedTrigger()?.focus({ preventScroll: true });
      return;
    }
    setCloseWidth(null);
    focusAfterChange.current = moveFocus;
    setWorkspace((current) => {
      if (tab.product && "page" in tab && !tab.pinned) {
        const resolved = resolveWorkspaceScope(accessibleTenants(tab.product), selectedScope);
        if (!canAccessWorkspacePage(tab.product, tab.page, resolved)) {
          return navigatePage(current, tab.id, tab.product, defaultProductPage(tab.product));
        }
      }
      return activateTab(current, tab);
    });
  }, [getSelectedTrigger, selectedScope]);

  const openHome = useCallback((moveFocus = false) => {
    setCloseWidth(null);
    focusAfterChange.current = moveFocus && locationRef.current.tabId !== homeId;
    setWorkspace((current) => current.activeId === homeId ? current : { ...current, activeId: homeId });
  }, []);

  const openSettings = useCallback(() => openTab(personalSettings, true), [openTab]);
  const openUsage = useCallback(() => openTab(personalUsage, true), [openTab]);
  const openInstalledProduct = useCallback((id: WorkspaceProduct) => changeProduct(id, true), [changeProduct]);
  const openMarket = useCallback(() => changeProduct("market", true), [changeProduct]);
  const startTrial = useCallback((id: WorkspaceProduct) => {
    if (available.includes(id)) activateTrial(id);
  }, [available, activateTrial]);

  const productManagement = useMemo(() => <WorkspaceProductManagement
    deployment={deployment}
    enabled={enabled}
    available={available}
    trials={trials}
    onProductOpen={openInstalledProduct}
    onTrialStart={startTrial}
  />, [deployment, enabled, available, trials, openInstalledProduct, startTrial]);

  const workspaceHome = useMemo(() => <WorkspaceHome
    enabled={enabled}
    availableCount={available.length}
    onProductOpen={openInstalledProduct}
    onMarketOpen={openMarket}
  />, [enabled, available.length, openInstalledProduct, openMarket]);

  function closeTab(tab: WorkspaceTab, pointer = false, restoreFocus = !pointer) {
    const index = tabs.findIndex(({ id }) => id === tab.id);
    if (index === -1) return;
    if (pointer && index < tabs.length - 1 && !pinnedCount && !hasOverflow && stripWidth !== null) {
      const tabsWidth = tabWidths.reduce((sum, width) => sum + width + tabGap, 0);
      const removedWidth = tabWidths[index];
      setCloseWidth(tabsWidth - removedWidth - 2 * tabGap);
    } else {
      setCloseWidth(null);
    }
    focusAfterChange.current = restoreFocus;
    setWorkspace((current) => {
      const index = current.tabs.findIndex(({ id }) => id === tab.id);
      if (index === -1) return current;
      const next = {
        ...current,
        tabs: current.tabs.filter(({ id }) => id !== tab.id),
      };
      if (current.activeId !== tab.id) return next;
      const neighbor = current.tabs[index + 1] ?? current.tabs[index - 1];
      return neighbor ? activateTab(next, neighbor) : { ...next, activeId: homeId };
    });
  }

  function openTabMenu(id: string, x: number, y: number) {
    setTabMenu({ id, x, y, open: true });
  }

  function dismissTabMenu() {
    setTabMenu((current) => current?.open ? { ...current, open: false } : current);
  }

  function getTabMenuFocus() {
    // The tab list activates tabs on focus. Restore focus without selecting a background tab.
    return getSelectedTrigger() ?? tabSearchControl.current?.querySelector<HTMLButtonElement>("[data-workspace-tab-search]") ?? false;
  }

  function runTabAction(action: WorkspaceTabAction, targetId = tabMenu?.id) {
    const tab = tabs.find(({ id }) => id === targetId);
    dismissTabMenu();
    if (!tab) return;
    if (action === "close") {
      closeTab(tab, false, false);
      return;
    }

    setCloseWidth(null);
    if (action === "reload") {
      const view = "page" in tab ? tab.page : tab;
      const record = "record" in view ? view.record : undefined;
      if (view.id === connectMcpPage.id || record?.kind === "mcp") {
        const scope = { ...mockScope, ...resolveWorkspaceScope(accessibleTenants("connect"), selectedScope) };
        const id = record?.kind === "mcp" ? record.target.id : undefined;
        void import("../connect/use-mcp-resource")
          .then(({ refreshMcpTab }) => refreshMcpTab(queryClient, scope, id))
          .catch(() => toast.error("刷新 MCP 失败，请重试。"));
        return;
      }
    }
    const duplicateId = action === "duplicate" ? `duplicate:${crypto.randomUUID()}` : undefined;

    setWorkspace((current) => {
      const index = current.tabs.findIndex(({ id }) => id === tab.id);
      if (index < 0) return current;
      const target = current.tabs[index];
      switch (action) {
        case "duplicate": {
          if (!duplicateId) return current;
          const copy = { ...target, id: duplicateId, pinned: false, revision: undefined };
          const duplicate = "page" in copy ? { ...copy, visited: [copy.page] } : { ...copy, viewId: copy.viewId ?? target.id };
          const next = [...current.tabs];
          const insertAt = target.pinned ? next.filter(({ pinned }) => pinned).length : index + 1;
          next.splice(insertAt, 0, duplicate);
          return { tabs: next, activeId: duplicateId };
        }
        case "pin":
          return { ...current, tabs: toggleWorkspaceTabPin(current.tabs, target.id) };
        case "reload":
          return { ...current, tabs: current.tabs.map((item) => item.id === target.id ? { ...item, revision: (item.revision ?? 0) + 1 } : item) };
        case "close-others": {
          const next = current.tabs.filter((item) => item.id === target.id || item.pinned);
          return { tabs: next, activeId: next.some(({ id }) => id === current.activeId) ? current.activeId : target.id };
        }
        case "close-all":
          return { tabs: [], activeId: homeId };
      }
    });
  }

  const openSession = useCallback((session: AiGatewaySessionItem) => {
    if (!canOpenEval) return;
    setCloseWidth(null);
    const tab: StandaloneTab = { id: `eval-session:${session.id}`, product: "eval", label: session.traceName ?? session.id, icon: "chat", session, source: locationRef.current };
    focusAfterChange.current = true;
    setWorkspace((current) => openResourceTab(current, tab));
  }, [canOpenEval]);

  const openRecord = useCallback<OpenWorkspaceRecord>((record, target = "new-tab") => {
    const owner = record.kind === "model" || record.kind === "mcp" ? "connect" : record.kind === "member" ? "directory" : "shield";
    if (!enabled.includes(owner)) return;
    const recordId = record.kind === "mcp" ? record.target.id : record.value.id;
    const label = record.kind === "mcp" ? "MCP" : record.kind === "audit" ? record.value.summary : record.value.name;
    setCloseWidth(null);
    if ((record.kind === "model" || record.kind === "mcp") && target === "current-tab") {
      setWorkspace((current) => {
        const active = current.tabs.find((item) => item.id === current.activeId);
        if (active && "record" in active && active.record?.kind === record.kind) {
          return { ...current, tabs: current.tabs.map((item) => item.id === active.id ? {
            ...active, record, label, viewId: `connect-${record.kind}:${recordId}`,
          } : item) };
        }
        const host = active?.product === "connect" && "page" in active ? active
          : current.tabs.find((item) => item.product === "connect" && "page" in item && !item.pinned);
        return navigatePage(current, host?.id ?? "product:connect", "connect", {
          id: `connect-${record.kind}:${recordId}`, label: record.kind === "model" ? "模型" : "MCP", icon: record.kind, record,
        });
      });
      return;
    }
    const tab: StandaloneTab = {
      id: `${owner}:${record.kind}:${recordId}`,
      label,
      icon: record.kind === "model" ? "model" : record.kind === "mcp" ? "mcp" : "database",
      product: owner,
      record,
      source: locationRef.current,
    };
    focusAfterChange.current = true;
    setWorkspace((current) => {
      const existing = current.tabs.find((item) => {
        if (!("record" in item) || !item.record || item.record.kind !== record.kind) return false;
        return (item.record.kind === "mcp" ? item.record.target.id : item.record.value.id) === recordId;
      });
      return openResourceTab(current, existing ? { ...tab, id: existing.id } : tab);
    });
  }, [enabled]);

  const closeRecordDetail = useCallback(() => {
    focusAfterChange.current = true;
    setCloseWidth(null);
    setWorkspace((current) => {
      const active = current.tabs.find((tab) => tab.id === current.activeId);
      const view = active && ("page" in active ? active.page : active);
      if (!view || !("record" in view) || !view.record || (view.record.kind !== "model" && view.record.kind !== "mcp")) return current;
      const page = view.record.kind === "model" ? connectModelsPage : connectMcpPage;
      if (active && "page" in active) return navigatePage(current, active.id, "connect", page);
      const next = { ...current, tabs: current.tabs.filter((tab) => tab.id !== active?.id) };
      const sourceId = active && "source" in active ? active.source?.tabId : undefined;
      const source = next.tabs.find((tab) => tab.id === sourceId && "page" in tab && tab.product === "connect")
        ?? next.tabs.find((tab) => "page" in tab && tab.product === "connect");
      return navigatePage(next, source?.id ?? "product:connect", "connect", page);
    });
  }, []);

  const openWorksSession = useCallback(({ id: sessionId, title }: WorksSessionSummary) => {
    if (!enabled.includes("works")) return;
    const id = `works-session:${sessionId}`;
    if (locationRef.current.tabId === id) return;
    setCloseWidth(null);
    const tab: StandaloneTab = { id, product: "works", label: title, icon: "chat", worksSession: { id: sessionId, title }, source: locationRef.current };
    focusAfterChange.current = true;
    setWorkspace((current) => activateTab(current, tab));
  }, [enabled]);

  const createAndOpenWorksSession = useCallback(async () => {
    const session = await createWorksSession();
    if (session) openWorksSession(session);
  }, [createWorksSession, openWorksSession]);

  const worksSidebarSlot = useCallback<ProductSidebarSlotRenderer>(
    ({ query, onNavigate }) => renderWorksSidebarSessions({
      sessions: worksSessions,
      activeSessionId: activeWorksSession,
      query,
      onSessionOpen: openWorksSession,
      onNavigate,
    }),
    [worksSessions, activeWorksSession, openWorksSession],
  );

  const changeExtension = useCallback((id: ExtensionId, checked: boolean) => {
    setExtension({ id, enabled: checked });
    if (id === "trace" && !checked) {
      traceTrigger.current = null;
      setDiagnostic(null);
    }
  }, [setExtension]);

  const openWorkspacePage = useCallback((page: WorkspacePage, owner: WorkspaceArea, dedicated = false) => {
    if (!areas.includes(owner)) return;
    setCloseWidth(null);
    if (page.id === "conversation") {
      void createAndOpenWorksSession();
      return;
    }
    setWorkspace((current) => {
      // Focus existing tab if this exact product page is already open, preventing duplicate tabs.
      const exactMatch = current.tabs.find((tab) => tab.product === owner && "page" in tab && tab.page.id === page.id);
      if (exactMatch) {
        return activateTab(current, exactMatch);
      }
      if (dedicated) {
        return navigatePage(current, `page:${owner}:${page.id}`, owner, page);
      }
      const active = current.tabs.find((tab) => tab.id === current.activeId);
      if (active?.product === owner && "page" in active && !active.pinned) {
        return navigatePage(current, active.id, owner, page);
      }
      const sourceId = active && "source" in active ? active.source?.tabId : undefined;
      const source = current.tabs.find((tab) => tab.id === sourceId && tab.product === owner && "page" in tab && !tab.pinned);
      const openUnpinned = current.tabs.find((tab) => tab.product === owner && "page" in tab && !tab.pinned);
      const reusableId = source?.id ?? openUnpinned?.id;
      if (reusableId) {
        return navigatePage(current, reusableId, owner, page);
      }
      const primaryId = current.tabs.some((tab) => tab.id === `product:${owner}`)
        ? `product:${owner}:${page.id}`
        : `product:${owner}`;
      return navigatePage(current, primaryId, owner, page);
    });
  }, [areas, createAndOpenWorksSession]);

  const returnToSource = useCallback((source: WorkspaceLocation, tab: WorkspaceTab) => {
    if (source.page && "page" in tab && !tab.pinned) {
      focusAfterChange.current = true;
      const page = source.page;
      setWorkspace((current) => navigatePage(current, tab.id, tab.product, page));
      return;
    }
    openTab(tab, true);
  }, [openTab]);

  const openTrace = useCallback((trace: WorkspaceTrace, trigger: HTMLButtonElement) => {
    if (!traceEnabled) return;
    traceTrigger.current = trigger;
    setDiagnostic({ trace, source: locationRef.current, open: true });
  }, [traceEnabled]);

  // Mounted pages keep local state. Stable props let them skip navigation-only renders.
  const pageProps = useMemo<FeaturePageProps>(() => ({
    directory,
    shield,
    slots,
    extensionSettings: <WorkspaceExtensionSettings products={enabled} overrides={extensionOverrides} onChange={changeExtension} />,
    productManagement,
    onRecordOpen: openRecord,
    onDetailClose: closeRecordDetail,
    onPageOpen: openWorkspacePage,
    onSessionOpen: openSession,
    onTraceOpen: traceEnabled ? openTrace : undefined,
  }), [directory, shield, slots, enabled, extensionOverrides, changeExtension, productManagement, openRecord, closeRecordDetail, openWorkspacePage, openSession, traceEnabled, openTrace]);

  function closeTrace() {
    setDiagnostic((current) => current && { ...current, open: false });
  }

  function openTraceInEval() {
    if (!diagnostic || !traceEnabled || !canOpenEval) return;
    setCloseWidth(null);
    const { trace, source } = diagnostic;
    const id = `eval-trace:${trace.data.id}`;
    const tab: StandaloneTab = { id, label: `Trace · ${trace.title}`, icon: "trace", product: "eval", trace, source };
    // Let the drawer restore focus to the destination after its exit animation.
    traceTrigger.current = null;
    closeTrace();
    setWorkspace((current) => openResourceTab(current, tab));
  }

  useLayoutEffect(() => {
    if (activeTab && "trace" in activeTab && activeTab.trace && diagnostic && !diagnostic.open && !traceTrigger.current) {
      traceTrigger.current = getSelectedTrigger();
    }
  }, [activeTab, diagnostic, getSelectedTrigger]);

  return (
    <PortalContainerProvider value={portalContainer}>
      <Tabs
        className={cn("h-svh min-h-0 min-w-0", styles.workspace)}
        color="default"
        onValueChange={(id) => {
          if (id === homeId) {
            openHome();
            return;
          }
          const tab = tabs.find((item) => item.id === id);
          if (tab) openTab(tab);
        }}
        value={activeId}
        variant="segment"
      >
        <SidebarProvider breakpointBehavior="collapse">
          <AppShell layout="sidebar" className="h-full min-h-0 overflow-hidden">
            <ProductNavigation
              activeProduct={product}
              products={areas}
              onHomeOpen={() => openHome(true)}
              onProductChange={changeProduct}
              onSettingsOpen={openSettings}
              onUsageOpen={openUsage}
            />
            <AppShellHeader className="shrink-0 bg-surface-base">
              <TopNav navigationAlign="left" className="grid-cols-[minmax(0,1fr)_auto] gap-2 sm:gap-3">
                <TopNavNavigation ref={tabBar} className="gap-0.5" onPointerLeave={() => setCloseWidth(null)}>
                  <div ref={tabSearchControl} className="shrink-0">
                    <WorkspaceTabSearch
                      overflow={hasOverflow}
                      tabs={tabs.map((tab) => ({
                        id: tab.id,
                        label: displayLabels.get(tab.id) ?? baseTabLabel(tab),
                        icon: tabIcon(tab, tab.id === activeId),
                        productLabel: tab.product ? workspaceProducts[tab.product].label : undefined,
                        pinned: tab.pinned,
                      }))}
                      activeId={activeId}
                      getActiveTrigger={getSelectedTrigger}
                      onSelect={(id) => {
                        const tab = tabs.find((item) => item.id === id);
                        if (tab) openTab(tab);
                      }}
                      onClose={(id) => {
                        const tab = tabs.find((item) => item.id === id);
                        if (tab) closeTab(tab, false, false);
                      }}
                      onAction={(id, action) => runTabAction(action, id)}
                    />
                  </div>
                  <div className="min-w-0 max-w-full overflow-hidden">
                    <TabsList ref={tabList} aria-label="工作区标签" className="isolate mx-0 my-0 w-max max-w-none gap-0.5 overflow-visible px-1 py-1" {...tabDragHandlers}>
                      <TabItem
                        ref={homeTab}
                        value={homeId}
                        leading={<HomeIcon aria-hidden size={16} />}
                        label="首页"
                        className="shrink-0 gap-1.5 px-2.5"
                      />
                      {visibleTabs.map((tab, offset) => {
                        const label = displayLabels.get(tab.id) ?? baseTabLabel(tab);
                        const width = tabWidths[offset];
                        return (
                          <TabItem
                            key={tab.id}
                            data-workspace-tab-id={tab.id}
                            data-pinned={tab.pinned || undefined}
                            aria-label={tab.pinned ? `${label}，已固定` : label}
                            aria-haspopup="menu"
                            aria-expanded={tabMenu?.open === true && tabMenu.id === tab.id}
                            aria-keyshortcuts="Alt+Shift+ArrowLeft Alt+Shift+ArrowRight Shift+F10"
                            title={label}
                            className="touch-pan-y gap-1.5 px-2"
                            wrapperClassName={styles.workspaceTab}
                            wrapperStyle={{ "--workspace-tab-width": `${width}px` } as CSSProperties}
                            closeLabel={`关闭 ${label}`}
                            closeVisibility={tab.pinned ? "hidden" : "always"}
                            leading={tabIcon(tab, tab.id === activeId)}
                            badge={tab.pinned ? {
                              variant: "plain",
                              leadingIcon: <PinTabIcon aria-hidden size={14} />,
                              children: undefined,
                              className: "ml-auto text-fg-muted",
                            } : undefined}
                            label={label}
                            onClose={(event) => closeTab(tab, event.detail > 0)}
                            onDragStart={(event) => event.preventDefault()}
                            onAuxClick={(event) => {
                              if (event.button !== 1) return;
                              event.preventDefault();
                              closeTab(tab, true);
                            }}
                            onMouseDown={(event) => {
                              if (event.button === 1) event.preventDefault();
                            }}
                            onContextMenu={(event) => {
                              event.preventDefault();
                              openTabMenu(tab.id, event.clientX, event.clientY);
                            }}
                            onKeyDown={(event) => {
                              if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
                                event.preventDefault();
                                event.stopPropagation();
                                const { left, bottom } = event.currentTarget.getBoundingClientRect();
                                openTabMenu(tab.id, left, bottom);
                                return;
                              }
                              if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
                                event.preventDefault();
                                event.stopPropagation();
                                const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
                                const step = (event.key === "ArrowRight") !== rtl ? 1 : -1;
                                const target = tabs[tabs.indexOf(tab) + step];
                                if (target && !!target.pinned === !!tab.pinned) {
                                  focusAfterChange.current = true;
                                  reorderTabs(tab.id, target.id);
                                }
                                return;
                              }
                              if (event.key !== "Delete") return;
                              event.preventDefault();
                              closeTab(tab);
                            }}
                            value={tab.id}
                          />
                        );
                      })}
                    </TabsList>
                  </div>
                  <span className="sr-only" role="status">{tabOrderAnnouncement}</span>
                  <div ref={tabBarControls} className="flex shrink-0 items-center gap-1">
                    <DropdownMenu>
                      <DropdownTrigger render={<Button aria-label="打开标签" iconOnly size="sm" variant="ghost"><PlusIcon aria-hidden /></Button>} />
                      <DropdownContent
                        finalFocus={() => {
                          if (!focusFromMenu.current) return true;
                          focusFromMenu.current = false;
                          return getSelectedTrigger() ?? true;
                        }}
                      >
                        {pageGroups.map(({ product: owner, pages }, groupIndex) => (
                          <Fragment key={owner}>
                            {groupIndex > 0 && <DropdownSeparator />}
                            <DropdownLabel className="flex items-center gap-2">
                              <ZentrixLogo name={workspaceProducts[owner].logo} active={product === owner} size={16} className="shrink-0" />
                              {workspaceProducts[owner].label}
                            </DropdownLabel>
                            {pages.map(({ page, index }) => {
                              const openMatch = tabs.find((tab) => tab.product === owner && "page" in tab && tab.page.id === page.id);
                              return (
                                <MenuItem
                                  key={page.id}
                                  icon={workspaceIcons[page.icon]}
                                  index={index}
                                  label={page.label}
                                  trailing={openMatch && openMatch.id === activeId ? <CheckIcon aria-hidden size={16} /> : undefined}
                                  onSelect={() => {
                                    focusFromMenu.current = true;
                                    openWorkspacePage(page, owner, true);
                                  }}
                                />
                              );
                            })}
                          </Fragment>
                        ))}
                      </DropdownContent>
                    </DropdownMenu>
                  </div>
                </TopNavNavigation>
              </TopNav>
            </AppShellHeader>
            <WorkspaceTabActions
              anchor={tabMenu ?? null}
              open={tabMenu?.open === true}
              pinned={tabs.some((tab) => tab.id === tabMenu?.id && tab.pinned)}
              hasOtherTabs={tabs.some((tab) => tab.id !== tabMenu?.id && !tab.pinned)}
              onDismiss={dismissTabMenu}
              onAction={runTabAction}
              getFinalFocus={getTabMenuFocus}
            />

            <AppShellMain className="flex overflow-hidden">
              <CollapsedSidebarTitleLeading product={product} detail={detail} scopeSwitcher={scopeSwitcher}>
                <PageLayout className="pt-0">
                  <PageContent className="flex-row">
                    {product && (
                      <ProductFeatureSidebar
                        key={product}
                        product={product}
                        activePage={activePage}
                        scopeSwitcher={scopeSwitcher}
                        renderSidebarSlot={product === "works" ? worksSidebarSlot : undefined}
                        onPageOpen={(page, owner) => openWorkspacePage(page, owner, false)}
                      />
                    )}
                    <div className={cn("relative isolate min-h-0 min-w-0 flex-1", styles.tabContent)} data-content-transition={contentTransition.phase ?? undefined}>
                      <TabPanel value={homeId} keepMounted className={cn("h-full min-h-0 min-w-0 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-focus-ring", styles.tabPanel)}>
                        <WorkspaceActivePanelProvider value={activeId === homeId}>
                          {workspaceHome}
                        </WorkspaceActivePanelProvider>
                      </TabPanel>
                      {tabs.map((tab) => {
                        const source = "source" in tab ? tab.source : undefined;
                        const sourceTab = source && tabs.find((item) => item.id === source.tabId);
                        const tabScope = tab.product ? resolveWorkspaceScope(accessibleTenants(tab.product), selectedScope) : undefined;
                        return (
                          <TabPanel key={tab.id} value={tab.id} keepMounted className={cn("h-full min-h-0 min-w-0 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-focus-ring", styles.tabPanel)}>
                            <WorkspaceActivePanelProvider value={tab.id === activeId}>
                              <WorkspaceTabContents key={tab.revision ?? 0} tab={tab} scope={tabScope} sourceTab={sourceTab} pageProps={pageProps}
                                exitingPageId={tab.id === activeId ? contentTransition.exitingPageId : undefined} onReturn={returnToSource} />
                            </WorkspaceActivePanelProvider>
                          </TabPanel>
                        );
                      })}
                    </div>
                  </PageContent>
                </PageLayout>
              </CollapsedSidebarTitleLeading>
            </AppShellMain>
          </AppShell>
        </SidebarProvider>
        {traceEnabled && <TraceDrawer
          open={diagnostic?.open ?? false}
          trace={diagnostic?.trace ?? null}
          onClose={closeTrace}
          onOpenInEval={canOpenEval ? openTraceInEval : undefined}
          showShieldScore={slots["flow.canvas.action_nodes"].includes("shield-guardrail")}
          triggerRef={traceTrigger}
        />}
        <div ref={setPortalContainer} />
      </Tabs>
    </PortalContainerProvider>
  );
}
