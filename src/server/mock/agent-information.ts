import type { AgentActivity, AgentResponseStyle, WorksAgentInformation } from "@/lib/api/works-agent-information";

type AgentInformationFixture = Partial<Pick<WorksAgentInformation, "automations" | "files" | "terminal" | "memory" | "usage">> & {
  appIds?: readonly string[];
  events?: readonly Omit<AgentActivity, "agentId">[];
  responseStyle?: AgentResponseStyle;
};

const timezone = "Asia/Shanghai";

export const agentInformationFixtures: Readonly<Record<string, AgentInformationFixture | undefined>> = {
  "stellar-knowledge": {
    appIds: ["feishu-suite", "notion"],
    automations: [
      { id: "knowledge-index-review", name: "检查过期知识条目", enabled: true, schedule: { kind: "cron", expr: "0 9 * * 1", tz: timezone },
        lastRunAt: "2026-11-30T01:00:00Z", nextRunAt: "2026-12-07T01:00:00Z", lastStatus: "success", description: "每周一抽查运行手册和常见问题的最后更新时间。" },
    ],
    files: [
      { path: "README.md", content: "# 知识问答助手\n\n本工作目录用于整理检索记录、参考资料和待核实的问题。引用清单中的来源须能回到原条目。" },
      { path: "knowledge/search-sources.md", content: "# 检索范围\n\n- 平台工程运行手册\n- 接入常见问题\n- 已审核的发布记录\n\n优先使用带负责人和更新时间的条目。" },
      { path: "reports/2026-11-30-index-check.md", content: "# 知识条目巡检\n\n检查了 18 个资料条目，2 个条目需要更新。\n\n- 接入手册缺少新版授权流程。\n- 发布检查说明需要补齐回滚负责人。" },
    ],
    terminal: ["$ pwd", "/workspace", "$ ls", "README.md  knowledge/  reports/", "$ ls reports", "2026-11-30-index-check.md"],
    memory: [
      { id: "knowledge-preferences", path: "MEMORY.md", title: "知识答复偏好", category: "long_term", updatedAt: "2026-11-27T06:20:00Z", excerpt: "结论放在首段。引用列出文档标题、更新时间和对应小节。资料冲突时标注待核实项。" },
      { id: "knowledge-nov30", path: "memory/2026-11-30.md", title: "知识库巡检记录", category: "daily", updatedAt: "2026-11-30T01:04:00Z", excerpt: "完成本周巡检。接入手册和发布检查说明已记录待更新项，待资料负责人确认。" },
    ],
    usage: [
      { id: "knowledge-seed-1", title: "新版接入权限说明", modelName: "Sonnet 5.5", llmCalls: 8, tokenInput: 6581, tokenOutput: 1991, lastMessageAt: "2026-11-30T02:43:00Z" },
      { id: "knowledge-seed-2", title: "平台运行手册索引核对", modelName: "Sonnet 5.5", llmCalls: 6, tokenInput: 4710, tokenOutput: 1219, lastMessageAt: "2026-11-28T04:10:00Z" },
      { id: "knowledge-seed-3", title: "发布交付流程答疑", modelName: "Sonnet 5.5", llmCalls: 5, tokenInput: 3436, tokenOutput: 1104, lastMessageAt: "2026-11-26T08:35:00Z" },
    ],
    events: [
      { id: "knowledge-tool", createdAt: "2026-11-30T02:43:00Z", eventType: "tool_call", message: "检索平台工程资料", details: "通过飞书套件查找相关手册，返回 3 个条目。", severity: "info", source: "mcp" },
      { id: "knowledge-automation", createdAt: "2026-11-30T01:04:00Z", eventType: "automations", message: "已完成过期知识条目检查", details: "检查 18 个资料条目，发现 2 个待更新项，结果已写入 reports。", severity: "info", source: "scheduler" },
      { id: "knowledge-runtime", createdAt: "2026-11-25T03:02:00Z", eventType: "startup", message: "运行实例已就绪", details: "智能体已加载 Persona 规则、模型和能力配置。", severity: "info", source: "waner" },
    ],
  },
  "stellar-weekly": {
    appIds: ["notion"],
    responseStyle: "concise",
    automations: [
      { id: "weekly-draft", name: "生成团队周报草稿", enabled: true, schedule: { kind: "cron", expr: "0 16 * * 5", tz: timezone },
        lastRunAt: "2026-11-27T08:00:00Z", nextRunAt: "2026-12-04T08:00:00Z", lastStatus: "success", description: "每周五汇总工作记录、风险和下周计划。" },
    ],
    files: [{ path: "reports/weekly-draft.md", content: "# 周报草稿\n\n## 已完成\n\n- 合并平台交付清单。\n\n## 风险\n\n- 评审负责人待确认。" }],
    terminal: ["$ pwd", "/workspace", "$ ls reports", "weekly-draft.md"],
    memory: [{ id: "weekly-style", path: "MEMORY.md", title: "周报格式约定", category: "long_term", updatedAt: "2026-11-27T08:05:00Z", excerpt: "先列已完成项，再写风险和影响，最后列下周安排。每个行动项带负责人和截止日期。" }],
    usage: [{ id: "weekly-seed-1", title: "11 月第四周周报草稿", modelName: "Sonnet 5.5", llmCalls: 4, tokenInput: 2321, tokenOutput: 856, lastMessageAt: "2026-11-27T08:05:00Z" }],
    events: [{ id: "weekly-run", createdAt: "2026-11-27T08:05:00Z", eventType: "automations", message: "已生成团队周报草稿", details: "汇总 8 条工作记录，标注 1 项待确认风险。", severity: "info", source: "scheduler" }],
  },
  "stellar-design-review": {
    appIds: ["figma"],
    automations: [{ id: "design-review-reminder", name: "整理设计评审待办", enabled: false, schedule: { kind: "cron", expr: "0 15 * * 4", tz: timezone }, description: "在评审会前复核设计验收清单。" }],
    files: [{ path: "reviews/navigation-checklist.md", content: "# 导航验收\n\n- 核对列表与详情的面包屑高度。\n- 检查切换页签和键盘返回。\n- 在窄屏验证侧栏和标题截断。" }],
    terminal: ["$ pwd", "/workspace", "$ ls reviews", "navigation-checklist.md"],
    memory: [{ id: "design-constraints", path: "MEMORY.md", title: "设计验收重点", category: "long_term", updatedAt: "2026-11-28T07:10:00Z", excerpt: "每条问题包含复现路径、实际表现、验收条件。至少记录一个窄屏和一个宽屏结果。" }],
    usage: [{ id: "design-seed-1", title: "应用与技能页导航评审", modelName: "Sonnet 5.5", llmCalls: 7, tokenInput: 2890, tokenOutput: 1245, lastMessageAt: "2026-11-28T07:10:00Z" }],
    events: [{ id: "design-review-task", createdAt: "2026-11-28T07:10:00Z", eventType: "user_message", message: "整理界面导航评审意见", details: "记录了标题栏高度、窄屏返回路径和键盘顺序。", severity: "info", source: "chat" }],
  },
  "stellar-release": {
    appIds: ["github", "feishu-suite", "wechat-work"],
    events: [{ id: "release-runtime-failure", createdAt: "2026-11-29T02:15:00Z", eventType: "startup", message: "运行实例未通过就绪检查", details: "等待运行环境响应期间超时。可在操作栏重新启动。", severity: "error", source: "waner" }],
  },
  "stellar-ticket-digest": {
    appIds: ["service-desk", "feishu-suite"],
    automations: [{ id: "support-weekly-digest", name: "汇总上周工单与积压", enabled: true, schedule: { kind: "cron", expr: "20 9 * * 1", tz: timezone },
      lastRunAt: "2026-11-30T01:20:00Z", nextRunAt: "2026-12-07T01:20:00Z", lastStatus: "success", description: "周一读取三个客服队列，核对期末积压，生成周报草稿。" }],
    files: [
      { path: "config/support-queues.json", content: '{\n  "timezone": "Asia/Shanghai",\n  "queues": ["交付", "接入", "账号"],\n  "includeOpeningBacklog": true\n}' },
      { path: "reports/support-2026-w48.md", content: "# 客服工单周报 · 2026 W48\n\n批次 SUP-W48-v2。期初 19、新增 42、解决 37、期末 24。\n\n## 待跟进\n\n- SUP-481 · 陆遥 · 等待回归结果。\n- SUP-511 · 查询分派超时，负责人待确认。" },
    ],
    terminal: ["$ ls config reports", "config: support-queues.json", "reports: support-2026-w48.md", "$ python3 scripts/validate_export.py exports/SUP-W48-v2.csv", "Validated 61 tickets"],
    memory: [{ id: "support-weekly-policy", path: "MEMORY.md", title: "客服周报统计口径", category: "long_term", updatedAt: "2026-11-24T08:40:00Z", excerpt: "上海时区按周一零点切分。期初积压必须纳入导出，P1 待办保留编号、当前分派和下次更新时间。" }],
    events: [
      { id: "support-digest-export", createdAt: "2026-11-30T01:20:20Z", eventType: "tool_call", message: "已校验工单批次 SUP-W48-v2", details: "61 个唯一工单。交付队列期末积压 14 单，含 2 条 P1。", severity: "info", source: "mcp" },
      { id: "support-digest-ticket-timeout", createdAt: "2026-11-30T01:24:23Z", eventType: "tool_call", message: "SUP-511 分派查询超时", details: "保留已验证的周度导出，工单实时负责人标记为待确认。", severity: "error", source: "mcp" },
    ],
  },
  "stellar-data-quality": {
    appIds: ["warehouse-inspector"],
    automations: [{ id: "ledger-partition-check", name: "每日账单分区巡检", enabled: true, schedule: { kind: "cron", expr: "36 8 * * *", tz: timezone },
      lastRunAt: "2026-11-30T00:36:00Z", nextRunAt: "2026-12-01T00:36:00Z", lastStatus: "error", description: "固定种子抽查 1,000 行账单，主键重复或币种缺失时标记待复核。" }],
    files: [
      { path: "rules/invoice-lines.json", content: '{\n  "primary_key": ["invoice_id", "line_id"],\n  "columns": [\n    { "name": "invoice_id", "type": "string", "required": true },\n    { "name": "line_id", "type": "string", "required": true },\n    { "name": "currency", "type": "string", "required": true }\n  ]\n}' },
      { path: "reports/billing/2026-11-29-quality.md", content: "# 日账单巡检 · 11/29\n\n抽样 1,000 行。联合主键 9 组重复，27 行缺少币种。建议暂缓对账，复核回灌批次 bill-import-1129-b。" },
    ],
    memory: [{ id: "ledger-recheck-rules", path: "MEMORY.md", title: "账单复核约定", category: "long_term", updatedAt: "2026-11-27T05:20:00Z", excerpt: "用分区日期和固定种子复测。同一行可能命中多条规则，报告需区别问题行与总命中数。" }],
    events: [{ id: "ledger-duplicates", createdAt: "2026-11-30T00:36:16Z", eventType: "automations", message: "日账单分区巡检未通过", details: "检测到 9 组联合主键重复和 27 行币种缺失，需数据平台复核。", severity: "error", source: "scheduler" }],
  },
  "stellar-research": {
    appIds: ["notion"],
    files: [{ path: "research/UX-204-synthesis.md", content: "# 订单筛选访谈纪要\n\n3 位受访者，原始记录已匿名。\n\n- 2 位受访者误判切换门店后的筛选作用范围。\n- 待验证假设：显式展示当前门店和保留条件可减少误判。" }],
    events: [{ id: "interviews-synthesized", createdAt: "2026-11-27T08:25:34Z", eventType: "user_message", message: "已归纳三份订单筛选访谈", details: "记录 2 条观察和 1 项待验证假设，引用匿名编号。", severity: "info", source: "chat" }],
  },
  "polaris-lab": {
    appIds: ["lab-notebook"],
    files: [{ path: "notes/BATCH-07-retest.md", content: "# BATCH-07 离线复测\n\n样本集 v2 共 60 条。基线通过 51 条，候选通过 54 条。\n\n记录编号为 LAB-07-A、LAB-07-B。下轮补测 10 条带附件样本。" }],
    memory: [{ id: "polaris-fixed-sample", path: "MEMORY.md", title: "离线复测对照约定", category: "long_term", updatedAt: "2026-11-25T02:10:00Z", excerpt: "比较两次运行前先核对样本版本和评分规则，报告同时写入通过数和样本总数。" }],
    events: [{ id: "polaris-record-retest", createdAt: "2026-11-30T02:10:25Z", eventType: "tool_call", message: "已比对 BATCH-07 的两次回放", details: "使用同一版 60 条合成对话，附件场景待补测。", severity: "info", source: "mcp" }],
  },
};
