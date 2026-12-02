import type { AgentMessageTraceSpan } from "@/components/blocks/agent-message-trace-01";
import { traceForReply, type GatewayRequest } from "@/features/eval/workspace-trace-data";
import type { StoredSession } from "@/features/works/use-works-session";
import type { WorksMessage } from "@/lib/api/works";
import { worksAgentModels, type WorksAgentModelId } from "@/lib/api/works-agents";
import { demoWorksAgents, seededWorksAgents } from "./works-agents";

type DemoTool = {
  operation: string;
  name: string;
  durationMs: number;
  input: Record<string, unknown>;
  result: string;
  output?: Record<string, unknown>;
  errorCode?: string;
  skill?: { id: string; name: string };
};

type DemoTurn = {
  at: string;
  prompt: string;
  reply: string;
  model?: WorksAgentModelId;
  tokens: readonly [input: number, output: number];
  durationMs: number;
  tools: readonly DemoTool[];
  stopped?: boolean;
  reportPath?: string;
};

type DemoSession = Pick<StoredSession, "id" | "agentId" | "title" | "description" | "badge" | "badgeStatus"> & {
  ownerId?: string;
  turns: readonly DemoTurn[];
};

const sessions: readonly DemoSession[] = [
  {
    id: "demo-gateway-permissions", agentId: "stellar-knowledge", title: "新版模型网关接入权限",
    description: "平台工程在切换网关前核对测试和生产接入的审批条件。",
    turns: [{
      at: "2026-11-30T02:43:00.000Z", tokens: [2438, 386], durationMs: 2140,
      prompt: "支付小组下周要切到新版模型网关。我们先走测试，转生产时谁审批？麻烦附上手册出处。",
      reply: "测试阶段请用预发工作空间提交接入单，填写调用服务、模型白名单和日调用量。切到生产前，需要**服务负责人和平台值班人**分别确认。\n\n| 阶段 | 提交材料 | 验收证据 |\n| --- | --- | --- |\n| 预发 | 接入单、日调用量、回滚联系人 | 一条成功请求的 Request ID |\n| 生产 | 预发回归结果、限额和回滚计划 | 两位审批人的确认记录 |\n\n来源为飞书《模型网关接入手册》v3.4 的「预发接入」与「生产开通」两节，手册更新于 11 月 27 日。",
      tools: [
        { operation: "feishu-suite.search_docs", name: "搜索网关接入手册", durationMs: 318, input: { query: "模型网关 接入审批" }, result: "找到 3 份资料，其中接入手册 v3.4 最新。", output: { matches: 3, selectedDocument: "KB-AP-130" } },
        { operation: "feishu-suite.get_doc", name: "读取预发和生产开通章节", durationMs: 436, input: { document: "KB-AP-130", version: "3.4" }, result: "已读取预发接入与生产开通两节。", output: { sections: ["预发接入", "生产开通"], productionApprovers: ["服务负责人", "平台值班人"] } },
      ],
    }],
  },
  {
    id: "demo-support-weekly", agentId: "stellar-ticket-digest", title: "客服工单周报 · 11/23—11/29",
    description: "周会前核对三个客服队列的新增、解决和积压，跟进两条 P1 工单。",
    badge: "待确认", badgeStatus: "warning",
    turns: [
      {
        at: "2026-11-30T01:20:18.000Z", tokens: [3754, 524], durationMs: 2620,
        prompt: "按上海时区出上周的工单周报，覆盖交付、接入和账号三个队列。期末 P1 单独列出来，周会上我要逐条确认。",
        reply: "11 月 23—29 日共新增 **42 单**、解决 **37 单**。期初 19 单，期末 24 单，净增加 5 单。\n\n| 队列 | 期初 | 新增 | 解决 | 期末 |\n| --- | ---: | ---: | ---: | ---: |\n| 交付 | 9 | 24 | 19 | 14 |\n| 接入 | 7 | 12 | 12 | 7 |\n| 账号 | 3 | 6 | 6 | 3 |\n\n**未关闭的 P1** 为交付队列的 `SUP-481`（11/19）和 `SUP-511`（11/28）。周会建议先确认这两单的当前负责人和下次更新时间。数据来自服务台导出 `SUP-W48-v2`，统计时段按 Asia/Shanghai 计算。",
        reportPath: "reports/support-2026-w48.md",
        tools: [
          { operation: "service-desk.export_tickets", name: "导出客服队列工单", durationMs: 782, input: { queues: ["交付", "接入", "账号"], from: "2026-11-23", until: "2026-11-30", includeOpeningBacklog: true }, result: "批次 SUP-W48-v2，61 行，已省略客户联系方式。", output: { batch: "SUP-W48-v2", rowCount: 61, timezone: "Asia/Shanghai" } },
          { operation: "skill.ticket-export-check", name: "校验工单导出字段", durationMs: 103, input: { batch: "SUP-W48-v2" }, result: "表头通过，61 个唯一工单，无缺失必填值。", output: { valid: true, duplicateTickets: 0, rows: 61 }, skill: { id: "ticket-export-check", name: "工单导出校验" } },
          { operation: "skill.ticket-weekly-report", name: "计算周度积压", durationMs: 156, input: { batch: "SUP-W48-v2", weekStart: "2026-11-23" }, result: "期初 19 + 新增 42 − 解决 37 = 期末 24，含两条未关闭 P1。", output: { opening_backlog: 19, opened: 42, resolved: 37, closing_backlog: 24, outstanding_p1: ["SUP-481", "SUP-511"] }, skill: { id: "ticket-weekly-report", name: "工单趋势周报" } },
        ],
      },
      {
        at: "2026-11-30T01:24:06.000Z", tokens: [1820, 218], durationMs: 1260,
        prompt: "这两条 P1 查一下现在的分派，我要把待确认项发给值班同事。",
        reply: "- **SUP-481** 已分派给陆遥，最新备注为「等待回归结果」。下次更新时间由值班同事确认。\n- **SUP-511** 仍在本周导出记录中。实时分派查询超时，当前负责人待确认。\n\n这两条可以放进周会待办，`SUP-511` 的负责人先留空。",
        tools: [
          { operation: "service-desk.get_ticket", name: "核对 SUP-481 分派", durationMs: 216, input: { ticketId: "SUP-481" }, result: "已分派给陆遥，等待回归结果。", output: { assignee: "陆遥", state: "pending-regression" } },
          { operation: "service-desk.get_ticket", name: "核对 SUP-511 分派", durationMs: 15_000, input: { ticketId: "SUP-511" }, result: "服务台 15 秒内未返回，保留导出记录并标记分派待确认。", errorCode: "TOOL_TIMEOUT" },
        ],
      },
    ],
  },
  {
    id: "demo-billing-quality", agentId: "stellar-data-quality", title: "日账单分区质量巡检 · 11/29",
    description: "核对日账单入库量，抽样检查账单与明细行的联合主键及币种字段。",
    badge: "有异常", badgeStatus: "warning",
    turns: [{
      at: "2026-11-30T00:36:11.000Z", tokens: [3092, 450], durationMs: 2580,
      prompt: "巡检昨天的 billing.invoice_lines。抽样 1000 行看 invoice_id + line_id 是否唯一，也检查 currency。告诉我是否可以交给对账。",
      reply: "建议**暂缓对账**。11/29 分区在今天 08:06 完成入库，共 18,420 行。固定种子抽取的 1,000 行中发现以下问题。\n\n- 联合主键出现 9 组重复，包含 11 条超出首条的记录。首组在 CSV 第 128、349 行。\n- 27 行缺少 `currency`。规则命中可能重叠，复核时请按行号去重。\n\n请每日入库负责人确认重跑批次 `bill-import-1129-b` 是否重复写入，并补齐币种映射。修正后按同一规则重新抽样，通过后再交付对账。",
      reportPath: "reports/billing/2026-11-29-quality.md",
      tools: [
        { operation: "warehouse-inspector.get_partition_stats", name: "读取账单分区元数据", durationMs: 284, input: { table: "billing.invoice_lines", date: "2026-11-29" }, result: "18,420 行，08:06 完成入库，最新批次 bill-import-1129-b。", output: { rows: 18420, loadedAt: "2026-11-30T00:06:00Z", batch: "bill-import-1129-b" } },
        { operation: "warehouse-inspector.sample_rows", name: "导出 1,000 行脱敏样本", durationMs: 962, input: { table: "billing.invoice_lines", date: "2026-11-29", limit: 1000, seed: 419 }, result: "样本导出完成，包含联合主键和币种字段。", output: { sample: "invoice-lines-1129-419.csv", rows: 1000 } },
        { operation: "skill.table-quality-audit", name: "校验联合主键和币种", durationMs: 335, input: { sample: "invoice-lines-1129-419.csv", primaryKey: ["invoice_id", "line_id"], required: ["currency"] }, result: "检出 9 组重复键、11 条重复记录，27 行币种为空。", output: { duplicateKeyGroups: 9, duplicateRows: 11, missingCurrency: 27, firstDuplicateLines: [128, 349] }, skill: { id: "table-quality-audit", name: "数据质量巡检" } },
      ],
    }],
  },
  {
    id: "demo-billing-cancelled", agentId: "stellar-data-quality", title: "退款分区复查 · 已停止",
    description: "退款批次仍在回灌，操作员在自动生成结论前停止回复。",
    badge: "已停止", badgeStatus: "neutral",
    turns: [{
      at: "2026-11-28T03:54:29.000Z", tokens: [972, 52], durationMs: 860, stopped: true,
      prompt: "抽查今天退款分区能否交给财务汇总。",
      reply: "已读取 `billing.refund_lines` 的分区元数据。目前有 3,182 行，状态为回灌中，暂时无法确认行数是否齐全。",
      tools: [{ operation: "warehouse-inspector.get_partition_stats", name: "读取退款分区元数据", durationMs: 224, input: { table: "billing.refund_lines", date: "2026-11-28" }, result: "回灌中，当前 3,182 行。", output: { state: "backfill", rows: 3182 } }],
    }],
  },
  {
    id: "demo-platform-release-rc2", agentId: "stellar-release", ownerId: "stellar-admin", title: "网关 RC2 发布验收",
    description: "发布前核对预发回归与回滚负责人，保留未核实的合并请求状态。",
    badge: "待补证据", badgeStatus: "warning",
    turns: [{
      at: "2026-11-28T07:12:00.000Z", tokens: [1612, 246], durationMs: 1560,
      prompt: "明天发网关 RC2。对照验收记录查一下预发是否通过、回滚由谁负责，PR 状态能查到的话也一起带上。",
      reply: "飞书验收单 `REL-224` 显示 **14 项预发回归均已通过**。回滚操作人是周睿，复核人为平台当班负责人。\n\nGitHub 的只读凭证尚未配置，无法核实两条合并请求是否已通过最终评审。建议先补上 `GW-612` 和 `GW-615` 的评审记录，再确认发布窗口。",
      tools: [
        { operation: "feishu-suite.get_doc", name: "读取 RC2 验收记录", durationMs: 361, input: { document: "REL-224" }, result: "预发回归 14/14 通过，回滚操作人已确认。", output: { checksPassed: 14, checksTotal: 14, rollbackOwner: "周睿" } },
        { operation: "github.list_pull_requests", name: "核实合并请求评审", durationMs: 141, input: { repository: "stellar/gateway", changes: ["GW-612", "GW-615"] }, result: "当前应用没有配置只读凭证。", errorCode: "CREDENTIALS_MISSING" },
      ],
    }],
  },
  {
    id: "demo-design-filter-review", agentId: "stellar-design-review", title: "筛选抽屉 v2 · 窄屏评审",
    description: "针对设计协作空间的筛选面板整理键盘和窄屏问题。",
    turns: [{
      at: "2026-11-30T03:01:52.000Z", tokens: [2688, 412], durationMs: 2860, model: "opus-5.5",
      prompt: "看一下资源列表的筛选抽屉 v2，重点检查 390 宽度、应用后焦点位置，以及无结果时怎么恢复。",
      reply: "在 Figma `FLT-220` 的 390 px 画板检查了筛选入口、已选条件和无结果页。\n\n1. **阻断项** ｜ 选中长分类后，底部「应用」按钮被标签列表挤出首屏。让列表内部滚动，按钮固定在面板底部。\n2. **键盘操作** ｜ 应用后焦点回到筛选入口，紧接着能 Tab 到筛选结果。\n3. **结果为空** ｜ 保留已选条件，并在结果区提供「清除全部筛选」。\n\n下次评审请附上 390 px 与桌面各一段录屏，确认键盘焦点和清除动作。",
      reportPath: "reviews/FLT-220-390px.md",
      tools: [{ operation: "figma.get_file", name: "读取筛选抽屉 v2 设计稿", durationMs: 682, input: { file: "FLT-220", frames: ["390-filter", "390-applied", "390-empty"] }, result: "读到 3 个目标画板，以及桌面 1440 px 对照稿。", output: { matchedFrames: 3, comparisonWidth: 1440 } }],
    }],
  },
  {
    id: "demo-design-interviews", agentId: "stellar-research", title: "访谈纪要 · 订单筛选",
    description: "从三份匿名访谈中区分已观察到的问题和待验证假设。",
    turns: [{
      at: "2026-11-27T08:25:31.000Z", tokens: [2081, 280], durationMs: 1620, model: "haiku-5.5",
      prompt: "整理昨天的三份订单筛选访谈，区分用户实际遇到的问题和我们还要验证的假设。",
      reply: "**观察** ｜ 3 位受访者中有 2 位在切换门店后仍以为旧筛选条件会保留。1 位在无结果时反复回到门店选择器。\n\n**待验证** ｜ 在标题区显示筛选作用范围，可能减少跨店查询时的误判。请用两个有相同订单状态的门店做任务验证。来源为已匿名的 `UX-204-A` 至 `UX-204-C`。",
      tools: [{ operation: "notion.search_pages", name: "查找订单筛选访谈记录", durationMs: 412, input: { project: "UX-204", redacted: true }, result: "找到 3 份去标识的访谈记录。", output: { records: ["UX-204-A", "UX-204-B", "UX-204-C"] } }],
    }],
  },
  {
    id: "demo-engineering-weekly", agentId: "stellar-weekly", ownerId: "stellar-user", title: "平台研发周报草稿 · 11/27",
    description: "个人周报中的交付进度、风险及下周安排。",
    badge: "待审阅", badgeStatus: "info",
    turns: [{
      at: "2026-11-27T08:05:00.000Z", tokens: [1370, 322], durationMs: 1250, model: "haiku-5.5",
      prompt: "把 Notion 的平台研发工作记录整理成周报。把需要我确认的地方单独列出来。",
      reply: "**本周完成** ｜ 合并网关接入清单，验收 3 个回归场景。\n\n**风险** ｜ 流量限额评审缺少另一位复核人，可能影响 12 月 2 日的联调。\n\n**下周安排** ｜ 周一补限额对照表，周三与支付小组联调。发送前请确认限额复核人和周三联调时段。",
      reportPath: "reports/2026-11-27-weekly-draft.md",
      tools: [{ operation: "notion.get_page", name: "读取平台研发工作记录", durationMs: 385, input: { page: "PLATFORM-W48", range: "2026-11-23/2026-11-27" }, result: "读取 8 条工作记录，另有 1 个评审待确认。", output: { notes: 8, reviewItems: 1 } }],
    }],
  },
  {
    id: "demo-lab-retest-07", agentId: "polaris-lab", title: "离线评测批次 07 · 复测记录",
    description: "北辰研发沙盒核对一次离线评测的批次记录与样本范围。",
    turns: [{
      at: "2026-11-30T02:10:22.000Z", tokens: [1733, 288], durationMs: 1530, model: "haiku-5.5",
      prompt: "读一下 BATCH-07 的两次离线回放。把对照结果和需要补测的条件整理成一页。",
      reply: "批次 `BATCH-07` 使用 60 条合成对话。基线版通过 51 条，候选版通过 54 条，两次回放均使用样本集 v2。\n\n差异集中在长上下文的引用定位。下一轮请补测带附件的 10 条样本，继续固定样本版本和评分规则。来源为实验记录簿 `LAB-07-A`、`LAB-07-B`。",
      reportPath: "notes/BATCH-07-retest.md",
      tools: [
        { operation: "lab-notebook.get_batch", name: "核对批次样本版本", durationMs: 274, input: { batch: "BATCH-07" }, result: "样本集 v2，60 条合成对话。", output: { sampleVersion: "v2", samples: 60 } },
        { operation: "lab-notebook.list_retests", name: "读取两次回放记录", durationMs: 395, input: { batch: "BATCH-07" }, result: "基线通过 51 条，候选通过 54 条，附件场景待补。", output: { runs: ["LAB-07-A", "LAB-07-B"], baselinePassed: 51, candidatePassed: 54 } },
      ],
    }],
  },
];

