import { traceForRequest } from "@/features/eval/workspace-trace-data";

const scenarios = [
  {
    source: "works", workspaceId: "platform", billingAttribution: "平台工程", agentName: "周报整理助手",
    model: "Haiku 5.5", provider: "Anthropic", title: "汇总平台研发周报",
  },
  {
    source: "external-agent", workspaceId: "platform", billingAttribution: "平台工程", agentName: "OpenClaw 研究助手",
    model: "GPT-4.1", provider: "OpenAI", title: "提炼研发资料要点",
  },
  {
    source: "works", workspaceId: "design", billingAttribution: "设计协作", agentName: "设计评审助手",
    model: "Sonnet 5.5", provider: "Anthropic", title: "梳理设计评审反馈",
  },
  {
    source: "external-agent", workspaceId: "design", billingAttribution: "设计协作", agentName: "项目简报 Agent",
    model: "DeepSeek V3", provider: "DeepSeek", title: "归纳项目进展与待办",
  },
] as const;

const latestCall = Date.parse("2026-12-03T03:45:00.000Z");
const callInterval = 6 * 60 * 60 * 1000;

export function connectRequestHistorySeed() {
  // The member fixtures already include three model calls and one MCP call.
  return Array.from({ length: 96 }, (_, index) => {
    const { title, ...scenario } = scenarios[index % scenarios.length];
    const status = index % 13 === 4 ? 504 : 200;
    const request = {
      ...scenario,
      id: `req-demo-history-${String(index + 1).padStart(3, "0")}`,
      timestamp: new Date(latestCall - index * callInterval).toISOString(),
      ownerId: "stellar-user",
      method: "POST" as const,
      path: scenario.source === "works" ? "/v1/responses" : "/v1/chat/completions",
      status,
      durationMs: 720 + (index * 137) % 4200,
    };
    const trace = traceForRequest(request);
    const usage = status === 200 ? {
      inputTokens: 280 + (index * 73) % 2800,
      outputTokens: 90 + (index * 37) % 840,
      costUsd: (3 + index % 23) / 1000,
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
          spans: trace.data.spans.map((span) => span.kind === "chat" ? { ...span, name: title, usage } : span),
        },
      },
    };
  });
}
