import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createChatThreadDemoReply } from "@/components/blocks/chat-thread-01/chat-thread-demo-data";
import { traceForReply } from "@/features/eval/workspace-trace-data";
import type { WorksMessage as Message, WorksModel } from "@/lib/api/works";
import { getRecord, listRecords, saveRecord, type MockRecord } from "../repositories/database";

const inputSchema = z.object({ id: z.string().min(1).max(160), parentId: z.string().min(1).max(160), prompt: z.string().min(1).max(100_000), attemptId: z.string().optional(), startedAt: z.string().optional(), modelId: z.string().min(1).max(160).optional() });

const sensitivePattern = /(?:1[3-9]\d{9}|sk-[a-zA-Z0-9_-]{8,}|AKIA[0-9A-Z]{8,}|身份证|内部源码|生产密钥)/;

export type MockRunShieldContext = {
  enabled: boolean;
  actor: string;
};

type WorksRequestContext = { workspaceId: string; ownerId: string; agentName?: string };

export function saveMessageTrace(tenantScope: string, message: Message, context: WorksRequestContext, blocked?: { policy: string }) {
  if (message.role !== "assistant" || (!message.text && !message.stopped)) return;
  const trace = traceForReply(message);
  const previous = getRecord(tenantScope, "requests", trace.requestId);
  if (previous && previous.ownerId !== context.ownerId) return;
  saveRecord(tenantScope, "traces", {
    id: trace.data.id,
    ...trace,
    workspaceId: context.workspaceId,
    ...(blocked ? { shieldScore: 18, title: `护栏拦截 · ${blocked.policy}` } : {}),
  });
  saveRecord(tenantScope, "requests", {
    id: trace.requestId,
    timestamp: message.startedAt ?? new Date().toISOString(),
    method: "POST",
    path: "/v1/chat/completions",
    model: message.model ?? "Auto",
    ...(message.modelId ? { modelId: message.modelId } : {}),
    provider: message.provider ?? "Zentrix",
    status: blocked ? 403 : message.stopped ? 499 : 200,
    durationMs: message.metrics?.durationMs ?? 0,
    ...context,
    source: "works",
  });
  return trace.data.id;
}

export function matchShieldInputPolicy(tenantScope: string, prompt: string, shield?: MockRunShieldContext) {
  if (!shield?.enabled || !sensitivePattern.test(prompt)) return undefined;
  const policies = listRecords(tenantScope, "policies");
  const activeInput = policies.find((policy) => policy.phase === "输入" && policy.enabled === true);
  if (!activeInput) return undefined;
  return { name: String(activeInput.name ?? "输入安全护栏"), action: String(activeInput.action ?? "阻断并记录审计") };
}

export async function streamMockRun(
  request: Request,
  workspaceScope: string,
  tenantScope: string,
  context: WorksRequestContext,
  sessionId: string,
  resolveModel: (modelId: string | undefined) => Required<WorksModel>,
  shield?: MockRunShieldContext,
) {
  const input = inputSchema.parse(await request.json());
  const original = getRecord(workspaceScope, "sessions", sessionId);
  if (!original) return Response.json({ error: { code: "NOT_FOUND", message: "会话不存在。" } }, { status: 404 });
  const model = resolveModel(input.modelId);
  const startedAt = input.startedAt ?? new Date().toISOString();
  const started = performance.now();
  let partial = "", cancelled = false, finished = false;
  const blockedPolicy = matchShieldInputPolicy(tenantScope, input.prompt, shield);
  const assistant: Message = { ...model, id: input.id, role: "assistant", parentId: input.parentId, attemptId: input.attemptId, startedAt, text: "", metrics: { inputTokens: Math.ceil(input.prompt.length / 3) } };
  const existing = (original.messages ?? []) as Message[];
  const messages = existing.some(message => message.id === input.parentId) ? [...existing] : [...existing, { id: input.parentId, role: "user" as const, text: input.prompt, startedAt }];
  const append = (record: MockRecord, message: Message) => {
    const current = (record.messages ?? []) as Message[];
    return { ...record, messages: current.some(item => item.id === message.id) ? current.map(item => item.id === message.id ? message : item) : [...current, message] };
  };
  saveRecord(workspaceScope, "sessions", append({ ...original, messages }, assistant));
  function finish(stopped: boolean) {
    if (finished) return;
    finished = true;
    const message = { ...assistant, text: partial, stopped, metrics: { ...assistant.metrics, outputTokens: Math.ceil(partial.length / 3), durationMs: performance.now() - started } };
    const latest = getRecord(workspaceScope, "sessions", sessionId);
    const latestReply = (latest?.messages as Message[] | undefined)?.find(item => item.id === input.id);
    if (latest && latestReply?.attemptId === input.attemptId && latestReply?.startedAt === startedAt) {
      saveRecord(workspaceScope, "sessions", append(latest, message));
      const traceId = saveMessageTrace(tenantScope, message, context, blockedPolicy ? { policy: blockedPolicy.name } : undefined);
      if (blockedPolicy && shield && traceId) {
        const requestId = `req-works-${input.attemptId ?? input.id}`;
        saveRecord(tenantScope, "audits", {
          id: `audit-${randomUUID()}`,
          time: new Date().toISOString(),
          kind: "request",
          summary: `Works 对话命中「${blockedPolicy.name}」并已拦截`,
          policy: blockedPolicy.name,
          actor: shield.actor,
          outcome: "blocked",
          requestId,
        });
      }
    }
    return message;
  }
  let outputController: ReadableStreamDefaultController<Uint8Array> | undefined;
  const onAbort = () => {
    cancelled = true; finish(true);
    try { outputController?.close(); } catch { /* Reader cancellation can close the stream first. */ }
  };
  if (request.signal.aborted) onAbort();
  else request.signal.addEventListener("abort", onAbort, { once: true });
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      outputController = controller;
      if (cancelled) { controller.close(); return; }
      const send = (event: unknown) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      try {
        await new Promise(resolve => setTimeout(resolve, blockedPolicy ? 180 : 600));
        const text = blockedPolicy
          ? `【Zentrix Shield 护栏已拦截】检测到输入包含敏感信息，已触发策略「${blockedPolicy.name}」（动作：${blockedPolicy.action}）。本次拦截事件已写入 Shield 合规审计，请求不会发往上游模型。`
          : createChatThreadDemoReply(input.prompt, "zh-CN");
        for (let offset = 0; offset < text.length && !cancelled; offset += 9) {
          partial = text.slice(0, offset + 9);
          assistant.metrics!.ttftMs ??= performance.now() - started;
          send({ type: "delta", text: partial, metrics: { ...assistant.metrics, outputTokens: Math.ceil(partial.length / 3), durationMs: performance.now() - started } });
          await new Promise(resolve => setTimeout(resolve, 32));
        }
        const message = finish(cancelled);
        if (!cancelled) send({ type: "done", message });
        try { controller.close(); } catch { /* An aborted request has already closed the response. */ }
      } catch (error) {
        finish(true);
        if (!cancelled) controller.error(error);
      } finally { request.signal.removeEventListener("abort", onAbort); }
    },
    cancel() { cancelled = true; finish(true); request.signal.removeEventListener("abort", onAbort); },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