type SessionTool = StoredSession["tools"][number];
const agents = new Map([...seededWorksAgents, ...demoWorksAgents].map((agent) => [agent.id, agent]));

const knowledgeHistory = [
  ["预发调用限额怎么查", "在 Connect 的模型详情打开调用统计，筛选预发工作空间和当天时间范围。"],
  ["轮值手册在哪里", "在团队知识库打开《平台工程轮值手册》，里面有交接清单和排班入口。"],
  ["模型接入申请需要哪些材料", "登记调用方、使用模型、预计日调用量和回滚联系人，并附一条预发请求记录。"],
  ["补齐发布单的回滚信息", "注明最近一次验证通过的版本、流量切回方式，以及负责执行回滚的值班人。"],
  ["定位服务台积压工单", "筛选状态为待处理的工单，按创建时间升序查看，优先核对超时未分派的记录。"],
  ["对账任务的验收清单", "核对入库分区、账单行数、币种映射和抽样去重结果，记录每一项的验证时间。"],
  ["如何查找请求链路", "在 Eval 的请求列表按 Request ID 查询，打开记录查看路由和模型调用耗时。"],
  ["整理知识库引用格式", "引用里应包含文档标题、章节名和更新时间。引用线上文档时附上对应章节链接。"],
  ["工作空间资源申请流程", "填写用途、维护人和预期结束日期，提交到所属工作空间的资源申请入口。"],
  ["每周服务巡检记录", "记录本周故障、超时率和待复核告警，再把下周要追踪的事项分派给各服务负责人。"],
  ["检查网关模型映射", "在 Connect 查找已启用的模型服务，核对上游模型、工作空间授权和应用引用。"],
  ["发布窗口冲突怎么处理", "先联系两个发布单的负责人确认依赖关系，再在发布日历调整窗口并同步值班同事。"],
  ["如何归档验收截图", "把截图整理到发布单附件，按场景命名，并注明对应的测试版本和时间。"],
  ["排查日报中的缺失字段", "对照导出模板核对列名，按日期抽查原始记录，记录缺失列的数量与影响范围。"],
  ["季度知识库整理建议", "先标记已替换和过期的手册，再请文档维护人复核。保留仍被其他页面引用的资料。"],
  ["新增成员的入职资料", "从团队知识库的入职清单开始，依次确认工作空间加入、基本权限和轮值资料。"],
  ["复核运行报告的时间范围", "报告开头标明时区、起止时间和数据截止点，并让图表与明细使用相同范围。"],
  ["查询评测样本的版本", "打开 Eval 的评测批次，核对样本集版本、执行时间和用于对照的基线版本。"],
  ["检查连接器授权范围", "在 Connect 查看连接器的分发设置，确认目标工作空间和启用状态。"],
  ["会话结果如何存到文件空间", "打开会话产物，选择保存到文件空间，确认目录后再到文件空间查看。"],
  ["整理一份故障复盘提纲", "按影响范围、时间线、原因和修复措施整理，给每个后续行动项明确负责人。"],
] as const;

