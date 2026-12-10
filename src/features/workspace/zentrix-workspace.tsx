"use client";

import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { AiGatewaySessionItem } from "@/components/blocks/ai-gateway-session-list-01";
import { AppShell, AppShellHeader, AppShellMain } from "@/components/ui/app-shell";
import { Badge } from "@/components/ui/badge";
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
import { ProductFeatureSidebar, ProductNavigation, type ProductSidebarSlotRenderer } from "./product-navigation";
import { ProductScopeSwitcher, type ProductScopeSwitcherProps } from "./product-scope-switcher";
import { TraceDrawer } from "../eval/workspace-diagnostics";
import { WorkspaceExtensionSettings } from "./workspace-extension-settings";
import { WorkspaceFeaturePage, type OpenWorkspaceRecord, type WorkspaceRecord, type WorkspaceView } from "./workspace-feature-pages";
import { workspaceIcons } from "./workspace-icons";
import {
  accessibleProductPages,
  canAccessWorkspacePage,
  connectAssetsPage,
  connectMcpPage,
  connectModelProvidersPage,
  connectModelsPage,
  connectRoutingPage,
  directoryMembersPage,
  evalReportsPage,
  evalSessionsPage,
  evalTracePage,
  marketProductsPage,
  opsTenantsPage,
  productAccess,
  shieldAuditPage,
  shieldPoliciesPage,
  worksAgentsPage,
  worksCapabilitiesPage,
  worksConversationPage,
  worksPersonaTemplatesPage,
  worksScheduledTasksPage,
  workspaceAreaIds,
  workspaceProducts,
  type WorkspaceArea,
  type WorkspaceDeployment,
  type WorkspacePage,
  type WorkspaceProduct,
} from "./workspace-products";
import {
  accessibleTenants,
  canAccessOps,
  canImpersonateTenant,
  canManageTenantAgents,
  canReadDiagnostics,
  hasPlatformDomain,
  hasWorkspacePermission,
  productScopeMode,
  resolveProductScope,
  resolveWorkspaceScope,
  type MockLoginAccount,
  type WorkspaceAccess,
  type WorkspaceScope,
} from "./workspace-scope";
import { resolveWorkspaceSlots, type ExtensionId } from "./workspace-slots";
import { WorkspaceTabActions, type WorkspaceTabAction } from "./workspace-tab-actions";
import { PinTabIcon } from "./workspace-tab-icons";
import { formatWorkspaceTabLabels, layoutWorkspaceTabs, preferredTabWidth, reorderWorkspaceTabs, tabGap, toggleWorkspaceTabPin, workspaceTabStrip } from "./workspace-tab-layout";
import { WorkspaceTabSearch } from "./workspace-tab-search";
import { WorkspaceActivePanelProvider, WorkspaceTitleLeadingProvider } from "./workspace-title-bar";
import { useWorkspaceTabDrag } from "./use-workspace-tab-drag";
import { WorksAgentSidebar } from "../works/works-agent-sidebar";
import { abortWorksRuns, useWorksSessions, type WorksFirstTurn, type WorksSessionSummary } from "../works/use-works-session";
import { ZentrixLogo } from "./zentrix-logo";
import { WorkspaceHome, WorkspaceProductManagement } from "./zentrix-workspace-views";
import styles from "./zentrix-workspace.module.css";
import type { WorkspaceTrace } from "../eval/workspace-trace-data";
import { MockScopeProvider, useMockScope } from "@/lib/api/hooks";
import { mockRequest, type MockScenarioSelection } from "@/lib/api/client";
import type { WorksAgentSummary } from "@/lib/api/works-agents";
import { mockPagePath } from "@/lib/api/session";
import type { useProductRuntime } from "./use-product-runtime";
import { WorkspaceMockToolbar } from "./workspace-mock-toolbar";
import { WorksScheduledTaskSimulation } from "../works/works-scheduled-task-simulation";

const catalogRecordKinds = ["model", "model-provider", "mcp", "routing-rule", "routing-limit", "works-application", "works-skill", "connect-skill", "scheduled-task", "scheduled-task-run"] as const satisfies readonly WorkspaceRecord["kind"][];
type CatalogRecord = Extract<WorkspaceRecord, { kind: (typeof catalogRecordKinds)[number] }>;

function isCatalogRecord(record: WorkspaceRecord): record is CatalogRecord {
  return catalogRecordKinds.some((kind) => kind === record.kind);
}

type CatalogDetailPage = {
  id: string;
  label: string;
  icon: WorkspacePage["icon"];
  originScope?: WorkspaceScope;
  record: CatalogRecord;
};
type ProductPage = WorkspacePage | CatalogDetailPage;
type WorkspaceLocation = { tabId: string; page?: ProductPage };
type WorksAgentSelection = { scope: WorkspaceScope; agentId: string; impersonationId?: string };
type WorksChatSelection = WorksAgentSelection & { files?: File[] };

type ProductTab = {
  id: string;
  product: WorkspaceArea;
  page: ProductPage;
  visited: ProductPage[];
};

type StandaloneTab = WorkspaceView & { source?: WorkspaceLocation; viewId?: string; originScope?: WorkspaceScope };
type WorkspaceTab = (ProductTab | StandaloneTab) & { pinned?: boolean; revision?: number };

type WorkspaceState = {
  tabs: WorkspaceTab[];
  activeId: string;
  tabWindowStart?: number;
};

type ImpersonationState = {
  impersonationId: string;
  tenantId: string;
  tenantLabel: string;
  savedWorkspace: WorkspaceState;
  savedScope: WorkspaceScope;
};

type FeaturePageProps = Omit<ComponentProps<typeof WorkspaceFeaturePage>, "tab" | "product" | "scope" | "sourceLabel" | "onReturn">;

const homeId = "home";
const personalSettings: StandaloneTab = { id: "personal-settings", label: "个人设置", icon: "database", product: null };
const personalUsage: StandaloneTab = { id: "personal-usage", label: "个人用量", icon: "tasks", product: null };

