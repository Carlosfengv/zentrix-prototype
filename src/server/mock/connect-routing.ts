import type { RoutingLimit, RoutingRule } from "@/lib/api/routing/catalog";
import { serializeWorkflow } from "@/lib/api/routing/workflow-model";
import type { RuleWorkflowDraft } from "@/lib/api/routing/rule-config";

const history = [{ at: "2026-09-03T02:00:00Z", actor: "租户管理员", action: "创建" }];

function rule(id: string, priority: number, enabled: boolean, draft: RuleWorkflowDraft): RoutingRule {
  return { ...serializeWorkflow(draft), id, priority, enabled, history };
}

export const seedRoutingRules = [
  rule("routing-prod-model", 10, true, {
    name: "生产模型请求转发",
    logic: "and",
    fallback: "reject",
    conditions: [
      { id: "prod-path", kind: "path", operator: "前缀", primary: "/v1/chat/" },
      { id: "prod-call", kind: "call-type", operator: "等于", primary: "模型调用" },
    ],
    actions: [{ id: "prod-route", type: "转发到", phase: "before", primary: "glm-5.2", secondary: "weightedHash" }],
  }),
  rule("routing-mcp-tools", 20, true, {
    name: "MCP 工具调用保护",
    logic: "and",
    fallback: "reject",
    conditions: [
      { id: "mcp-call", kind: "call-type", operator: "等于", primary: "MCP 调用" },
      { id: "mcp-capability", kind: "capability", operator: "等于", primary: "capability-mcp-search" },
    ],
    actions: [
      { id: "mcp-limit", type: "应用限额", phase: "before", primary: "limit-mcp-tools", secondary: "拒绝（429）" },
    ],
  }),
  rule("routing-a2a-hours", 30, false, {
    name: "A2A 非服务时段拒绝",
    logic: "and",
    fallback: "reject",
    conditions: [
      { id: "a2a-call", kind: "call-type", operator: "等于", primary: "A2A 调用" },
      { id: "a2a-time", kind: "period", operator: "位于", primary: "00:00–08:00", secondary: "Asia/Shanghai" },
    ],
    actions: [{ id: "a2a-deny", type: "拒绝本次调用", phase: "before", primary: "a2a_outside_service_window" }],
  }),
];

const limitDefaults = {
  limitType: "限速（GCRA）",
  conditionLogic: "and",
  action: "reject",
  temporaryEnabled: false,
  temporaryWindows: [],
  temporaryStart: "",
  temporaryEnd: "",
  queueSize: 64,
  queueWaitMs: 3000,
  replyContent: "当前请求量较大，请稍后重试。",
  reasonCode: "TRAFFIC_RATE_LIMITED",
  history,
} as const;

export const seedRoutingLimits: RoutingLimit[] = [
  {
    ...limitDefaults,
    id: "limit-prod-model",
    code: "model-rate",
    name: "生产环境模型调用限速",
    dimension: "网关模型密钥",
    conditions: [{ id: "prod-model", field: "网关模型", operator: "等于", value: "glm-5.2" }],
    windows: [{ id: "prod-second", unit: "秒", count: 20, burst: 30 }],
    temporaryWindows: [{ id: "prod-temp", unit: "秒", count: 30, burst: 40 }],
    enabled: true,
    order: 1000,
  },
  {
    ...limitDefaults,
    id: "limit-mcp-tools",
    code: "mcp-rate",
    name: "MCP 工具调用限速",
    dimension: "MCP 工具",
    conditions: [{ id: "mcp-policy", field: "策略集", operator: "等于", value: "mcp-gateway" }],
    windows: [{ id: "mcp-minute", unit: "分钟", count: 120, burst: 150 }],
    temporaryWindows: [{ id: "mcp-temp", unit: "分钟", count: 180, burst: 200 }],
    enabled: true,
    order: 1010,
  },
];
