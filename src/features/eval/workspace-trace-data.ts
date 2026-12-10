import type { AgentMessageTraceData, AgentMessageTraceStatus } from "@/components/blocks/agent-message-trace-01";

export type WorkspaceTrace = {
  title: string;
  requestId: string;
  workspaceId?: string;
  shieldScore?: number;
  data: AgentMessageTraceData;
};

export type GatewayRequest = {
  id: string;
  timestamp: string;
  method: "POST";
  path: string;
  model: string;
  modelId?: string;
  provider: string;
  status: number;
  durationMs: number;
  workspaceId?: string;
  source?: "works" | "external-agent" | "connect";
  agentName?: string;
};

type ReplyTraceInput = {
  id: string;
  attemptId?: string;
  startedAt?: string;
  text: string;
  model?: string;
  modelId?: string;
  provider?: string;
  metrics?: { durationMs?: number; inputTokens?: number; outputTokens?: number };
  stopped?: boolean;
};

const sampleRequest: GatewayRequest = {
  id: "req-works-theme",
  timestamp: "2026-10-20T01:38:00.000Z",
  method: "POST",
  path: "/v1/responses",
  model: "Sonnet 5.5",
  provider: "Anthropic",
  status: 200,
  durationMs: 6_820,
};

export const gatewayRequests: GatewayRequest[] = [
  sampleRequest,
  ...Array.from({ length: 59 }, (_, index): GatewayRequest => ({
    id: `req-gateway-${String(index + 1).padStart(3, "0")}`,
    timestamp: new Date(Date.parse(sampleRequest.timestamp) - (index + 1) * 95_000).toISOString(),
    method: "POST",
    path: index % 2 === 0 ? "/v1/responses" : "/v1/chat/completions",
    model: index % 2 === 0 ? "GPT-4.1" : "DeepSeek V4 Pro",
    provider: index % 2 === 0 ? "OpenAI" : "DeepSeek",
    status: index % 9 === 0 ? 504 : 200,
    durationMs: 380 + (index * 313) % 2_700,
  })),
];

function buildTrace(request: GatewayRequest, reply?: ReplyTraceInput): WorkspaceTrace {
  const id = `tr-${request.id}`;
  const messageId = reply?.id ?? (request.id === sampleRequest.id ? "result" : undefined);
  const status: AgentMessageTraceStatus = reply?.stopped ? "cancelled" : request.status >= 400 ? "error" : "success";
  const agentSpanId = messageId ? `${id}:agent` : null;
  const gatewaySpanId = `${id}:gateway`;
  const durationMs = Math.max(1, request.durationMs);
  const routingMs = Math.min(45, Math.round(durationMs * 0.12));
  const model = reply?.model ?? request.model;
  const modelId = reply?.modelId ?? request.modelId;
  const provider = reply?.provider ?? request.provider;
  return {
    title: request.id === sampleRequest.id ? "设置页主题调整" : reply ? "Works 聊天回复" : `${request.method} ${request.path}`,
    requestId: request.id,
    data: {
      id,
      messageId,
      startedAt: request.timestamp,
      spans: [
        ...(agentSpanId ? [{
          id: agentSpanId,
          parentId: null,
          kind: "agent" as const,
          name: "生成聊天回复",
          operation: "invoke_agent",
          startOffsetMs: 0,
          durationMs,
          status,
          ...(reply ? { output: { role: "assistant", content: reply.text } } : {}),
        }] : []),
        {
          id: gatewaySpanId,
          parentId: agentSpanId,
          kind: "agent",
          name: "网关请求",
          operation: `${request.method} ${request.path}`,
          startOffsetMs: 0,
          durationMs,
          status,
          attributes: { "http.request.method": request.method, "url.path": request.path, "http.response.status_code": request.status, "request.id": request.id },
        },
        {
          id: `${id}:routing`,
          parentId: gatewaySpanId,
          kind: "tool",
          name: "选择上游模型",
          operation: "gateway.route",
          startOffsetMs: 0,
          durationMs: routingMs,
          status: "success",
          output: { model, provider, ...(modelId ? { modelId } : {}) },
        },
        {
          id: `${id}:model`,
          parentId: gatewaySpanId,
          kind: "chat",
          name: "调用上游模型",
          operation: "chat.completion",
          startOffsetMs: routingMs,
          durationMs: durationMs - routingMs,
          status,
          model,
          provider,
          ...(modelId ? { attributes: { "model.id": modelId } } : {}),
          usage: reply?.metrics ? { inputTokens: reply.metrics.inputTokens, outputTokens: reply.metrics.outputTokens } : undefined,
          error: status === "error" ? { code: "UPSTREAM_TIMEOUT", message: "示例请求等待上游模型响应超时。" } : undefined,
        },
      ],
    },
  };
}

// Both products open the same snapshot for the seeded reply/request pair.
const sampleTrace = { ...buildTrace(sampleRequest), shieldScore: 98 };

export function traceForRequest(request: GatewayRequest): WorkspaceTrace {
  return request.id === sampleRequest.id ? sampleTrace : buildTrace(request);
}

export function traceForReply(reply: ReplyTraceInput): WorkspaceTrace {
  if (reply.id === "result" && !reply.attemptId) return sampleTrace;
  return buildTrace({
    ...sampleRequest,
    id: `req-works-${reply.attemptId ?? reply.id}`,
    timestamp: reply.startedAt ?? sampleRequest.timestamp,
    durationMs: Math.round(reply.metrics?.durationMs ?? 0),
    status: reply.stopped ? 499 : 200,
  }, reply);
}
