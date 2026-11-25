"use client";

import { useCallback, useEffect, useMemo } from "react";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/toast";
import { mockRequest } from "@/lib/api/client";
import { mockKey, useMockCollection, useMockScope } from "@/lib/api/hooks";
import {
  streamWorksReply, worksSessionPath, worksSessionsPath,
  type WorksMessage, type WorksModel, type WorksRunInput,
} from "@/lib/api/works";
import type { WorkspaceTrace } from "../eval/workspace-trace-data";
import { accessibleTenants, resolveWorkspaceScope, type WorkspaceScope } from "../workspace/workspace-scope";
import type { WorksSession } from "./works-sessions";

export type StoredSession = Omit<WorksSession, "traces" | "messages"> & {
  traces?: Record<string, WorkspaceTrace>;
  messages?: readonly WorksMessage[];
};
export type WorksSessionSummary = Pick<StoredSession, "id" | "title">;

export function useWorksSessions(selectedScope?: WorkspaceScope) {
  const client = useQueryClient();
  const scope = useMockScope(resolveWorkspaceScope(accessibleTenants("works"), selectedScope));
  const { data: sessions = [] } = useMockCollection<StoredSession>(worksSessionsPath, { scope });
  const createSession = useCallback(async () => {
    const draft: StoredSession = { id: crypto.randomUUID(), title: "新会话", description: "", agent: "Zeron", messages: [], tools: [], traces: {} };
    const queryKey = mockKey(scope, worksSessionsPath);
    try {
      const session = await mockRequest<StoredSession>(worksSessionsPath, { scope, method: "POST", body: draft });
      await client.cancelQueries({ queryKey, exact: true });
      client.setQueryData(mockKey(scope, worksSessionPath(session.id)), session);
      client.setQueryData<StoredSession[]>(queryKey, current => [session, ...(current ?? []).filter(item => item.id !== session.id)]);
      void client.invalidateQueries({ queryKey, exact: true });
      return session;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "无法创建会话。");
    }
  }, [client, scope]);
  return { sessions, createSession };
}

type ActiveRun = { controller: AbortController; started: number; user: WorksMessage; reply: WorksMessage };
type ConversationState = { active?: ActiveRun; unsaved: readonly WorksMessage[] };
const emptyConversation: ConversationState = { unsaved: [] };

function updateMessages(current: readonly WorksMessage[] = [], updates: readonly WorksMessage[]) {
  const messages = new Map(current.map(message => [message.id, message]));
  for (const message of updates) messages.set(message.id, message);
  return [...messages.values()];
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

  async function completeRun(run: ActiveRun, input: WorksRunInput) {
    let committed: WorksMessage | undefined;
    try {
      committed = await streamWorksReply(scope, id, input, run.controller.signal, ({ text, metrics }) => {
        client.setQueryData<ConversationState>(runKey, current => {
          if (current?.active?.controller !== run.controller) return current;
          return { ...current, active: { ...current.active, reply: { ...current.active.reply, text, metrics } } };
        });
      });
      await client.cancelQueries({ queryKey, exact: true });
      const reply = committed;
      client.setQueryData<StoredSession>(queryKey, current => current && ({
        ...current, messages: updateMessages(current.messages, [run.user, reply]),
      }));
    } catch (error) {
      if (!run.controller.signal.aborted) {
        toast.error(error instanceof Error ? error.message : "回复失败，请重试。");
      }
    }

    client.setQueryData<ConversationState>(runKey, current => {
      if (current?.active?.controller !== run.controller) return current;
      const reply = current.active.reply;
      if (committed) {
        return { unsaved: current.unsaved.filter(message => message.id !== run.user.id && message.id !== reply.id) };
      }
      const stopped = { ...reply, stopped: true, metrics: { ...reply.metrics, durationMs: performance.now() - run.started } };
      return { unsaved: updateMessages(current.unsaved, [run.user, stopped]) };
    });
    for (const path of [worksSessionPath(id), worksSessionsPath, "connect/requests", "eval/requests"]) {
      void client.invalidateQueries({ queryKey: mockKey(scope, path), exact: true });
    }
  }

  function startRun(user: WorksMessage, replyId: string, model: WorksModel, attemptId?: string) {
    if (client.getQueryData<ConversationState>(runKey)?.active) return false;
    const startedAt = new Date().toISOString();
    const input = { ...model, id: replyId, parentId: user.id, prompt: user.text, startedAt, attemptId };
    const reply: WorksMessage = {
      ...model, id: replyId, role: "assistant", text: "", parentId: user.id, startedAt, attemptId,
      metrics: { inputTokens: Math.ceil(user.text.length / 3) },
    };
    const run = { controller: new AbortController(), started: performance.now(), user, reply };
    client.setQueryData<ConversationState>(runKey, current => ({ ...(current ?? emptyConversation), active: run }));
    void completeRun(run, input);
    return true;
  }

  function send(text: string, model: WorksModel) {
    const replyId = crypto.randomUUID();
    const user: WorksMessage = { id: `user-${replyId}`, role: "user", text, startedAt: new Date().toISOString() };
    return startRun(user, replyId, model) ? user.id : undefined;
  }

  return {
    session,
    identity: JSON.stringify(queryKey),
    messages,
    activeReplyId: active?.reply.id,
    thinking: Boolean(active && !active.reply.text),
    send,
    retry: ({ id, text, startedAt }: WorksMessage, replyId: string, model: WorksModel) =>
      startRun({ id, role: "user", text, startedAt }, replyId, model, crypto.randomUUID()),
    stop: () => client.getQueryData<ConversationState>(runKey)?.active?.controller.abort(),
  };
}
