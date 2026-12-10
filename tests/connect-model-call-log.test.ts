import { expect, it } from "vitest";
import { modelLogRows } from "../src/features/connect/connect-request-log-data";
import type { ConnectRequestLogEntry, RequestLogCall } from "../src/lib/api/connect-requests";

it("scopes calls by model identity and keeps the complete chain of each matching answer", () => {
  const model = { id: "gpt-4-1", modelId: "gpt-4.1", name: "研发模型" };
  const original: RequestLogCall = {
    id: "original", kind: "model", target: "GPT-4.1", summary: "规划", timestamp: 100, status: "success",
  };
  const routed: RequestLogCall = {
    ...original, id: "routed", modelId: "backup", target: "备用模型", requestedModel: "GPT-4.1",
    status: "degraded", timestamp: 130, tokens: 32, costUsd: 0.008,
  };
  const sameName: RequestLogCall = { ...original, id: "other", modelId: "other-id", target: model.name };
  const tool: RequestLogCall = { ...original, id: "tool", kind: "mcp", target: "工单检索", timestamp: 110 };
  const request: ConnectRequestLogEntry = {
    id: "req-1", title: "生成研发周报", timestamp: new Date(100).toISOString(), startedAt: 100,
    method: "POST", path: "/v1/responses", model: "GPT-4.1", provider: "OpenAI", status: 200, durationMs: 60,
    calls: [original, tool, routed, sameName],
  };
  const history = [
    request,
    { ...request, id: "renamed", startedAt: 150, calls: [{ ...original, id: "stable-id", target: "旧显示名", modelId: model.id, timestamp: 150 }] },
    { ...request, id: "unrelated", calls: [sameName, tool] },
    { ...request, id: "mcp-alone", calls: [tool] },
  ];
  const { calls, runs } = modelLogRows(history, model);
  expect(calls.map(({ call }) => call.id)).toEqual(["stable-id", "routed", "tool", "original"]);
  expect(runs.map(({ run }) => run.id)).toEqual(["renamed", "req-1"]);
  expect(runs[0].run.tokens).toBeUndefined();
  expect(runs[1].run).toMatchObject({ outcome: "degraded", modelCalls: 3, mcpCalls: 1, tokens: 32, costUsd: 0.008, calls: request.calls });
  expect(modelLogRows(history, { id: "missing", name: "无调用模型" })).toEqual({ calls: [], runs: [] });
});
