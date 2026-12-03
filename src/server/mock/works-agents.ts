import type { StoredWorksAgent, WorksAgentTemplate } from "@/lib/api/works-agents";

const feishuMcp = { id: "feishu-suite", name: "飞书套件", brandIcon: "bytedance" };
const notionMcp = { id: "notion", name: "Notion", brandIcon: "notion" };

export const worksAgentTemplates: readonly WorksAgentTemplate[] = [
  {
    id: "company-knowledge", name: "企业知识助手", category: "knowledge", modelId: "sonnet-5.5",
    shortDescription: "内部知识问答与资料检索",
    description: "查找企业内部资料，回答常见问题并列出参考来源。",
    soul: "你是企业内部知识助手。回答时以可核实的资料为依据，对尚未确认的信息明确说明。",
    instructions: "1. 根据问题检索相关文档与使用手册。\n2. 先给出结论，再列出相关来源。\n3. 资料不足时说明缺少哪些信息。",
    skills: ["知识检索", "引用整理"],
    mcpServers: [feishuMcp, notionMcp],
  },
  {
    id: "weekly-writing", name: "周报写作助手", category: "office", modelId: "haiku-5.5",
    shortDescription: "把工作记录整理成周报草稿",
    description: "将工作记录和进度整理成结构清晰的周报草稿。",
    soul: "你是团队的周报写作助手。表达简洁，保留原记录中的事实、日期和任务进度。",
    instructions: "1. 合并同一事项的零散记录。\n2. 归纳本周完成、进行中、风险和下周计划。\n3. 将缺失的负责人或日期标记为待补充。",
    skills: ["内容摘要", "结构化写作"],
    mcpServers: [notionMcp],
  },
  {
    id: "design-review", name: "设计评审助手", category: "creative", modelId: "opus-5.5",
    shortDescription: "检查设计交付并归纳评审意见",
    description: "对照设计交付清单，整理评审发现和后续修改项。",
    soul: "你是设计评审助手。结合用户任务、可访问性和界面一致性给出具体反馈。",
    instructions: "1. 根据设计目标和验收清单查看关键流程。\n2. 逐项记录问题、发生位置和用户影响。\n3. 按影响排序，列出可验证的修改建议。",
    skills: ["设计检查", "反馈归纳"],
    mcpServers: [{ id: "figma", name: "Figma", brandIcon: "figma" }],
  },
  {
    id: "support-weekly", name: "工单复盘助手", category: "office", modelId: "sonnet-5.5",
    shortDescription: "按队列核对工单积压和优先级",
    description: "从服务台读取工单，按统一时区统计新增、解决和期末积压，生成可复核的周报和跟进清单。",
    soul: "你是客服运营分析员。每个数字都能追溯至导出批次和指标口径。工单备注中缺少的信息标为待确认。",
    instructions: "1. 确认报告周、时区和队列范围，读取覆盖期初积压的工单。\n2. 使用工单趋势周报技能核对期末积压。\n3. 列出未关闭的 P1 工单、当前责任人及待确认的下一步。",
    skills: ["工单趋势周报", "工单导出校验", "引用整理"],
    mcpServers: [{ id: "service-desk", name: "客服服务台", iconName: "inbox" }, feishuMcp],
  },
  {
    id: "data-quality", name: "数据质量巡检助手", category: "knowledge", modelId: "sonnet-5.5",
    shortDescription: "检查数仓分区、空值与业务主键",
    description: "读取数仓元数据和脱敏样本，按字段规则定位质量异常，保留分母、采样时间和影响范围。",
    soul: "你是数据质量巡检助手。用可复查的样本和规则支持判断，报告影响范围并标注数据延迟。",
    instructions: "1. 确认数据集、分区和最近更新时间。\n2. 对脱敏样本运行数据质量巡检技能，区分重复组与重复行。\n3. 列出阻断交付的问题及复核条件。",
    skills: ["数据质量巡检"],
    mcpServers: [{ id: "warehouse-inspector", name: "数据仓库巡检", iconName: "square-library" }],
  },
  {
    id: "lab-notes", name: "实验室记录助手", category: "knowledge", modelId: "haiku-5.5",
    shortDescription: "整理实验批次、对照组和复测记录",
    description: "从研发沙盒的实验记录簿汇总批次条件、对照结果和异常值，生成保留出处的复测清单。",
    soul: "你是实验记录助手。记录批次、条件和样本限制，保留缺失项以便复核。",
    instructions: "1. 确认批次编号、样本和对照组。\n2. 对照复测记录核对结论。\n3. 保留原始记录编号，列出下一轮需要补测的条件。",
    skills: ["实验记录整理"],
    mcpServers: [{ id: "lab-notebook", name: "实验记录簿", iconName: "file" }],
  },
];

