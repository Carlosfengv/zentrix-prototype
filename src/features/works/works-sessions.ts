import { defaultAgentSessions, type AgentSession } from "@/components/blocks/agent-session-detail-01";
import { projectAgentTranscript, type AgentTranscriptItem } from "@/components/blocks/agent-trace-01";
import type { AgentMessageTraceSpan } from "@/components/blocks/agent-message-trace-01";
import type { WorkspaceMessage } from "@/features/works/components/conversation";
import type { WorkspaceTrace } from "../eval/workspace-trace-data";

type ToolCall = Extract<AgentTranscriptItem, { kind: "tool" }>;

export type WorksSession = Pick<AgentSession, "id" | "title" | "agent" | "description" | "badge" | "badgeStatus"> & {
  messages?: readonly WorkspaceMessage[];
  tools: readonly ToolCall[];
  traces: ReadonlyMap<string, WorkspaceTrace>;
};

function toWorksSession(session: AgentSession & { data: { events: readonly unknown[] } }): WorksSession {
  const transcript = projectAgentTranscript(session.data.events);
  const messages: WorkspaceMessage[] = [];
  const tools: ToolCall[] = [];
  const traces = new Map<string, WorkspaceTrace>();
  let turnTools: ToolCall[] = [];
  let turnReasoning: string[] = [];
  let user: WorkspaceMessage | undefined;

  for (const item of transcript) {
    const id = `${session.id}:${item.id}`;
    const startedAt = item.time === undefined ? undefined : new Date(item.time).toISOString();
    if (item.kind === "user") {
      user = { id, role: "user", text: item.text, startedAt };
      messages.push(user);
      turnTools = [];
      turnReasoning = [];
    } else if (item.kind === "tool") {
      tools.push(item);
      turnTools.push(item);
    } else if (item.kind === "assistant") {
      const reply = item.blocks.filter((block) => block.kind === "text").map((block) => block.text).join("\n\n");
      turnReasoning.push(...item.blocks.filter((block) => block.kind === "reasoning").map((block) => block.text));
      if (!reply) continue;
      const startTime = user?.startedAt ? Date.parse(user.startedAt) : item.time ?? 0;
      const durationMs = Math.max(0, (item.time ?? startTime) - startTime);
      const traceId = `tr-${id}`;
      const usage = { inputTokens: item.input, outputTokens: item.output };
      const status = item.status === "interrupted" ? "cancelled" : item.status === "running" ? "running" : "success";
      messages.push({
        id, role: "assistant", parentId: user?.id, startedAt, text: reply, model: "Zeron Agent", provider: "Zeron",
        reasoning: turnReasoning.join("\n\n"), metrics: { ...usage, durationMs }, stopped: status === "cancelled",
      });
      const spans: AgentMessageTraceSpan[] = turnTools.map((tool) => ({
        id: `${traceId}:${tool.id}`, parentId: traceId, kind: "tool", name: tool.name, operation: "execute_tool",
        startOffsetMs: Math.max(0, (tool.time ?? startTime) - startTime), durationMs: tool.durationMs, status: tool.status,
        input: tool.argumentsText, output: tool.result,
      }));
      traces.set(id, {
        title: session.title,
        requestId: `req-${id}`,
        data: {
          id: traceId, messageId: id, startedAt: user?.startedAt ?? startedAt,
          spans: [{
            id: traceId, parentId: null, kind: "agent", name: "生成聊天回复", operation: "invoke_agent",
            startOffsetMs: 0, durationMs, status, usage, output: { role: "assistant", content: reply },
          }, ...spans],
        },
      });
    }
  }

  const { id, title, description, agent, badge, badgeStatus } = session;
  return { id, title, description, agent, badge, badgeStatus, messages, tools, traces };
}

export const defaultWorksSession: WorksSession = {
  id: "works-theme",
  title: "设置页主题调整",
  description: "为设置页补充主题切换、使用说明和界面预览。",
  agent: "Zeron",
  tools: [],
  traces: new Map(),
};

export const worksSessions = defaultAgentSessions.map(toWorksSession);