const recordRoutes = {
  "routing-rule": { product: "connect", page: connectRoutingPage, icon: connectRoutingPage.icon },
  "routing-limit": { product: "connect", page: connectRoutingPage, icon: connectRoutingPage.icon },
  policy: { product: "shield", page: shieldPoliciesPage, icon: "database" },
  audit: { product: "shield", page: shieldAuditPage, icon: "database" },
  member: { product: "directory", page: directoryMembersPage, icon: "database" },
  model: { product: "connect", page: connectModelsPage, icon: "model" },
  "model-provider": { product: "connect", page: connectModelProvidersPage, icon: connectModelProvidersPage.icon },
  mcp: { product: "connect", page: connectMcpPage, icon: "mcp" },
  agent: { product: "works", page: worksAgentsPage, icon: "capability" },
  "scheduled-task": { product: "works", page: worksScheduledTasksPage, icon: worksScheduledTasksPage.icon },
  "scheduled-task-run": { product: "works", page: worksScheduledTasksPage, icon: worksScheduledTasksPage.icon },
  "persona-template": { product: "works", page: worksPersonaTemplatesPage, icon: "element" },
  "works-application": { product: "works", page: worksCapabilitiesPage, icon: worksCapabilitiesPage.icon },
  "works-skill": { product: "works", page: worksCapabilitiesPage, icon: worksCapabilitiesPage.icon },
  "connect-skill": { product: "connect", page: connectAssetsPage, icon: connectAssetsPage.icon },
  "eval-report": { product: "eval", page: evalReportsPage, icon: evalReportsPage.icon },
} as const satisfies Record<WorkspaceRecord["kind"], { product: WorkspaceArea; page: WorkspacePage; icon: WorkspacePage["icon"] }>;

function defaultProductPage(product: WorkspaceArea, access: WorkspaceAccess, scope?: WorkspaceScope): WorkspacePage {
  if (product === "market") return marketProductsPage;
  if (product === "ops") {
    return accessibleProductPages(access, "ops", scope)[0] ?? opsTenantsPage;
  }
  if (product === "connect" && canAccessWorkspacePage(access, product, connectModelsPage, scope)) return connectModelsPage;
  return accessibleProductPages(access, product, scope)[0] ?? workspaceProducts[product].overview;
}

function matchesScope(product: WorkspaceArea, left: WorkspaceScope, right?: WorkspaceScope) {
  const mode = productScopeMode(product);
  if (mode === "platform" || mode === "none") return true;
  if (mode === "tenant" || (product === "works" && left.workspaceId === "")) return left.tenantId === right?.tenantId;
  return left.tenantId === right?.tenantId && left.workspaceId === right?.workspaceId;
}

function baseTabLabel(tab: WorkspaceTab) {
  const view = "page" in tab ? tab.page : tab;
  if (tab.product && view.id === workspaceProducts[tab.product].overview.id) return workspaceProducts[tab.product].label;
  return view.label;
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
  if (!("page" in existing)) {
    return activateTab(state, existing);
  }
  if (existing.page.id === page.id) return activateTab(state, existing);
  // Keep lists mounted, while replacing previously visited inline resource details.
  const visited = existing.visited.filter((view) => !("record" in view) || view.id === page.id);
  const updated: WorkspaceTab = {
    ...existing,
    page,
    visited: visited.some((view) => view.id === page.id) ? visited.map((view) => view.id === page.id ? page : view) : [...visited, page],
  };
  return {
    activeId: id,
    tabs: state.tabs.map((tab) => tab.id === id ? updated : tab),
  };
}

