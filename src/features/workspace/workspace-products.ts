import type { WorkspaceIconName } from "./workspace-icons";
import { productScopeMode, resolveScopeGrant, type TenantPlan, type WorkspacePermission, type WorkspaceScope, type WorkspaceScopeMode } from "./workspace-scope";
import type { ZentrixLogoName } from "./zentrix-logo";

export type WorkspacePageConfig = {
  id: string;
  label: string;
  icon: WorkspaceIconName;
  requiredPermission?: WorkspacePermission;
  requiredPlan?: TenantPlan;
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
  showOverviewInNav?: boolean;
  overview: WorkspacePageConfig;
  sections: readonly WorkspaceProductSection[];
};

export const marketProductsPage = { id: "market-products", label: "产品管理", icon: "overview" } as const;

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
        { id: "conversation", label: "新会话", icon: "new-chat" },
        { id: "files", label: "资料", icon: "files" },
        { id: "works-capabilities", label: "AI 能力", icon: "capability" },
        { id: "agent-tasks", label: "定时任务", icon: "tasks", requiredPermission: "write" },
      ] },
    ],
  },
  connect: {
    label: "Zentrix Connect™",
    railLabel: "Connect",
    description: "智能流量网关与 MCP 资产中心",
    logo: "connect",
    scopeMode: "workspace",
    overview: { id: "connect-overview", label: "概览", icon: "overview" },
    sections: [
      { label: "模型", pages: [
        { id: "connect-models", label: "模型", icon: "model" },
        { id: "model-providers", label: "模型供应商", icon: "provider", requiredPermission: "manage_keys" },
        { id: "model-services", label: "模型服务", icon: "service", requiredPermission: "manage_keys" },
        { id: "connect-keys", label: "API 密钥", icon: "key", requiredPermission: "manage_keys" },
      ] },
      { label: "AI 能力", pages: [
        { id: "mcp", label: "MCP", icon: "mcp" },
        { id: "skills", label: "Skill", icon: "element" },
        { id: "a2a", label: "A2A", icon: "element" },
        { id: "prompts", label: "Prompt", icon: "element" },
      ] },
      { label: "路由策略", plugin: true, pages: [
        { id: "routing", label: "配置策略", icon: "model", requiredPermission: "manage_routing" },
        { id: "rule-templates", label: "规则模板", icon: "model", requiredPermission: "manage_routing", requiredPlan: "enterprise" },
      ] },
    ],
  },
  eval: {
    label: "Zentrix Eval™",
    railLabel: "Eval",
    description: "OTLP 可观测与 Agent 质量实验室",
    logo: "eval",
    scopeMode: "workspace",
    overview: { id: "eval-overview", label: "概览", icon: "overview" },
    sections: [
      { label: "AI 能力观测", pages: [
        { id: "eval-models", label: "模型", icon: "model" },
        { id: "agent-trace", label: "Trace", icon: "trace" },
        { id: "sessions", label: "会话观测", icon: "chat" },
        { id: "eval-mcp", label: "MCP", icon: "mcp", requiredPlan: "enterprise" },
        { id: "gateway-requests", label: "日志", icon: "key" },
      ] },
      { label: "采集器配置", pages: [
        { id: "collector", label: "配置", icon: "database", requiredPermission: "manage_collector" },
      ] },
    ],
  },
  shield: {
    label: "Zentrix Shield™",
    railLabel: "Shield",
    description: "AI 安全护栏与三员合规审计中心",
    logo: "shield",
    scopeMode: "workspace",
    overview: { id: "shield-overview", label: "概览", icon: "overview" },
    sections: [
      { label: "护栏与策略", pages: [
        { id: "shield-policies", label: "策略中心", icon: "model", requiredPermission: "manage_policies" },
        { id: "shield-input", label: "输入防护规则", icon: "trace", requiredPermission: "manage_policies" },
        { id: "shield-interaction", label: "交互与行为约束", icon: "chat", requiredPermission: "manage_policies" },
        { id: "shield-output", label: "输出校验与治理", icon: "mcp", requiredPermission: "manage_policies" },
      ] },
      { label: "数据资产与知识库", pages: [
        { id: "shield-keywords", label: "敏感词与特征库", icon: "database" },
        { id: "shield-models", label: "安全小模型管理", icon: "database", requiredPermission: "manage_policies" },
        { id: "shield-samples", label: "误报与样本沉淀", icon: "database" },
      ] },
      { label: "审计、分析与对抗", pages: [
        { id: "shield-audit", label: "全链路日志与审计", icon: "database" },
        { id: "shield-red-blue", label: "AI 红蓝对抗", icon: "database", requiredPermission: "manage_policies", requiredPlan: "enterprise" },
        { id: "shield-risk", label: "风控数据分析", icon: "database" },
      ] },
    ],
  },
  directory: {
    label: "Zentrix Directory™",
    railLabel: "Directory",
    description: "企业多租户、组织与 IAM 协同中枢",
    logo: "directory",
    scopeMode: "none",
    overview: { id: "directory-overview", label: "概览", icon: "overview" },
    sections: [
      { label: "多租户管理", plugin: true, pages: [
        { id: "tenants", label: "租户列表", icon: "model" },
        { id: "tenant-plans", label: "租户配额与套餐", icon: "trace" },
        { id: "tenant-isolation", label: "租户隔离策略", icon: "chat" },
      ] },
      { label: "组织与人员", pages: [
        { id: "organization", label: "组织架构", icon: "database" },
        { id: "members", label: "成员管理", icon: "database" },
        { id: "teams", label: "用户组与团队", icon: "database" },
      ] },
      { label: "身份认证与连接器", pages: [
        { id: "identity-providers", label: "身份提供商", icon: "database" },
        { id: "authentication-policies", label: "认证策略", icon: "database" },
        { id: "application-access", label: "应用接入", icon: "database" },
      ] },
      { label: "访问控制与权限", pages: [
        { id: "roles", label: "角色管理", icon: "database" },
        { id: "data-permissions", label: "数据权限策略", icon: "database" },
      ] },
      { label: "安全、审计与合规", pages: [
        { id: "login-logs", label: "登录日志", icon: "database" },
        { id: "operation-audit", label: "操作审计日志", icon: "database" },
      ] },
    ],
  },
  market: {
    label: "应用中心",
    railLabel: "APP",
    description: "浏览应用、插件、模板和策略。",
    logo: "appstore",
    scopeMode: "none",
    overview: { id: "market-overview", label: "概览", icon: "overview" },
    sections: [
      { label: "", pages: [marketProductsPage] },
      { label: "分类", pages: [
        { id: "market-apps", label: "应用", icon: "model" },
        { id: "market-plugins", label: "插件", icon: "provider" },
        { id: "market-templates", label: "模板", icon: "service" },
        { id: "market-policies", label: "策略", icon: "key" },
      ] },
    ],
  },
} as const satisfies Record<string, WorkspaceProductConfig>;

