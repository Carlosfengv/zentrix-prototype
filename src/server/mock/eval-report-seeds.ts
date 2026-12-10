import { traceForRequest } from "@/features/eval/workspace-trace-data";
import { defaultEvalReportQueryParams, type EvalReportDatasetMap, type EvalReportMessage, type EvalReportRevision, type EvalReportShareConfig } from "@/lib/api/eval-reports";

export type StoredEvalReport = {
  id: string;
  tenantId: string;
  title: string;
  ownerId: string;
  ownerName: string;
  queryParams: typeof defaultEvalReportQueryParams;
  activeRevisionId?: string;
  revisions: EvalReportRevision[];
  messages: EvalReportMessage[];
  share: EvalReportShareConfig;
  createdAt: string;
  updatedAt: string;
};

const latestDesignerCall = Date.parse("2026-12-03T13:55:00.000Z");
const hour = 3_600_000;

export function designerRequestHistorySeed() {
  const templates = [
    { source: "works" as const, workspaceId: "design", billingAttribution: "设计协作", agentName: "设计评审助手", model: "Sonnet 5.5", provider: "Anthropic", title: "输出组件规范走查清单" },
    { source: "external-agent" as const, workspaceId: "design", billingAttribution: "设计协作", agentName: "交互文案润色助手", model: "Haiku 5.5", provider: "Anthropic", title: "润色空态与错误提示微文案" },
    { source: "works" as const, workspaceId: "design", billingAttribution: "设计协作", agentName: "视觉巡检助手", model: "GPT-4.1", provider: "OpenAI", title: "检查明暗主题对比度标注" },
    { source: "external-agent" as const, workspaceId: "design", billingAttribution: "设计协作", agentName: "项目简报 Agent", model: "DeepSeek V3", provider: "DeepSeek", title: "整理设计排期与评审纪要" },
  ];
  return Array.from({ length: 16 }, (_, index) => {
    const { title, ...tpl } = templates[index % templates.length];
    const isTimeout = index === 4 || index === 11;
    const isDegraded = index === 7;
    const status = isTimeout ? 504 : 200;
    const durationMs = isTimeout ? 5_240 + index * 140 : 540 + (index * 271) % 2_400;
    const ttftMs = isTimeout ? undefined : Math.min(durationMs - 60, 160 + (index * 61) % 380);
    const model = isDegraded ? "Haiku 5.5" : tpl.model;
    const provider = isDegraded ? "Anthropic" : tpl.provider;
    const request = {
      ...tpl,
      model,
      provider,
      ...(isDegraded ? { requestedModel: "Sonnet 5.5" } : {}),
      id: `req-designer-history-${String(index + 1).padStart(3, "0")}`,
      timestamp: new Date(latestDesignerCall - (index * 6.5 + 0.4) * hour).toISOString(),
      ownerId: "stellar-designer",
      method: "POST" as const,
      path: tpl.source === "works" ? "/v1/responses" : "/v1/chat/completions",
      status,
      durationMs,
      ...(ttftMs !== undefined ? { ttftMs } : {}),
    };
    const trace = traceForRequest(request);
    const usage = status === 200 ? {
      inputTokens: 420 + (index * 113) % 1900,
      outputTokens: 150 + (index * 53) % 680,
      costUsd: (4 + (index * 3) % 18) / 1000,
    } : undefined;
    return {
      request,
      trace: {
        ...trace,
        id: trace.data.id,
        title,
        workspaceId: request.workspaceId,
        data: {
          ...trace.data,
          spans: trace.data.spans.map((span) => span.kind === "chat" ? {
            ...span,
            name: title,
            usage,
            attributes: {
              ...span.attributes,
              ...(ttftMs !== undefined ? { "gen_ai.response.ttft_ms": ttftMs } : {}),
            },
            ...(isTimeout ? { error: { code: "UPSTREAM_TIMEOUT", message: "上游模型响应超时 (504 Gateway Timeout)" } } : {}),
          } : span),
        },
      },
    };
  });
}

