import { z } from "zod";
import { createChatThreadDemoReply } from "@/components/blocks/chat-thread-01/chat-thread-demo-data";
import { traceForReply } from "@/features/eval/workspace-trace-data";
import type { WorksMessage as Message } from "@/lib/api/works";
import { getRecord, saveRecord, type MockRecord } from "../repositories/database";

const inputSchema = z.object({ id: z.string().min(1).max(160), parentId: z.string().min(1).max(160), prompt: z.string().min(1).max(100_000), attemptId: z.string().optional(), startedAt: z.string().optional(), model: z.string().optional(), modelId: z.string().optional(), provider: z.string().optional() });

export function saveMessageTrace(scope: string, message: Message) {
  if (message.role !== "assistant" || (!message.text && !message.stopped)) return;
  const trace = traceForReply(message);
  saveRecord(scope, "traces", { id: trace.data.id, ...trace });
  saveRecord(scope, "requests", { id: trace.requestId, timestamp: message.startedAt ?? new Date().toISOString(), method: "POST", path: "/v1/chat/completions", model: message.model ?? "Auto", provider: message.provider ?? "Zentrix", status: message.stopped ? 499 : 200, durationMs: message.metrics?.durationMs ?? 0 });
}

export async function streamMockRun(request: Request, scope: string, sessionId: string) {
  const input = inputSchema.parse(await request.json());
  const original = getRecord(scope, "sessions", sessionId);
  if (!original) return Response.json({ error: { code: "NOT_FOUND", message: "会话不存在。" } }, { status: 404 });
  const startedAt = input.startedAt ?? new Date().toISOString();
  const started = performance.now();
  let partial = "", cancelled = false, finished = false;
  const assistant: Message = { id: input.id, role: "assistant", parentId: input.parentId, attemptId: input.attemptId, startedAt, text: "", model: input.model, modelId: input.modelId, provider: input.provider, metrics: { inputTokens: Math.ceil(input.prompt.length / 3) } };
  const existing = (original.messages ?? []) as Message[];
  const messages = existing.some(message => message.id === input.parentId) ? [...existing] : [...existing, { id: input.parentId, role: "user" as const, text: input.prompt, startedAt }];
  const append = (record: MockRecord, message: Message) => {
    const current = (record.messages ?? []) as Message[];
    return { ...record, messages: current.some(item => item.id === message.id) ? current.map(item => item.id === message.id ? message : item) : [...current, message] };
  };
  saveRecord(scope, "sessions", append({ ...original, messages }, assistant));
  function finish(stopped: boolean) {
    if (finished) return;
    finished = true;
    const message = { ...assistant, text: partial, stopped, metrics: { ...assistant.metrics, outputTokens: Math.ceil(partial.length / 3), durationMs: performance.now() - started } };
    const latest = getRecord(scope, "sessions", sessionId);
    const latestReply = (latest?.messages as Message[] | undefined)?.find(item => item.id === input.id);
    if (latest && latestReply?.attemptId === input.attemptId && latestReply?.startedAt === startedAt) {
      saveRecord(scope, "sessions", append(latest, message));
    }
    saveMessageTrace(scope, message);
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
        await new Promise(resolve => setTimeout(resolve, 600));
        const text = createChatThreadDemoReply(input.prompt, "zh-CN");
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
