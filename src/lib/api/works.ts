import { mockResponse, type MockScope } from "./client";

export const worksSessionsPath = "works/sessions";
export const worksSessionPath = (id: string) => `${worksSessionsPath}/${encodeURIComponent(id)}`;

export type WorksModel = { model?: string; modelId?: string; provider?: string };
type WorksMetrics = { durationMs?: number; inputTokens?: number; outputTokens?: number; ttftMs?: number };

export type WorksMessage = WorksModel & {
  id: string;
  role: "user" | "assistant";
  text: string;
  parentId?: string;
  attemptId?: string;
  startedAt?: string;
  reasoning?: string;
  feedback?: "up" | "down" | null;
  stopped?: boolean;
  metrics?: WorksMetrics;
};

export type WorksRunInput = {
  modelId: string;
  id: string;
  parentId: string;
  prompt: string;
  startedAt: string;
  attemptId?: string;
};

type WorksRunDelta = { type: "delta"; text: string; metrics: WorksMetrics };
type WorksRunEvent = WorksRunDelta | { type: "done"; message: WorksMessage };

export async function streamWorksReply(
  scope: MockScope, sessionId: string, input: WorksRunInput, signal: AbortSignal,
  onDelta: (delta: WorksRunDelta) => void,
  onAccepted: () => void,
): Promise<WorksMessage> {
  const response = await mockResponse(`${worksSessionPath(sessionId)}/runs`, { scope, method: "POST", body: input, signal });
  const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
  if (!reader) throw new Error("回复数据不可用。");
  onAccepted();
  let buffer = "";
  let message: WorksMessage | undefined;
  function consume(line: string) {
    if (!line.trim()) return;
    const event: WorksRunEvent = JSON.parse(line);
    if (event.type === "delta") onDelta(event);
    if (event.type === "done") message = event.message;
  }
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      lines.forEach(consume);
    }
    consume(buffer);
    if (!message) throw new Error("回复中断，请重试。");
    return message;
  } finally {
    reader.releaseLock();
  }
}
