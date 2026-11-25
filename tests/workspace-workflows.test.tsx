// @vitest-environment jsdom

import type { ReactNode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { refreshMcpTab, useMcpCatalog, useMcpResource } from "../src/features/connect/use-mcp-resource";
import { useWorksSession } from "../src/features/works/use-works-session";
import { useProductRuntime } from "../src/features/workspace/use-product-runtime";
import { defaultMockScope } from "../src/lib/api/client";
import { MockScopeProvider } from "../src/lib/api/hooks";
import type { WorksMessage, WorksRunInput } from "../src/lib/api/works";

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
  function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return { client, wrapper };
}

function success(data: unknown) {
  return Response.json({ data });
}

function failure(status: number, message: string) {
  return Response.json({ error: { message } }, { status });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps a successful trial when an earlier trial fails", async () => {
  const { wrapper } = setup();
  let rejectShield!: (response: Response) => void;
  const shieldResult = new Promise<Response>(resolve => { rejectShield = resolve; });
  const trials: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    const { pathname } = new URL(input, "http://localhost");
    if (pathname.endsWith("/bootstrap")) return success({ trials });
    if (pathname.endsWith("/extensions")) return success({});
    const { product } = JSON.parse(String(init?.body));
    if (product === "shield") return shieldResult;
    trials.push(product);
    return success(trials);
  }));
  const { result } = renderHook(useProductRuntime, { wrapper });
  act(() => {
    result.current.startTrial("shield");
    result.current.startTrial("directory");
  });
  await waitFor(() => expect(result.current.trials).toEqual(expect.arrayContaining(["shield", "directory"])));
  await waitFor(() => expect(trials).toEqual(["directory"]));
  await act(async () => rejectShield(failure(503, "试用暂不可用")));
  await waitFor(() => expect(result.current.trials).toEqual(["directory"]));
});

it("shares a streamed reply and its busy state between tabs in the same session", async () => {
  const { wrapper } = setup();
  const persisted: WorksMessage[] = [];
  const session = { id: "shared", title: "会话", agent: "Zeron", tools: [], messages: persisted };
  let output!: ReadableStreamDefaultController<Uint8Array>;
  let input!: WorksRunInput;
  const fetcher = vi.fn(async (path: string, init?: RequestInit) => {
    if (!new URL(path, "http://localhost").pathname.endsWith("/runs")) return success(session);
    input = JSON.parse(String(init?.body));
    return new Response(new ReadableStream<Uint8Array>({ start: controller => { output = controller; } }));
  });
  vi.stubGlobal("fetch", fetcher);
  const { result } = renderHook(() => [useWorksSession(session.id), useWorksSession(session.id)] as const, { wrapper });
  await waitFor(() => expect(result.current[1].session.isSuccess).toBe(true));
  act(() => {
    expect(result.current[0].send("hello", {})).toBeDefined();
    expect(result.current[1].send("duplicate", {})).toBeUndefined();
  });
  const encoder = new TextEncoder();
  output.enqueue(encoder.encode(JSON.stringify({ type: "delta", text: "partial", metrics: {} }) + "\n"));
  await waitFor(() => expect(result.current[1].messages.at(-1)?.text).toBe("partial"));
  expect(result.current[1].activeReplyId).toBe(input.id);
  const reply: WorksMessage = { id: input.id, parentId: input.parentId, role: "assistant", text: "complete", stopped: false };
  persisted.push({ id: input.parentId, role: "user", text: input.prompt }, reply);
  output.enqueue(encoder.encode(JSON.stringify({ type: "done", message: reply }) + "\n"));
  output.close();
  await waitFor(() => expect(result.current[0].activeReplyId).toBeUndefined());
  for (const tab of result.current) expect(tab.messages.map(message => message.text)).toEqual(["hello", "complete"]);
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
});

it("rolls back failed MCP publication and updates the list only after a successful write", async () => {
  const { wrapper } = setup();
  const target = { id: "scoped", scope: defaultMockScope, recordIds: ["scoped"] };
  let completeSave!: (response: Response) => void;
  let saved = { id: target.id, name: "MCP", status: "draft" };
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    if (init?.method === "PATCH") return new Promise<Response>(resolve => { completeSave = resolve; });
    return success(new URL(input, "http://localhost").pathname.endsWith("/scoped") ? saved : [saved]);
  }));
  const { result } = renderHook(() => ({ record: useMcpResource(target), list: useMcpCatalog().list }), { wrapper });
  await waitFor(() => expect(result.current.record.resource?.status).toBe("draft"));
  act(() => result.current.record.save({ status: "enabled" }));
  await waitFor(() => expect(result.current.record.resource?.status).toBe("enabled"));
  expect(result.current.list.data?.[0].status).toBe("draft");
  await act(async () => completeSave(failure(503, "保存暂不可用")));
  await waitFor(() => expect(result.current.record.resource?.status).toBe("draft"));

  act(() => result.current.record.save({ status: "enabled" }));
  await waitFor(() => expect(result.current.record.isSaving).toBe(true));
  saved = { ...saved, status: "enabled" };
  await act(async () => completeSave(success(saved)));
  await waitFor(() => expect(result.current.list.data?.[0].status).toBe("enabled"));
  expect(result.current.record.resource?.status).toBe("enabled");
});

it("uses the current workspace for MCP detail and refreshes a fresh list cache", async () => {
  const { client, wrapper: Wrapper } = setup();
  let selectedScope = defaultMockScope;
  const target = { id: "platform-only", scope: defaultMockScope, recordIds: ["platform-only"] };
  const rows = [{ id: target.id, name: "Platform MCP" }];
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    const url = new URL(input, "http://localhost");
    const inDesign = url.searchParams.get("workspaceId") === "design";
    if (url.pathname.endsWith("/mcp")) return success(inDesign ? [] : rows);
    return inDesign ? failure(404, "记录不存在") : success(rows[0]);
  }));
  const { result, rerender } = renderHook(() => ({ record: useMcpResource(target), list: useMcpCatalog().list }), {
    wrapper: ({ children }) => <Wrapper><MockScopeProvider value={selectedScope}>{children}</MockScopeProvider></Wrapper>,
  });
  await waitFor(() => expect(result.current.record.resource?.name).toBe("Platform MCP"));
  await waitFor(() => expect(result.current.list.data).toHaveLength(1));
  rows.push({ id: "new", name: "Appeared after loading" });
  await act(async () => refreshMcpTab(client, selectedScope));
  await waitFor(() => expect(result.current.list.data).toHaveLength(2));

  selectedScope = { ...defaultMockScope, workspaceId: "design" };
  rerender();
  await waitFor(() => expect(result.current.record.detail.isError).toBe(true));
  expect(result.current.record.resource).toBeUndefined();
  expect(result.current.record.records).toEqual([]);
});