function offsetTime(at: string, ms: number) {
  return new Date(Date.parse(at) + ms).toISOString();
}

export function worksDemoSessionHistory() {
  const agent = agents.get("stellar-knowledge");
  if (!agent) throw new Error("Mock session history references an unknown agent");
  const records = knowledgeHistory.map(([title, reply], index): StoredSession => {
    const id = `demo-knowledge-history-${index + 1}`;
    const promptId = `${id}-prompt`;
    const updatedAt = offsetTime("2026-08-17T02:00:00.000Z", -index * 86_400_000);
    return {
      id, title, agent: agent.name, agentId: agent.id, agentModelId: agent.modelId, description: "", tools: [], updatedAt,
      messages: [
        { id: promptId, role: "user", text: title, startedAt: updatedAt },
        { id: `${id}-reply`, role: "assistant", parentId: promptId, text: reply, startedAt: updatedAt },
      ],
    };
  });
  return { scope: `${agent.tenantId}/${agent.workspaceId}`, agentId: agent.id, records };
}

function seedTurn(turn: DemoTurn, sessionId: string, workspaceId: string, index: number) {
  const prefix = `${sessionId}-${index + 1}`;
  const user: WorksMessage = { id: `${prefix}-prompt`, role: "user", text: turn.prompt, startedAt: turn.at };
  const modelId = turn.model ?? "sonnet-5.5";
  const model = worksAgentModels[modelId];
  const provider = "Anthropic";
  const [inputTokens, outputTokens] = turn.tokens;
  let offset = 70;
  const tools = turn.tools.map((tool, toolIndex) => {
    const startOffsetMs = offset;
    offset += tool.durationMs + 55;
    const call: SessionTool = {
      id: `${prefix}-tool-${toolIndex + 1}`, kind: "tool", seq: toolIndex + 1, time: Date.parse(turn.at) + startOffsetMs,
      name: tool.operation, argumentsText: JSON.stringify(tool.input), result: tool.result,
      status: tool.errorCode ? "error" : "success", durationMs: tool.durationMs,
    };
    return { tool, call, startOffsetMs };
  });
  const totalMs = offset + turn.durationMs;
  const reply: WorksMessage = {
    id: `${prefix}-reply`, role: "assistant", parentId: user.id, text: turn.reply, startedAt: turn.at,
    model, modelId, provider, stopped: turn.stopped, metrics: { durationMs: totalMs, inputTokens, outputTokens },
  };
  const trace = traceForReply({ ...reply, metrics: { ...reply.metrics, durationMs: turn.durationMs } });
  const [root, ...gatewaySpans] = trace.data.spans;
  const toolSpans = tools.map(({ tool, call, startOffsetMs }): AgentMessageTraceSpan => ({
    id: call.id, parentId: root.id, kind: "tool", name: tool.name, operation: tool.operation,
    startOffsetMs, durationMs: call.durationMs, status: call.status, input: tool.input, output: tool.output,
    error: tool.errorCode ? { code: tool.errorCode, message: tool.result } : undefined,
  }));
  trace.data.spans = [
    { ...root, conversationId: sessionId, durationMs: totalMs, input: { role: "user", content: user.text } },
    ...toolSpans,
    ...gatewaySpans.map((span) => ({ ...span, startOffsetMs: span.startOffsetMs + offset })),
  ];
  const request: GatewayRequest = {
    id: trace.requestId, workspaceId, timestamp: offsetTime(turn.at, offset), method: "POST", path: "/v1/responses",
    model, provider, status: turn.stopped ? 499 : 200, durationMs: turn.durationMs,
  };
  return { user, reply, trace, request, tools, completedAt: offsetTime(turn.at, totalMs) };
}