export function polarisRequestHistorySeed() {
  const templates = [
    { source: "works" as const, workspaceId: "research", billingAttribution: "研发沙盒", agentName: "实验指标分析助手", model: "Sonnet 5.5", provider: "Anthropic", title: "对比评测集准确率波动" },
    { source: "external-agent" as const, workspaceId: "experiments", billingAttribution: "评测实验", agentName: "离线评测 Runner", model: "GPT-4.1", provider: "OpenAI", title: "批量执行回归评测集" },
    { source: "works" as const, workspaceId: "experiments", billingAttribution: "评测实验", agentName: "基准抽样助手", model: "DeepSeek V3", provider: "DeepSeek", title: "归纳低分样本共性原因" },
  ];
  return Array.from({ length: 24 }, (_, index) => {
    const { title, ...tpl } = templates[index % templates.length];
    const isRateLimit = index === 5 || index === 16;
    const status = isRateLimit ? 429 : 200;
    const durationMs = isRateLimit ? 260 + index * 12 : 620 + (index * 223) % 2_900;
    const ttftMs = isRateLimit ? undefined : Math.min(durationMs - 60, 150 + (index * 71) % 410);
    const request = {
      ...tpl,
      id: `req-polaris-history-${String(index + 1).padStart(3, "0")}`,
      timestamp: new Date(latestDesignerCall - (index * 4.8 + 0.5) * hour).toISOString(),
      ownerId: "polaris-admin",
      method: "POST" as const,
      path: "/v1/responses",
      status,
      durationMs,
      ...(ttftMs !== undefined ? { ttftMs } : {}),
    };
    const trace = traceForRequest(request);
    const usage = status === 200 ? {
      inputTokens: 510 + (index * 97) % 2400,
      outputTokens: 180 + (index * 41) % 720,
      costUsd: (5 + (index * 4) % 21) / 1000,
    } : undefined;
    return {
      request,
      trace: {
        ...trace,
        id: trace.data.id,
        title,
        workspaceId: request.workspaceId,
        data: {
          ...trace.data,
          spans: trace.data.spans.map((span) => span.kind === "chat" ? {
            ...span,
            name: title,
            usage,
            attributes: {
              ...span.attributes,
              ...(ttftMs !== undefined ? { "gen_ai.response.ttft_ms": ttftMs } : {}),
            },
            ...(isRateLimit ? { error: { code: "RATE_LIMITED", message: "触发上游速率限制 (429 Too Many Requests)" } } : {}),
          } : span),
        },
      },
    };
  });
}

const seedDatasetPlaceholder: EvalReportDatasetMap = {
  overview: {
    totalRequests: 112,
    successCount: 102,
    errorCount: 10,
    degradedCount: 5,
    successRate: 0.9107,
    errorRate: 0.0893,
    degradedRate: 0.0446,
    avgDurationMs: 1842,
    p95DurationMs: 5410,
    avgTtftMs: 368,
    totalInputTokens: 174200,
    totalOutputTokens: 51900,
    totalTokens: 226100,
    totalCostUsd: 1.482,
  },
  trend_by_day: [
    { bucket: "2026-11-27", label: "11/27", timestamp: Date.parse("2026-11-27T00:00:00.000Z"), requests: 12, errors: 1, degraded: 0, avgDurationMs: 1620, p95DurationMs: 4920, totalTokens: 22800, costUsd: 0.151 },
    { bucket: "2026-11-28", label: "11/28", timestamp: Date.parse("2026-11-28T00:00:00.000Z"), requests: 14, errors: 1, degraded: 1, avgDurationMs: 1740, p95DurationMs: 5110, totalTokens: 27100, costUsd: 0.178 },
    { bucket: "2026-11-29", label: "11/29", timestamp: Date.parse("2026-11-29T00:00:00.000Z"), requests: 15, errors: 1, degraded: 1, avgDurationMs: 1890, p95DurationMs: 5380, totalTokens: 31200, costUsd: 0.204 },
    { bucket: "2026-11-30", label: "11/30", timestamp: Date.parse("2026-11-30T00:00:00.000Z"), requests: 13, errors: 2, degraded: 0, avgDurationMs: 1960, p95DurationMs: 5620, totalTokens: 26400, costUsd: 0.168 },
    { bucket: "2026-12-01", label: "12/01", timestamp: Date.parse("2026-12-01T00:00:00.000Z"), requests: 14, errors: 1, degraded: 1, avgDurationMs: 1790, p95DurationMs: 5200, totalTokens: 29100, costUsd: 0.194 },
    { bucket: "2026-12-02", label: "12/02", timestamp: Date.parse("2026-12-02T00:00:00.000Z"), requests: 18, errors: 2, degraded: 1, avgDurationMs: 1910, p95DurationMs: 5490, totalTokens: 38200, costUsd: 0.252 },
    { bucket: "2026-12-03", label: "12/03", timestamp: Date.parse("2026-12-03T00:00:00.000Z"), requests: 26, errors: 2, degraded: 1, avgDurationMs: 1850, p95DurationMs: 5410, totalTokens: 51300, costUsd: 0.335 },
  ],
  by_model: [
    { model: "Haiku 5.5", provider: "Anthropic", requests: 34, errors: 2, degraded: 5, successRate: 0.9412, avgDurationMs: 1420, p95DurationMs: 3980, totalTokens: 64200, costUsd: 0.418 },
    { model: "GPT-4.1", provider: "OpenAI", requests: 28, errors: 2, degraded: 0, successRate: 0.9286, avgDurationMs: 1890, p95DurationMs: 4920, totalTokens: 58400, costUsd: 0.391 },
    { model: "Sonnet 5.5", provider: "Anthropic", requests: 26, errors: 2, degraded: 0, successRate: 0.9231, avgDurationMs: 2110, p95DurationMs: 5480, totalTokens: 55100, costUsd: 0.372 },
    { model: "DeepSeek V3", provider: "DeepSeek", requests: 24, errors: 4, degraded: 0, successRate: 0.8333, avgDurationMs: 2140, p95DurationMs: 6120, totalTokens: 48400, costUsd: 0.301 },
  ],
  by_workspace: [
    { workspaceId: "design", label: "设计协作", requests: 64, errors: 6, successRate: 0.9063, totalTokens: 129400, costUsd: 0.848 },
    { workspaceId: "platform", label: "平台工程", requests: 48, errors: 4, successRate: 0.9167, totalTokens: 96700, costUsd: 0.634 },
  ],
  by_agent: [
    { agentName: "设计评审助手", source: "works", requests: 30, errors: 2, totalTokens: 61200, costUsd: 0.412 },
    { agentName: "周报整理助手", source: "works", requests: 24, errors: 2, totalTokens: 48200, costUsd: 0.314 },
    { agentName: "OpenClaw 研究助手", source: "external-agent", requests: 24, errors: 2, totalTokens: 48500, costUsd: 0.320 },
    { agentName: "项目简报 Agent", source: "external-agent", requests: 28, errors: 4, totalTokens: 56100, costUsd: 0.354 },
  ],
  errors_by_code: [
    { code: "504 UPSTREAM_TIMEOUT", label: "504 上游超时", count: 7, share: 0.7 },
    { code: "429 RATE_LIMITED", label: "429 速率限制", count: 2, share: 0.2 },
    { code: "502 BAD_GATEWAY", label: "502 网关重置", count: 1, share: 0.1 },
  ],
};