function CollapsedSidebarTitleLeading({ product, detail, scopeSwitcher, children }: {
  product: WorkspaceArea | null;
  detail: boolean;
  scopeSwitcher?: ProductScopeSwitcherProps & { lockedTenant?: boolean };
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

function isScheduledTaskSource(location: WorkspaceLocation | undefined, sourceTab: WorkspaceTab, taskId: string) {
  const view = location?.page ?? sourceTab;
  return "record" in view && view.record?.kind === "scheduled-task" && view.record.value.id === taskId;
}

const WorkspaceTabContents = memo(function WorkspaceTabContents({ tab, scope, impersonationId, scenario, sourceTab, pageProps, exitingPageId, canOpenPage, onReturn }: {
  tab: WorkspaceTab;
  scope?: WorkspaceScope;
  impersonationId?: string;
  scenario?: MockScenarioSelection;
  sourceTab?: WorkspaceTab;
  pageProps: FeaturePageProps;
  exitingPageId?: string;
  canOpenPage: (page: ProductPage, product: WorkspaceArea, scope?: WorkspaceScope) => boolean;
  onReturn: (source: WorkspaceLocation, tab: WorkspaceTab) => void;
}) {
  const providerValue = { ...scope, impersonationId, ...scenario };
  if ("page" in tab) {
    return tab.visited.filter((page) => canOpenPage(page, tab.product, scope)).map((page) => (
      <div key={page.id} className={cn("h-full min-h-0", styles.featurePage)} hidden={tab.page.id !== page.id && page.id !== exitingPageId}
        inert={tab.page.id !== page.id} data-exiting={page.id === exitingPageId ? "" : undefined}>
        <MockScopeProvider value={providerValue}><WorkspaceFeaturePage {...pageProps} tab={page} product={tab.product} scope={scope} /></MockScopeProvider>
      </div>
    ));
  }

  if (tab.product && tab.originScope && !matchesScope(tab.product, tab.originScope, scope)) return null;
  const source = tab.source;
  const canReturn = source && sourceTab && (tab.record?.kind !== "scheduled-task-run" || isScheduledTaskSource(source, sourceTab, tab.record.value.taskId));
  const sourceLabel = canReturn ? (source.page?.label ?? ("page" in sourceTab ? sourceTab.page.label : sourceTab.label)) : undefined;
  return <MockScopeProvider value={providerValue}><WorkspaceFeaturePage
    {...pageProps}
    tab={tab.viewId ? { ...tab, id: tab.viewId } : tab}
    product={tab.product}
    scope={scope}
    sourceLabel={sourceLabel}
    onReturn={canReturn ? () => onReturn(source, sourceTab) : undefined}
  /></MockScopeProvider>;
});

export function ZentrixWorkspace({ deployment, runtime, access, accounts }: {
  deployment: WorkspaceDeployment;
  runtime: ReturnType<typeof useProductRuntime>;
  access: WorkspaceAccess;
  accounts: readonly MockLoginAccount[];
}) {
  const { check: CheckIcon } = useIcons();
  const queryClient = useQueryClient();
  const mockScope = useMockScope();
  const { "add-tab": PlusIcon, home: HomeIcon } = workspaceIcons;
  const [portalContainer, setPortalContainer] = useState<HTMLDivElement | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceState>({
    tabs: [],
    activeId: homeId,
  });
  const [impersonation, setImpersonation] = useState<ImpersonationState | null>(null);
  const [diagnostic, setDiagnostic] = useState<{ trace: WorkspaceTrace; source: WorkspaceLocation; open: boolean } | null>(null);
  const [toolbarOpen, setToolbarOpen] = useState(false);
  const [sessionPending, setSessionPending] = useState(false);
  const changingSession = useRef(false);
  const [scenarios, setScenarios] = useState<Record<string, MockScenarioSelection>>({});
  const { trials, startTrial: activateTrial, extensionOverrides, setExtension } = runtime;
  const [selectedScope, setSelectedScope] = useState(access.defaultScope);
  const [worksAgentSelection, setWorksAgentSelection] = useState<WorksAgentSelection>();
  const [worksChatSelection, setWorksChatSelection] = useState<WorksChatSelection>();
  const { enabled: licensed, available } = useMemo(() => productAccess(deployment, trials), [deployment, trials]);
  const effectiveAccess = useMemo<WorkspaceAccess>(() => {
    if (!impersonation) return access;
    const scopedTenants = access.tenants.filter((tenant) => tenant.id === impersonation.tenantId);
    const tenant = scopedTenants[0];
    return {
      ...access,
      tenants: scopedTenants,
      defaultScope: tenant ? { tenantId: tenant.id, workspaceId: tenant.workspaces[0]?.id ?? "" } : access.defaultScope,
    };
  }, [access, impersonation]);
  const enabled = useMemo(
    () => licensed.filter((item) => accessibleTenants(effectiveAccess, item).length > 0),
    [effectiveAccess, licensed],
  );
  const canManagePlatformGovernance = hasPlatformDomain(access.account, "governance");
  const opsEnabled = canAccessOps(access) && !impersonation;
  const areas = useMemo<readonly WorkspaceArea[]>(
    () => [...enabled, "market", ...(opsEnabled ? (["ops"] as const) : [])],
    [enabled, opsEnabled],
  );
  const slots = useMemo(() => resolveWorkspaceSlots(enabled, extensionOverrides), [enabled, extensionOverrides]);
  const traceEnabled = slots["global.context.slide_drawer"];
  const { activeId, tabs } = workspace;
  const activeTab = tabs.find((tab) => tab.id === activeId);
  const activeScenario = scenarios[activeId];
  const locationRef = useRef<WorkspaceLocation>({ tabId: homeId });
  const activeProductPage = activeTab && "page" in activeTab ? activeTab.page : undefined;
  useLayoutEffect(() => {
    // Scope, scenario or draft target changes invalidate pending navigation from this location.
    locationRef.current = { tabId: activeId, page: activeProductPage };
  }, [activeId, activeProductPage, selectedScope, activeScenario, impersonation?.impersonationId, worksChatSelection]);
  const activeView = activeTab && ("page" in activeTab ? activeTab.page : activeTab);
  const detail = Boolean(activeView && (
    ("record" in activeView && activeView.record) || ("trace" in activeView && activeView.trace)
    || ("session" in activeView && activeView.session) || ("worksSession" in activeView && activeView.worksSession)
  ));
  const viewId = activeView?.id;
  const activeRecord = activeView && "record" in activeView ? activeView.record : undefined;
  const activeWorksSession = activeView && "worksSession" in activeView ? activeView.worksSession : undefined;
  const product = activeId === homeId ? null : activeTab?.product ?? null;
  const scopeMode = productScopeMode(product);
  const tenants = useMemo(() => accessibleTenants(effectiveAccess, product), [effectiveAccess, product]);
  const scope = useMemo(() => resolveWorkspaceScope(tenants, selectedScope), [tenants, selectedScope]);
  const worksScope = useMemo(() => resolveProductScope(effectiveAccess, "works", selectedScope), [effectiveAccess, selectedScope]);
  const worksDataScope = useMockScope({ ...worksScope, impersonationId: impersonation?.impersonationId, ...(product === "works" ? activeScenario : undefined) });
  const canWriteWorks = hasWorkspacePermission(effectiveAccess, "works", worksScope, "write") && worksDataScope.scenario !== "readonly";
  const canManageWorksAgents = canManageTenantAgents(effectiveAccess, worksScope?.tenantId);
  const selectedWorksAgentId = worksAgentSelection && worksAgentSelection.impersonationId === impersonation?.impersonationId
    && matchesScope("works", worksAgentSelection.scope, worksScope) ? worksAgentSelection.agentId : undefined;
  const activeWorksChat = worksChatSelection && worksChatSelection.impersonationId === impersonation?.impersonationId
    && matchesScope("works", worksChatSelection.scope, worksScope) ? worksChatSelection : undefined;
  const worksChatAgentId = activeWorksChat?.agentId;
  const worksChatFiles = activeWorksChat?.files;
  const openedWorksAgentId = activeRecord?.kind === "agent" && activeRecord.value.workspaceId === worksScope?.workspaceId
    ? activeRecord.value.id : activeWorksSession?.agentId;
  const activeWorksAgentId = openedWorksAgentId ?? (activeView?.id === worksConversationPage.id ? worksChatAgentId
    : activeView?.id === worksAgentsPage.id ? selectedWorksAgentId : undefined);
  useEffect(() => {
    if (worksScope && openedWorksAgentId) {
      setWorksAgentSelection({ scope: worksScope, agentId: openedWorksAgentId, impersonationId: impersonation?.impersonationId });
    }
  }, [worksScope, openedWorksAgentId, impersonation?.impersonationId]);
  const { sessions: worksSessions, createSession: createWorksSession } = useWorksSessions(
    enabled.includes("works") && Boolean(worksScope), worksDataScope,
  );
  const canOpenEval = canReadDiagnostics(effectiveAccess, scope, licensed);

  const canOpenPage = useCallback((page: ProductPage, owner: WorkspaceArea, targetScope?: WorkspaceScope) => {
    const entry = "record" in page ? recordRoutes[page.record.kind].page : page;
    if (!areas.includes(owner) || !canAccessWorkspacePage(effectiveAccess, owner, entry, targetScope)) return false;
    return !("originScope" in page) || !page.originScope || matchesScope(owner, page.originScope, targetScope);
  }, [effectiveAccess, areas]);

  const handleScopeChange = useCallback((nextScope: WorkspaceScope) => {
    setSelectedScope(nextScope);
    setDiagnostic(null);
    setWorkspace((current) => {
      const nextTabs = current.tabs.flatMap((tab): WorkspaceTab[] => {
        if (!tab.product) return [tab];
        const owner = tab.product;
        const targetScope = resolveProductScope(effectiveAccess, owner, nextScope);
        if (!("page" in tab)) return tab.originScope && !matchesScope(owner, tab.originScope, targetScope) ? [] : [tab];
        const visited = tab.visited.filter((page) => canOpenPage(page, owner, targetScope));
        if (canOpenPage(tab.page, owner, targetScope)) return [{ ...tab, visited }];
        const page = "record" in tab.page ? recordRoutes[tab.page.record.kind].page : defaultProductPage(owner, effectiveAccess, targetScope);
        if (!canOpenPage(page, owner, targetScope)) return [];
        return [{ ...tab, page, visited: visited.some((item) => item.id === page.id) ? visited : [...visited, page] }];
      });
      if (current.activeId === homeId || nextTabs.some(({ id }) => id === current.activeId)) return { ...current, tabs: nextTabs };
      return { tabs: nextTabs, activeId: homeId };
    });
  }, [effectiveAccess, canOpenPage]);

  const scopeSwitcher = useMemo<(ProductScopeSwitcherProps & { lockedTenant?: boolean }) | undefined>(() => {
    if (scopeMode === "platform") {
      return { tenants: [], scope: selectedScope, mode: "platform", onScopeChange: handleScopeChange };
    }
    if (scopeMode !== "none" && scope && tenants.length > 0) {
      return { tenants, scope, mode: scopeMode, lockedTenant: Boolean(impersonation), onScopeChange: handleScopeChange };
    }
    return undefined;
  }, [scopeMode, tenants, scope, selectedScope, impersonation, handleScopeChange]);

  const pageGroups = useMemo(() => {
    let index = 0;
    return workspaceAreaIds
      .filter((area) => areas.includes(area))
      .map((owner) => {
        const ownerScope = resolveProductScope(effectiveAccess, owner, selectedScope);
        return {
          product: owner,
          pages: accessibleProductPages(effectiveAccess, owner, ownerScope).map((page) => ({ page, index: index++ })),
        };
      });
  }, [effectiveAccess, areas, selectedScope]);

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
    setContentTransition({
      tabId: activeId,
      viewId,
      exitingPageId: contentTransition.tabId === activeId ? contentTransition.viewId : undefined,
      phase: contentTransition.phase === "enter" ? "reenter" : "enter",
    });
  }
  const activePage = activeView && "trace" in activeView && activeView.trace ? evalTracePage.id
    : activeView && "session" in activeView && activeView.session ? evalSessionsPage.id
    : activeView && "record" in activeView && activeView.record ? recordRoutes[activeView.record.kind].page.id
    : activeTab && "record" in activeTab && activeTab.record ? activeTab.source?.page?.id ?? recordRoutes[activeTab.record.kind].page.id
    : activeView?.id ?? marketProductsPage.id;
  const tabList = useRef<HTMLDivElement>(null);
  const homeTab = useRef<HTMLButtonElement>(null);
  const tabBar = useRef<HTMLDivElement>(null);
  const tabBarControls = useRef<HTMLDivElement>(null);
  const tabSearchControl = useRef<HTMLDivElement>(null);
  const mockDockBounds = useRef<HTMLDivElement>(null);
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
      setStripWidth((current) => (current === available ? current : available));
    }
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    observer.observe(controls);
    observer.observe(search);
    if (homeTab.current) observer.observe(homeTab.current);
    measure();
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => { setCloseWidth(null); }, [stripWidth]);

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
    const nextScope = resolveProductScope(effectiveAccess, next, selectedScope);
    const fallback = defaultProductPage(next, effectiveAccess, nextScope);
    setWorkspace((current) => {
      const existing = [...current.tabs].reverse().find((tab) => tab.product === next);
      if (existing) {
        focusAfterChange.current = moveFocus && locationRef.current.tabId !== existing.id;
        if ("page" in existing && !canOpenPage(existing.page, next, nextScope)) {
          return navigatePage(current, existing.id, next, fallback);
        }
        return activateTab(current, existing);
      }
      focusAfterChange.current = moveFocus && locationRef.current.tabId !== `product:${next}`;
      return navigatePage(current, `product:${next}`, next, fallback);
    });
  }, [effectiveAccess, areas, canOpenPage, selectedScope]);

  const openTab = useCallback((tab: WorkspaceTab, moveFocus = false) => {
    if (locationRef.current.tabId === tab.id) {
      if (moveFocus) getSelectedTrigger()?.focus({ preventScroll: true });
      return;
    }
    setCloseWidth(null);
    focusAfterChange.current = moveFocus;
    setWorkspace((current) => {
      if (tab.product && "page" in tab) {
        const resolved = resolveProductScope(effectiveAccess, tab.product, selectedScope);
        if (!canOpenPage(tab.page, tab.product, resolved)) {
          return navigatePage(current, tab.id, tab.product, defaultProductPage(tab.product, effectiveAccess, resolved));
        }
      }
      return activateTab(current, tab);
    });
  }, [effectiveAccess, canOpenPage, getSelectedTrigger, selectedScope]);

  const openHome = useCallback((moveFocus = false) => {
    setCloseWidth(null);
    focusAfterChange.current = moveFocus && locationRef.current.tabId !== homeId;
    setWorkspace((current) => current.activeId === homeId ? current : { ...current, activeId: homeId });
  }, []);

  const openSettings = useCallback(() => openTab(personalSettings, true), [openTab]);
  const openUsage = useCallback(() => openTab(personalUsage, true), [openTab]);
  const openInstalledProduct = useCallback((id: WorkspaceProduct) => changeProduct(id, true), [changeProduct]);
  const openMarket = useCallback(() => changeProduct("market", true), [changeProduct]);
  const openOps = useCallback(() => changeProduct("ops", true), [changeProduct]);
  const startTrial = useCallback((id: WorkspaceProduct) => {
    if (available.includes(id)) activateTrial(id);
  }, [available, activateTrial]);

  const handleStartImpersonation = useCallback(async (tenantId: string) => {
    if (!canImpersonateTenant(access)) {
      toast.error("当前账号缺少平台治理域权限，无法发起租户代登。");
      return;
    }
    try {
      const result = await mockRequest<{ impersonationId: string; tenantId: string; tenantLabel: string }>("ops/impersonation/start", {
        method: "POST",
        scope: mockScope,
        body: { tenantId },
      });
      const targetTenant = access.tenants.find((item) => item.id === result.tenantId);
      const targetScope: WorkspaceScope = {
        tenantId: result.tenantId,
        workspaceId: targetTenant?.workspaces[0]?.id ?? "",
      };
      const initialProduct: WorkspaceArea = licensed.includes("directory") ? "directory" : "connect";
      const initialPage = initialProduct === "directory" ? directoryMembersPage : connectModelsPage;
      setImpersonation({
        impersonationId: result.impersonationId,
        tenantId: result.tenantId,
        tenantLabel: result.tenantLabel,
        savedWorkspace: workspace,
        savedScope: selectedScope,
      });
      setSelectedScope(targetScope);
      setDiagnostic(null);
      setWorkspace({
        tabs: [{ id: `impersonate:${initialProduct}`, product: initialProduct, page: initialPage, visited: [initialPage] }],
        activeId: `impersonate:${initialProduct}`,
      });
      toast.success(`已进入代登上下文：${result.tenantLabel}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "发起租户代登失败。");
    }
  }, [access, licensed, mockScope, selectedScope, workspace]);

  const handleExitImpersonation = useCallback(async () => {
    if (!impersonation) return;
    const current = impersonation;
    try {
      await mockRequest("ops/impersonation/exit", {
        method: "POST",
        scope: mockScope,
        body: { tenantId: current.tenantId },
      });
    } catch {
      // Even if audit exit call fails in offline demo, always restore platform context.
    }
    queryClient.removeQueries({
      predicate: ({ queryKey }) => queryKey[0] === "mock" && queryKey[3] === current.impersonationId,
    });
    setImpersonation(null);
    setDiagnostic(null);
    setSelectedScope(current.savedScope);
    setWorkspace(current.savedWorkspace);
    toast.success("已退出租户代登，原 Ops 页签已恢复。");
  }, [impersonation, mockScope, queryClient]);

  const productManagement = useMemo(() => <WorkspaceProductManagement
    deployment={deployment}
    enabled={enabled}
    available={available}
    trials={trials}
    onProductOpen={openInstalledProduct}
    onTrialStart={canManagePlatformGovernance && deployment === "saas" ? startTrial : undefined}
  />, [deployment, enabled, available, trials, openInstalledProduct, startTrial, canManagePlatformGovernance]);

  const workspaceHome = useMemo(() => <WorkspaceHome
    enabled={enabled}
    availableCount={available.length}
    showOps={opsEnabled}
    onProductOpen={openInstalledProduct}
    onOpsOpen={opsEnabled ? openOps : undefined}
    onMarketOpen={openMarket}
  />, [enabled, available.length, opsEnabled, openInstalledProduct, openOps, openMarket]);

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
      const currentIndex = current.tabs.findIndex(({ id }) => id === tab.id);
      if (currentIndex === -1) return current;
      const next = {
        ...current,
        tabs: current.tabs.filter(({ id }) => id !== tab.id),
      };
      if (current.activeId !== tab.id) return next;
      const neighbor = current.tabs[currentIndex + 1] ?? current.tabs[currentIndex - 1];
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
      const connectScope = resolveProductScope(effectiveAccess, "connect", selectedScope);
      if ((view.id === connectMcpPage.id || record?.kind === "mcp")
        && hasWorkspacePermission(effectiveAccess, "connect", connectScope, "manage_mcp")) {
        const reloadScope = { ...mockScope, ...connectScope, impersonationId: impersonation?.impersonationId, ...scenarios[tab.id] };
        const id = record?.kind === "mcp" ? record.target.id : undefined;
        void import("../connect/use-mcp-resource")
          .then(({ refreshMcpTab }) => refreshMcpTab(queryClient, reloadScope, id))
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
    const tab: StandaloneTab = { id: `eval-session:${session.id}`, product: "eval", label: session.traceName ?? session.id, icon: "chat", session, source: locationRef.current, originScope: scope };
    focusAfterChange.current = true;
    setWorkspace((current) => openResourceTab(current, tab));
  }, [canOpenEval, scope]);

  const openRecord = useCallback<OpenWorkspaceRecord>((record, target = "new-tab") => {
    const { product: owner, page, icon } = recordRoutes[record.kind];
    const skillScope = record.kind === "works-skill" ? record.scope : undefined;
    const pageScope = skillScope ?? resolveProductScope(effectiveAccess, owner, selectedScope);
    if (!canOpenPage(page, owner, pageScope)) return;
    if (skillScope && !matchesScope(owner, skillScope, selectedScope)) handleScopeChange(skillScope);
    let originScope = pageScope;
    if (record.kind === "agent" && pageScope) {
      const agentScope = { tenantId: pageScope.tenantId, workspaceId: record.value.workspaceId };
      if (hasWorkspacePermission(effectiveAccess, "works", agentScope, "read")) {
        originScope = agentScope;
        if (agentScope.workspaceId !== pageScope.workspaceId) handleScopeChange(agentScope);
      } else if (canManageTenantAgents(effectiveAccess, pageScope.tenantId)) {
        originScope = { tenantId: pageScope.tenantId, workspaceId: "" };
      }
    }
    const recordId = record.kind === "mcp" ? record.target.id : record.value.id;
    const label = record.kind === "mcp" ? "MCP" : record.kind === "audit" ? record.value.summary : record.value.name;
    setCloseWidth(null);
    if (isCatalogRecord(record) && target === "current-tab") {
      const viewId = `${owner}-${record.kind}:${recordId}`;
      setWorkspace((current) => {
        const active = current.tabs.find((item) => item.id === current.activeId);
        if (active && "record" in active && active.record?.kind === record.kind) {
          return { ...current, tabs: current.tabs.map((item) => item.id === active.id ? {
            ...active, record, label, viewId,
          } : item) };
        }
        const host = active?.product === owner && "page" in active ? active
          : current.tabs.find((item) => item.product === owner && "page" in item && !item.pinned);
        return navigatePage(current, host?.id ?? `product:${owner}`, owner, {
          id: viewId, label: record.kind === "model" ? "模型" : label, icon, record, originScope,
        });
      });
      return;
    }
    const tab: StandaloneTab = {
      id: `${owner}:${record.kind}:${recordId}`,
      label,
      icon,
      product: owner,
      record,
      source: locationRef.current,
      originScope,
    };
    focusAfterChange.current = true;
    setWorkspace((current) => {
      const existing = current.tabs.find((item) => {
        if (!("record" in item) || !item.record || item.record.kind !== record.kind) return false;
        return (item.record.kind === "mcp" ? item.record.target.id : item.record.value.id) === recordId;
      });
      return openResourceTab(current, existing ? { ...tab, id: existing.id } : tab);
    });
  }, [effectiveAccess, canOpenPage, selectedScope, handleScopeChange]);

  const closeRecordDetail = useCallback(() => {
    focusAfterChange.current = true;
    setCloseWidth(null);
    setWorkspace((current) => {
      const active = current.tabs.find((tab) => tab.id === current.activeId);
      const view = active && ("page" in active ? active.page : active);
      if (!view || !("record" in view) || !view.record || !isCatalogRecord(view.record)) return current;
      const { product: owner, page } = recordRoutes[view.record.kind];
      if (active && "page" in active) return navigatePage(current, active.id, owner, page);
      const next = { ...current, tabs: current.tabs.filter((tab) => tab.id !== active?.id) };
      const location = active && "source" in active ? active.source : undefined;
      const sourceTab = next.tabs.find((tab) => tab.id === location?.tabId && tab.product === owner);
      const sourceView = location?.page ?? sourceTab;
      const fromProvider = view.record.kind === "model" && sourceView && "record" in sourceView && sourceView.record?.kind === "model-provider";
      if (sourceTab && (fromProvider || view.record.kind === "scheduled-task" || (view.record.kind === "scheduled-task-run"
        && isScheduledTaskSource(location, sourceTab, view.record.value.taskId)))) {
        return location?.page && "page" in sourceTab && !sourceTab.pinned
          ? navigatePage(next, sourceTab.id, owner, location.page)
          : activateTab(next, sourceTab);
      }
      const source = (sourceTab && "page" in sourceTab ? sourceTab : undefined)
        ?? next.tabs.find((tab) => "page" in tab && tab.product === owner);
      return navigatePage(next, source?.id ?? `product:${owner}`, owner, page);
    });
  }, []);

  const openWorksSession = useCallback((session: WorksSessionSummary, originScope = worksScope, firstTurn?: WorksFirstTurn) => {
    if (!enabled.includes("works") || !originScope || !hasWorkspacePermission(effectiveAccess, "works", originScope, "read")) return;
    const id = `works-session:${session.id}`;
    if (locationRef.current.tabId === id) return;
    if (!matchesScope("works", originScope, worksScope)) handleScopeChange(originScope);
    setCloseWidth(null);
    const tab: StandaloneTab = {
      id, product: "works", label: session.title, icon: "chat",
      worksSession: { id: session.id, title: session.title, agentId: session.agentId },
      worksSessionModel: firstTurn?.model,
      source: locationRef.current, originScope,
    };
    if (firstTurn && activeScenario) setScenarios((current) => ({ ...current, [id]: activeScenario }));
    focusAfterChange.current = true;
    setWorkspace((current) => activateTab(current, tab));
  }, [enabled, effectiveAccess, worksScope, handleScopeChange, activeScenario]);

  const sendFirstWorksMessage = useCallback(async (agentId: string, firstTurn: WorksFirstTurn) => {
    if (!worksScope || !canWriteWorks) return false;
    const source = locationRef.current;
    const session = await createWorksSession(agentId, firstTurn);
    if (!session) return false;
    if (source === locationRef.current) openWorksSession(session, worksScope, firstTurn);
    return true;
  }, [worksScope, canWriteWorks, createWorksSession, openWorksSession]);

  const selectWorksChatAgent = useCallback((agentId?: string) => {
    if (worksScope) {
      setWorksChatSelection(agentId ? { scope: worksScope, agentId, impersonationId: impersonation?.impersonationId } : undefined);
    }
  }, [worksScope, impersonation?.impersonationId]);

  const clearWorksChatFiles = useCallback((files: File[]) => {
    setWorksChatSelection((selection) => selection?.files === files ? { ...selection, files: undefined } : selection);
  }, []);

  const openSidebarAgent = useCallback((value: WorksAgentSummary) => openRecord({ kind: "agent", value }), [openRecord]);
  const updateAgentRecord = useCallback((value: WorksAgentSummary) => {
    setWorkspace((current) => ({ ...current, tabs: current.tabs.map((tab) => "record" in tab && tab.record?.kind === "agent" && tab.record.value.id === value.id && tab.label !== value.name
      ? { ...tab, label: value.name, record: { kind: "agent", value: { ...tab.record.value, name: value.name } } } : tab) }));
  }, []);
  const renameWorksSession = useCallback((id: string, title: string) => {
    setWorkspace((current) => ({ ...current, tabs: current.tabs.map((tab) => "worksSession" in tab && tab.worksSession?.id === id
      ? { ...tab, label: title, worksSession: { ...tab.worksSession, title } } : tab) }));
  }, []);
  const deleteWorksSession = useCallback((id: string) => {
    setCloseWidth(null);
    const tabId = `works-session:${id}`;
    setWorkspace((current) => {
      const index = current.tabs.findIndex((tab) => tab.id === tabId);
      if (index < 0) return current;
      const removed = current.tabs[index];
      const next = { ...current, tabs: current.tabs.filter((tab) => tab.id !== tabId) };
      if (current.activeId !== tabId) return next;
      const source = "source" in removed ? removed.source?.tabId : undefined;
      const fallback = next.tabs.find((tab) => tab.id === source) ?? next.tabs[index] ?? next.tabs[index - 1];
      return fallback ? activateTab(next, fallback) : { ...next, activeId: homeId };
    });
  }, []);

  const changeExtension = useCallback((id: ExtensionId, checked: boolean) => {
    setExtension({ id, enabled: checked });
    if (id === "trace" && !checked) {
      traceTrigger.current = null;
      setDiagnostic(null);
    }
  }, [setExtension]);

  const openWorkspacePage = useCallback((page: WorkspacePage, owner: WorkspaceArea, dedicated = false, destination = selectedScope) => {
    if (!canOpenPage(page, owner, resolveProductScope(effectiveAccess, owner, destination))) return;
    setCloseWidth(null);
    setWorkspace((current) => {
      const exactMatch = current.tabs.find((tab) => tab.product === owner && "page" in tab && tab.page.id === page.id);
      if (exactMatch) {
        return navigatePage(current, exactMatch.id, owner, page);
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
  }, [effectiveAccess, canOpenPage, selectedScope]);

  const openWorksAgentChat = useCallback(async (agentId: string, workspaceId = worksScope?.workspaceId, files?: File[]) => {
    if (!worksScope || !workspaceId) {
      if (files?.length) throw new Error("当前工作空间无法新建会话。");
      return;
    }
    const targetScope = { tenantId: worksScope.tenantId, workspaceId };
    if (!canOpenPage(worksConversationPage, "works", targetScope)) {
      if (files?.length) throw new Error("当前工作空间无法新建会话。");
      return;
    }
    if (workspaceId !== worksScope.workspaceId) handleScopeChange(targetScope);
    setWorksChatSelection({ scope: targetScope, agentId, files, impersonationId: impersonation?.impersonationId });
    openWorkspacePage(worksConversationPage, "works", false, targetScope);
  }, [worksScope, canOpenPage, handleScopeChange, impersonation?.impersonationId, openWorkspacePage]);

  const worksSidebarSlot = useCallback<ProductSidebarSlotRenderer>(({ onNavigate }) => (
    <WorksAgentSidebar
      key={`${worksDataScope.tenantId}/${worksDataScope.workspaceId}/${worksDataScope.impersonationId ?? "direct"}`}
      scope={worksDataScope}
      tenantWide={canManageWorksAgents}
      canWrite={canWriteWorks}
      sessions={worksSessions}
      activeAgentId={activeWorksAgentId}
      activeSessionId={activeWorksSession?.id}
      onAgentOpen={openSidebarAgent}
      onSessionOpen={openWorksSession}
      onStartConversation={openWorksAgentChat}
      onSessionRename={renameWorksSession}
      onSessionDelete={deleteWorksSession}
      onNavigate={onNavigate}
    />
  ), [worksDataScope, canManageWorksAgents, canWriteWorks, worksSessions, activeWorksAgentId, activeWorksSession?.id, openSidebarAgent, openWorksSession, openWorksAgentChat, renameWorksSession, deleteWorksSession]);

  const returnToSource = useCallback((source: WorkspaceLocation, tab: WorkspaceTab) => {
    if (source.page && "page" in tab && !tab.pinned && canOpenPage(source.page, tab.product, resolveProductScope(effectiveAccess, tab.product, selectedScope))) {
      focusAfterChange.current = true;
      const page = source.page;
      setWorkspace((current) => navigatePage(current, tab.id, tab.product, page));
      return;
    }
    openTab(tab, true);
  }, [effectiveAccess, canOpenPage, openTab, selectedScope]);

  const openTrace = useCallback((trace: WorkspaceTrace, trigger: HTMLButtonElement) => {
    if (!traceEnabled || !canOpenEval || !trigger.isConnected || trigger.closest("[inert]")) return;
    traceTrigger.current = trigger;
    setDiagnostic({ trace, source: locationRef.current, open: true });
  }, [traceEnabled, canOpenEval]);

  const openTraceDetail = useCallback((trace: WorkspaceTrace, source = locationRef.current) => {
    if (!traceEnabled || !canOpenEval) return;
    setCloseWidth(null);
    const id = `eval-trace:${trace.data.id}`;
    const tab: StandaloneTab = { id, label: `Trace · ${trace.title}`, icon: "trace", product: "eval", trace, source, originScope: scope };
    setWorkspace((current) => openResourceTab(current, tab));
  }, [traceEnabled, canOpenEval, scope]);

  const pageProps = useMemo<FeaturePageProps>(() => ({
    access: effectiveAccess,
    licensed,
    slots,
    impersonatingTenantId: impersonation?.tenantId,
    extensionSettings: canManagePlatformGovernance ? <WorkspaceExtensionSettings products={licensed} overrides={extensionOverrides} onChange={changeExtension} /> : null,
    productManagement,
    onRecordOpen: openRecord,
    onDetailClose: closeRecordDetail,
    onPageOpen: openWorkspacePage,
    onSessionOpen: openSession,
    onWorksAgentChat: openWorksAgentChat,
    onWorksChatAgentSelect: selectWorksChatAgent,
    onWorksChatFilesApplied: clearWorksChatFiles,
    onWorksFirstMessage: sendFirstWorksMessage,
    onWorksAgentUpdated: updateAgentRecord,
    onWorksSessionOpen: openWorksSession,
    onOpenMock: () => setToolbarOpen(true),
    selectedWorksAgentId,
    worksChatAgentId,
    worksChatFiles,
    onTraceOpen: traceEnabled ? openTrace : undefined,
    onTraceDetailOpen: traceEnabled ? openTraceDetail : undefined,
    onImpersonateTenant: handleStartImpersonation,
  }), [effectiveAccess, licensed, slots, impersonation?.tenantId, canManagePlatformGovernance, extensionOverrides, changeExtension, productManagement, openRecord, closeRecordDetail, openWorkspacePage, openSession, openWorksAgentChat, selectWorksChatAgent, clearWorksChatFiles, sendFirstWorksMessage, updateAgentRecord, openWorksSession, selectedWorksAgentId, worksChatAgentId, worksChatFiles, traceEnabled, openTrace, openTraceDetail, handleStartImpersonation]);

  function closeTrace() {
    setDiagnostic((current) => current && { ...current, open: false });
  }

  function openTraceInEval() {
    if (!diagnostic || !traceEnabled || !canOpenEval) return;
    const { trace, source } = diagnostic;
    traceTrigger.current = null;
    closeTrace();
    openTraceDetail(trace, source);
  }

  useLayoutEffect(() => {
    if (activeTab && "trace" in activeTab && activeTab.trace && diagnostic && !diagnostic.open && !traceTrigger.current) {
      traceTrigger.current = getSelectedTrigger();
    }
  }, [activeTab, diagnostic, getSelectedTrigger]);

  async function updateSession(action: "auth/switch" | "auth/logout" | "mock/reset", accountId?: string) {
    if (changingSession.current) return;
    changingSession.current = true;
    setSessionPending(true);
    try {
      abortWorksRuns(queryClient);
      await queryClient.cancelQueries();
      await mockRequest(action, { method: "POST", scope: mockScope, body: accountId ? { accountId } : undefined });
      window.location.replace(mockPagePath(action === "auth/logout" ? "login" : "workspace", deployment));
    } catch (error) {
      changingSession.current = false;
      setSessionPending(false);
      throw error;
    }
  }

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
          <AppShell layout="sidebar" className="h-full min-h-0 overflow-hidden" inert={sessionPending}>
            <ProductNavigation
              account={access.account}
              activeProduct={product}
              products={areas}
              onHomeOpen={() => openHome(true)}
              onProductChange={changeProduct}
              onSettingsOpen={openSettings}
              onUsageOpen={openUsage}
              onSwitchAccount={() => setToolbarOpen(true)}
              onSignOut={() => updateSession("auth/logout")}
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

            <AppShellMain className="flex flex-col overflow-hidden">
              {impersonation && (
                <div
                  role="status"
                  className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-hairline border-border bg-surface-subtle px-4 py-2 text-label"
                >
                  <div className="flex items-center gap-2">
                    <Badge size="sm" status="warning" variant="dot">平台代登中</Badge>
                    <span className="text-fg-default">
                      当前正在以授权代登身份查看 <strong>{impersonation.tenantLabel}</strong>（临时页签与缓存已隔离，退出后自动恢复原 Ops 页签）
                    </span>
                  </div>
                  <Button size="sm" variant="tertiary" onClick={() => void handleExitImpersonation()}>
                    退出代登并返回 Ops
                  </Button>
                </div>
              )}
              <div className="flex min-h-0 flex-1 overflow-hidden">
                <CollapsedSidebarTitleLeading product={product} detail={detail} scopeSwitcher={scopeSwitcher}>
                  <PageLayout className="pt-0">
                    <PageContent className="flex-row">
                      {product && (
                        <ProductFeatureSidebar
                          key={product}
                          access={effectiveAccess}
                          product={product}
                          activePage={activePage}
                          scopeSwitcher={scopeSwitcher}
                          renderSidebarSlot={product === "works" ? worksSidebarSlot : undefined}
                          onPageOpen={(page, owner) => openWorkspacePage(page, owner, false)}
                        />
                      )}
                      <div ref={mockDockBounds} className={cn("relative isolate min-h-0 min-w-0 flex-1", styles.tabContent)} data-content-transition={contentTransition.phase ?? undefined}>
                        <TabPanel value={homeId} keepMounted className={cn("h-full min-h-0 min-w-0 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-focus-ring", styles.tabPanel)}>
                          <WorkspaceActivePanelProvider value={activeId === homeId}>
                            {workspaceHome}
                          </WorkspaceActivePanelProvider>
                        </TabPanel>
                        {tabs.map((tab) => {
                          const source = "source" in tab ? tab.source : undefined;
                          const sourceTab = source && tabs.find((item) => item.id === source.tabId);
                          const tabScope = tab.product ? resolveProductScope(effectiveAccess, tab.product, selectedScope) : selectedScope;
                          const tabMode = productScopeMode(tab.product);
                          const scopeKey = tabMode === "platform" || tabMode === "none"
                            ? "global"
                            : tabMode === "tenant"
                              ? tabScope?.tenantId
                              : `${tabScope?.tenantId}/${tabScope?.workspaceId}`;
                          return (
                            <TabPanel key={tab.id} value={tab.id} keepMounted className={cn("h-full min-h-0 min-w-0 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-focus-ring", styles.tabPanel)}>
                              <WorkspaceActivePanelProvider value={tab.id === activeId}>
                                <WorkspaceTabContents
                                  key={`${impersonation?.impersonationId ?? "direct"}:${scopeKey}:${tab.revision ?? 0}`}
                                  tab={tab}
                                  scope={tabScope}
                                  impersonationId={impersonation?.impersonationId}
                                  scenario={scenarios[tab.id]}
                                  sourceTab={sourceTab}
                                  pageProps={pageProps}
                                  canOpenPage={canOpenPage}
                                  exitingPageId={tab.id === activeId ? contentTransition.exitingPageId : undefined}
                                  onReturn={returnToSource}
                                />
                              </WorkspaceActivePanelProvider>
                            </TabPanel>
                          );
                        })}
                      </div>
                    </PageContent>
                  </PageLayout>
                </CollapsedSidebarTitleLeading>
              </div>
            </AppShellMain>
          </AppShell>
        </SidebarProvider>
        {traceEnabled && canOpenEval && <TraceDrawer
          open={diagnostic?.open ?? false}
          trace={diagnostic?.trace ?? null}
          onClose={closeTrace}
          onOpenInEval={canOpenEval ? openTraceInEval : undefined}
          showShieldScore={slots["flow.canvas.action_nodes"].includes("shield-guardrail")}
          triggerRef={traceTrigger}
        />}
        <WorkspaceMockToolbar account={access.account} accounts={accounts} scope={scope ?? selectedScope}
          tenants={tenants.length ? tenants : effectiveAccess.tenants} directory={scopeMode === "tenant"} aboveComposer={Boolean(activeWorksSession)}
          boundsRef={mockDockBounds} viewKey={`${activeId}:${viewId ?? ""}`}
          scenario={activeScenario?.scenario ?? "normal"} open={toolbarOpen} pending={sessionPending} onOpenChange={setToolbarOpen}
          onScopeChange={handleScopeChange} onScenarioChange={(scenario) => {
            const selection = { scenario, scenarioKey: crypto.randomUUID() };
            setScenarios((current) => ({ ...current, [activeId]: selection }));
          }}
          onSwitch={(accountId) => updateSession("auth/switch", accountId)}
          taskControls={toolbarOpen && activeRecord?.kind === "scheduled-task" && worksScope
            ? <WorksScheduledTaskSimulation key={activeRecord.value.id} id={activeRecord.value.id} scope={worksDataScope} /> : undefined}
          onEnableProducts={canManagePlatformGovernance && deployment === "saas" && available.length ? () => available.forEach(startTrial) : undefined}
          onReset={canManagePlatformGovernance ? () => updateSession("mock/reset") : undefined} />
        <div ref={setPortalContainer} />
      </Tabs>
    </PortalContainerProvider>
  );
}