export function worksDemoSessionRecords() {
  return sessions.map(({ turns, ownerId, ...session }) => {
    const agent = agents.get(session.agentId);
    if (!agent) throw new Error(`Mock session ${session.id} references an unknown agent`);
    const { tenantId, workspaceId } = agent;
    const history = turns.map((turn, index) => seedTurn(turn, session.id, workspaceId, index));
    const traceRecords = history.map(({ trace }, index) => ({
      id: trace.data.id, ...trace, workspaceId, title: turns.length === 1 ? session.title : `${session.title} · 第 ${index + 1} 轮`,
    }));
    const skillUses = new Map(turns.flatMap(({ tools }) => tools.flatMap(({ skill }) => skill ? [[skill.id, skill] as const] : [])));
    const record: StoredSession & { agentSessionOwnerId?: string } = {
      ...session, agent: agent.name, agentModelId: agent.modelId,
      agentSessionOwnerId: ownerId, updatedAt: history.at(-1)?.completedAt,
      messages: history.flatMap(({ user, reply }) => [user, reply]),
      tools: history.flatMap(({ tools }) => tools.map(({ call }) => call)),
      traces: Object.fromEntries(history.map(({ reply }, index) => [reply.id, traceRecords[index]])),
      skillUses: [...skillUses.values()],
      files: turns.flatMap(({ reportPath, reply }) => reportPath ? [{ path: reportPath, content: reply }] : []),
    };
    return { tenantId, workspaceId, record, traces: traceRecords, requests: history.map(({ request }) => request) };
  });
}
