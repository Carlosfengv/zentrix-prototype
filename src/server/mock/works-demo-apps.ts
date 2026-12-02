import type { McpResource, McpTool } from "@/lib/api/mcp";

const discoveredAt = "2026-11-24T03:20:00.000Z";
const serviceDefaults = {
  type: "mcp",
  status: "enabled",
  published: true,
  visibility: "工作空间",
  source: "external_intake",
  trustTier: "verified",
  endpointDisplay: { policy: "hidden", visible: false },
  protocolFacts: { protocolVersion: "2025-11-25", transport: "streamable_http" },
  authMethod: "oauth",
  credentialsConfigured: true,
  callTimeoutMs: 15_000,
  probeTimeoutMs: 3_000,
};

function tool(toolName: string, description: string, sideEffects: McpTool["sideEffects"] = "read", status: McpTool["status"] = "active"): McpTool {
  return { toolName, description, sideEffects, status, discoveredAt };
}

export const seededWorksDemoApps: readonly (McpResource & { tenantId: string })[] = [
  {
    ...serviceDefaults,
    tenantId: "stellar", id: "service-desk", identity: "stellar.service-desk", name: "客服服务台", providerName: "恒星科技 · 客服运营",
    description: "按队列查询工单、导出脱敏报表，并读取待跟进工单的当前分派。",
    category: "项目管理", categoryId: "project-management", iconName: "inbox",
    capabilityPublication: { version: "v1.8.2" },
    distribution: {
      enabledForDistribution: true, reachesNobody: false,
      targets: [{ targetType: "workspace", targetId: "platform", displayName: "平台工程", status: "effective" }],
    },
    tools: [
      tool("export_tickets", "按队列和报告区间导出脱敏工单，包含期初仍未关闭的记录。"),
      tool("get_ticket", "查询单条工单的优先级、负责队列和当前分派。"),
      tool("add_internal_note", "向工单添加仅运营团队可见的备注。", "write"),
      tool("export_legacy_csv", "旧版导出接口，已被含期初积压的新版接口替代。", "read", "stale"),
    ],
    usage: { callCount: 132, userCount: 9 },
  },
  {
    ...serviceDefaults,
    tenantId: "stellar", id: "warehouse-inspector", identity: "stellar.warehouse-inspector", name: "数据仓库巡检", providerName: "恒星科技 · 数据平台",
    description: "读取数仓分区、行数和脱敏样本，用于质量巡检与复核。",
    category: "数据分析", categoryId: "analytics", iconName: "square-library", authMethod: "bearer",
    enterpriseCapability: { version: "v2.3.1", riskTier: "只读" },
    distribution: {
      enabledForDistribution: true, reachesNobody: false,
      targets: [{ targetType: "workspace", targetId: "platform", displayName: "平台工程", status: "effective" }],
    },
    tools: [
      tool("get_partition_stats", "读取指定分区的行数、入库时间和数据版本。"),
      tool("sample_rows", "按固定种子抽取脱敏记录，供字段完整性和主键检查。"),
      tool("run_unbounded_query", "执行未限定分区的查询，当前发布版本已排除此工具。", "read", "excluded"),
    ],
    usage: { callCount: 86, userCount: 6 },
  },
  {
    ...serviceDefaults,
    tenantId: "polaris", id: "lab-notebook", identity: "polaris.lab-notebook", name: "实验记录簿", providerName: "北辰实验室 · 研发支持",
    description: "查询实验批次、对照结果和复测记录，保留记录版本及样本范围。",
    category: "知识管理", categoryId: "knowledge", iconName: "file", authMethod: "apiKey",
    capabilityPublication: { version: "v0.9.4" },
    distribution: {
      enabledForDistribution: true, reachesNobody: false,
      targets: [{ targetType: "workspace", targetId: "research", displayName: "研发沙盒", status: "effective" }],
    },
    tools: [
      tool("get_batch", "查看实验批次的样本数量、对照配置和记录版本。"),
      tool("list_retests", "返回指定批次的复测记录、覆盖条件和待复核项。"),
    ],
    usage: { callCount: 34, userCount: 4 },
  },
];