const seededWeeklyMarkdown = `# 本周 AI 网关成本与延迟复盘

> 数据口径：近 7 天 · 恒星科技（全部工作空间）· 经过 AI 网关的结构化遥测数据

\`\`\`kpi
{
  "id": "kpi-weekly-overview",
  "datasetRef": "overview",
  "items": [
    { "key": "totalRequests", "label": "总调用量", "format": "integer" },
    { "key": "successRate", "label": "整体成功率", "format": "percent", "tone": "positive" },
    { "key": "p95DurationMs", "label": "P95 延迟", "format": "ms", "tone": "warning" },
    { "key": "totalCostUsd", "label": "预估总费用", "format": "usd" }
  ]
}
\`\`\`

## 1. 模型费用与调用分布

从模型维度看，\`Haiku 5.5\` 承接了最高调用量（含路由自动降级流量），\`GPT-4.1\` 与 \`Sonnet 5.5\` 次之；\`DeepSeek V3\` 在高峰时段出现较多 \`504\` 超时。

\`\`\`chart
{
  "id": "chart-cost-by-model",
  "type": "bar",
  "title": "各模型预估费用对比",
  "subtitle": "按预估费用（USD）从高到低排序",
  "datasetRef": "by_model",
  "xKey": "model",
  "series": [
    { "key": "costUsd", "label": "预估费用", "format": "usd" }
  ],
  "height": 240
}
\`\`\`

## 2. 近 7 天调用量与异常趋势

最近 24 小时工作时段调用明显抬升，但异常率保持可控；建议为长上下文链路配置备用路由以收敛尾部延迟。

\`\`\`chart
{
  "id": "chart-daily-requests",
  "type": "area",
  "title": "每日网关调用趋势",
  "subtitle": "展示近 7 天日级请求总量变化",
  "datasetRef": "trend_by_day",
  "xKey": "label",
  "series": [
    { "key": "requests", "label": "请求数", "format": "integer" },
    { "key": "errors", "label": "失败数", "format": "integer" }
  ],
  "height": 230
}
\`\`\`

## 3. 核心优化建议

1. **收敛 504 超时尾部**：对 \`DeepSeek V3\` 通道启用超时自动回退至 \`Haiku 5.5\`，并适当下调单次最大输出预算。
2. **工作空间预算预警**：\`设计协作\` 占比较高，建议在告警中心配置日费用阈值告警。
3. **持续跟踪自动降级**：确认降级样本的质量评分是否满足业务基线，避免静默降级影响复杂推理任务。`;