export type WorkspaceArea = keyof typeof workspaceProducts;
export const connectModelsPage = workspaceProducts.connect.sections[0].pages[0];
export const connectApiKeysPage = workspaceProducts.connect.sections[0].pages[3];
export const connectMcpPage = workspaceProducts.connect.sections[1].pages[0];
export type WorkspaceProduct = Exclude<WorkspaceArea, "market">;
type AreaConfig = (typeof workspaceProducts)[WorkspaceArea];
export type WorkspacePage = AreaConfig["overview"] | AreaConfig["sections"][number]["pages"][number] | typeof connectRequestLog;
export const productIds = ["works", "connect", "eval", "shield", "directory"] as const satisfies readonly WorkspaceProduct[];
export const workspaceAreaIds = [...productIds, "market"] as const;
export const connectRequestLog = { id: "connect-requests", label: "请求日志", icon: "key" } as const;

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

export function canAccessWorkspacePage(product: WorkspaceArea, page: WorkspacePageConfig, scope?: WorkspaceScope): boolean {
  const mode = productScopeMode(product);
  if (mode === "none") return true;
  const grant = resolveScopeGrant(product, scope, mode);
  if (!grant) return true;
  if (page.requiredPlan === "enterprise" && grant.plan !== "enterprise") return false;
  if (mode === "workspace" && page.requiredPermission && !grant.permissions.includes(page.requiredPermission)) return false;
  return true;
}

export type AccessibleProductSection = {
  label: string;
  plugin?: boolean;
  pages: readonly WorkspacePage[];
};

export function accessibleProductSections(product: WorkspaceArea, scope?: WorkspaceScope): AccessibleProductSection[] {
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
      pages: section.pages.filter((page) => canAccessWorkspacePage(product, page, scope)),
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

export function accessibleProductPages(product: WorkspaceArea, scope?: WorkspaceScope): WorkspacePage[] {
  return productPages(product).filter((page) => canAccessWorkspacePage(product, page, scope));
}
