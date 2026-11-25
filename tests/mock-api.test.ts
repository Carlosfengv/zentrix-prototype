import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GET, POST, PATCH } from "../src/app/api/v1/[...path]/route";
import { database, resetDatabase } from "../src/server/repositories/database";
import type { DatabaseSync } from "node:sqlite";

const directory = mkdtempSync(join(tmpdir(), "zentrix-mock-tests-"));
process.env.MOCK_DATABASE_PATH = join(directory, "prototype.sqlite");
const state = globalThis as typeof globalThis & { zentrixMockDatabase?: DatabaseSync };
beforeEach(() => resetDatabase());
afterAll(() => { database().close(); delete state.zentrixMockDatabase; rmSync(directory, { recursive: true, force: true }); });
async function call(path: string, method = "GET", body?: unknown, query = "") {
  const url = `http://localhost/api/v1/${path}${query ? `?${query}` : ""}`;
  const request = new Request(url, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  const handler = method === "GET" ? GET : method === "POST" ? POST : PATCH;
  return handler(request, { params: Promise.resolve({ path: path.split("/") }) });
}

describe("prototype mock API", () => {
  it("serves seeded records and validates a write before changing data", async () => {
    const response = await call("connect/models");
    expect(response.status).toBe(200);
    expect((await response.json()).data).toHaveLength(32);
    const invalid = await call("connect/api-keys", "POST", { name: "" });
    expect(invalid.status).toBe(400);
  });
  it("isolates records between workspaces and keeps writes after reopening SQLite", async () => {
    const created = await call("connect/api-keys", "POST", { id: "persistent-key", name: "Persistent", status: "正常", value: "zx_mock_test" });
    expect(created.status).toBe(200);
    database().close(); delete state.zentrixMockDatabase;
    expect((await call("connect/api-keys/persistent-key")).status).toBe(200);
    expect((await call("connect/api-keys/persistent-key", "GET", undefined, "tenantId=stellar&workspaceId=design")).status).toBe(404);
  });
  it("enforces product licenses and workspace write grants", async () => {
    expect((await call("shield/policies")).status).toBe(403);
    expect((await call("shield/policies", "GET", undefined, "deployment=private")).status).toBe(200);
    const forbidden = await call("connect/api-keys", "POST", { name: "Forbidden" }, "tenantId=stellar&workspaceId=design");
    expect(forbidden.status).toBe(403);
  });
  it("updates one trial or extension without replacing other persisted settings", async () => {
    const results = await Promise.all([
      call("products/trials", "PATCH", { product: "shield" }),
      call("products/trials", "PATCH", { product: "directory" }),
      call("extensions", "PATCH", { id: "trace", enabled: false }),
      call("extensions", "PATCH", { id: "agent-files", enabled: false }),
    ]);
    expect(results.map(result => result.status)).toEqual([200, 200, 200, 200]);
    const bootstrap = await (await call("bootstrap")).json();
    expect(bootstrap.data.trials.toSorted()).toEqual(["directory", "shield"]);
    expect((await (await call("extensions")).json()).data).toEqual({ trace: false, "agent-files": false });
  });
  it("reads and publishes an MCP record only in its workspace", async () => {
    const path = "connect/mcp/mcp-publish-test";
    const design = "tenantId=stellar&workspaceId=design";
    expect((await call("connect/mcp", "POST", { id: "mcp-publish-test", name: "MCP fixture", status: "draft" })).status).toBe(200);
    expect((await call(path, "GET", undefined, design)).status).toBe(404);
    expect((await call(path, "PATCH", { status: "enabled" }, design)).status).toBe(404);
    expect((await call(path, "PATCH", { status: "invalid" })).status).toBe(400);
    expect((await call(path, "PATCH", { status: "enabled" }, "scenario=readonly")).status).toBe(403);
    expect((await (await call(path)).json()).data.status).toBe("draft");
    expect((await call(path, "PATCH", { status: "enabled" })).status).toBe(200);
    expect((await (await call(path)).json()).data.status).toBe("enabled");
  });
  it("persists a policy update and creates its audit entry", async () => {
    const query = "deployment=private";
    const policies = (await (await call("shield/policies", "GET", undefined, query)).json()).data;
    const policy = policies[0];
    expect((await call(`shield/policies/${policy.id}`, "PATCH", { enabled: !policy.enabled }, query)).status).toBe(200);
    const audits = (await (await call("shield/audits", "GET", undefined, query)).json()).data;
    expect(audits.some((event: { summary: string; policy: string }) => event.policy === policy.name && event.summary.includes(policy.enabled ? "停用" : "启用"))).toBe(true);
  });
  it("streams a reply and exposes the same trace through request diagnostics", async () => {
    await call("works/sessions", "POST", { id: "stream-test", title: "Stream test", messages: [], traces: {}, tools: [] });
    const response = await call("works/sessions/stream-test/runs", "POST", { id: "reply-test", parentId: "user-test", prompt: "hello", startedAt: "2026-11-24T12:00:00Z", model: "Mock" });
    expect(response.headers.get("Content-Type")).toContain("application/x-ndjson");
    const text = await response.text();
    expect(text).toContain('"type":"delta"');
    expect(text).toContain('"type":"done"');
    const session = (await (await call("works/sessions/stream-test")).json()).data;
    expect(session.messages).toHaveLength(2);
    expect(session.messages[1].text.length).toBeGreaterThan(0);
    const trace = (await (await call("connect/traces/tr-req-works-reply-test")).json()).data;
    expect(trace.requestId).toBe("req-works-reply-test");
    expect((await call("connect/requests/req-works-reply-test")).status).toBe(200);
  });
  it("keeps partial replies and cancelled traces when a stream is stopped", async () => {
    await call("works/sessions", "POST", { id: "cancel-test", title: "Cancel test", messages: [], traces: {}, tools: [] });
    const response = await call("works/sessions/cancel-test/runs", "POST", { id: "cancelled-reply", parentId: "cancelled-user", prompt: "hello" });
    const reader = response.body!.getReader();
    await reader.read(); await reader.cancel();
    const session = (await (await call("works/sessions/cancel-test")).json()).data;
    expect(session.messages[1].stopped).toBe(true);
    expect(session.messages[1].text.length).toBeGreaterThan(0);
    const request = (await (await call("connect/requests/req-works-cancelled-reply")).json()).data;
    expect(request.status).toBe(499);
  });
  it("exposes deterministic empty and error responses for interface review", async () => {
    const empty = await call("connect/models", "GET", undefined, "scenario=empty");
    expect((await empty.json()).data).toEqual([]);
    const failure = await call("connect/models", "GET", undefined, "scenario=error");
    expect(failure.status).toBe(503);
    expect((await failure.json()).error.code).toBe("MOCK_UNAVAILABLE");
  });
  it("records a cancelled request even before the first response token", async () => {
    await call("works/sessions", "POST", { id: "early-cancel", title: "Early cancel", messages: [] });
    const controller = new AbortController(); controller.abort();
    const request = new Request("http://localhost/api/v1/works/sessions/early-cancel/runs", { method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: "empty-reply", parentId: "empty-user", prompt: "hello" }) });
    const response = await POST(request, { params: Promise.resolve({ path: ["works", "sessions", "early-cancel", "runs"] }) });
    expect(await response.text()).toBe("");
    const recorded = (await (await call("connect/requests/req-works-empty-reply")).json()).data;
    expect(recorded.status).toBe(499);
  });

});