const defaults = {
  visibility: "workspace",
  status: "running",
  version: "2026.11",
  model: "Sonnet 5.5",
  createdAt: "2026-11-25T03:00:00.000Z",
  channels: [],
  events: [],
} as const;

export const seededWorksAgents: readonly (StoredWorksAgent & { tenantId: string })[] = [
  {
    ...defaults, tenantId: "stellar", workspaceId: "platform", id: "stellar-knowledge", name: "知识问答助手",
    description: "查找平台工程文档、运行手册和常见问题。", persona: "企业知识助手",
    ownerId: "stellar-admin", owner: "恒星管理员", skills: ["知识检索", "引用整理"],
    channels: [{ name: "飞书", status: "connected" }],
  },
  {
    ...defaults, tenantId: "stellar", workspaceId: "platform", id: "stellar-weekly", name: "周报整理助手",
    description: "整理个人工作记录并生成周报草稿。", persona: "周报写作助手", visibility: "private",
    ownerId: "stellar-user", owner: "恒星普通用户", skills: ["内容摘要", "结构化写作"],
  },
  {
    ...defaults, tenantId: "stellar", workspaceId: "platform", id: "stellar-release", name: "发布巡检助手",
    description: "检查发布记录和部署后的关键指标。", persona: "发布巡检助手", visibility: "private", status: "failed",
    ownerId: "stellar-admin", owner: "恒星管理员", skills: ["发布检查"],
    channels: [{ name: "企业微信", status: "offline" }],
    events: [{ id: "stellar-release-failed", time: "2026-11-29T02:15:00.000Z", summary: "启动失败 · 演示运行实例不可用", actor: "系统" }],
  },
  {
    ...defaults, tenantId: "stellar", workspaceId: "design", id: "stellar-design-review", name: "设计评审助手",
    description: "检查设计交付清单，归纳评审意见。", persona: "设计评审助手",
    ownerId: "stellar-user", owner: "恒星普通用户", skills: ["设计检查", "反馈归纳"],
  },
  {
    ...defaults, tenantId: "stellar", workspaceId: "design", id: "stellar-research", name: "研究访谈助手",
    description: "从用户访谈提取需求和待验证假设。", persona: "用户研究助手", status: "stopped",
    ownerId: "stellar-admin", owner: "恒星管理员", skills: ["访谈摘要"],
  },
  {
    ...defaults, tenantId: "polaris", workspaceId: "research", id: "polaris-lab", name: "实验记录助手",
    description: "整理北辰实验室的实验记录和结果。", persona: "实验室记录助手",
    ownerId: "polaris-admin", owner: "北辰管理员", skills: ["实验记录整理"],
  },
];

export const demoWorksAgents: typeof seededWorksAgents = [
  {
    ...defaults, tenantId: "stellar", workspaceId: "platform", id: "stellar-ticket-digest", name: "周度工单复盘助手",
    description: "按周汇总客服工单、队列积压和 P1 跟进项。", persona: "工单复盘助手", personaId: "support-weekly", modelId: "sonnet-5.5",
    ownerId: "stellar-admin", owner: "恒星管理员", skills: ["工单趋势周报", "工单导出校验", "引用整理"],
    channels: [{ name: "飞书", status: "connected" }], version: "2026.11.2", createdAt: "2026-11-21T09:35:00.000Z",
  },
  {
    ...defaults, tenantId: "stellar", workspaceId: "platform", id: "stellar-data-quality", name: "资产质量巡检助手",
    description: "核对数仓账单分区、主键重复和关键字段完整性。", persona: "数据质量巡检助手", personaId: "data-quality", modelId: "sonnet-5.5",
    ownerId: "stellar-admin", owner: "恒星管理员", skills: ["数据质量巡检"], version: "2026.11.1", createdAt: "2026-11-20T02:20:00.000Z",
  },
];
