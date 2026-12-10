// @vitest-environment jsdom

import { useState, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { refreshMcpTab, useMcpCatalog, useMcpResource } from "../src/features/connect/use-mcp-resource";
import { useWorksSession } from "../src/features/works/use-works-session";
import { WorksModelPicker } from "../src/features/works/components/works-model-picker";
import { useWorksModelSelection } from "../src/features/works/use-works-model-selection";
import { useProductRuntime } from "../src/features/workspace/use-product-runtime";
import { defaultMockScope } from "../src/lib/api/client";
import { defaultEvalReportQueryParams, useEvalReportDataset } from "../src/lib/api/eval-reports";
import { MockScopeProvider } from "../src/lib/api/hooks";
import type { WorksMessage, WorksRunInput } from "../src/lib/api/works";
import type { WorksModelOptions } from "../src/lib/api/works-models";
import { IconProvider } from "../src/lib/icon-context";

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

it("sends Eval dataset filters and the active scope as separate URL parameters", async () => {
  const { wrapper: QueryWrapper } = setup();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryWrapper><MockScopeProvider value={{ ...defaultMockScope, deployment: "private", scenario: "empty" }}>{children}</MockScopeProvider></QueryWrapper>
  );
  const fetcher = vi.fn(async (path: string) => success(new URL(path, "http://localhost").search));
  vi.stubGlobal("fetch", fetcher);
  const filters = { ...defaultEvalReportQueryParams, timeRange: "24h" as const };
  const { result, rerender } = renderHook(({ params }) => useEvalReportDataset(params), { wrapper, initialProps: { params: filters } });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  const paramsSent = () => Object.fromEntries(new URL(fetcher.mock.calls.at(-1)![0], "http://localhost").searchParams);
  expect(paramsSent()).toEqual({ timeRange: "24h", deployment: "private", tenantId: "stellar", workspaceId: "platform", scenario: "empty" });
  rerender({ params: { ...filters, workspaceId: "design", search: "费用 & 延迟?", selectedIds: ["request-1", "request-2"] } });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(paramsSent()).toMatchObject({ filterWorkspaceId: "design", q: "费用 & 延迟?", selectedIds: "request-1,request-2", deployment: "private" });
});

