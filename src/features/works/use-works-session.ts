"use client";

import { useCallback, useEffect, useMemo } from "react";
import { skipToken, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/toast";
import { MockApiError, mockRequest, type MockScope } from "@/lib/api/client";
import { mockKey, useMockCollection, useMockScope } from "@/lib/api/hooks";
import {
  streamWorksReply, worksSessionPath, worksSessionsPath,
  type WorksMessage, type WorksRunInput,
} from "@/lib/api/works";
import { worksModelsPath, type WorksPromptModel } from "@/lib/api/works-models";
import type { WorkspaceTrace } from "../eval/workspace-trace-data";
import type { EnterpriseChannelKind } from "@/lib/api/enterprise-channels";
import type { WorksAgentModelId } from "@/lib/api/works-agents";
import { worksAgentInformationPath } from "@/lib/api/works-agent-information";
import type { WorksSession } from "./works-sessions";

export type StoredSession = Omit<WorksSession, "traces" | "messages"> & {
  agentId: string;
  agentModelId?: WorksAgentModelId;
  updatedAt?: string;
  channelSource?: { kind: EnterpriseChannelKind; connectionName: string };
  traces?: Record<string, WorkspaceTrace>;
  messages?: readonly WorksMessage[];
  skillUses?: readonly { id: string; name: string }[];
  files?: readonly { path: string; content: string }[];
};
export type WorksSessionSummary = Pick<StoredSession, "id" | "title" | "agentId">;
export type WorksFirstTurn = { text: string; files: File[]; model: WorksPromptModel };

const noSessions: readonly StoredSession[] = [];

export function useWorksSessions(enabled: boolean, scope: MockScope) {
  const client = useQueryClient();
  const { data: sessions = noSessions } = useMockCollection<StoredSession>(worksSessionsPath, { scope, enabled });
  const createSession = useCallback(async (agentId: string, firstTurn: WorksFirstTurn) => {
    const queryKey = mockKey(scope, worksSessionsPath);
    const firstMessage = createUserMessage(firstTurn.text, firstTurn.files);
    try {
      let session = await mockRequest<StoredSession>(worksSessionsPath, {
        scope, method: "POST", body: { agentId, initialModelId: firstTurn.model.id, description: "", messages: [], tools: [], traces: {} },
      });
      const path = worksSessionPath(session.id);
      client.setQueryData(mockKey(scope, path), session);
      const accepted = await startRun(client, scope, session.id, firstMessage, crypto.randomUUID(), firstTurn.model, { files: firstTurn.files });
      if (!accepted) {
        const saved = await mockRequest<StoredSession>(path, { scope });
        if (!saved.messages?.some(message => message.id === firstMessage.id)) {
          if (!saved.messages?.length) {
            await mockRequest(path, { scope, method: "DELETE" });
            client.removeQueries({ queryKey: mockKey(scope, path) });
          }
          void client.invalidateQueries({ queryKey, exact: true });
          return;
        }
        session = saved;
        client.setQueryData(mockKey(scope, path), saved);
      }
      await client.cancelQueries({ queryKey, exact: true });
      client.setQueryData<StoredSession[]>(queryKey, current => [session, ...(current ?? []).filter(item => item.id !== session.id)]);
      void client.invalidateQueries({ queryKey, exact: true });
      return session;
    } catch (error) {
      refreshModelOptions(client, scope, error);
      toast.error(error instanceof Error ? error.message : "无法创建会话。");
    }
  }, [client, scope]);
  return { sessions, createSession };
}

type ActiveRun = { controller: AbortController; started: number; user: WorksMessage; reply: WorksMessage; files?: readonly File[] };
type ConversationState = {
  active?: ActiveRun;
  unsaved: readonly WorksMessage[];
  messageFiles?: Record<string, readonly File[]>;
};
const emptyConversation: ConversationState = { unsaved: [] };

export function abortWorksRuns(client: QueryClient) {
  for (const [key, state] of client.getQueriesData<ConversationState>({ queryKey: ["mock"] })) {
    if (key.at(-1) === "live") state?.active?.controller.abort();
  }
}

function updateMessages(current: readonly WorksMessage[] = [], updates: readonly WorksMessage[]) {
  const messages = new Map(current.map(message => [message.id, message]));
  for (const message of updates) messages.set(message.id, message);
  return [...messages.values()];
}

function createUserMessage(text: string, files: readonly File[]): WorksMessage {
  return {
    id: `user-${crypto.randomUUID()}`, role: "user",
    text: text || (files.length ? "已添加附件。" : ""), startedAt: new Date().toISOString(),
  };
}

function refreshModelOptions(client: QueryClient, scope: MockScope, error: unknown) {
  if (error instanceof MockApiError && error.code === "MODEL_UNAVAILABLE") {
    void client.invalidateQueries({ queryKey: mockKey(scope, worksModelsPath), exact: true });
  }
}

async function completeRun(client: QueryClient, scope: MockScope, id: string, run: ActiveRun, input: WorksRunInput, acknowledge: (accepted: boolean) => void) {
  const queryKey = mockKey(scope, worksSessionPath(id));
  const runKey = [...queryKey, "live"] as const;
  let committed: WorksMessage | undefined;
  let accepted = false;
  try {
    committed = await streamWorksReply(scope, id, input, run.controller.signal, ({ text, metrics }) => {
      client.setQueryData<ConversationState>(runKey, current => {
        if (current?.active?.controller !== run.controller) return current;
        return { ...current, active: { ...current.active, reply: { ...current.active.reply, text, metrics } } };
      });
    }, () => {
      accepted = true;
      acknowledge(true);
    });
    await client.cancelQueries({ queryKey, exact: true });
    const reply = committed;
    client.setQueryData<StoredSession>(queryKey, current => current && ({
      ...current, messages: updateMessages(current.messages, [run.user, reply]),
    }));
  } catch (error) {
    if (!run.controller.signal.aborted) {
      refreshModelOptions(client, scope, error);
      toast.error(error instanceof Error ? error.message : "回复失败，请重试。");
    }
  }

  client.setQueryData<ConversationState>(runKey, current => {
    if (current?.active?.controller !== run.controller) return current;
    if (!accepted) {
      const messageFiles = { ...current.messageFiles };
      if (run.files?.length) delete messageFiles[run.user.id];
      return { ...current, active: undefined, messageFiles };
    }
    const reply = current.active.reply;
    if (committed) {
      return { ...current, active: undefined, unsaved: current.unsaved.filter(message => message.id !== run.user.id && message.id !== reply.id) };
    }
    const stopped = { ...reply, stopped: true, metrics: { ...reply.metrics, durationMs: performance.now() - run.started } };
    return { ...current, active: undefined, unsaved: updateMessages(current.unsaved, [run.user, stopped]) };
  });
  if (!accepted) acknowledge(false);
  for (const path of [worksSessionPath(id), worksSessionsPath, "connect/requests", "eval/requests"]) {
    void client.invalidateQueries({ queryKey: mockKey(scope, path), exact: true });
  }
  const agentId = client.getQueryData<StoredSession>(queryKey)?.agentId;
  if (agentId) {
    void client.invalidateQueries({ queryKey: queryKey.slice(0, -3), predicate: ({ queryKey }) => queryKey.at(-1) === worksAgentInformationPath(agentId) });
  }
}

async function startRun(client: QueryClient, scope: MockScope, id: string, user: WorksMessage, replyId: string, model: WorksPromptModel, { attemptId, files }: {
  attemptId?: string;
  files?: readonly File[];
}) {
  const runKey = [...mockKey(scope, worksSessionPath(id)), "live"] as const;
  if (client.getQueryData<ConversationState>(runKey)?.active) return false;
  const startedAt = new Date().toISOString();
  const input = { modelId: model.id, id: replyId, parentId: user.id, prompt: user.text, startedAt, attemptId };
  const reply: WorksMessage = {
    modelId: model.id, model: model.name, provider: model.provider, id: replyId, role: "assistant", text: "", parentId: user.id, startedAt, attemptId,
    metrics: { inputTokens: Math.ceil(user.text.length / 3) },
  };
  const run = { controller: new AbortController(), started: performance.now(), user, reply, files };
  client.setQueryData<ConversationState>(runKey, current => ({
    ...(current ?? emptyConversation), active: run,
    ...(files?.length && { messageFiles: { ...current?.messageFiles, [user.id]: files } }),
  }));
  return new Promise<boolean>(resolve => { void completeRun(client, scope, id, run, input, resolve); });
}

export function useWorksSession(id: string) {
  const scope = useMockScope();
  const client = useQueryClient();
  const path = worksSessionPath(id);
  const queryKey = mockKey(scope, path);
  const runKey = useMemo(() => [...mockKey(scope, path), "live"] as const, [scope, path]);
  const session = useQuery({
    queryKey,
    queryFn: ({ signal }) => mockRequest<StoredSession>(path, { scope, signal }),
    staleTime: 0,
  });
  const { data: conversation = emptyConversation } = useQuery({
    queryKey: runKey,
    queryFn: skipToken,
    initialData: emptyConversation,
    staleTime: Infinity,
  });
  const { active, unsaved } = conversation;
  const messages = useMemo(() => {
    const persisted = session.data?.messages ?? [];
    const unconfirmed = unsaved.filter(message => {
      const saved = persisted.find(item => item.id === message.id);
      return !saved || (message.role === "assistant" && (message.attemptId !== saved.attemptId || saved.stopped === undefined));
    });
    return updateMessages(persisted, active ? [...unconfirmed, active.user, active.reply] : unconfirmed);
  }, [session.data?.messages, unsaved, active]);

  useEffect(() => () => {
    // A tab can close while another tab still observes the same conversation.
    queueMicrotask(() => {
      const live = client.getQueryCache().find({ queryKey: runKey, exact: true });
      if (live?.getObserversCount() === 0) {
        client.getQueryData<ConversationState>(runKey)?.active?.controller.abort();
      }
    });
  }, [client, runKey]);

  async function send(text: string, model: WorksPromptModel, files: readonly File[] = []) {
    const user = createUserMessage(text, files);
    return await startRun(client, scope, id, user, crypto.randomUUID(), model, { files }) ? user.id : undefined;
  }

  return {
    session,
    identity: JSON.stringify(queryKey),
    messages,
    messageFiles: conversation.messageFiles,
    activeReplyId: active?.reply.id,
    thinking: Boolean(active && !active.reply.text),
    send,
    retry: ({ id: userId, text, startedAt }: WorksMessage, replyId: string, model: WorksPromptModel) =>
      startRun(client, scope, id, { id: userId, role: "user", text, startedAt }, replyId, model, { attemptId: crypto.randomUUID() }),
    stop: () => client.getQueryData<ConversationState>(runKey)?.active?.controller.abort(),
  };
}
