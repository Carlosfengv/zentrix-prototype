import type { WorkspaceIconName } from "./workspace-icons";
import {
  hasPlatformDomain,
  hasWorkspacePermission,
  type PlatformDomain,
  type WorkspaceAccess,
  type WorkspacePermission,
  type WorkspaceScope,
  type WorkspaceScopeMode,
} from "./workspace-scope";
import type { ZentrixLogoName } from "./zentrix-logo";

export type WorkspacePageConfig = {
  id: string;
  label: string;
  icon: WorkspaceIconName;
  requiredPermission?: WorkspacePermission | readonly WorkspacePermission[];
  requiredPlatformDomain?: PlatformDomain;
};

export type WorkspaceProductSection = {
  label: string;
  plugin?: boolean;
  pages: readonly WorkspacePageConfig[];
};

type WorkspaceProductConfig = {
  label: string;
  railLabel: string;
  description: string;
  logo: ZentrixLogoName;
  scopeMode: WorkspaceScopeMode;
  system?: boolean;
  showOverviewInNav?: boolean;
  overview: WorkspacePageConfig;
  sections: readonly WorkspaceProductSection[];
};

const imToolsLabel = "IM 工具";

export const marketProductsPage = { id: "market-products", label: "产品与应用管理", icon: "overview" } as const;
export const worksConversationPage = { id: "conversation", label: "新会话", icon: "new-chat", requiredPermission: "write" } as const;
export const worksAgentsPage = { id: "works-agents", label: "智能体", icon: "capability" } as const;
export const worksScheduledTasksPage = { id: "agent-tasks", label: "定时任务", icon: "tasks" } as const;
export const worksCapabilitiesPage = { id: "works-capabilities", label: "应用与技能", icon: "mcp" } as const;
export const worksPersonaTemplatesPage = { id: "works-persona-templates", label: "Persona 模板", icon: "element" } as const;
export const worksImToolsPage = { id: "works-im-tools", label: imToolsLabel, icon: "chat" } as const;
export const connectChannelsPage = { id: "connect-enterprise-channels", label: imToolsLabel, icon: "chat" } as const;
export const connectRequestLog = { id: "connect-requests", label: "请求日志", icon: "trace" } as const;
export const connectModelsPage = { id: "connect-models", label: "模型中心", icon: "model", requiredPermission: ["invoke_models", "manage_models"] } as const;
export const connectModelProvidersPage = { id: "model-providers", label: "模型供应商", icon: "provider", requiredPermission: "manage_keys" } as const;
export const connectApiKeysPage = { id: "connect-keys", label: "密钥与凭据", icon: "key" } as const;
export const connectMcpPage = { id: "mcp", label: "应用连接", icon: "mcp" } as const;