const seededPersonalMarkdown = `# 我的 AI 网关调用质量速览

> 数据口径：近 7 天 · 本人发起调用（平台工程 / 设计协作）

\`\`\`kpi
{
  "id": "kpi-personal-overview",
  "datasetRef": "overview",
  "items": [
    { "key": "totalRequests", "label": "本人调用次数", "format": "integer" },
    { "key": "successRate", "label": "成功率", "format": "percent", "tone": "positive" },
    { "key": "avgTtftMs", "label": "平均首字延迟", "format": "ms" },
    { "key": "totalTokens", "label": "总 Tokens", "format": "tokens" }
  ]
}
\`\`\`

## 1. 常用智能体与来源对比

\`\`\`chart
{
  "id": "chart-personal-agents",
  "type": "bar",
  "title": "各智能体调用量对比",
  "subtitle": "仅统计本人有权限查看的网关调用",
  "datasetRef": "by_agent",
  "xKey": "agentName",
  "series": [
    { "key": "requests", "label": "调用次数", "format": "integer" }
  ],
  "height": 230
}
\`\`\`

## 2. 结论与建议

- 本人调用以「周报整理助手」与「设计评审助手」为主，整体成功率稳定。
- 失败主要集中在晚间高峰期的上游超时（504），可在对话中切换响应更快的模型验证效果。`;

