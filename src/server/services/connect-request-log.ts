import type { AgentMessageTraceSpan } from "@/components/blocks/agent-message-trace-01";
import type { WorkspaceTrace } from "@/features/eval/workspace-trace-data";
import type { RequestLogCall, RequestLogStatus } from "@/lib/api/connect-requests";
import { listRecords, type MockRecord } from "../repositories/database";

function number(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function timestamp(value: unknown) {
  if (typeof value !== "string") return;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : undefined;
}

function requestStatus(status: unknown): RequestLogStatus {
  return status === 499 ? "cancelled" : typeof status === "number" && status >= 400 ? "failed" : "success";
}

function callForSpan(request: MockRecord, span: AgentMessageTraceSpan, startedAt: number, apps: ReadonlyMap<string, string>): RequestLogCall[] {
  const isModel = span.kind === "chat";
  const operation = span.operation && span.operation !== "execute_tool" ? span.operation : span.toolName ?? span.name;
  const separator = operation.lastIndexOf(".");
  const app = span.kind === "tool" && separator > 0 ? apps.get(operation.slice(0, separator)) : undefined;
  if (!isModel && !app) return [];

  const gatewayStatus = requestStatus(request.status);
  const status = isModel && gatewayStatus !== "success" ? gatewayStatus
    : span.status === "error" ? "failed" : span.status === "cancelled" ? "cancelled" : "success";
  const target = isModel ? span.model ?? String(request.model ?? "") : `${app} / ${operation.slice(separator + 1)}`;
  const requested = span.attributes?.["gen_ai.request.model"] ?? (target === request.model ? request.requestedModel : undefined);
  const requestedModel = isModel && typeof requested === "string" ? requested : undefined;
  const modelId = span.attributes?.["model.id"] ?? (target === request.model ? request.modelId : undefined);
  const input = number(span.usage?.inputTokens);
  const output = number(span.usage?.outputTokens);
  const durationMs = number(span.durationMs);
  const rawTtft = number(span.attributes?.["gen_ai.response.ttft_ms"]) ?? (isModel ? number(request.ttftMs) : undefined);
  const ttftMs = isModel && status === "success" && rawTtft !== undefined
    ? (durationMs !== undefined ? Math.min(rawTtft, durationMs) : rawTtft)
    : undefined;
  const httpStatus = number(request.status);
  const errorCode = status === "failed" && typeof span.error?.code === "string" ? span.error.code : undefined;
  const errorMessage = status === "failed" && typeof span.error?.message === "string" ? span.error.message : undefined;
  return [{
    id: span.id,
    timestamp: startedAt + (number(span.startOffsetMs) ?? 0),
    kind: isModel ? "model" : "mcp",
    target,
    modelId: isModel && typeof modelId === "string" ? modelId : undefined,
    requestedModel,
    service: isModel ? span.provider ?? String(request.provider ?? "") : app,
    summary: span.name,
    status: status === "success" && requestedModel && requestedModel !== target ? "degraded" : status,
    httpStatus,
    durationMs,
    ttftMs,
    tokens: input === undefined && output === undefined ? undefined : (input ?? 0) + (output ?? 0),
    costUsd: number(span.usage?.costUsd),
    errorCode,
    errorMessage,
  }];
}

export function withConnectRequestCalls(scope: string, requests: readonly MockRecord[]) {
  if (!requests.length) return [];
  const traces = new Map((listRecords(scope, "traces") as (MockRecord & WorkspaceTrace)[]).map((trace) => [trace.id, trace]));
  const apps = new Map(listRecords(scope, "mcp").map(({ id, name }) => [id, typeof name === "string" ? name : id]));
  return requests.map((request) => {
    const storedTrace = traces.get(`tr-${request.id}`);
    const trace = storedTrace?.requestId === request.id && (!storedTrace.workspaceId || storedTrace.workspaceId === request.workspaceId) ? storedTrace : undefined;
    const startedAt = timestamp(trace?.data.startedAt) ?? timestamp(request.timestamp) ?? 0;
    const title = trace?.title || (typeof request.title === "string" ? request.title : `${String(request.method ?? "POST")} ${String(request.path ?? "")}`);
    const calls = (trace?.data.spans ?? []).flatMap((span) => callForSpan(request, span, startedAt, apps));
    const directMcp = request.callKind === "mcp";
    if (directMcp ? calls.length === 0 : !calls.some(({ kind }) => kind === "model")) {
      const status = requestStatus(request.status);
      const target = String(request.target ?? request.model ?? "");
      const requestedModel = !directMcp && typeof request.requestedModel === "string" ? request.requestedModel : undefined;
      calls.push({
        id: request.id, timestamp: startedAt, kind: directMcp ? "mcp" : "model", target, requestedModel,
        modelId: !directMcp && typeof request.modelId === "string" ? request.modelId : undefined,
        service: String(request.provider ?? ""), summary: title,
        status: status === "success" && requestedModel && requestedModel !== target ? "degraded" : status,
        httpStatus: number(request.status),
        durationMs: number(request.durationMs),
        ttftMs: status === "success" ? number(request.ttftMs) : undefined,
        costUsd: number(request.costUsd),
        errorCode: typeof request.errorCode === "string" ? request.errorCode : undefined,
        errorMessage: typeof request.errorMessage === "string" ? request.errorMessage : undefined,
      });
    }
    return { ...request, title, startedAt, calls, traceId: trace?.id };
  });
}