export const workspaceProducts = {
  works: {
    label: "Zentrix Works™",
    railLabel: "Works",
    description: "智能体平台",
    logo: "works",
    scopeMode: "workspace",
    showOverviewInNav: false,
    overview: { id: "works-overview", label: "概览", icon: "overview" },
    sections: [
      { label: "", pages: [
        worksConversationPage,
        worksAgentsPage,
        worksScheduledTasksPage,
        { id: "files", label: "文件空间", icon: "files" },
      ] },
      { label: "装配与任务", pages: [
        worksCapabilitiesPage,
        worksPersonaTemplatesPage,
        worksImToolsPage,
      ] },
    ],
  },
  connect: {
    label: "Zentrix Connect™",
    railLabel: "Connect",
    description: "智能流量网关与 MCP 资产中心",
    logo: "connect",
    scopeMode: "tenant",
    overview: { id: "connect-overview", label: "网关概览", icon: "overview", requiredPermission: "manage_keys" },
    sections: [
      { label: "", pages: [
        connectRequestLog,
      ] },
      { label: "模型与凭据", pages: [
        connectModelsPage,
        connectModelProvidersPage,
        connectApiKeysPage,
      ] },
      { label: "AI 能力与转化", pages: [
        connectMcpPage,
        { id: "connect-assets", label: "技能分发", icon: "element" },
        connectChannelsPage,
      ] },
      { label: "流量编排与 FinOps", plugin: true, pages: [
        { id: "routing", label: "路由策略", icon: "service", requiredPermission: "manage_routing" },
        { id: "traffic-limits", label: "限额、标签与结算", icon: "tasks", requiredPermission: "manage_routing" },
        { id: "gateway-extensions", label: "网关扩展与域名", icon: "capability", requiredPermission: "manage_routing" },
      ] },
    ],
  },
  eval: {
    label: "Zentrix Eval™",
    railLabel: "Eval",
    description: "OTLP 可观测与 Agent 质量实验室",
    logo: "eval",
    scopeMode: "tenant",
    overview: { id: "eval-overview", label: "可观测概览", icon: "overview", requiredPermission: "view_connect_requests" },
    sections: [
      { label: "运行观测", pages: [
        { id: "sessions", label: "会话与工作流", icon: "chat", requiredPermission: "view_connect_requests" },
        { id: "gateway-requests", label: "全链路追踪", icon: "trace", requiredPermission: "view_connect_requests" },
        { id: "eval-clients", label: "客户端遥测", icon: "service", requiredPermission: "view_connect_requests" },
        { id: "eval-reports", label: "分析与报表", icon: "tasks" },
      ] },
      { label: "智能体诊断", plugin: true, pages: [
        { id: "eval-diagnosis", label: "会话诊断", icon: "capability", requiredPermission: "view_connect_requests" },
      ] },
      { label: "质量实验室", plugin: true, pages: [
        { id: "eval-datasets", label: "数据集与实验", icon: "model", requiredPermission: "view_connect_requests" },
        { id: "eval-review", label: "人工评审与评分", icon: "tasks", requiredPermission: "view_connect_requests" },
      ] },
      { label: "告警与数据管线", pages: [
        { id: "eval-alerts", label: "告警中心", icon: "key", requiredPermission: "manage_collector" },
        { id: "collector", label: "采集与导出", icon: "database", requiredPermission: "manage_collector" },
      ] },
    ],
  },
  shield: {
    label: "Zentrix Shield™",
    railLabel: "Shield",
    description: "AI 安全护栏与三员合规审计中心",
    logo: "shield",
    scopeMode: "tenant",
    overview: { id: "shield-overview", label: "安全态势概览", icon: "overview" },
    sections: [
      { label: "护栏与风控", pages: [
        { id: "shield-policies", label: "护栏策略中心", icon: "model", requiredPermission: "manage_policies" },
        { id: "shield-arsenal", label: "护栏弹药库", icon: "database", requiredPermission: "manage_policies" },
        { id: "shield-plugins", label: "第三方风控插件", icon: "capability", requiredPermission: "manage_policies" },
      ] },
      { label: "合规审计与三员", pages: [
        { id: "shield-audit", label: "防篡改操作审计", icon: "trace" },
        { id: "shield-sod", label: "风控拦截与三员内控", icon: "key" },
      ] },
    ],
  },
  directory: {
    label: "Zentrix Directory™",
    railLabel: "Directory",
    description: "企业组织、权限与 IAM 协同中枢",
    logo: "directory",
    scopeMode: "tenant",
    overview: { id: "directory-overview", label: "组织与身份概览", icon: "overview" },
    sections: [
      { label: "组织与空间", pages: [
        { id: "organization", label: "组织与成员", icon: "database" },
        { id: "teams", label: "职能组与工作空间", icon: "capability" },
      ] },
      { label: "身份源与同步", pages: [
        { id: "identity-providers", label: "身份源与目录同步", icon: "provider" },
      ] },
      { label: "权限与治理", pages: [
        { id: "roles", label: "角色与分级委派", icon: "key" },
        { id: "approvals", label: "审批中心", icon: "tasks" },
      ] },
      { label: "安全与租户设置", pages: [
        { id: "tenant-settings", label: "认证与租户设置", icon: "service" },
      ] },
    ],
  },
  ops: {
    label: "Zentrix Ops",
    railLabel: "Ops",
    description: "平台基础设施与多租户运维中心",
    logo: "ops",
    scopeMode: "platform",
    system: true,
    overview: { id: "ops-overview", label: "平台运行总览", icon: "overview", requiredPlatformDomain: "operations" },
    sections: [
      { label: "多租户与运营", pages: [
        { id: "ops-tenants", label: "多租户与公告", icon: "database", requiredPlatformDomain: "governance" },
      ] },
      { label: "基础设施", pages: [
        { id: "ops-gateway", label: "网关集群与节点", icon: "provider", requiredPlatformDomain: "operations" },
        { id: "ops-sandbox", label: "沙箱宿主管理", icon: "service", requiredPlatformDomain: "operations" },
        { id: "ops-runtime", label: "运行监控与诊断", icon: "trace", requiredPlatformDomain: "operations" },
      ] },
      { label: "维护与平台安全", pages: [
        { id: "ops-maintenance", label: "系统维护与升级", icon: "tasks", requiredPlatformDomain: "operations" },
        { id: "ops-security", label: "平台安全与审计", icon: "key", requiredPlatformDomain: "config" },
      ] },
      { label: "平台账号与外发", pages: [
        { id: "ops-accounts", label: "平台账号与外发", icon: "element", requiredPlatformDomain: "governance" },
      ] },
    ],
  },
  market: {
    label: "应用中心",
    railLabel: "APP",
    description: "按需装配套件、扩展插件与行业场景配方。",
    logo: "appstore",
    scopeMode: "none",
    system: true,
    overview: { id: "market-overview", label: "概览", icon: "overview" },
    sections: [
      { label: "套件管理", pages: [marketProductsPage] },
      { label: "生态与配方", pages: [
        { id: "market-plugins", label: "插槽与扩展", icon: "provider" },
        { id: "market-apps", label: "AI 能力精选广场", icon: "model" },
        { id: "market-templates", label: "场景配方与模板", icon: "service" },
      ] },
    ],
  },
} as const satisfies Record<string, WorkspaceProductConfig>;

