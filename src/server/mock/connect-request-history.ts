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

const latestCall = Date.parse("2026-12-03T14:12:35.115Z");
const minute = 60_000;
const hour = 60 * minute;

// Deterministic bursty offsets (ms before latestCall) across 7 days:
// dense live-feeling bursts in the last 24h + realistic diurnal waves over days 2-7.
function historyOffsetMs(index: number) {
  const jitterMs = ((index * 397 + 115) % 987);
  if (index < 18) {
    // Last ~40 minutes: tight sub-minute & few-minute bursts with realistic ms cadence.
    const burst = Math.floor(index / 4);
    const inBurst = index % 4;
    return burst * 9 * minute + inBurst * (14_000 + (index * 3_137) % 28_000) + jitterMs;
  }
  if (index < 46) {
    // 1h - 24h ago: clustered work-hour waves.
    const slot = index - 18;
    const wave = Math.floor(slot / 5);
    const inWave = slot % 5;
    return 1.2 * hour + wave * 3.6 * hour + inWave * (4 * minute + (slot * 23_111) % (11 * minute)) + jitterMs;
  }
  // Days 2 - 7 ago: diurnal daytime peaks with sparse overnight traffic.
  const slot = index - 46;
  const dayIndex = Math.floor(slot / 9);
  const inDay = slot % 9;
  const clusterHour = [1.5, 2.2, 5.0, 5.4, 8.8, 9.1, 11.5, 14.2, 17.8][inDay] ?? 6;
  return (dayIndex + 1) * 24 * hour + clusterHour * hour + ((slot * 17) % 43) * minute + jitterMs;
}

const errorIndices = new Map<number, { status: number; code: string; message: string }>([
  [3, { status: 504, code: "UPSTREAM_TIMEOUT", message: "上游模型响应超时 (504 Gateway Timeout)" }],
  [14, { status: 429, code: "RATE_LIMITED", message: "触发上游速率限制，请求被拒绝 (429 Too Many Requests)" }],
  [21, { status: 504, code: "UPSTREAM_TIMEOUT", message: "上游模型响应超时 (504 Gateway Timeout)" }],
  [22, { status: 504, code: "UPSTREAM_TIMEOUT", message: "上游模型响应超时 (504 Gateway Timeout)" }],
  [39, { status: 429, code: "RATE_LIMITED", message: "上游通道并发额度耗尽 (429 Too Many Requests)" }],
  [58, { status: 504, code: "UPSTREAM_TIMEOUT", message: "上游模型响应超时 (504 Gateway Timeout)" }],
  [73, { status: 502, code: "BAD_GATEWAY", message: "上游模型节点连接重置 (502 Bad Gateway)" }],
  [84, { status: 504, code: "UPSTREAM_TIMEOUT", message: "上游模型响应超时 (504 Gateway Timeout)" }],
]);

const degradedIndices = new Set([6, 19, 34, 62]);

export function connectRequestHistorySeed() {
  // The member fixtures already include three model calls and one MCP call.
  return Array.from({ length: 96 }, (_, index) => {
    const { title, ...scenario } = scenarios[index % scenarios.length];
    const failure = errorIndices.get(index);
    const degraded = !failure && degradedIndices.has(index);
    const status = failure?.status ?? 200;
    const durationMs = failure
      ? failure.status === 429 ? 210 + (index * 47) % 180 : 4_850 + (index * 193) % 3_400
      : 480 + (index * 263) % 3_650;
    const ttftMs = failure ? undefined : Math.min(durationMs - 60, 140 + (index * 89) % 520);
    const model = degraded ? "Haiku 5.5" : scenario.model;
    const provider = degraded ? "Anthropic" : scenario.provider;
    const request = {
      ...scenario,
      model,
      provider,
      ...(degraded ? { requestedModel: scenario.model === "Haiku 5.5" ? "Sonnet 5.5" : scenario.model } : {}),
      id: `req-demo-history-${String(index + 1).padStart(3, "0")}`,
      timestamp: new Date(latestCall - historyOffsetMs(index)).toISOString(),
      ownerId: "stellar-user",
      method: "POST" as const,
      path: scenario.source === "works" ? "/v1/responses" : "/v1/chat/completions",
      status,
      durationMs,
      ...(ttftMs !== undefined ? { ttftMs } : {}),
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
          spans: trace.data.spans.map((span) => span.kind === "chat" ? {
            ...span,
            name: title,
            usage,
            attributes: {
              ...span.attributes,
              ...(ttftMs !== undefined ? { "gen_ai.response.ttft_ms": ttftMs } : {}),
            },
            ...(failure ? { error: { code: failure.code, message: failure.message } } : {}),
          } : span),
        },
      },
    };
  });
}