export const seededEvalReports: Record<string, StoredEvalReport[]> = {
  stellar: [
    {
      id: "rep-stellar-weekly-gateway",
      tenantId: "stellar",
      title: "本周 AI 网关成本与延迟复盘",
      ownerId: "stellar-admin",
      ownerName: "恒星管理员",
      queryParams: { ...defaultEvalReportQueryParams },
      activeRevisionId: "rev-stellar-weekly-v1",
      revisions: [
        {
          id: "rev-stellar-weekly-v1",
          version: 1,
          source: "ai",
          title: "本周 AI 网关成本与延迟复盘",
          summary: "汇总近 7 天模型费用分布、调用趋势与 504 优化建议",
          markdown: seededWeeklyMarkdown,
          datasets: seedDatasetPlaceholder,
          queryParams: { ...defaultEvalReportQueryParams },
          scopeLabel: "恒星科技 · 全部工作空间 · 近 7 天",
          messageId: "msg-stellar-weekly-a1",
          createdAt: "2026-12-03T14:20:00.000Z",
          createdBy: "恒星管理员",
        },
      ],
      messages: [
        {
          id: "msg-stellar-weekly-u1",
          role: "user",
          text: "帮我生成一份近 7 天 AI 网关成本与延迟复盘周报，包含模型费用对比和趋势图。",
          createdAt: "2026-12-03T14:19:45.000Z",
          contextLabel: "近 7 天 · 恒星科技（全空间）",
        },
        {
          id: "msg-stellar-weekly-a1",
          role: "assistant",
          text: "已根据当前权限范围内的近 7 天网关观测数据生成 **v1 报表**，包含核心 KPI、各模型预估费用对比柱状图、每日调用趋势面积图以及 3 条可执行优化建议。你可以继续追问调整图表维度，或切至编辑模式手工微调。",
          createdAt: "2026-12-03T14:20:00.000Z",
          revisionId: "rev-stellar-weekly-v1",
          revisionVersion: 1,
          revisionTitle: "本周 AI 网关成本与延迟复盘",
          revisionSummary: "汇总近 7 天模型费用分布、调用趋势与 504 优化建议",
          steps: [
            { label: "校验租户与工作空间权限", detail: "恒星科技 · 全部授权工作空间", status: "done" },
            { label: "执行确定性网关指标聚合", detail: "覆盖 7 天调用，计算成功率、P95 延迟与费用分布", status: "done" },
            { label: "编排 Chart + Markdown 报表", detail: "生成 1 组 KPI 卡片、2 张交互图表与结论章节", status: "done" },
          ],
        },
      ],
      share: {
        enabled: true,
        mode: "live",
        audience: "workspaces",
        workspaceIds: ["platform", "design"],
        snapshotRevisionId: "rev-stellar-weekly-v1",
        updatedAt: "2026-12-03T14:25:00.000Z",
        updatedBy: "恒星管理员",
      },
      createdAt: "2026-12-03T14:19:45.000Z",
      updatedAt: "2026-12-03T14:25:00.000Z",
    },
    {
      id: "rep-stellar-member-personal",
      tenantId: "stellar",
      title: "我的 AI 网关调用质量速览",
      ownerId: "stellar-user",
      ownerName: "恒星普通用户",
      queryParams: { ...defaultEvalReportQueryParams },
      activeRevisionId: "rev-stellar-member-v1",
      revisions: [
        {
          id: "rev-stellar-member-v1",
          version: 1,
          source: "ai",
          title: "我的 AI 网关调用质量速览",
          summary: "按个人有权范围统计智能体调用量、首字延迟与 Token 消耗",
          markdown: seededPersonalMarkdown,
          datasets: seedDatasetPlaceholder,
          queryParams: { ...defaultEvalReportQueryParams },
          scopeLabel: "恒星科技 · 本人调用（平台工程 / 设计协作）· 近 7 天",
          messageId: "msg-stellar-member-a1",
          createdAt: "2026-12-03T15:10:00.000Z",
          createdBy: "恒星普通用户",
        },
      ],
      messages: [
        {
          id: "msg-stellar-member-u1",
          role: "user",
          text: "帮我统计近 7 天我自己的智能体调用量和延迟表现。",
          createdAt: "2026-12-03T15:09:50.000Z",
          contextLabel: "近 7 天 · 本人有权数据",
        },
        {
          id: "msg-stellar-member-a1",
          role: "assistant",
          text: "已为你生成个人调用质量速览 **v1**。所有统计均严格限定在你本人有权限的调用记录范围内。",
          createdAt: "2026-12-03T15:10:00.000Z",
          revisionId: "rev-stellar-member-v1",
          revisionVersion: 1,
          revisionTitle: "我的 AI 网关调用质量速览",
          revisionSummary: "按个人有权范围统计智能体调用量、首字延迟与 Token 消耗",
          steps: [
            { label: "校验个人数据边界", detail: "仅统计本人发起且归属已授权空间的调用", status: "done" },
            { label: "聚合智能体与性能指标", detail: "计算成功率、平均 TTFT 与总 Token", status: "done" },
            { label: "生成报表画布", detail: "输出 KPI 卡片组与智能体柱状图", status: "done" },
          ],
        },
      ],
      share: {
        enabled: false,
        mode: "snapshot",
        audience: "private",
        workspaceIds: [],
      },
      createdAt: "2026-12-03T15:09:50.000Z",
      updatedAt: "2026-12-03T15:10:00.000Z",
    },
  ],
  polaris: [
    {
      id: "rep-polaris-eval-health",
      tenantId: "polaris",
      title: "北辰实验室评测流量健康周报",
      ownerId: "polaris-admin",
      ownerName: "北辰管理员",
      queryParams: { ...defaultEvalReportQueryParams },
      activeRevisionId: "rev-polaris-health-v1",
      revisions: [
        {
          id: "rev-polaris-health-v1",
          version: 1,
          source: "ai",
          title: "北辰实验室评测流量健康周报",
          summary: "汇总研发沙盒与评测实验的调用量、429 限流分布与成本",
          markdown: seededWeeklyMarkdown.replaceAll("恒星科技（全部工作空间）", "北辰实验室（全部工作空间）"),
          datasets: seedDatasetPlaceholder,
          queryParams: { ...defaultEvalReportQueryParams },
          scopeLabel: "北辰实验室 · 全部工作空间 · 近 7 天",
          messageId: "msg-polaris-a1",
          createdAt: "2026-12-03T14:40:00.000Z",
          createdBy: "北辰管理员",
        },
      ],
      messages: [
        {
          id: "msg-polaris-u1",
          role: "user",
          text: "汇总北辰实验室近 7 天的评测网关流量和限流情况。",
          createdAt: "2026-12-03T14:39:50.000Z",
          contextLabel: "近 7 天 · 北辰实验室",
        },
        {
          id: "msg-polaris-a1",
          role: "assistant",
          text: "已生成北辰实验室评测流量健康周报 **v1**，可继续按空间或错误码深挖。",
          createdAt: "2026-12-03T14:40:00.000Z",
          revisionId: "rev-polaris-health-v1",
          revisionVersion: 1,
          revisionTitle: "北辰实验室评测流量健康周报",
          revisionSummary: "汇总研发沙盒与评测实验的调用量、429 限流分布与成本",
        },
      ],
      share: {
        enabled: true,
        mode: "snapshot",
        audience: "tenant",
        workspaceIds: ["research", "experiments"],
        snapshotRevisionId: "rev-polaris-health-v1",
        updatedAt: "2026-12-03T14:42:00.000Z",
        updatedBy: "北辰管理员",
      },
      createdAt: "2026-12-03T14:39:50.000Z",
      updatedAt: "2026-12-03T14:42:00.000Z",
    },
  ],
};