export type WorkspaceArea = keyof typeof workspaceProducts;
export type WorkspaceProduct = Exclude<WorkspaceArea, "market" | "ops">;
type AreaConfig = (typeof workspaceProducts)[WorkspaceArea];
export type WorkspacePage = AreaConfig["overview"] | AreaConfig["sections"][number]["pages"][number];

export const productIds = ["works", "connect", "eval", "shield", "directory"] as const satisfies readonly WorkspaceProduct[];
export const systemAreaIds = ["market", "ops"] as const satisfies readonly WorkspaceArea[];
export const workspaceAreaIds = [...productIds, ...systemAreaIds] as const;

export const connectAssetsPage = workspaceProducts.connect.sections[2].pages[1];
export const connectRoutingPage = workspaceProducts.connect.sections[3].pages[0];
export const evalSessionsPage = workspaceProducts.eval.sections[0].pages[0];
export const evalTracePage = workspaceProducts.eval.sections[0].pages[1];
export const evalReportsPage = workspaceProducts.eval.sections[0].pages[3];
export const shieldPoliciesPage = workspaceProducts.shield.sections[0].pages[0];
export const shieldAuditPage = workspaceProducts.shield.sections[1].pages[0];
export const directoryMembersPage = workspaceProducts.directory.sections[0].pages[0];
export const opsTenantsPage = workspaceProducts.ops.sections[0].pages[0];

export type WorkspaceDeployment = "saas" | "private";

const demoLicenses: Record<WorkspaceDeployment, readonly WorkspaceProduct[]> = {
  saas: ["works", "connect", "eval"],
  private: ["works", "connect", "shield", "directory"],
};

export function productAccess(deployment: WorkspaceDeployment, trials: readonly WorkspaceProduct[]) {
  const licensed = demoLicenses[deployment];
  const enabled = productIds.filter((product) => licensed.includes(product) || (deployment === "saas" && trials.includes(product)));
  return {
    enabled,
    available: deployment === "saas" ? productIds.filter((product) => !enabled.includes(product)) : [],
  };
}

export function canAccessWorkspacePage(access: WorkspaceAccess, product: WorkspaceArea, page: WorkspacePageConfig, scope?: WorkspaceScope): boolean {
  if (product === "market") return true;
  if (product === "ops") {
    return hasPlatformDomain(access.account, page.requiredPlatformDomain);
  }
  const permission = page.requiredPermission;
  return permission && typeof permission !== "string"
    ? permission.some((value) => hasWorkspacePermission(access, product, scope, value))
    : hasWorkspacePermission(access, product, scope, permission);
}

export type AccessibleProductSection = {
  label: string;
  plugin?: boolean;
  pages: readonly WorkspacePage[];
};

export function accessibleProductSections(access: WorkspaceAccess, product: WorkspaceArea, scope?: WorkspaceScope): AccessibleProductSection[] {
  const config: WorkspaceProductConfig = workspaceProducts[product];
  const { overview } = workspaceProducts[product];
  const sections: readonly AccessibleProductSection[] = workspaceProducts[product].sections;
  const includeOverview = config.showOverviewInNav !== false;
  const firstSection = sections[0];
  const rawGroups: readonly AccessibleProductSection[] = !includeOverview
    ? sections
    : firstSection && firstSection.label === ""
      ? [{ ...firstSection, pages: [overview, ...firstSection.pages] }, ...sections.slice(1)]
      : [{ label: "", pages: [overview] }, ...sections];

  return rawGroups
    .map((section) => ({
      ...section,
      pages: section.pages.filter((page) => canAccessWorkspacePage(access, product, page, scope)),
    }))
    .filter((section) => section.pages.length > 0);
}

export function productPages(product: WorkspaceArea): WorkspacePage[] {
  const config: WorkspaceProductConfig = workspaceProducts[product];
  const { overview, sections } = workspaceProducts[product];
  return [
    ...(config.showOverviewInNav === false ? [] : [overview]),
    ...sections.flatMap<WorkspacePage>((section) => section.pages),
  ];
}

export function accessibleProductPages(access: WorkspaceAccess, product: WorkspaceArea, scope?: WorkspaceScope): WorkspacePage[] {
  return productPages(product).filter((page) => canAccessWorkspacePage(access, product, page, scope));
}