it("keeps model lists exclusive and applies the selected order to the quick menu", async () => {
  const { wrapper: Wrapper } = setup();
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  if (typeof Element.prototype.scrollIntoView !== "function") {
    Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
    onTestFinished(() => { Reflect.deleteProperty(Element.prototype, "scrollIntoView"); });
  }
  const options: WorksModelOptions = {
    workspaceLabel: "平台工程",
    models: [
      { id: "alpha", name: "Alpha", vendor: "Anthropic", provider: "Anthropic" },
      { id: "beta", name: "Beta", vendor: "Google", provider: "Google" },
      { id: "gamma", name: "Gamma", vendor: "OpenAI", provider: "OpenAI" },
    ],
    visibleModelIds: ["beta", "alpha"],
  };
  vi.stubGlobal("fetch", vi.fn(async (_path: string, init?: RequestInit) => {
    if (init?.method === "PATCH") options.visibleModelIds = JSON.parse(String(init.body)).visibleModelIds;
    return success(options);
  }));
  function Picker() {
    const selection = useWorksModelSelection("alpha");
    const [open, setOpen] = useState(false);
    return <WorksModelPicker selection={selection} open={open} onOpenChange={setOpen} />;
  }
  render(<Wrapper><IconProvider><Picker /></IconProvider></Wrapper>);
  const trigger = await screen.findByRole("button", { name: "Alpha" });
  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole("button", { name: "管理模型" }));

  const manager = await screen.findByRole("dialog", { name: "管理模型" });
  const available = within(within(manager).getByRole("region", { name: "Connect 可用模型" }));
  const selected = within(within(manager).getByRole("region", { name: "已选模型" }));
  fireEvent.click(selected.getByRole("button", { name: "移除 Alpha" }));
  expect(available.getByRole("button", { name: "添加 Alpha" })).toBeTruthy();
  expect(selected.queryByRole("button", { name: "移除 Alpha" })).toBeNull();
  fireEvent.click(available.getByRole("button", { name: "添加 Gamma" }));
  expect(available.queryByRole("button", { name: "添加 Gamma" })).toBeNull();
  const reorderGamma = selected.getByRole("button", { name: "调整 Gamma 的顺序" });
  act(() => reorderGamma.focus());
  fireEvent.keyDown(reorderGamma, { key: "Enter" });
  fireEvent.keyDown(reorderGamma, { key: "ArrowUp" });
  fireEvent.keyDown(reorderGamma, { key: "Enter" });
  fireEvent.click(within(manager).getByRole("button", { name: "保存" }));

  await waitFor(() => expect(screen.queryByRole("dialog", { name: "管理模型" })).toBeNull());
  expect(options.visibleModelIds).toEqual(["gamma", "beta"]);
  fireEvent.click(trigger);
  const quickOptions = await screen.findAllByRole("option");
  expect(quickOptions.map(option => option.textContent)).toEqual([
    expect.stringContaining("Gamma"), expect.stringContaining("Beta"),
  ]);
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

it("shares a streamed reply, its busy state and local attachments between tabs", async () => {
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
  const attachment = new File(["演示内容"], "example.txt", { type: "text/plain" });
  const model = { id: "gpt-4-1", name: "GPT-4.1", vendor: "OpenAI", provider: "OpenAI" };
  await act(async () => {
    const first = result.current[0].send("hello", model, [attachment]);
    const duplicate = result.current[1].send("duplicate", model);
    expect(await first).toBe(input.parentId);
    expect(await duplicate).toBeUndefined();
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
  for (const tab of result.current) {
    expect(tab.messages.map(message => message.text)).toEqual(["hello", "complete"]);
    expect(tab.messageFiles?.[input.parentId]).toEqual([attachment]);
  }
  expect(input).not.toHaveProperty("files");
  expect(input.modelId).toBe(model.id);
  expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
});

it("rolls back failed MCP publication and updates the list only after a successful write", async () => {
  const { wrapper } = setup();
  const target = { id: "scoped", name: "MCP", scope: defaultMockScope, recordIds: ["scoped"] };
  let completeSave!: (response: Response) => void;
  let saved = { id: target.id, name: target.name, status: "active", published: false };
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    if (init?.method === "PATCH") return new Promise<Response>(resolve => { completeSave = resolve; });
    return success(new URL(input, "http://localhost").pathname.endsWith("/scoped") ? saved : [saved]);
  }));
  const { result } = renderHook(() => ({ record: useMcpResource(target), list: useMcpCatalog().list }), { wrapper });
  await waitFor(() => expect(result.current.record.resource?.published).toBe(false));
  act(() => result.current.record.save({ published: true }));
  await waitFor(() => expect(result.current.record.resource?.published).toBe(true));
  expect(result.current.list.data?.[0].published).toBe(false);
  await act(async () => completeSave(failure(503, "保存暂不可用")));
  await waitFor(() => expect(result.current.record.resource?.published).toBe(false));

  act(() => result.current.record.save({ published: true }));
  await waitFor(() => expect(result.current.record.isSaving).toBe(true));
  saved = { ...saved, published: true };
  await act(async () => completeSave(success(saved)));
  await waitFor(() => expect(result.current.list.data?.[0].published).toBe(true));
  expect(result.current.record.resource?.published).toBe(true);
  expect(result.current.record.resource?.status).toBe("active");
});

it("uses the current tenant for MCP detail and refreshes a fresh list cache", async () => {
  const { client, wrapper: Wrapper } = setup();
  let selectedScope = defaultMockScope;
  const target = { id: "stellar-only", name: "Stellar MCP", scope: defaultMockScope, recordIds: ["stellar-only"] };
  const rows = [{ id: target.id, name: "Stellar MCP" }];
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    const url = new URL(input, "http://localhost");
    const inPolaris = url.searchParams.get("tenantId") === "polaris";
    if (url.pathname.endsWith("/mcp")) return success(inPolaris ? [] : rows);
    return inPolaris ? failure(404, "记录不存在") : success(rows[0]);
  }));
  const { result, rerender } = renderHook(() => ({ record: useMcpResource(target), list: useMcpCatalog().list }), {
    wrapper: ({ children }) => <Wrapper><MockScopeProvider value={selectedScope}>{children}</MockScopeProvider></Wrapper>,
  });
  await waitFor(() => expect(result.current.record.resource?.name).toBe("Stellar MCP"));
  await waitFor(() => expect(result.current.list.data).toHaveLength(1));
  rows.push({ id: "new", name: "Appeared after loading" });
  await act(async () => refreshMcpTab(client, selectedScope));
  await waitFor(() => expect(result.current.list.data).toHaveLength(2));

  // Switching workspace inside the same tenant preserves tenant-scoped MCP cache.
  selectedScope = { ...defaultMockScope, workspaceId: "design" };
  rerender();
  expect(result.current.record.resource?.name).toBe("Stellar MCP");

  // Switching tenant isolates MCP detail and list caches.
  selectedScope = { ...defaultMockScope, tenantId: "polaris", workspaceId: "research" };
  rerender();
  await waitFor(() => expect(result.current.record.detail.isError).toBe(true));
  expect(result.current.record.resource).toBeUndefined();
  expect(result.current.record.records).toEqual([]);
});
