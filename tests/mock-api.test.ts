import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GET, POST, PATCH, DELETE } from "../src/app/api/v1/[...path]/route";
import { buildWorksFileItems } from "../src/features/works/works-file-display";
import type { ConnectManagedModelGroup, ConnectModelCatalogItem } from "../src/lib/api/connect-models";
import { connectModelProvidersPath, type ProviderDetail, type ProviderListRow } from "../src/lib/api/connect-model-providers";
import { routingPath, type RoutingCatalog } from "../src/lib/api/routing/catalog";
import type { ConnectRequestLogEntry } from "../src/lib/api/connect-requests";
import type { ConnectCredentialResult, ConnectDemoCallInput, ConnectDemoCallResult, ConnectMyResources } from "../src/lib/api/connect-resources";
import type { ConnectChannelCatalog, EnterpriseChannelKind, WorksChannelCatalog } from "../src/lib/api/enterprise-channels";
import type { McpCatalogEntry, McpResource } from "../src/lib/api/mcp";
import type { WorksModelOptions } from "../src/lib/api/works-models";
import type { WorksFileSpace } from "../src/lib/api/works-files";
import { nextWorksTaskRuns, type WorksTaskDetail } from "../src/lib/api/works-scheduled-tasks";
import { database, getRecord, resetDatabase, saveRecord } from "../src/server/repositories/database";
import type { StoredModelProvider } from "../src/server/mock/connect-model-providers";
import { mockLoginPassword } from "../src/server/mock/local-config";
import { memberIdForAccount, mockAccountById, mockAccounts } from "../src/server/mock/accounts";
import openRouterSnapshot from "../src/server/mock/openrouter-models.json";
import { DatabaseSync } from "node:sqlite";

const directory = mkdtempSync(join(tmpdir(), "zentrix-mock-tests-"));
process.env.MOCK_DATABASE_PATH = join(directory, "prototype.sqlite");
const state = globalThis as typeof globalThis & { zentrixMockDatabase?: DatabaseSync };
let adminCookie = "";
beforeEach(async () => { resetDatabase(); adminCookie = await signIn("carlos"); });
afterEach(() => { vi.unstubAllEnvs(); });
afterAll(() => { database().close(); delete state.zentrixMockDatabase; rmSync(directory, { recursive: true, force: true }); });
async function call(path: string, method = "GET", body?: unknown, query = "", cookie = adminCookie, requestHeaders?: HeadersInit) {
  const url = `http://localhost/api/v1/${path}${query ? `?${query}` : ""}`;
  const headers = new Headers(requestHeaders);
  if (cookie) headers.set("Cookie", cookie);
  if (body && !(body instanceof FormData)) headers.set("Content-Type", "application/json");
  const request = new Request(url, { method, headers, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined });
  const handler = method === "GET" ? GET : method === "POST" ? POST : method === "DELETE" ? DELETE : PATCH;
  return handler(request, { params: Promise.resolve({ path: path.split("/") }) });
}

async function signIn(accountId: string) {
  const response = await call("auth/login", "POST", { email: mockAccountById(accountId)!.email, password: mockLoginPassword() }, "", "");
  expect(response.status).toBe(200);
  const setCookie = response.headers.get("set-cookie");
  expect(setCookie).toContain("HttpOnly");
  return setCookie!.split(";")[0];
}

const localHeaders = { Host: "localhost", Origin: "http://localhost" };

describe("Connect model providers", () => {
  const providers = connectModelProvidersPath;
  const openai = providers + "/openai-primary";

  it("uses tenant-owned provider configurations and the same models, health and usage across views", async () => {
    const rows: ProviderListRow[] = (await (await call(providers)).json()).data;
    const detail: ProviderDetail = (await (await call(openai, "GET", undefined, "workspaceId=design")).json()).data;
    const row = rows.find(p => p.id === detail.id)!;
    expect(detail).toMatchObject(row);
    expect(row.models.totalCount).toBe(detail.upstreamModels.length);
    expect(row.tokenUsage).toBe(detail.upstreamModels.reduce((sum, m) => sum + m.usage.tokenUsage, 0));
    expect(row.monthToDateCostMicro).toBe(detail.upstreamModels.reduce((sum, m) => sum + m.usage.costMicro, 0));
    expect(row).not.toHaveProperty("accounts");
    expect(detail).not.toHaveProperty("probeFixture");
    expect(await (await call("connect/models/deepseek-r1", "PATCH", { displayName: "推理模型 R1" })).json()).toHaveProperty("data");
    const qwen: ProviderDetail = (await (await call(providers + "/qwen-bailian")).json()).data;
    expect(qwen.upstreamModels).toContainEqual(expect.objectContaining({
      modelName: "deepseek-r1", linkedModel: { id: "deepseek-r1", name: "推理模型 R1" },
    }));
    expect(rows.find(p => p.id === "gemini-shared")?.blocker).toBe("noUsableAccount");
    expect(rows.find(p => p.id === "deepseek-direct")?.blocker).toBe("noEnabledModels");
    expect((await call(providers + "/qwen-bailian", "GET", undefined, "tenantId=polaris&workspaceId=research")).status).toBe(404);
    const member = await signIn("stellar-user");
    for (const path of [providers, openai]) expect((await call(path, "GET", undefined, "", member)).status).toBe(403);
    expect((await call(openai + "/probe", "POST", {}, "", member)).status).toBe(403);
    expect((await (await call(providers, "GET", undefined, "scenario=empty")).json()).data).toEqual([]);
    expect((await call(openai, "GET", undefined, "scenario=empty")).status).toBe(404);
  });

  it("shows each explicitly linked upstream with its tenant provider's current status", async () => {
    const path = "connect/models/deepseek-r1";
    const qwen = providers + "/qwen-bailian";
    const { id, name, blocker, health }: ProviderDetail = (await (await call(qwen)).json()).data;
    const expected = { modelName: "deepseek-r1", enabled: true, provider: { id, name, blocker, health } };
    const renamed = (await (await call(path, "PATCH", { displayName: "推理模型" })).json()).data;
    expect(renamed.management.upstreams).toEqual([expected]);

    const direct = getRecord("tenant:stellar", "modelProviders", "deepseek-direct") as StoredModelProvider;
    const model = direct.upstreamModels[0];
    saveRecord("tenant:stellar", "modelProviders", { ...direct, upstreamModels: [
      { ...model, modelName: "deepseek-r1" },
      { ...model, modelName: "r1-backup", catalogId: "deepseek-r1", enabled: false },
    ] });
    const upstreams = (await (await call(path)).json()).data.management.upstreams;
    expect(upstreams).toHaveLength(2);
    expect(upstreams).toContainEqual(expected);
    expect(upstreams).toContainEqual(expect.objectContaining({
      modelName: "r1-backup", enabled: false, provider: expect.objectContaining({ id: direct.id, blocker: "noEnabledModels" }),
    }));

    await call(qwen, "PATCH", { desiredState: "inactive" });
    expect((await (await call(path)).json()).data.management.upstreams).toContainEqual({
      ...expected, provider: { ...expected.provider, blocker: "providerDisabled" },
    });
    const polaris = await signIn("polaris-admin");
    const polarisModel = (await (await call(path, "GET", undefined, "tenantId=polaris&workspaceId=research", polaris)).json()).data;
    expect(polarisModel.management.upstreams).toEqual([]);
  });

  it("persists enablement, simulated probe results and audit history within one tenant", async () => {
    const patch = { desiredState: "inactive" };
    expect((await call(openai, "PATCH", patch, "scenario=readonly")).status).toBe(403);
    expect((await call(openai, "PATCH", { desiredState: "invalid" })).status).toBe(400);
    const disabled: ProviderDetail = (await (await call(openai, "PATCH", patch)).json()).data;
    expect(disabled).toMatchObject({ desiredState: "inactive", blocker: "providerDisabled" });
    expect((await (await call(openai, "PATCH", patch)).json()).data.audit).toEqual(disabled.audit);
    expect((await (await call(openai + "/probe", "POST")).json()).data.probes[0]).toMatchObject({ result: "skipped", latencyMs: null });
    expect((await (await call(openai, "GET", undefined, "tenantId=polaris&workspaceId=research")).json()).data.desiredState).toBe("active");
    await call(openai, "PATCH", { desiredState: "active" }, "workspaceId=design");
    const success: ProviderDetail = (await (await call(openai + "/probe", "POST")).json()).data;
    expect(success.probes[0]).toMatchObject({ result: "success", checkedAt: success.health.lastCheckedAt, latencyMs: success.health.latencyMs });
    const gpt = (await (await call("connect/models/gpt-4-1")).json()).data;
    expect(gpt.management.upstreams).toMatchObject([{ modelName: "gpt-4.1", provider: { id: success.id, health: success.health } }]);
    expect(success.audit[0]).toMatchObject({ actor: mockAccountById("carlos")!.displayName, action: "模拟连接测试通过" });
    const failed: ProviderDetail = (await (await call(providers + "/anthropic-direct/probe", "POST")).json()).data;
    expect(failed.probes[0]).toMatchObject({ result: "failed", conclusion: failed.health.latestFailure });
    expect((await (await call(providers + "/anthropic-direct")).json()).data.probes[0]).toEqual(failed.probes[0]);
  });
});

describe("Connect routing policies", () => {
  async function catalog(query = ""): Promise<RoutingCatalog> {
    const response = await call(routingPath, "GET", undefined, query);
    expect(response.status).toBe(200);
    return (await response.json()).data;
  }

  it("persists flows by tenant and applies bulk status and priority changes atomically", async () => {
    const { rules, options } = await catalog();
    expect(rules.map((rule) => rule.priority)).toEqual([10, 20, 30]);
    const path = routingPath + "/rules";
    const workflow = { ...rules[0].workflow!, name: "设计空间联调路由", conditions: [
      { id: "model", kind: "gateway-model", operator: "等于", primary: options.models[0].value },
      { id: "service", kind: "model-service", operator: "等于", primary: options.modelServices[0].value },
    ] };
    expect((await call(path, "POST", { workflow: { ...workflow, conditions: [{ ...workflow.conditions[0], primary: "missing-model" }] } })).status).toBe(400);
    const created = await call(path, "POST", { workflow });
    expect(created.status).toBe(200);
    const { id } = (await created.json()).data;
    expect((await catalog("workspaceId=design")).rules.find((r) => r.id === id)).toMatchObject({ workflow, priority: 40, enabled: false });
    expect((await call(path + "/" + id, "GET", undefined, "tenantId=polaris&workspaceId=research")).status).toBe(404);
    expect((await call(path, "PATCH", { ids: [id, "missing"], enabled: true })).status).toBe(404);
    expect((await catalog()).rules.at(-1)?.enabled).toBe(false);
    expect((await call(path, "PATCH", { ids: [id], enabled: true })).status).toBe(200);
    expect((await call(path, "PATCH", { order: [id, ...rules.map((r) => r.id)] })).status).toBe(200);
    const updated = await call(path + "/" + id, "PATCH", { workflow: { ...workflow, name: "联调完成" } });
    expect((await updated.json()).data).toMatchObject({ name: "联调完成", priority: 10, enabled: true });
    expect((await call(path + "/" + id, "DELETE")).status).toBe(200);
    expect((await call(path + "/" + id)).status).toBe(404);
    expect((await call(path, "POST", { workflow: { ...workflow, actions: [] } })).status).toBe(400);
    expect((await call(path, "POST", { workflow }, "scenario=readonly")).status).toBe(403);
    const member = await signIn("stellar-user");
    expect((await call(routingPath, "GET", undefined, "", member)).status).toBe(403);
    expect((await call(path, "POST", { workflow }, "", member)).status).toBe(403);
  });

  it("reads current Shield policies and links rules to saved tenant limits", async () => {
    const { rules, limits, options } = await catalog();
    expect(options.guardrails).toEqual([]);
    const rulePath = routingPath + "/rules";
    const guardFlow = { ...rules[0].workflow!, actions: [
      { id: "guard", type: "内容检测（护栏）", phase: "before", primary: "prompt-injection", secondary: "拦截" },
    ] };
    expect((await call(rulePath, "POST", { workflow: guardFlow })).status).toBe(400);
    expect((await call(rulePath, "POST", { workflow: guardFlow }, "deployment=private")).status).toBe(200);
    await call("extensions", "PATCH", { id: "shield-guardrail", enabled: false }, "deployment=private");
    expect((await catalog("deployment=private")).options.guardrails).toEqual([]);
    expect((await call(rulePath, "POST", { workflow: guardFlow }, "deployment=private")).status).toBe(400);
    const limitPath = routingPath + "/limits";
    const limit = { ...limits[0], id: "demo-limit", name: "联调限额" };
    expect((await call(limitPath, "POST", { ...limit, windows: [] })).status).toBe(400);
    expect((await call(limitPath, "POST", { ...limit, temporaryEnabled: true, temporaryStart: "invalid", temporaryEnd: "invalid" })).status).toBe(400);
    expect((await call(limitPath, "POST", limit)).status).toBe(200);
    expect((await catalog()).options.limits).toContainEqual({ value: limit.id, label: limit.name });
    await call(limitPath, "PATCH", { ids: [limit.id], enabled: false });
    expect((await catalog()).options.limits.some((l) => l.value === limit.id)).toBe(false);
  });
});

function prefill(accountId: string, headers: HeadersInit = localHeaders) {
  return call("auth/mock-credentials", "POST", { accountId }, "", "", headers);
}

async function fileSpace(cookie = adminCookie, query = ""): Promise<WorksFileSpace> {
  const response = await call("works/files", "GET", undefined, query, cookie);
  expect(response.status).toBe(200);
  return (await response.json()).data;
}

describe("enterprise channels", () => {
  const connect = "connect/enterprise-channels";
  const works = "works/enterprise-channels";
  const connections = works + "/connections";
  const identities = "works/channel-identities";
  const workspacePolicy = { directMessages: "workspace" };
  const configuration = {
    kind: "dingtalk", name: "平台发布联调", description: "用钉钉私聊核对发布窗口。",
    credentials: { clientId: "ding_mock_RP672N", secret: "mock-rotation-plain-text" },
  };

  async function channel(kind: EnterpriseChannelKind, cookie = adminCookie) {
    const response = await call(connect, "GET", undefined, "", cookie);
    expect(response.status).toBe(200);
    const catalog: ConnectChannelCatalog = (await response.json()).data;
    return catalog.types.find((item) => item.kind === kind)!;
  }

  it("isolates channel policy, connections and administrator controls by tenant and workspace", async () => {
    const member = await signIn("stellar-user");
    expect((await call(connect + "/types/dingtalk", "PATCH", { enabled: false }, "", member)).status).toBe(403);
    expect((await call(connect, "GET", undefined, "tenantId=polaris&workspaceId=research", member)).status).toBe(403);
    expect((await call(connections, "POST", configuration, "", member)).status).toBe(403);
    const polaris = await signIn("polaris-admin");
    expect(await channel("dingtalk", polaris)).toMatchObject({ enabled: true, workspaceIds: ["research"], bindings: [], calls: [] });
    expect(await channel("feishu", polaris)).toMatchObject({ enabled: false, workspaceIds: [] });
    expect((await call(connect + "/types/dingtalk", "PATCH", { workspaceIds: ["research"] })).status).toBe(400);

    const design: WorksChannelCatalog = (await (await call(works, "GET", undefined, "workspaceId=design", member)).json()).data;
    expect(design).toMatchObject({ canManage: false, authorizedKinds: ["feishu"] });
    expect(design.connections).toEqual([expect.objectContaining({ id: "stellar-feishu-design", state: "ready" })]);
    expect(design.connections[0]).not.toHaveProperty("configuration");
    expect((await call(works + "/stellar-ticket-digest/stellar-feishu-design", "POST", workspacePolicy)).status).toBe(404);
    expect((await call(works + "/stellar-ticket-digest/stellar-ding-service", "DELETE", undefined, "", member)).status).toBe(403);
  });

  it("lists only open channels granted to a member's workspaces, without administrative data", async () => {
    const member = await signIn("stellar-user");
    const designer = await signIn("stellar-designer");
    const memberCatalog = async (cookie: string) => {
      const response = await call(connect, "GET", undefined, "", cookie);
      expect(response.status).toBe(200);
      return (await response.json()).data as ConnectChannelCatalog;
    };

    const platform = await memberCatalog(member);
    expect(platform.canManage).toBe(false);
    expect(platform.types.map(({ kind }) => kind)).toEqual(["dingtalk", "feishu", "wecom"]);
    expect(platform.types.every(({ bindings, calls }) => bindings.length === 0 && calls.length === 0)).toBe(true);

    const design = await memberCatalog(designer);
    expect(design).toEqual({
      canManage: false,
      workspaces: [{ id: "design", label: "设计协作" }],
      types: [{ kind: "feishu", enabled: true, workspaceIds: ["design"], bindings: [], calls: [] }],
    });

    const feishu = connect + "/types/feishu";
    expect((await call(feishu, "PATCH", { workspaceIds: ["platform"] })).status).toBe(200);
    expect(await memberCatalog(designer)).toEqual({ canManage: false, workspaces: [], types: [] });
    expect((await call(feishu, "PATCH", { enabled: false })).status).toBe(200);
    expect((await memberCatalog(member)).types.map(({ kind }) => kind)).toEqual(["dingtalk", "wecom"]);
    expect(await channel("feishu")).toMatchObject({ enabled: false, workspaceIds: ["platform"] });
  });

  it("grants a channel to workspaces, configures a local robot, and records actual receives, replies and denials", async () => {
    const policy = connect + "/types/dingtalk";
    expect((await call(connect, "POST", configuration)).status).toBe(404);
    expect((await call(connections, "POST", configuration, "workspaceId=design")).status).toBe(403);
    expect((await call(policy, "PATCH", { workspaceIds: ["platform", "design"] })).status).toBe(200);

    const created = await call(connections, "POST", configuration);
    expect(created.status).toBe(200);
    const { id, clientIdHint, ...record } = (await created.json()).data;
    expect(clientIdHint).toBe("ding••••672N");
    expect(record).not.toHaveProperty("credentials");
    expect((await call(connections + "/" + id + "/probe", "POST", undefined, "workspaceId=design")).status).toBe(404);
    expect((await call(connect + "/" + id + "/probe", "POST")).status).toBe(404);
    const binding = works + "/stellar-weekly/" + id;
    expect((await call(binding, "POST", workspacePolicy)).status).toBe(409);
    expect((await (await call(connections + "/" + id + "/probe", "POST")).json()).data.status).toBe("healthy");
    expect((await call(binding, "POST", workspacePolicy)).status).toBe(200);
    expect((await call(works + "/stellar-knowledge/" + id, "POST", workspacePolicy)).status).toBe(409);

    const sent = await call(binding + "/simulate", "POST", { text: "今天发布窗口几点？" });
    expect(sent.status).toBe(200);
    const { session, channel: sentKind } = (await sent.json()).data;
    expect(sentKind).toBe("dingtalk");
    expect((await (await call("works/sessions/" + session.id)).json()).data).toMatchObject({
      agentId: "stellar-weekly", channelSource: { kind: "dingtalk", connectionName: "平台发布联调" },
      messages: [{ role: "user", text: "今天发布窗口几点？" }, { role: "assistant" }],
    });

    const active = await channel("dingtalk");
    expect(active.bindings).toContainEqual(expect.objectContaining({ agentId: "stellar-weekly", workspaceId: "platform", state: "ready" }));
    const matchingCalls = active.calls.filter(({ sessionId }) => sessionId === session.id);
    expect(matchingCalls).toEqual([
      expect.objectContaining({ workspaceId: "platform", direction: "outbound", status: "succeeded", session, traceId: expect.any(String) }),
      expect.objectContaining({ workspaceId: "platform", direction: "inbound", status: "succeeded", session }),
    ]);
    expect((await call("connect/traces/" + matchingCalls[0].traceId)).status).toBe(200);
    const otherAdmin = await signIn("stellar-admin");
    expect((await channel("dingtalk", otherAdmin)).calls.find(({ sessionId }) => sessionId === session.id)).not.toHaveProperty("session");
    expect((await call("works/sessions/" + session.id, "GET", undefined, "", otherAdmin)).status).toBe(404);

    expect((await call(policy, "PATCH", { workspaceIds: ["design"] })).status).toBe(200);
    const platform: WorksChannelCatalog = (await (await call(works)).json()).data;
    expect(platform.authorizedKinds).not.toContain("dingtalk");
    expect(platform.connections).toContainEqual(expect.objectContaining({ id, state: "revoked" }));
    expect((await call(connections + "/" + id + "/probe", "POST")).status).toBe(403);
    const detail = (await (await call(works + "/stellar-weekly")).json()).data;
    expect(detail.bound).toContainEqual(expect.objectContaining({ id, state: "revoked" }));
    expect((await call(binding + "/simulate", "POST", { text: "再查一次" })).status).toBe(403);
    expect((await channel("dingtalk")).calls).toContainEqual(expect.objectContaining({
      connectionName: "平台发布联调", direction: "inbound", status: "blocked", error: expect.objectContaining({ code: "CHANNEL_NOT_AUTHORIZED" }),
    }));
    expect((await call("works/sessions/" + session.id)).status).toBe(200);
    expect((await call(policy, "PATCH", { workspaceIds: ["platform", "design"] })).status).toBe(200);
    expect((await channel("dingtalk")).bindings).toContainEqual(expect.objectContaining({ agentId: "stellar-weekly", state: "ready" }));
  });

  it("rotates expired credentials in Works and applies short-code identity to private messages", async () => {
    const expired = connections + "/stellar-wecom-release";
    expect((await (await call(expired + "/probe", "POST")).json()).data.status).toBe("expired");
    expect((await call(expired, "PATCH", { credentials: { clientId: "aibot_MOCK_R48C", secret: "mock-new-im-secret" } })).status).toBe(200);
    const updated: WorksChannelCatalog = (await (await call(works)).json()).data;
    expect(updated.connections.find(({ id }) => id === "stellar-wecom-release")).toMatchObject({
      state: "unverified", configuration: { clientIdHint: "aibo••••R48C" },
    });
    expect((await (await call(expired + "/probe", "POST")).json()).data.status).toBe("healthy");
    expect((await call(expired, "PATCH", { enabled: false, description: "更新后的发布值守用途。" })).status).toBe(200);
    expect((await channel("wecom")).bindings).toContainEqual(expect.objectContaining({ connectionId: "stellar-wecom-release", state: "disabled" }));

    const binding = works + "/stellar-ticket-digest/stellar-ding-service";
    expect((await call(binding, "PATCH", { directMessages: "linked_identity" })).status).toBe(200);
    expect((await call(binding + "/simulate", "POST", { text: "请核对 SUP-481" })).status).toBe(403);
    const challenge = (await (await call(identities + "/stellar-ding-service/code", "POST")).json()).data;
    expect((await call(identities, "POST", { code: challenge.code }, "workspaceId=design")).status).toBe(400);
    expect((await call(identities, "POST", { code: challenge.code })).status).toBe(200);
    expect((await call(identities, "POST", { code: challenge.code })).status).toBe(400);
    const receipt = await call(binding + "/simulate", "POST", { text: "请核对 SUP-481" });
    expect(receipt.status).toBe(200);
    expect((await receipt.json()).data.reply).toContain("陆遥");
    expect((await call(connect + "/types/dingtalk", "PATCH", { enabled: false })).status).toBe(200);
    expect(await channel("dingtalk")).toMatchObject({ enabled: false, workspaceIds: ["platform"] });
    expect((await call(binding + "/simulate", "POST", { text: "再查一次" })).status).toBe(403);
  });

  it("migrates older workspace grants and real sessions without reactivating a revoked robot", async () => {
    const simulated = await call(works + "/stellar-ticket-digest/stellar-ding-service/simulate", "POST", { text: "迁移前的工单查询" });
    expect(simulated.status).toBe(200);
    const { session } = (await simulated.json()).data;
    const oldConnection = {
      id: "legacy-ding", kind: "dingtalk", name: "旧机器人", description: "", enabled: true, clientIdHint: "ding••••2026",
      credentialUpdatedAt: "2026-11-01T02:30:00.000Z", createdBy: "恒星管理员",
    };
    saveRecord("tenant:stellar", "enterpriseChannels", { ...oldConnection, workspaceIds: ["platform"] });
    saveRecord("tenant:stellar", "enterpriseChannels", { ...oldConnection, id: "legacy-design-ding", workspaceIds: ["design"] });
    saveRecord("stellar/design", "worksChannelBindings", {
      id: oldConnection.id, agentId: "stellar-design-review", boundAt: "2026-11-02T02:30:00.000Z", directMessages: "workspace",
    });
    const previous = database();
    previous.exec(`
      DELETE FROM records WHERE collection = 'enterpriseChannels' AND scope NOT LIKE 'tenant:%';
      DELETE FROM records WHERE collection IN ('enterpriseChannelTypes', 'enterpriseChannelCalls');
      UPDATE metadata SET value = '13' WHERE key = 'seed-version';
    `);
    saveRecord("tenant:stellar", "enterpriseChannelTypes", { id: "wecom", enabled: false });
    previous.close();
    state.zentrixMockDatabase = new DatabaseSync(join(directory, "prototype.sqlite"));

    const ding = await channel("dingtalk");
    expect(ding.workspaceIds).toEqual(["platform", "design"]);
    expect(ding.bindings).toContainEqual(expect.objectContaining({ connectionId: oldConnection.id, workspaceId: "design", state: "disabled" }));
    expect(ding.calls.filter(({ sessionId }) => sessionId === session.id)).toEqual([
      expect.objectContaining({ direction: "outbound", traceId: expect.any(String) }),
      expect.objectContaining({ direction: "inbound" }),
    ]);
    expect(await channel("wecom")).toMatchObject({ enabled: false, workspaceIds: ["platform"] });
  });
});

describe("Works scheduled tasks", () => {
  const path = "works/scheduled-tasks";

  async function task(id: string, query = "", cookie = adminCookie): Promise<WorksTaskDetail> {
    const response = await call(path + "/" + id, "GET", undefined, query, cookie);
    expect(response.status).toBe(200);
    return (await response.json()).data;
  }

  it("plans weekday and weekly occurrences in the displayed time zone", () => {
    expect(nextWorksTaskRuns({ frequency: "weekdays", time: "09:00", days: [] }, "2026-12-04T01:00:00.000Z")).toEqual([
      "2026-12-07T01:00:00.000Z", "2026-12-08T01:00:00.000Z", "2026-12-09T01:00:00.000Z",
    ]);
    expect(nextWorksTaskRuns({ frequency: "weekly", time: "19:00", days: [3, 7] }, "2026-12-30T11:00:00.000Z", 2)).toEqual([
      "2027-01-03T11:00:00.000Z", "2027-01-06T11:00:00.000Z",
    ]);
  });

  it("persists one workspace plan with owner and administrator permissions", async () => {
    const member = await signIn("stellar-user");
    const input = {
      name: "测试周报任务", agentId: "stellar-weekly", instructions: "整理进度和风险。\n按工作流生成周报。",
      schedule: { frequency: "weekly", time: "09:00", days: [1, 3] },
    };
    const created = await call(path, "POST", input, "", member);
    expect(created.status).toBe(200);
    const { id } = (await created.json()).data;
    const list = (await (await call(path, "GET", undefined, "", member)).json()).data;
    expect(list.tasks).toContainEqual(expect.objectContaining({ id, name: input.name, owned: true, description: "整理进度和风险。" }));
    const adminList = (await (await call(path)).json()).data;
    expect(adminList.tasks.find((entry: { id: string }) => entry.id === id)).not.toHaveProperty("description");
    const agent = (await (await call("works/agents/stellar-weekly/information", "GET", undefined, "", member)).json()).data;
    expect(agent.automations).toContainEqual(expect.objectContaining({ id, description: input.instructions }));
    const adminView = await task(id);
    expect(adminView.instructions).toBeUndefined();
    expect(adminView.description).toBeUndefined();
    expect(adminView.runs).toEqual([]);
    expect(adminView.permissions).toMatchObject({ edit: false, run: false, toggle: true });
    expect((await call(path + "/" + id, "GET", undefined, "workspaceId=design", member)).status).toBe(404);
    expect((await task(id, "scenario=readonly", member)).permissions)
      .toEqual({ edit: false, toggle: false, run: false, simulate: false });
    expect((await call(path + "/" + id, "PATCH", { action: "pause" }, "scenario=readonly", member)).status).toBe(403);
    expect((await call(path + "/" + id, "PATCH", { action: "pause" })).status).toBe(200);
    expect((await task(id, "", member)).nextRunAt).toBeUndefined();
    expect((await call(path + "/" + id + "/runs", "POST", { trigger: "manual", requestId: crypto.randomUUID() }, "", member)).status).toBe(409);
    expect((await call(path + "/" + id, "PATCH", { action: "resume" }, "", member)).status).toBe(200);
    expect((await task(id, "", member)).nextRunAt).toBeTruthy();
  });

  it("deduplicates a simulated time slot and retains private results, artifacts, and the executed configuration", async () => {
    const id = "workday-ticket-briefing";
    const start = Date.now();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(start);
      const before = await task(id);
      const scheduledAt = before.simulationTime!;
      const payload = { trigger: "scheduled", scheduledAt, scenario: "collaboration" };
      const submissions = await Promise.all([call(path + "/" + id + "/runs", "POST", payload), call(path + "/" + id + "/runs", "POST", payload)]);
      const accepted = await Promise.all(submissions.map(async (response) => {
        expect(response.status).toBe(200);
        return (await response.json()).data;
      }));
      expect(accepted[0].id).toBe(accepted[1].id);
      expect(accepted.filter(({ reused }) => reused)).toHaveLength(1);
      expect((await task(id)).runs[0].status).toBe("queued");
      vi.setSystemTime(start + 500);
      expect((await task(id)).runs[0].status).toBe("running");
      vi.setSystemTime(start + 2000);
      const completed = await task(id);
      expect(completed.runs).toHaveLength(1);
      const [run] = completed.runs;
      expect(run).toMatchObject({ status: "success", scheduledAt, delivery: { status: "delivered" } });
      expect(run.snapshot.agentName).toBe("周度工单复盘助手");
      expect(run.steps).toHaveLength(3);
      expect(completed.nextRunAt).not.toBe(scheduledAt);
      const sessionPath = "works/sessions/" + run.session!.id;
      const session = await call(sessionPath);
      expect(session.status).toBe(200);
      expect((await session.json()).data).toMatchObject({ tools: [], badge: "定时任务", messages: expect.arrayContaining([
        expect.objectContaining({ role: "assistant", text: expect.stringContaining("模拟协作") }),
      ]) });
      const resultFile = (await fileSpace()).entries.find(({ id }) => id === run.artifact!.id);
      expect(resultFile?.origin?.session?.id).toBe(run.session!.id);
      expect(await (await call("works/files/" + run.artifact!.id + "/content")).text()).toContain("模拟协作");
      expect((await call("eval/traces/" + run.traceId)).status).toBe(200);
      const member = await signIn("stellar-user");
      expect((await call(sessionPath, "GET", undefined, "", member)).status).toBe(404);
      expect((await call("works/files/" + run.artifact!.id + "/content", "GET", undefined, "", member)).status).toBe(404);
      const edited = { action: "update", values: { name: before.name, instructions: "使用更新后的指令。", schedule: { ...before.schedule, time: "10:00" } } };
      expect((await call(path + "/" + id, "PATCH", edited)).status).toBe(200);
      const updated = await task(id);
      expect(updated.schedule.time).toBe("10:00");
      expect(updated.runs[0].snapshot.instructions).toBe(before.instructions);
      expect(updated.runs[0].snapshot.schedule.time).toBe(before.schedule.time);
    } finally {
      vi.useRealTimers();
    }
  });

  it("records blocked, undelivered, and skipped runs with the related user-facing outcomes", async () => {
    const id = "workday-ticket-briefing";
    const start = Date.now();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(start);
      const trigger = async (scenario: string) => {
        const scheduledAt = (await task(id)).simulationTime;
        const response = await call(path + "/" + id + "/runs", "POST", { trigger: "scheduled", scheduledAt, scenario });
        expect(response.status).toBe(200);
      };
      expect((await call("products/trials", "PATCH", { product: "shield" })).status).toBe(200);
      await trigger("shield");
      vi.setSystemTime(start + 2000);
      const shield = (await task(id)).runs[0];
      expect(shield.status).toBe("failed");
      expect(shield.reason).toContain("已拦截");
      expect(shield.session).toBeUndefined();
      const audits = (await (await call("shield/audits")).json()).data;
      expect(audits).toContainEqual(expect.objectContaining({ outcome: "blocked", workspaceId: "platform" }));
      await trigger("delivery_failure");
      vi.setSystemTime(start + 4000);
      const delivery = (await task(id)).runs[0];
      expect(delivery).toMatchObject({ status: "success", delivery: { status: "failed" } });
      expect(delivery.artifact).toBeDefined();
      expect((await call("works/agents/stellar-ticket-digest/information", "PATCH", { action: "disable" })).status).toBe(200);
      const disabled = await task(id);
      expect(disabled.permissions.run).toBe(false);
      expect(disabled.blocker).toContain("等待启动智能体");
      await trigger("normal");
      expect((await task(id)).runs[0]).toMatchObject({ status: "skipped", reason: "等待启动智能体。" });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("prototype mock API", () => {
  it("records Playground parameters and capped usage in the calling workspace", async () => {
    const member = await signIn("stellar-user");
    const parameters = { temperature: 0.3, top_p: 0.6, max_tokens: 8 };
    const body = {
      kind: "model", resourceId: "haiku-5.5", workspaceId: "design", prompt: "简述设计协作进度。", parameters,
    } satisfies ConnectDemoCallInput;
    const response = await call("connect/demo-calls", "POST", body, "workspaceId=design", member);
    expect(response.status).toBe(200);
    const result: ConnectDemoCallResult = (await response.json()).data;
    expect(result).toMatchObject({ target: "Haiku 5.5", status: "success", parameters, tokens: Math.ceil(body.prompt.length / 3) + 8 });
    expect(result.text).toHaveLength(24);

    const log = await call(`connect/my-requests/${result.requestId}`, "GET", undefined, "workspaceId=design", member);
    expect(log.status).toBe(200);
    const entry: ConnectRequestLogEntry = (await log.json()).data;
    expect(entry).toMatchObject({
      workspaceId: "design", inputMessage: body.prompt, outputMessage: result.text,
      calls: [{ modelId: body.resourceId, tokens: result.tokens }],
    });

    const trace = await call(`eval/traces/${entry.traceId}`, "GET", undefined, "workspaceId=design");
    expect(trace.status).toBe(200);
    expect((await trace.json()).data).toMatchObject({
      workspaceId: "design",
      data: { spans: [{
        attributes: {
          "gen_ai.request.temperature": 0.3,
          "gen_ai.request.top_p": 0.6,
          "gen_ai.request.max_tokens": 8,
        },
        usage: { outputTokens: 8 },
      }] },
    });
    expect((await call("connect/demo-calls", "POST", { ...body, parameters: { ...parameters, max_tokens: 0 } }, "workspaceId=design", member)).status).toBe(400);
  });

  it("shares Connect distribution, demo calls, and revocation across member, Works, and tenant views", async () => {
    const [manager, member, designer] = await Promise.all([signIn("stellar-admin"), signIn("stellar-user"), signIn("stellar-designer")]);
    const model = "sonnet-5.5";
    const mcp = "service-desk";
    const modelPath = `connect/models/${model}`;
    const mcpPath = `connect/mcp/${mcp}`;
    const platform = "workspaceId=platform";
    const design = "workspaceId=design";
    const personal = async (cookie: string, query = ""): Promise<ConnectMyResources> =>
      (await (await call("connect/my-resources", "GET", undefined, query, cookie)).json()).data;
    const demoCall = async (body: ConnectDemoCallInput): Promise<ConnectDemoCallResult> => {
      const response = await call("connect/demo-calls", "POST", body, "deployment=private", member);
      expect(response.status).toBe(200);
      return (await response.json()).data;
    };
    const credentials = async (body: object): Promise<ConnectCredentialResult> => {
      const response = await call("connect/my-credentials", "POST", body, "", member);
      expect(response.status).toBe(200);
      return (await response.json()).data;
    };

    expect((await call(modelPath, "PATCH", { published: false }, "", manager)).status).toBe(200);
    expect((await personal(member)).models.find(({ id }) => id === model)).toBeUndefined();
    expect((await call(`connect/my-resources/model/${model}`, "GET", undefined, "", member)).status).toBe(404);
    expect((await call(modelPath, "PATCH", {
      published: true, distributionTargets: [{ targetType: "workspace", targetId: "platform" }],
    }, "", manager)).status).toBe(200);
    expect((await call(mcpPath, "PATCH", { distributionTargets: [
      { targetType: "user", targetId: "stellar-user" }, { targetType: "workspace", targetId: "quality" },
    ] }, "", manager)).status).toBe(200);
    const memberView = await personal(member, design);
    expect(memberView.models.find(({ id }) => id === model)?.access).toMatchObject({
      workspaces: [{ id: "platform", label: "平台工程" }],
      sources: [{ name: "直接分发", target: { targetType: "workspace", targetId: "platform" } }],
    });
    expect(memberView.mcp.find(({ id }) => id === mcp)?.access.sources[0].target.targetId).toBe("stellar-user");
    expect((await personal(designer)).models.find(({ id }) => id === model)).toBeUndefined();
    expect((await personal(designer)).mcp.find(({ id }) => id === mcp)).toBeUndefined();
    for (const [path, kind] of [[modelPath, "models"], [mcpPath, "mcp"]] as const) {
      expect((await call(path, "GET", undefined, design, designer)).status).toBe(404);
      const catalog = await call(`connect/${kind}`, "GET", undefined, design, member);
      expect((await catalog.json()).data).toEqual(memberView[kind]);
    }
    const personalMcp = (await (await call(mcpPath, "GET", undefined, design, member)).json()).data;
    expect(personalMcp.access.sources[0].target.targetId).toBe("stellar-user");
    for (const field of ["distribution", "visibility", "endpointDisplay", "credentialsConfigured", "usage"]) {
      expect(personalMcp).not.toHaveProperty(field);
    }
    expect(personalMcp.access.sources).toHaveLength(1);
    expect((await (await call(mcpPath, "GET", undefined, design, manager)).json()).data.distribution.targets).toHaveLength(2);
    expect((await call(`works/apps/${mcp}`, "GET", undefined, platform, member)).status).toBe(200);
    expect((await call("connect/my-resources", "GET", undefined, "tenantId=polaris&workspaceId=research", member)).status).toBe(403);

    const modelCall = { kind: "model", resourceId: model, workspaceId: "platform", prompt: "总结本周任务。" } as const;
    expect((await demoCall({ ...modelCall, credentialId: "key-weekly" })).errorCode).toBe("MODEL_NOT_ON_KEY");
    expect((await demoCall({ ...modelCall, credentialId: "key-quota-sample" })).errorCode).toBe("TOKEN_QUOTA_EXHAUSTED");
    const trial = await demoCall(modelCall);
    expect(trial).toMatchObject({ status: "success", target: "Sonnet 5.5" });
    const api = await demoCall({ ...modelCall, credentialId: "key-platform" });
    expect(api.status).toBe("success");

    const mcpCall = { kind: "mcp", resourceId: mcp, workspaceId: "platform", toolName: "get_ticket" } as const;
    expect((await demoCall({ ...mcpCall, credentialId: "mcp-expired-sample" })).errorCode).toBe("CREDENTIAL_EXPIRED");
    expect((await demoCall(mcpCall)).errorCode).toBe("MCP_AUTHORIZATION_REQUIRED");
    await credentials({ action: "authorize", resourceId: mcp, workspaceId: "platform" });
    const token = await credentials({ action: "issue", resourceId: mcp, workspaceId: "platform", hours: 8 });
    expect(token.configuration).toContain("https://gateway.zentrix.example/mcp/service-desk");
    const tool = await demoCall({ ...mcpCall, credentialId: token.credential.id });
    expect(tool).toMatchObject({ status: "success", target: "客服服务台 / get_ticket" });
    const toolLog = await call(`connect/my-requests/${tool.requestId}`, "GET", undefined, "", member);
    const entry: ConnectRequestLogEntry = (await toolLog.json()).data;
    expect(entry.calls).toMatchObject([{ kind: "mcp", target: "客服服务台 / get_ticket", status: "success" }]);
    expect((await call(`connect/my-requests/${tool.requestId}`, "GET", undefined, "", designer)).status).toBe(404);
    expect((await call(`connect/requests/${tool.requestId}`, "GET", undefined, "", manager)).status).toBe(200);
    expect((await call(`eval/traces/${entry.traceId}`, "GET", undefined, "deployment=private", member)).status).toBe(403);

    expect((await call(modelPath, "PATCH", { distributionTargets: [] }, "", manager)).status).toBe(200);
    expect((await call(mcpPath, "PATCH", { published: false }, "", manager)).status).toBe(200);
    expect((await demoCall({ ...modelCall, credentialId: "key-platform" })).errorCode).toBe("MODEL_OUTSIDE_OWNER_SCOPE");
    expect((await demoCall({ ...mcpCall, credentialId: token.credential.id })).status).toBe("failed");
    expect((await call(`works/apps/${mcp}`, "GET", undefined, platform, member)).status).toBe(404);
    expect((await personal(member)).mcp.find(({ id }) => id === mcp)).toBeUndefined();
    expect((await call(`connect/my-requests/${trial.requestId}`, "GET", undefined, "", member)).status).toBe(200);
  });

  it("links a personal demo key application to tenant review and rejects approval after a grant changes", async () => {
    const [member, manager] = await Promise.all([signIn("stellar-user"), signIn("stellar-admin")]);
    const apply = async (name: string): Promise<ConnectCredentialResult> => {
      const response = await call("connect/my-credentials", "POST", {
        action: "apply", name, purpose: "客服联调", workspaceId: "platform", modelIds: ["sonnet-5.5"],
      }, "", member);
      expect(response.status).toBe(200);
      return (await response.json()).data;
    };
    const first = await apply("联调密钥");
    expect(first.credential).toMatchObject({ status: "pending", resourceNames: ["Sonnet 5.5"] });
    expect((await apply("联调密钥")).credential.id).toBe(first.credential.id);
    const path = `connect/credential-review/${first.credential.id}`;
    expect((await call(path, "PATCH", { action: "approve" }, "", member)).status).toBe(403);
    expect((await (await call(path, "PATCH", { action: "approve" }, "", manager)).json()).data).toMatchObject({ status: "active" });

    const second = await apply("待复核密钥");
    expect((await call("connect/models/sonnet-5.5", "PATCH", { distributionTargets: [] }, "", manager)).status).toBe(200);
    const secondPath = `connect/credential-review/${second.credential.id}`;
    expect((await call(secondPath, "PATCH", { action: "approve" }, "", manager)).status).toBe(409);
    expect((await (await call(secondPath, "PATCH", { action: "reject", note: "模型分发已撤回。" }, "", manager)).json()).data)
      .toMatchObject({ status: "rejected", reviewNote: "模型分发已撤回。" });
  });

  it("keeps overlapping model grants and excludes scheduled and expired targets", async () => {
    const [manager, member] = await Promise.all([signIn("stellar-admin"), signIn("stellar-user")]);
    const detailPath = "connect/my-resources/model/sonnet-5.5";
    const modelPath = "connect/models/sonnet-5.5";
    const groupPath = "connect/model-services/sonnet-demo";
    const groupTarget = { targetType: "workspace", targetId: "platform" };
    const before = new Date(Date.now() - 86_400_000).toISOString();
    const after = new Date(Date.now() + 86_400_000).toISOString();
    const change = (path: string, target: object[]) => call(path, "PATCH", { distributionTargets: target }, "", manager);
    const detail = () => call(detailPath, "GET", undefined, "", member);

    expect((await change(groupPath, [{ ...groupTarget, effectiveFrom: after }])).status).toBe(200);
    expect((await (await detail()).json()).data.access.sources.map(({ name }: { name: string }) => name)).toEqual(["直接分发"]);
    expect((await change(groupPath, [{ ...groupTarget, effectiveFrom: before, effectiveUntil: after }])).status).toBe(200);
    expect((await (await detail()).json()).data.access.sources.map(({ name }: { name: string }) => name)).toEqual(["直接分发", "Sonnet 联调分组"]);
    expect((await change(modelPath, [])).status).toBe(200);
    expect((await detail()).status).toBe(200);
    expect((await change(groupPath, [{ ...groupTarget, effectiveUntil: before }])).status).toBe(200);
    expect((await detail()).status).toBe(404);
  });

  it("resolves the published Connect chat models for the current Works workspace", async () => {
    const member = await signIn("stellar-user");
    async function available(workspaceId: string) {
      const response = await call("works/models", "GET", undefined, `workspaceId=${workspaceId}`, member);
      expect(response.status).toBe(200);
      return (await response.json()).data as WorksModelOptions;
    }
    const platform = await available("platform");
    expect(platform.workspaceLabel).toBe("平台工程");
    expect(platform.models).toContainEqual(expect.objectContaining({ id: "sonnet-5.5", vendor: "Anthropic" }));
    expect(platform.models).toContainEqual(expect.objectContaining({ id: "qwen-vl-max", vendor: "Alibaba Cloud" }));
    expect(platform.models.map(model => model.id)).not.toContain("opus-5.5");
    expect(platform.models.map(model => model.id)).not.toContain("text-embedding-3-large");
    expect((await available("design")).models.map(model => model.id)).toContain("opus-5.5");
    expect((await available("design")).models.map(model => model.id)).not.toContain("sonnet-5.5");

    const modelPath = "connect/models/gpt-4-1";
    const stellarAdmin = await signIn("stellar-admin");
    expect((await call(modelPath, "PATCH", { directWorkspaceIds: ["research"] }, "", stellarAdmin)).status).toBe(400);
    expect((await call(modelPath, "PATCH", { directDistribution: true, directWorkspaceIds: ["design"], vendor: "Model Brand" }, "", stellarAdmin)).status).toBe(200);
    expect((await available("design")).models.filter(model => model.id === "gpt-4-1")).toEqual([
      expect.objectContaining({ vendor: "Model Brand", provider: "OpenAI" }),
    ]);
    expect((await call("connect/model-services/default", "PATCH", { workspaceIds: ["design"] }, "", stellarAdmin)).status).toBe(200);
    expect((await available("platform")).models.map(model => model.id)).not.toContain("gpt-4-1");
    expect((await call(modelPath, "PATCH", { directDistribution: false }, "", stellarAdmin)).status).toBe(200);
    expect((await available("design")).models.map(model => model.id)).toContain("gpt-4-1");
    expect((await call(modelPath, "PATCH", { published: false }, "", stellarAdmin)).status).toBe(200);
    expect((await available("design")).models.map(model => model.id)).not.toContain("gpt-4-1");
  });

  it("saves the Works quick model list by account and workspace, including an empty list", async () => {
    const member = await signIn("stellar-user");
    const read = async (query = "", cookie = member) => (await (await call("works/models", "GET", undefined, query, cookie)).json()).data as WorksModelOptions;
    expect((await read()).visibleModelIds).toBeNull();
    const change = { visibleModelIds: ["qwen-vl-max", "gpt-4-1", "gpt-4-1", "text-embedding-3-large", "opus-5.5"] };
    expect((await call("works/models", "PATCH", change, "", member)).status).toBe(200);
    expect((await read()).visibleModelIds).toEqual(["qwen-vl-max", "gpt-4-1"]);
    expect((await read("workspaceId=design")).visibleModelIds).toBeNull();
    expect((await read("", adminCookie)).visibleModelIds).toBeNull();
    expect((await call("works/models", "PATCH", { visibleModelIds: [] }, "workspaceId=design", member)).status).toBe(200);
    expect((await read("workspaceId=design")).visibleModelIds).toEqual([]);
    expect((await call("works/models", "PATCH", { visibleModelIds: [] }, "scenario=readonly", member)).status).toBe(403);
    expect((await read()).visibleModelIds).toEqual(["qwen-vl-max", "gpt-4-1"]);
  });

  it("rejects a revoked model before writing a Works turn or creating a new session", async () => {
    const member = await signIn("stellar-user");
    const sessionPath = "works/sessions/stale-model-test";
    const base = { agentId: "stellar-knowledge", messages: [], initialModelId: "sonnet-5.5" };
    expect((await call("works/sessions", "POST", { ...base, id: "stale-model-test" }, "", member)).status).toBe(200);
    expect((await call("connect/models/sonnet-5.5", "PATCH", { directWorkspaceIds: ["design"] })).status).toBe(200);
    const rejected = await call(`${sessionPath}/runs`, "POST", { id: "no-reply", parentId: "draft", prompt: "draft", modelId: "sonnet-5.5" }, "", member);
    expect(rejected.status).toBe(403);
    expect((await rejected.json()).error.code).toBe("MODEL_UNAVAILABLE");
    expect((await (await call(sessionPath, "GET", undefined, "", member)).json()).data.messages).toEqual([]);
    expect((await call("connect/traces/tr-req-works-no-reply")).status).toBe(404);
    expect((await call("works/sessions", "POST", { ...base, id: "rejected-new-session" }, "", member)).status).toBe(403);
    expect((await call("works/sessions/rejected-new-session", "GET", undefined, "", member)).status).toBe(404);
  });

  it("keeps file content and folders consistent across upload, move, and recovery", async () => {
    const command = (data: object) => call("works/files", "POST", data);
    const folder = await command({ action: "createFolder", parentId: null, name: "测试归档" });
    const [folderId] = (await folder.json()).data.ids;
    const destination = await command({ action: "createFolder", parentId: null, name: "复核资料" });
    const [destinationId] = (await destination.json()).data.ids;
    const form = new FormData();
    form.set("parentId", folderId);
    form.append("file", new File(["状态,数量\n待确认,3\n"], "交付记录.csv", { type: "text/csv" }));
    const upload = await call("works/files", "POST", form);
    expect(upload.status).toBe(200);
    const [id] = (await upload.json()).data.ids;
    const file = (await fileSpace()).entries.find((item) => item.id === id);
    expect(file).toMatchObject({ mimeType: "text/csv", path: "/测试归档/交付记录.csv", space: "shared" });
    expect(file).not.toHaveProperty("content");
    const readContent = () => call(`works/files/${id}/content`);
    expect(await (await readContent()).text()).toBe("状态,数量\n待确认,3\n");

    const badUpload = new FormData();
    badUpload.set("parentId", folderId);
    badUpload.append("file", new File(["new"], "先写入.txt"));
    badUpload.append("file", new File(["duplicate"], "交付记录.csv"));
    expect((await call("works/files", "POST", badUpload)).status).toBe(409);
    expect((await fileSpace()).entries.some((item) => item.name === "先写入.txt")).toBe(false);
    expect((await command({ action: "move", ids: [folderId], parentId: folderId })).status).toBe(409);
    expect((await command({ action: "rename", id, name: "交付记录-v2.csv" })).status).toBe(200);
    expect((await command({ action: "move", ids: [id], parentId: destinationId })).status).toBe(200);
    expect((await command({ action: "trash", ids: [destinationId] })).status).toBe(200);
    expect((await readContent()).status).toBe(404);
    expect((await fileSpace()).entries.some((entry) => entry.id === id)).toBe(false);
    expect((await command({ action: "restore", ids: [destinationId] })).status).toBe(200);
    expect((await fileSpace()).entries.find((entry) => entry.id === id)?.path).toBe("/复核资料/交付记录-v2.csv");
    expect(await (await readContent()).text()).toBe("状态,数量\n待确认,3\n");
  });

  it("browses the selected agent's directory and reads files in its workspace", async () => {
    const agentId = "stellar-design-review";
    const scope = "workspaceId=design";
    const data = await fileSpace(adminCookie, scope);
    const workspaceItems = buildWorksFileItems(data, "agent");
    expect(workspaceItems.filter((item) => item.parentId === null).map(({ id }) => id)).toContain(`agent-root:${agentId}`);

    const items = buildWorksFileItems(data, "agent", agentId);
    const rootFolders = items.filter((item) => item.kind === "folder" && item.parentId === null);
    expect(rootFolders.map(({ name }) => name)).toEqual(["reviews"]);
    const files = items.filter((item) => item.kind === "file");
    expect(files.map(({ data }) => [data?.space, data?.origin?.agentId])).toEqual([["agent", agentId]]);
    expect(files[0]).toMatchObject({ name: "navigation-checklist.md", parentId: rootFolders[0].id });
    const contentPath = `works/files/${files[0].id}/content`;
    expect(await (await call(contentPath, "GET", undefined, scope)).text()).toContain("# 导航验收");
    expect((await call(contentPath)).status).toBe(404);
  });

  it("filters artifacts and stars by viewer and archives only an accessible source", async () => {
    const member = await signIn("stellar-user");
    const [memberSpace, adminSpace, designSpace] = await Promise.all([fileSpace(member), fileSpace(), fileSpace(member, "workspaceId=design")]);
    const privateArtifact = memberSpace.entries.find((entry) => entry.origin?.session?.id === "demo-engineering-weekly")!;
    expect(privateArtifact.space).toBe("artifact");
    expect(adminSpace.entries.some((entry) => entry.id === privateArtifact.id)).toBe(false);
    expect(designSpace.entries.some((entry) => entry.id === "drive-handoff")).toBe(false);
    expect(designSpace.entries).toContainEqual(expect.objectContaining({ id: "drive-design-index" }));
    expect((await call(`works/files/${privateArtifact.id}/content`)).status).toBe(404);
    expect((await call(`works/files/${privateArtifact.id}/content`, "GET", undefined, "workspaceId=design", member)).status).toBe(404);

    const archive = { action: "archive", id: privateArtifact.id, parentId: "drive-team" };
    expect((await call("works/files", "POST", archive)).status).toBe(404);
    const copied = await call("works/files", "POST", archive, "", member);
    expect(copied.status).toBe(200);
    const [copyId] = (await copied.json()).data.ids;
    expect((await fileSpace(member)).entries.find(({ id }) => id === copyId)).toMatchObject({ space: "shared", origin: privateArtifact.origin });
    const visibleCopy = (await fileSpace()).entries.find(({ id }) => id === copyId);
    expect(visibleCopy).toMatchObject({ parentId: "drive-team", name: privateArtifact.name });
    expect(visibleCopy).not.toHaveProperty("origin");
    const copyText = await (await call(`works/files/${copyId}/content`)).text();
    const originalText = await (await call(`works/files/${privateArtifact.id}/content`, "GET", undefined, "", member)).text();
    expect(copyText).toBe(originalText);

    const star = { action: "star", id: copyId, starred: true };
    expect((await call("works/files", "POST", star, "scenario=readonly", member)).status).toBe(403);
    expect((await call("works/files", "POST", star, "", member)).status).toBe(200);
    expect((await fileSpace(member)).entries.find(({ id }) => id === copyId)?.starred).toBe(true);
    expect((await fileSpace()).entries.find(({ id }) => id === copyId)?.starred).toBe(false);
  });

  it("adds the new designer to a v17 database without restoring removed directory accounts", async () => {
    const db = database();
    const scope = "tenant:stellar";
    const adminId = memberIdForAccount("stellar-admin");
    const designerId = memberIdForAccount("stellar-designer");
    db.prepare("DELETE FROM records WHERE scope = ? AND collection = 'members' AND id IN (?, ?)").run(scope, adminId, designerId);
    db.prepare("DELETE FROM records WHERE scope = 'tenant:polaris' AND collection = 'members' AND id = 'polaris-researcher'").run();
    db.prepare("UPDATE records SET payload = json_set(payload, '$.status', 'suspended') WHERE scope = ? AND collection = 'members' AND id = ?")
      .run(scope, memberIdForAccount("stellar-user"));
    db.prepare("UPDATE metadata SET value = '17' WHERE key = 'seed-version'").run();
    db.close();
    delete state.zentrixMockDatabase;

    const member = database().prepare("SELECT json_extract(payload, '$.status') AS status FROM records WHERE scope = ? AND collection = 'members' AND id = ?");
    expect(member.get(scope, adminId)).toBeUndefined();
    expect(member.get("tenant:polaris", "polaris-researcher")).toBeUndefined();
    expect(member.get(scope, memberIdForAccount("stellar-user"))?.status).toBe("suspended");
    expect(member.get(scope, designerId)?.status).toBe("active");
    expect(await signIn("stellar-designer")).toBeTruthy();
  });

  it("migrates a cached v2 database after a module reload and preserves existing Works data", async () => {
    const previous = database();
    previous.exec(`
      DELETE FROM records WHERE collection IN ('agents', 'skills', 'routingRules', 'routingLimits', 'modelProviders') OR (collection = 'mcp' AND scope LIKE 'tenant:%');
      DELETE FROM records WHERE collection = 'sessions' AND id LIKE 'demo-%';
      DELETE FROM records WHERE scope = 'tenant:stellar' AND (
        (collection = 'requests' AND id LIKE 'req-demo-history-%') OR (collection = 'traces' AND id LIKE 'tr-req-demo-history-%')
      );
      UPDATE records SET payload = json_remove(payload, '$.source', '$.agentName', '$.ownerId')
        WHERE scope = 'tenant:stellar' AND collection = 'requests';
      UPDATE metadata SET value = '2' WHERE key = 'seed-version';
    `);
    saveRecord("stellar/platform", "mcp", { id: "legacy-app", name: "已有应用", status: "enabled", visibility: "所有用户" });
    saveRecord("stellar/platform", "sessions", { id: "legacy-session", title: "已有会话" });
    saveRecord("stellar/quality", "sessions", { id: "legacy-without-agent", title: "待归档的历史会话" });
    previous.close();
    const cached = new DatabaseSync(join(directory, "prototype.sqlite"));
    state.zentrixMockDatabase = cached;

    const [agents, apps, session, skills, orphan] = await Promise.all([
      call("works/agents"), call("works/apps"), call("works/sessions/legacy-session"), call("works/skills"),
      call("works/sessions/legacy-without-agent", "GET", undefined, "workspaceId=quality"),
    ]);
    expect((await agents.json()).data).toContainEqual(expect.objectContaining({ id: "stellar-knowledge" }));
    expect((await apps.json()).data).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "legacy-app" }), expect.objectContaining({ id: "feishu-suite" }),
    ]));
    expect((await session.json()).data).toMatchObject({ id: "legacy-session", title: "已有会话", agentId: "stellar-knowledge", agent: "知识问答助手" });
    expect(orphan.status).toBe(404);
    expect(cached.prepare("SELECT collection FROM records WHERE scope = 'stellar/quality' AND id = 'legacy-without-agent'").get()?.collection).toBe("legacy-sessions");
    expect(database()).toBe(cached);
    expect((await skills.json()).data).toContainEqual(expect.objectContaining({ id: "knowledge-search" }));
    expect(cached.prepare("SELECT value FROM metadata WHERE key = 'seed-version'").get()?.value).toBe("21");
    expect((await (await call(connectModelProvidersPath)).json()).data).toContainEqual(expect.objectContaining({ id: "openai-primary" }));
    expect((await (await call(routingPath)).json()).data.rules).toHaveLength(3);
    expect(await signIn("stellar-designer")).toBeTruthy();
    expect((await (await call("works/sessions/demo-knowledge-history-21")).json()).data)
      .toMatchObject({ agentId: "stellar-knowledge", title: "整理一份故障复盘提纲" });
    const member = await signIn("stellar-user");
    const personal = await call("connect/requests/req-gateway-001", "GET", undefined, "", member);
    expect(personal.status).toBe(200);
    expect((await personal.json()).data).toMatchObject({ source: "external-agent", agentName: "OpenClaw 研究助手" });
    const list = await call("connect/requests", "GET", undefined, "", member);
    const { data }: { data: ConnectRequestLogEntry[] } = await list.json();
    expect(data.flatMap(({ calls }) => calls)).toHaveLength(100);
  });

  it("adds the new demo records when upgrading v7 while keeping existing sessions and grants", async () => {
    const previous = database();
    previous.exec(`
      DELETE FROM records WHERE id IN ('demo-support-weekly', 'stellar-ticket-digest', 'service-desk', 'ticket-export-check');
      UPDATE metadata SET value = '7' WHERE key = 'seed-version';
    `);
    await call("connect/skills/knowledge-search", "PATCH", { distribution: { type: "workspaces", workspaceIds: ["design"] } });
    await call("works/sessions/works-theme", "PATCH", { title: "已改名的会话" });
    previous.close();
    delete state.zentrixMockDatabase;

    expect((await (await call("works/sessions/works-theme")).json()).data.title).toBe("已改名的会话");
    expect((await (await call("works/sessions/demo-support-weekly")).json()).data.agentId).toBe("stellar-ticket-digest");
    const skill = (await (await call("connect/skills/knowledge-search")).json()).data;
    expect(skill.distribution.targets).toEqual([{ targetType: "workspace", targetId: "design", displayName: "设计协作", status: "effective" }]);
  });

  it("adds multi-file skill packages to an existing v5 catalog and preserves distribution settings", async () => {
    const existingSkillPath = "connect/skills/knowledge-search";
    const grant = { type: "workspaces", workspaceIds: ["design"] };
    expect((await call(existingSkillPath, "PATCH", { installed: false, distribution: grant })).status).toBe(200);
    const previous = database();
    previous.exec(`
      DELETE FROM records WHERE collection = 'skills' AND id IN ('ticket-weekly-report', 'table-quality-audit');
      UPDATE metadata SET value = '5' WHERE key = 'seed-version';
    `);
    previous.close();
    state.zentrixMockDatabase = new DatabaseSync(join(directory, "prototype.sqlite"));

    const [connectWeekly, worksWeekly, worksAudit, existingSkill] = await Promise.all([
      call("connect/skills/ticket-weekly-report"),
      call("works/skills/ticket-weekly-report", "GET", undefined, "workspaceId=design"),
      call("works/skills/table-quality-audit"),
      call(existingSkillPath),
    ]);
    const weeklyFiles = (await connectWeekly.json()).data.files;
    expect(weeklyFiles.map(({ path }: { path: string }) => path)).toEqual([
      "SKILL.md", "scripts/summarize_tickets.py", "references/metric-definitions.md", "assets/examples/tickets.csv", "assets/weekly-report.md",
    ]);
    expect((await worksWeekly.json()).data.files).toEqual(weeklyFiles);
    const auditFiles = (await worksAudit.json()).data.files;
    expect(auditFiles).toHaveLength(7);
    expect(auditFiles).toContainEqual(expect.objectContaining({ path: "scripts/column_rules.py", content: expect.stringContaining("def check_value") }));
    expect((await call("works/skills/table-quality-audit", "GET", undefined, "workspaceId=design")).status).toBe(404);
    expect((await existingSkill.json()).data).toMatchObject({
      installed: false,
      distribution: { targets: [{ targetType: "workspace", targetId: "design" }] },
    });
  });

  it("scopes the unified Works catalog by visibility and tenant management permissions", async () => {
    const member = await signIn("stellar-user");
    const tenantAdmin = await signIn("stellar-admin");
    const worksAgents = (cookie: string, query = "") => call("works/agents", "GET", undefined, query, cookie);
    const platformAgents = (await (await worksAgents(member)).json()).data;
    expect(platformAgents.map(({ id }: { id: string }) => id)).toEqual(["stellar-knowledge", "stellar-weekly", "stellar-ticket-digest", "stellar-data-quality"]);
    expect(platformAgents).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "stellar-knowledge", channelTypes: ["飞书"] }),
      expect.objectContaining({ id: "stellar-weekly", channelTypes: [] }),
    ]));
    const designAgents = (await (await worksAgents(member, "workspaceId=design")).json()).data;
    expect(designAgents.map(({ id }: { id: string }) => id)).toEqual(["stellar-design-review", "stellar-research"]);

    const allAgents = (await (await worksAgents(tenantAdmin, "workspaceId=design")).json()).data;
    expect(allAgents.map(({ id }: { id: string }) => id)).toEqual([
      "stellar-knowledge", "stellar-weekly", "stellar-release", "stellar-design-review", "stellar-research", "stellar-ticket-digest", "stellar-data-quality",
    ]);
    const memberDetail = (await (await call("works/agents/stellar-knowledge", "GET", undefined, "", member)).json()).data;
    expect(memberDetail.allowedActions).toEqual([]);
    expect(memberDetail.events).toBeUndefined();
    expect((await call("works/agents/stellar-release", "GET", undefined, "", member)).status).toBe(404);
    expect((await call("works/agents/stellar-design-review", "GET", undefined, "", member)).status).toBe(404);
    expect((await call("works/agents/stellar-knowledge", "PATCH", { action: "stop" }, "scenario=error", member)).status).toBe(403);
    expect((await worksAgents(tenantAdmin, "tenantId=polaris&workspaceId=research")).status).toBe(403);
    expect((await call("works/agents/polaris-lab", "GET", undefined, "", tenantAdmin)).status).toBe(404);

    const northAgents = (await (await call("works/agents", "GET", undefined, "tenantId=polaris")).json()).data;
    expect(northAgents.map(({ id }: { id: string }) => id)).toEqual(["polaris-lab"]);
    expect((await (await worksAgents(member, "scenario=empty")).json()).data).toEqual([]);
  });

  it("projects agent information using its workspace, actual skill catalog and viewer permissions", async () => {
    const member = await signIn("stellar-user");
    const tenantAdmin = await signIn("stellar-admin");
    const path = "works/agents/stellar-knowledge/information";
    const read = async (cookie: string, workspace = "") => (await (await call(path, "GET", undefined, workspace, cookie)).json()).data;
    const memberInfo = await read(member);
    expect(memberInfo.access).toEqual({ canEdit: false, canManage: false });
    expect(memberInfo.agent.runtime).toMatchObject({ phase: "ready", allowedActions: [], chat: { canSend: true } });
    expect(memberInfo.audit).toBeUndefined();
    expect(memberInfo.mind.files.map(({ filename }: { filename: string }) => filename)).toEqual(["SOUL.md", "AGENTS.md", "IDENTITY.md", "USER.md"]);
    expect(memberInfo.channels.bound).toContainEqual(expect.objectContaining({ name: "飞书", channelReadiness: { status: "ready" } }));
    expect(memberInfo.capabilities.apps).toContainEqual(expect.objectContaining({ id: "feishu-suite", callCount: 2, lastCalledAt: "2026-11-30T02:43:00.443Z" }));
    const notion = memberInfo.capabilities.apps.find(({ id }: { id: string }) => id === "notion");
    expect(notion).toMatchObject({ brandIcon: "notion", callCount: 0 });
    expect(notion).not.toHaveProperty("lastCalledAt");
    expect(memberInfo.capabilities.skills).toContainEqual(expect.objectContaining({ name: "知识检索", version: "v3", catalogId: "knowledge-search", callCount: 0 }));
    const weeklyInfo = (await (await call("works/agents/stellar-weekly/information", "GET", undefined, "", member)).json()).data;
    expect(weeklyInfo.capabilities.apps).toContainEqual(expect.objectContaining({ id: "notion", callCount: 1, lastCalledAt: "2026-11-27T08:05:00.070Z" }));
    const ticketInfo = (await (await call("works/agents/stellar-ticket-digest/information", "GET", undefined, "", member)).json()).data;
    expect(ticketInfo.capabilities.apps).toContainEqual(expect.objectContaining({ id: "service-desk", callCount: 3, lastCalledAt: "2026-11-30T01:24:06.341Z" }));
    expect(ticketInfo.capabilities.skills).toContainEqual(expect.objectContaining({ id: "ticket-weekly-report", callCount: 1, lastCalledAt: "2026-11-30T01:20:19.065Z" }));
    expect((await call(path, "GET", undefined, "workspaceId=design", member)).status).toBe(404);

    saveRecord("stellar/platform", "sessions", { id: "private-usage", title: "成员私有会话", agentId: "stellar-knowledge", agentSessionOwnerId: "stellar-user",
      tools: [{ id: "private-usage-tool", kind: "tool", name: "notion.get_page", time: Date.parse("2026-11-30T08:00:00Z") }],
      messages: [{ role: "assistant", metrics: { inputTokens: 10, outputTokens: 5 }, startedAt: "2026-11-30T08:00:00Z" }] });
    const memberWithPrivateUsage = await read(member);
    expect(memberWithPrivateUsage.usage).toContainEqual(expect.objectContaining({ sessionId: "private-usage", llmCalls: 1, tokenInput: 10, tokenOutput: 5 }));
    expect(memberWithPrivateUsage.capabilities.apps).toContainEqual(expect.objectContaining({ id: "notion", callCount: 1, lastCalledAt: "2026-11-30T08:00:00.000Z" }));
    const adminInfo = await read(tenantAdmin, "workspaceId=design");
    expect(adminInfo.access).toEqual({ canEdit: true, canManage: true });
    expect(adminInfo.agent.workspaceId).toBe("platform");
    expect(adminInfo.audit).toContainEqual(expect.objectContaining({ action: "创建智能体" }));
    expect(adminInfo.usage).not.toContainEqual(expect.objectContaining({ sessionId: "private-usage" }));
    expect(adminInfo.capabilities.apps).toContainEqual(expect.objectContaining({ id: "notion", callCount: 0 }));
    expect((await read(tenantAdmin, "scenario=readonly")).agent.runtime).toMatchObject({ allowedActions: [], chat: { canSend: false } });
  });

  it("persists owner settings and runtime changes through the agent information endpoint", async () => {
    const member = await signIn("stellar-user");
    const tenantAdmin = await signIn("stellar-admin");
    const path = "works/agents/stellar-weekly/information";
    const patch = (body: unknown, cookie = member, query = "") => call(path, "PATCH", body, query, cookie);
    expect((await call("works/agents/stellar-knowledge/information", "PATCH", { description: "未经授权" }, "", member)).status).toBe(403);
    expect((await patch({ action: "disable" })).status).toBe(403);
    expect((await patch({ mindFile: { filename: "OTHER.md", content: "Invalid" } })).status).toBe(400);
    expect((await patch({ name: "团队周报助手", modelId: "haiku-5.5", responseStyle: "professional", mindFile: { filename: "SOUL.md", content: "# 团队周报规则" } })).status).toBe(200);
    expect((await patch({ action: "disable" }, tenantAdmin, "workspaceId=design")).status).toBe(200);
    const info = (await (await call(path, "GET", undefined, "", member)).json()).data;
    expect(info.agent).toMatchObject({ name: "团队周报助手", responseStyle: "professional", runtime: { phase: "disabled", chat: { canSend: false } } });
    expect(info.mind.defaultFile).toMatchObject({ filename: "SOUL.md", content: "# 团队周报规则", source: "workspace" });
    expect(info.model.current).toMatchObject({ modelId: "haiku-5.5", displayName: "Haiku 5.5" });
    expect(info.activity.recentEvents.items).toContainEqual(expect.objectContaining({ eventType: "configuration", message: "更新 SOUL.md" }));
  });

  it("persists agent lifecycle changes and their events when managed from another workspace", async () => {
    const tenantAdmin = await signIn("stellar-admin");
    const agent = "works/agents/stellar-knowledge";
    const manage = (action: string) => call(agent, "PATCH", { action }, "workspaceId=design", tenantAdmin);
    expect((await (await manage("stop")).json()).data).toMatchObject({ status: "stopped", allowedActions: ["start"] });
    expect((await manage("stop")).status).toBe(409);
    expect((await manage("start")).status).toBe(200);
    expect((await manage("restart")).status).toBe(200);
    database().close(); delete state.zentrixMockDatabase;

    const detail = (await (await call(agent, "GET", undefined, "", tenantAdmin)).json()).data;
    expect(detail).toMatchObject({ workspaceId: "platform", status: "running", allowedActions: ["stop", "restart"] });
    expect(detail.events.map(({ summary, actor }: { summary: string; actor: string }) => [summary, actor])).toEqual([
      ["重启智能体", "恒星管理员"], ["启动智能体", "恒星管理员"], ["停止智能体", "恒星管理员"],
    ]);
  });

  it("binds new Works conversations to a visible agent and keeps that conversation personal", async () => {
    const member = await signIn("stellar-user");
    const tenantAdmin = await signIn("stellar-admin");
    const unassigned = await call("works/sessions", "POST", { title: "未指定智能体" }, "", member);
    expect(unassigned.status).toBe(400);
    const designSessions = (await (await call("works/sessions", "GET", undefined, "workspaceId=design", member)).json()).data;
    expect(new Set(designSessions.map(({ agentId }: { agentId: string }) => agentId))).toEqual(new Set(["stellar-design-review", "stellar-research"]));
    expect((await call("works/sessions", "POST", { agentId: "stellar-release" }, "", member)).status).toBe(404);
    const created = await call("works/sessions", "POST", { agentId: "stellar-weekly" }, "", member);
    expect(created.status).toBe(200);
    const session = (await created.json()).data;
    expect(session).toMatchObject({ agent: "周报整理助手", agentId: "stellar-weekly", title: "周报整理助手 · 新会话" });
    expect((await call(`works/sessions/${session.id}`, "GET", undefined, "", tenantAdmin)).status).toBe(404);
    const adminSessions = (await (await call("works/sessions", "GET", undefined, "", tenantAdmin)).json()).data;
    expect(adminSessions.some(({ id }: { id: string }) => id === session.id)).toBe(false);

    expect((await call("works/agents/stellar-weekly", "PATCH", { action: "stop" }, "", tenantAdmin)).status).toBe(200);
    const run = await call(`works/sessions/${session.id}/runs`, "POST", { id: "reply", parentId: "user", prompt: "生成周报" }, "", member);
    expect(run.status).toBe(409);
  });

  it("links the seeded Works transcript, skill files and tenant diagnostics to the same workspace", async () => {
    const member = await signIn("stellar-user");
    const path = "works/sessions/demo-support-weekly";
    const [session, agent] = await Promise.all([
      call(path).then(async (result) => (await result.json()).data),
      call("works/agents/stellar-ticket-digest/information", "GET", undefined, "", member).then(async (result) => (await result.json()).data),
    ]);
    expect(session.messages).toHaveLength(4);
    expect(session.files.map(({ path }: { path: string }) => path)).toEqual(["reports/support-2026-w48.md"]);
    expect(session.skillUses.map(({ id }: { id: string }) => id)).toEqual(["ticket-export-check", "ticket-weekly-report"]);
    expect(agent.usage).toContainEqual(expect.objectContaining({ sessionId: session.id, llmCalls: 2 }));
    expect(agent.capabilities.apps).toContainEqual(expect.objectContaining({ id: "service-desk", effectiveEnabled: true }));

    const trace = session.traces[session.messages[3].id];
    expect(trace.data.spans).toContainEqual(expect.objectContaining({ operation: "service-desk.get_ticket", status: "error" }));
    const [savedTrace, request] = await Promise.all([
      call(`eval/traces/${trace.data.id}`).then(async (result) => (await result.json()).data),
      call(`eval/requests/${trace.requestId}`).then(async (result) => (await result.json()).data),
    ]);
    expect(savedTrace).toEqual(trace);
    expect(request).toMatchObject({ workspaceId: "platform", status: 200, id: trace.requestId });
    expect((await call(`eval/traces/${trace.data.id}`, "GET", undefined, "tenantId=polaris&workspaceId=research")).status).toBe(404);
    expect((await call("works/apps/service-desk", "GET", undefined, "workspaceId=design", member)).status).toBe(404);
    expect((await call("works/skills/ticket-export-check", "GET", undefined, "workspaceId=design", member)).status).toBe(404);
    expect((await call(path, "GET", undefined, "workspaceId=design", member)).status).toBe(404);
  });

  it("creates a private Works agent from a Persona template in the selected workspace and can start its conversation", async () => {
    const member = await signIn("stellar-user");
    const tenantAdmin = await signIn("stellar-admin");
    const design = "tenantId=stellar&workspaceId=design";
    const templates = (await (await call("works/agents/templates", "GET", undefined, design, member)).json()).data;
    const template = templates.find(({ id }: { id: string }) => id === "design-review");
    expect(template).toMatchObject({
      name: "设计评审助手", category: "creative", modelId: "opus-5.5", skills: ["设计检查", "反馈归纳"],
      mcpServers: [{ id: "figma", name: "Figma", brandIcon: "figma" }],
      shortDescription: expect.any(String), soul: expect.stringContaining("设计评审助手"), instructions: expect.stringContaining("验收清单"),
    });
    const input = { templateId: template.id, name: " 原型验收助手 ", description: template.description, modelId: "haiku-5.5", skills: ["设计检查"] };

    expect((await call("works/agents", "POST", input, "workspaceId=quality", tenantAdmin)).status).toBe(403);
    expect((await call("works/agents", "POST", input, `${design}&scenario=readonly`, member)).status).toBe(403);
    expect((await call("works/agents", "POST", { ...input, skills: ["未知技能"] }, design, member)).status).toBe(400);
    const created = await call("works/agents", "POST", input, design, member);
    expect(created.status).toBe(200);
    const agent = (await created.json()).data;
    expect(agent).toMatchObject({ name: "原型验收助手", workspaceId: "design", owner: "恒星普通用户", status: "running", visibility: "private", persona: template.name, model: "Haiku 5.5", skills: ["设计检查"] });
    database().close(); delete state.zentrixMockDatabase;

    const list = (await (await call("works/agents", "GET", undefined, design, member)).json()).data;
    expect(list[0]).toMatchObject({ id: agent.id, name: agent.name });
    const information = (await (await call(`works/agents/${agent.id}/information`, "GET", undefined, design, member)).json()).data;
    expect(information.capabilities.apps).toMatchObject([{ id: "figma", name: "Figma", catalogId: "figma", effectiveEnabled: true }]);
    expect((await call(`works/agents/${agent.id}`, "GET", undefined, "", member)).status).toBe(404);
    const adminDetail = (await (await call(`works/agents/${agent.id}`, "GET", undefined, "", tenantAdmin)).json()).data;
    expect(adminDetail.events[0]).toMatchObject({ summary: "创建智能体", actor: "恒星普通用户" });
    expect((await call(`works/agents/${agent.id}`, "GET", undefined, "", await signIn("polaris-admin"))).status).toBe(404);

    const conversation = await call("works/sessions", "POST", { agentId: agent.id }, design, member);
    expect(conversation.status).toBe(200);
    const session = (await conversation.json()).data;
    expect(session).toMatchObject({ agentId: agent.id, agent: agent.name, agentModelId: "haiku-5.5", title: "原型验收助手 · 新会话" });
    expect(session.updatedAt).toEqual(expect.any(String));
    const sessionPath = `works/sessions/${session.id}`;
    const renamed = (await (await call(sessionPath, "PATCH", { title: "评审清单", agentModelId: "opus-5.5" }, design, member)).json()).data;
    expect(renamed).toMatchObject({ title: "评审清单", agentId: agent.id, agentModelId: "haiku-5.5" });
    expect((await call(sessionPath, "DELETE", undefined, design, tenantAdmin)).status).toBe(404);
    expect((await call(sessionPath, "DELETE", undefined, design, member)).status).toBe(200);
    expect((await call(sessionPath, "GET", undefined, design, member)).status).toBe(404);
  });

  it("validates password login and requires a session for account switching", async () => {
    const email = mockAccountById("stellar-user")!.email;
    const badCredentials = await call("auth/login", "POST", { email, password: `${mockLoginPassword()}-incorrect` }, "", "");
    expect(badCredentials.status).toBe(401);
    expect(badCredentials.headers.get("set-cookie")).toBeNull();
    const accountIdOnly = await call("auth/login", "POST", { accountId: "carlos" }, "", "");
    expect(accountIdOnly.status).toBe(400);
    expect(accountIdOnly.headers.get("set-cookie")).toBeNull();
    const anonymousSwitch = await call("auth/switch", "POST", { accountId: "carlos" }, "", "");
    expect(anonymousSwitch.status).toBe(401);
    const signedIn = await signIn("stellar-user");
    const switched = await call("auth/switch", "POST", { accountId: "polaris-admin" }, "", signedIn);
    expect(switched.status).toBe(200);
    const cookie = switched.headers.get("set-cookie")!.split(";")[0];
    expect((await (await call("bootstrap", "GET", undefined, "", cookie)).json()).data.access.account.id).toBe("polaris-admin");
  });

  it("returns demo credentials without starting a session and validates them on submit", async () => {
    const regularPassword = "configured-test-password";
    vi.stubEnv("MOCK_LOGIN_PASSWORD", regularPassword);
    vi.stubEnv("MOCK_LOGIN_PREFILL", "1");
    vi.stubEnv("HOSTNAME", "127.0.0.1");
    vi.stubEnv("VERCEL", "0");
    const filled = await prefill("stellar-user");
    expect(filled.status).toBe(200);
    expect(filled.headers.get("cache-control")).toBe("no-store");
    expect(filled.headers.get("set-cookie")).toBeNull();
    const { data: demoCredentials } = await filled.json();
    expect(demoCredentials.email).toBe(mockAccountById("stellar-user")!.email);
    expect(demoCredentials.password).not.toBe(regularPassword);
    expect((await call("bootstrap", "GET", undefined, "", "")).status).toBe(401);
    const direct = await call("auth/mock-login", "POST", { accountId: "stellar-user" }, "", "", localHeaders);
    expect(direct.status).toBe(401);
    expect(direct.headers.get("set-cookie")).toBeNull();
    expect((await call("auth/login", "POST", demoCredentials, "", "")).status).toBe(401);

    const signedIn = await call("auth/login", "POST", demoCredentials, "", "", localHeaders);
    expect(signedIn.status).toBe(200);
    const setCookie = signedIn.headers.get("set-cookie");
    expect(setCookie).toContain("HttpOnly");
    const cookie = setCookie!.split(";")[0];
    const bootstrap = await (await call("bootstrap", "GET", undefined, "deployment=private", cookie)).json();
    expect(bootstrap.data.access.account).toMatchObject({ id: "stellar-user", role: "member" });
    expect((await call("directory/members", "GET", undefined, "deployment=private", cookie)).status).toBe(403);

    const directory = "deployment=private&tenantId=stellar&workspaceId=platform";
    expect((await call("directory/members/account-stellar-user", "PATCH", { status: "suspended" }, directory)).status).toBe(200);
    const suspended = await prefill("stellar-user");
    expect(suspended.status).toBe(403);
    expect(suspended.headers.get("set-cookie")).toBeNull();
    const unknown = await prefill("missing-account");
    expect(unknown.status).toBe(400);
    expect(unknown.headers.get("set-cookie")).toBeNull();
  });

  it("keeps password-protected deployments restricted to manual login except for opted-in local prefill", async () => {
    vi.stubEnv("MOCK_PUBLIC_DEMO", "1");
    vi.stubEnv("MOCK_LOGIN_PASSWORD", "private-test-password");
    vi.stubEnv("MOCK_LOGIN_PREFILL", "1");
    vi.stubEnv("HOSTNAME", "127.0.0.1");
    vi.stubEnv("VERCEL", "0");
    vi.stubEnv("VERCEL_ENV", "preview");
    const denied = await Promise.all([
      prefill("carlos", { Host: "localhost", Origin: "http://unrelated.example" }),
      prefill("carlos", { Host: "localhost" }),
      prefill("carlos", { Host: "workspace.example", Origin: "http://workspace.example" }),
    ]);
    expect(denied.map(response => response.status)).toEqual([403, 403, 404]);
    for (const response of denied) expect(response.headers.get("set-cookie")).toBeNull();

    for (const [name, value] of [["MOCK_LOGIN_PREFILL", "0"], ["HOSTNAME", "0.0.0.0"], ["VERCEL", "1"], ["MOCK_AUTH_ENABLED", "0"]]) {
      const previous = process.env[name];
      vi.stubEnv(name, value);
      const disabled = await prefill("carlos");
      expect(disabled.status).toBe(404);
      expect(disabled.headers.get("set-cookie")).toBeNull();
      vi.stubEnv(name, previous);
    }
    vi.stubEnv("VERCEL", "1");
    const hosted = { Host: "preview.example", Origin: "http://preview.example" };
    const protectedAccount = mockAccountById("stellar-admin")!;
    expect((await prefill(protectedAccount.id, hosted)).status).toBe(404);
    const wrong = await call("auth/login", "POST", { email: protectedAccount.email, password: "incorrect" }, "", "", hosted);
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get("set-cookie")).toBeNull();
    const manual = await call("auth/login", "POST", { email: protectedAccount.email, password: "private-test-password" }, "", "", hosted);
    expect(manual.status).toBe(200);
  });

  it("validates sessions with the build key and gives the configured secret precedence across builds", async () => {
    vi.stubEnv("MOCK_SESSION_SECRET", undefined);
    vi.stubEnv("MOCK_BUILD_SESSION_SECRET", "test-build-a");
    const cookie = await signIn("stellar-user");
    const bootstrap = (session: string) => call("bootstrap", "GET", undefined, "", session);
    expect((await bootstrap(cookie)).status).toBe(200);
    vi.stubEnv("MOCK_BUILD_SESSION_SECRET", "test-build-b");
    expect((await bootstrap(cookie)).status).toBe(401);

    vi.stubEnv("MOCK_SESSION_SECRET", "test-stable-signing-key");
    const stableCookie = await signIn("stellar-user");
    vi.stubEnv("MOCK_BUILD_SESSION_SECRET", "test-build-c");
    expect((await bootstrap(stableCookie)).status).toBe(200);
  });

  it("lets visitors select any seeded persona and submit its own credentials on the public demo", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("MOCK_PUBLIC_DEMO", undefined);
    vi.stubEnv("MOCK_LOGIN_PASSWORD", undefined);
    const hosted = { Host: "demo.example", Origin: "http://demo.example" };
    expect((await prefill("carlos", { Host: hosted.Host, Origin: "http://other.example" })).status).toBe(403);
    for (const { id, role } of mockAccounts) {
      const filled = await prefill(id, hosted);
      expect(filled.status).toBe(200);
      expect(filled.headers.get("set-cookie")).toBeNull();
      const { data: credentials } = await filled.json();
      const login = await call("auth/login", "POST", credentials, "", "", hosted);
      expect(login.status).toBe(200);
      const cookie = login.headers.get("set-cookie")!.split(";")[0];
      const bootstrap = await (await call("bootstrap", "GET", undefined, "", cookie)).json();
      expect(bootstrap.data.access.account).toMatchObject({ id, role });
    }
    const { data: member } = await (await prefill("stellar-user", hosted)).json();
    const otherEmail = mockAccountById("carlos")!.email;
    expect((await call("auth/login", "POST", { ...member, email: otherEmail }, "", "", hosted)).status).toBe(401);
    expect((await call("auth/login", "POST", member, "", "")).status).toBe(401);
    vi.stubEnv("MOCK_PUBLIC_DEMO", "0");
    expect((await prefill("stellar-user", hosted)).status).toBe(404);
    expect((await call("auth/login", "POST", member, "", "", hosted)).headers.get("set-cookie")).toBeNull();
    vi.stubEnv("MOCK_PUBLIC_DEMO", "1");
    vi.stubEnv("MOCK_LOGIN_PASSWORD", "private-test-password");
    expect((await prefill("stellar-user", hosted)).status).toBe(404);
    expect((await call("auth/login", "POST", member, "", "", hosted)).status).toBe(401);
  });

  it("serves seeded records and validates a write before changing data", async () => {
    const response = await call("connect/models");
    expect(response.status).toBe(200);
    expect((await response.json()).data).toHaveLength(35);
    const invalid = await call("connect/api-keys", "POST", { name: "" });
    expect(invalid.status).toBe(400);
  });

  it("projects OpenRouter specs into the catalog and detail with pricing only where available", async () => {
    const [catalog, gpt, kimi, embedding] = await Promise.all([
      call("connect/models"),
      call("connect/models/gpt-4-1"),
      call("connect/models/kimi-k2"),
      call("connect/models/text-embedding-3-large"),
    ].map(async response => (await (await response).json()).data));

    const gptSpecs = {
      id: "gpt-4-1",
      modelId: "gpt-4.1",
      context: "1,047,576",
      maxOutput: "32,768",
      openRouter: { modelId: "openai/gpt-4.1", textPricePerMillion: { input: 2, output: 8 } },
    };
    const sourcedModels = (catalog as ConnectModelCatalogItem[]).filter(model => model.openRouter);
    expect(sourcedModels.map(({ id }) => id).toSorted()).toEqual(Object.keys(openRouterSnapshot.models).toSorted());
    expect(gpt).toMatchObject(gptSpecs);
    expect(catalog).toContainEqual(expect.objectContaining({ ...gptSpecs, openRouter: gpt.openRouter }));
    expect(kimi).toMatchObject({ context: "131,072", availability: "available", openRouter: { archived: true } });
    expect(kimi).not.toHaveProperty("maxOutput");
    expect(kimi.openRouter).not.toHaveProperty("textPricePerMillion");
    expect(embedding).toMatchObject({ context: "8,192", maxOutput: "3,072", openRouter: { outputModalities: ["embeddings"] } });
    expect(embedding.openRouter.textPricePerMillion).toEqual({ input: 0.13 });
    expect(catalog.find((model: { id: string }) => model.id === "wan-2-2")).not.toHaveProperty("openRouter");
  });

  it("resolves group member specs by exact model within the tenant and preserves legacy member IDs", async () => {
    const path = "connect/model-services/default";
    const groups = (await (await call("connect/model-services")).json()).data as ConnectManagedModelGroup[];
    const group = groups.find(({ id }) => id === "default")!;
    expect(group.members.map(({ name }) => name)).toEqual(group.models);
    expect(group.members).toMatchObject([
      { name: "gpt-4.1", context: 1_047_576, maxOutputTokens: 32_768, inputModalities: ["image", "text", "file"], outputModalities: ["text"] },
      { name: "DeepSeek-v4-pro", context: 1_048_576, inputModalities: ["text"] },
      { name: "DeepSeek-v4-flash", context: 1_048_576, inputModalities: ["text"] },
      { name: "GLM-5-Turbo", context: 202_752, inputModalities: ["text"] },
    ]);

    saveRecord("tenant:polaris", "models", { id: "north-only", name: "North", context: "512k" });
    const models = ["gpt-4-1", "GLM-4.6", "qwen-audio", "DeepSeek-unlisted", "north-only"];
    const changed = (await (await call(path, "PATCH", { models })).json()).data;
    expect(changed.models).toEqual(models);
    expect(changed.members).toMatchObject([
      { modelId: "gpt-4.1", context: 1_047_576 }, { modelId: "glm-4.6", context: 202_752 },
      { modelId: "qwen-audio", context: "30 min" },
      { modelId: "DeepSeek-unlisted" }, { modelId: "north-only" },
    ]);
    expect(changed.members.slice(-2)).toEqual(models.slice(-2).map(name => ({ name, modelId: name })));
    expect((await (await call(path)).json()).data.members).toEqual(changed.members);
  });

  it("restores the Polaris administrator's saved model group and member details after signing in again", async () => {
    const path = "connect/model-services";
    const query = "tenantId=polaris&workspaceId=research";
    const polaris = await signIn("polaris-admin");
    const changes = { status: "已停用", models: ["gpt-4.1", "GLM-5-Turbo"] };
    expect((await call(path + "/default", "PATCH", changes, query, polaris)).status).toBe(200);

    database().close(); delete state.zentrixMockDatabase;
    const nextSession = await signIn("polaris-admin");
    const groups: ConnectManagedModelGroup[] = (await (await call(path, "GET", undefined, query, nextSession)).json()).data;
    expect(groups.find(group => group.id === "default")).toMatchObject({
      ...changes, members: [
        { name: "gpt-4.1", context: 1_047_576, maxOutputTokens: 32_768, inputModalities: ["image", "text", "file"] },
        { name: "GLM-5-Turbo", context: 202_752, outputModalities: ["text"] },
      ],
    });
    const stellar = (await (await call(path + "/default")).json()).data;
    expect(stellar.status).toBe("正常");
    expect(stellar.models).toHaveLength(4);
  });

  it("limits model management to the tenant admin and reflects model availability for members", async () => {
    const path = "connect/models/glm-5.2";
    const [member, manager] = await Promise.all([signIn("stellar-user"), signIn("stellar-admin")]);
    const memberDetail = async (query = "") => (await (await call(path, "GET", undefined, query, member)).json()).data;
    expect(await memberDetail()).toMatchObject({ id: "glm-5.2", availability: "available" });
    expect(await memberDetail()).not.toHaveProperty("management");
    expect((await call(path, "PATCH", { published: false }, "", member)).status).toBe(403);
    expect((await call(path, "PATCH", { published: false }, "scenario=readonly", manager)).status).toBe(403);

    const displayDescription = "    model: glm-5.2\n\n模型调用配置示例。";
    const update = await call(path, "PATCH", { displayName: "GLM 5.2 测试", displayDescription, published: false }, "", manager);
    expect(update.status).toBe(200);
    expect((await update.json()).data.management).toMatchObject({
      published: false,
      audit: [expect.objectContaining({ actor: "恒星管理员", fields: ["displayName", "displayDescription", "published"] })],
    });
    expect((await call(path, "GET", undefined, "workspaceId=design", member)).status).toBe(404);
    const catalog = (await (await call("connect/models", "GET", undefined, "", member)).json()).data;
    expect(catalog.find((model: { id: string }) => model.id === "glm-5.2")).toBeUndefined();
    expect((await (await call(path, "GET", undefined, "", manager)).json()).data).toMatchObject({
      name: "GLM 5.2 测试", displayDescription, availability: "unpublished",
    });

    const otherTenant = await call(path, "GET", undefined, "tenantId=polaris&workspaceId=research");
    expect((await otherTenant.json()).data).toMatchObject({ name: "GLM-5.2", availability: "available" });
    expect((await call(path, "PATCH", { published: true, directDistribution: false }, "", manager)).status).toBe(200);
    expect((await call(path, "GET", undefined, "", member)).status).toBe(404);

    const groupModel = await call("connect/models/gpt-4-1", "PATCH", { directDistribution: false }, "", manager);
    expect((await groupModel.json()).data).toMatchObject({
      availability: "available",
      management: { directDistribution: false, groups: [expect.objectContaining({ name: "默认模型服务" })] },
    });
  });

  it("shares Connect records across workspaces within a tenant, isolates across tenants, and isolates Works sessions per workspace", async () => {
    const created = await call("connect/api-keys", "POST", { id: "persistent-key", name: "Persistent", status: "正常", value: "zx_mock_test" });
    expect(created.status).toBe(200);
    expect((await call("works/sessions", "POST", { id: "platform-session", agentId: "stellar-knowledge", messages: [] })).status).toBe(200);
    database().close(); delete state.zentrixMockDatabase;
    expect((await call("connect/api-keys/persistent-key")).status).toBe(200);
    expect((await call("connect/api-keys/persistent-key", "GET", undefined, "tenantId=stellar&workspaceId=design")).status).toBe(200);
    expect((await call("connect/api-keys/persistent-key", "GET", undefined, "tenantId=polaris&workspaceId=research")).status).toBe(404);
    expect((await call("works/sessions/platform-session", "GET", undefined, "tenantId=stellar&workspaceId=platform")).status).toBe(200);
    expect((await call("works/sessions/platform-session", "GET", undefined, "tenantId=stellar&workspaceId=design")).status).toBe(404);
  });
  it("enforces product licenses and tenant/workspace write grants", async () => {
    expect((await call("shield/policies")).status).toBe(403);
    expect((await call("shield/policies", "GET", undefined, "deployment=private")).status).toBe(200);
    const stellar = await signIn("stellar-admin");
    const crossTenant = await call("connect/api-keys", "POST", { name: "Forbidden" }, "tenantId=polaris&workspaceId=research", stellar);
    expect(crossTenant.status).toBe(403);
    const member = await signIn("stellar-user");
    const memberWrite = await call("connect/api-keys", "POST", { name: "Forbidden" }, "tenantId=stellar&workspaceId=platform", member);
    expect(memberWrite.status).toBe(403);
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
  it("reads and publishes an MCP record across workspaces of its tenant but isolates across tenants", async () => {
    const path = "connect/mcp/mcp-publish-test";
    const design = "tenantId=stellar&workspaceId=design";
    const polaris = "tenantId=polaris&workspaceId=research";
    expect((await call("connect/mcp", "POST", { id: "mcp-publish-test", name: "MCP fixture", status: "draft" })).status).toBe(200);
    expect((await call(path, "GET", undefined, design)).status).toBe(200);
    expect((await call(path, "GET", undefined, polaris)).status).toBe(404);
    expect((await call(path, "PATCH", { status: "enabled" }, polaris)).status).toBe(404);
    expect((await call(path, "PATCH", { status: "invalid" })).status).toBe(400);
    expect((await call(path, "PATCH", { status: "enabled" }, "scenario=readonly")).status).toBe(403);
    expect((await (await call(path)).json()).data.status).toBe("draft");
    expect((await call(path, "PATCH", { status: "enabled" })).status).toBe(200);
    expect((await (await call(path, "GET", undefined, design)).json()).data.status).toBe("enabled");
  });
  it("serves sourced Markdown overviews for the existing MCP catalog", async () => {
    const response = await call("connect/mcp");
    expect(response.status).toBe(200);
    const { data: catalog } = await response.json() as { data: McpCatalogEntry[] };
    expect(catalog).toContainEqual(expect.objectContaining({ id: "feishu-suite" }));
    const workspaceSamples = new Set(["service-desk", "warehouse-inspector"]);
    for (const { id } of catalog) {
      const detail = await call(`connect/mcp/${id}`);
      expect(detail.status).toBe(200);
      const { data: resource } = await detail.json() as { data: McpResource };
      expect(resource.overview?.summary, id).toBeTruthy();
      expect(resource.overview?.markdown, id).toContain("\n- ");
      if (workspaceSamples.has(id)) expect(resource.overview?.markdown, id).toContain("样例 MCP 服务");
      else expect(resource.overview?.markdown, id).toMatch(/\]\(https:\/\//);
    }
    const lab = await call("works/apps/lab-notebook", "GET", undefined, "tenantId=polaris&workspaceId=research");
    expect(lab.status).toBe(200);
    expect((await lab.json()).data.overview.markdown).toContain("复测记录");
  });

  it("applies Connect MCP grants and scopes Works call summaries and history", async () => {
    const member = await signIn("stellar-user");
    const tenantAdmin = await signIn("stellar-admin");
    const design = "tenantId=stellar&workspaceId=design";
    const memberApps = (await (await call("works/apps", "GET", undefined, design, member)).json()).data;
    expect(memberApps).toContainEqual(expect.objectContaining({ id: "feishu-suite", status: "enabled", category: "办公协同", callCount: 0 }));
    expect(memberApps.map(({ id }: { id: string }) => id)).not.toContain("google-cloud");
    expect(memberApps.map(({ id }: { id: string }) => id)).not.toContain("zoom");
    expect((await call("works/apps/google-cloud", "GET", undefined, design, member)).status).toBe(404);
    expect((await call("works/apps/zoom", "GET", undefined, design, member)).status).toBe(404);
    expect((await call("works/apps/zoom")).status).toBe(404);
    expect((await call("works/apps/service-desk", "GET", undefined, design)).status).toBe(404);
    const adminApps = (await (await call("works/apps")).json()).data;
    expect(adminApps).toContainEqual(expect.objectContaining({ id: "service-desk", callCount: 3, lastCalledAt: "2026-11-30T01:24:06.341Z" }));
    expect(adminApps).toContainEqual(expect.objectContaining({ id: "notion", callCount: 0 }));
    expect(adminApps.find(({ id }: { id: string }) => id === "notion")).not.toHaveProperty("lastCalledAt");
    expect(adminApps).toContainEqual(expect.objectContaining({ id: "google-cloud" }));
    const memberPlatformApps = (await (await call("works/apps", "GET", undefined, "", member)).json()).data;
    expect(memberPlatformApps).toContainEqual(expect.objectContaining({ id: "notion", callCount: 1, lastCalledAt: "2026-11-27T08:05:00.070Z" }));
    expect((await call("works/apps", "GET", undefined, "tenantId=stellar&workspaceId=quality", member)).status).toBe(403);
    expect((await call("works/apps", "GET", undefined, "tenantId=polaris&workspaceId=research", member)).status).toBe(403);
    expect((await call("works/apps/zoom", "PATCH", { status: "enabled" })).status).toBe(403);

    const feishu = (await (await call("works/apps/feishu-suite", "GET", undefined, design, member)).json()).data;
    expect(feishu.tools).toContainEqual(expect.objectContaining({ toolName: "search_docs", sideEffects: "read", status: "active" }));
    expect(feishu).toMatchObject({ published: true, authMethod: "oauth", protocolFacts: { transport: "streamable_http", protocolVersion: "2025-11-25" }, usage: { callCount: 0 } });
    expect(feishu.overview.markdown).toContain("https://open.feishu.cn/document/mcp_open_tools/supported-tools");

    const serviceDeskPath = "works/apps/service-desk";
    saveRecord("stellar/platform", "sessions", {
      id: "private-desk-session", agentId: "stellar-ticket-digest", agentSessionOwnerId: "stellar-user", title: "私人客服会话",
      tools: [{ id: "private-desk-call", kind: "tool", name: "service-desk.get_ticket", time: Date.parse("2026-12-01T08:00:00Z"), status: "success" }],
    });
    const ownerDetail = (await (await call(serviceDeskPath, "GET", undefined, "", tenantAdmin)).json()).data;
    expect(ownerDetail).toMatchObject({ usage: { callCount: 3 }, callRecords: [
      { agentName: "周度工单复盘助手", sessionTitle: "客服工单周报 · 11/23—11/29", toolName: "get_ticket", calledAt: "2026-11-30T01:24:06.341Z", status: "error" },
      { toolName: "get_ticket", calledAt: "2026-11-30T01:24:06.070Z", status: "success" },
      { toolName: "export_tickets", calledAt: "2026-11-30T01:20:18.070Z", status: "success" },
    ] });
    expect((await (await call(serviceDeskPath)).json()).data).toMatchObject({ usage: { callCount: 0 }, callRecords: [] });
    expect((await (await call("works/apps/notion", "GET", undefined, "", member)).json()).data).toMatchObject({ callRecords: [
      { agentName: "周报整理助手", sessionTitle: "平台研发周报草稿 · 11/27", toolName: "get_page", calledAt: "2026-11-27T08:05:00.070Z" },
    ] });

    const api = "connect/mcp/zoom";
    expect((await call(api, "PATCH", { status: "enabled", securityLevel: "internal" })).status).toBe(200);
    const published = (await (await call("works/apps/zoom", "GET", undefined, design, member)).json()).data;
    expect(published).toMatchObject({ id: "zoom", status: "enabled", visibility: "组织成员" });
    expect(published).not.toHaveProperty("securityLevel");
    expect((await call("works/apps/zoom", "GET", undefined, "tenantId=polaris&workspaceId=research")).status).toBe(404);
  });

  it("uses MCP publication and distribution fields while exposing only display-safe configuration", async () => {
    const member = await signIn("stellar-user");
    const path = "connect/mcp/mcp-contract-fixture";
    const created = await call("connect/mcp", "POST", {
      id: "mcp-contract-fixture", name: "MCP 契约样例", status: "draft", published: true,
      categoryMeta: { key: "category-test", raw: "工作应用" },
      endpointUrl: "https://example.test/private", endpointDisplay: { policy: "hidden", visible: false },
      distribution: { enabledForDistribution: true, reachesNobody: false, targets: [
        { targetId: "design", targetType: "workspace", displayName: "设计协作", status: "effective" },
      ] },
    });
    expect(created.status).toBe(200);
    const detail = (await (await call(path)).json()).data;
    expect(detail).toMatchObject({ status: "draft", published: true, category: "工作应用", categoryId: "category-test", endpointDisplay: { visible: false } });
    expect(detail).not.toHaveProperty("endpointUrl");
    expect((await call("works/apps/mcp-contract-fixture")).status).toBe(404);
    expect((await call("works/apps/mcp-contract-fixture", "GET", undefined, "workspaceId=platform", member)).status).toBe(404);
    expect((await call("works/apps/mcp-contract-fixture", "GET", undefined, "workspaceId=design", member)).status).toBe(200);
    expect((await call(path, "PATCH", { published: false })).status).toBe(200);
    expect((await call("works/apps/mcp-contract-fixture", "GET", undefined, "workspaceId=design", member)).status).toBe(404);
    expect((await call(path, "PATCH", { distribution: { enabledForDistribution: false, reachesNobody: true, targets: [] } })).status).toBe(200);
    expect((await call("works/apps/mcp-contract-fixture", "GET", undefined, "workspaceId=design", member)).status).toBe(404);
    expect((await call("works/apps/mcp-contract-fixture", "GET", undefined, "workspaceId=design")).status).toBe(404);
  });
  it("projects tenant skills and workspace-only skills into the appropriate catalogs", async () => {
    const member = await signIn("stellar-user");
    const tenantAdmin = await signIn("stellar-admin");
    const design = "workspaceId=design";
    const connect = (await (await call("connect/skills", "GET", undefined, design, tenantAdmin)).json()).data;
    expect(connect).toContainEqual(expect.objectContaining({ id: "delivery-checklist", installed: false }));
    expect(connect.some(({ id }: { id: string }) => id === "interview-summary")).toBe(false);
    expect(connect[0]).not.toHaveProperty("files");

    const works = (await (await call("works/skills", "GET", undefined, design, member)).json()).data;
    const worksIds = works.map(({ id }: { id: string }) => id);
    expect(worksIds).toEqual(expect.arrayContaining(["knowledge-search", "design-check", "interview-summary"]));
    expect(worksIds).not.toContain("structured-writing");
    expect(works).toContainEqual(expect.objectContaining({ id: "ticket-weekly-report", callCount: 0 }));
    const platform = (await (await call("works/skills", "GET", undefined, "", member)).json()).data;
    expect(platform).toContainEqual(expect.objectContaining({ id: "ticket-weekly-report", callCount: 1, lastCalledAt: "2026-11-30T01:20:19.065Z" }));
    const reportPath = "works/skills/ticket-weekly-report";
    expect((await (await call(reportPath, "GET", undefined, "", tenantAdmin)).json()).data).toMatchObject({ callCount: 1, callRecords: [
      { agentName: "周度工单复盘助手", sessionTitle: "客服工单周报 · 11/23—11/29", calledAt: "2026-11-30T01:20:19.065Z", status: "success" },
    ] });
    expect((await (await call(reportPath, "GET", undefined, "", member)).json()).data).toMatchObject({ callCount: 0, callRecords: [] });
    expect((await (await call(reportPath, "GET", undefined, design, tenantAdmin)).json()).data).toMatchObject({ callCount: 0, callRecords: [] });
    expect((await call("works/skills/design-check", "GET", undefined, "workspaceId=platform", member)).status).toBe(404);
    expect((await call("connect/skills/lab-notes", "GET", undefined, "", tenantAdmin)).status).toBe(404);
    expect((await call("connect/skills/delivery-checklist", "GET", undefined, "", member)).status).toBe(404);
    const detail = (await (await call("works/skills/design-check", "GET", undefined, design, member)).json()).data;
    expect(detail).toMatchObject({ skillType: "prompt", skillVersion: 2, effectiveEnabled: true });
    expect(detail.files.map(({ path }: { path: string }) => path)).toEqual(["SKILL.md", "references/review-checklist.md"]);
  });

  it("saves skill publication and workspace grants independently with tenant authorization", async () => {
    const tenantAdmin = await signIn("stellar-admin");
    const member = await signIn("stellar-user");
    const path = "connect/skills/delivery-checklist";
    const worksPath = "works/skills/delivery-checklist";
    const grant = { distribution: { type: "workspaces", workspaceIds: ["design", "design"] } };
    expect((await call(path, "PATCH", grant, "", member)).status).toBe(403);
    expect((await call(path, "PATCH", { installed: true }, "", tenantAdmin)).status).toBe(200);
    expect((await call(worksPath, "GET", undefined, "workspaceId=design", member)).status).toBe(404);
    const changed = await call(path, "PATCH", grant, "", tenantAdmin);
    expect((await changed.json()).data.distribution.targets).toEqual([
      { targetType: "workspace", targetId: "design", displayName: "设计协作", status: "effective" },
    ]);
    expect((await call(path, "PATCH", { distribution: { type: "workspaces", workspaceIds: ["research"] } }, "", tenantAdmin)).status).toBe(400);
    expect((await call(worksPath, "GET", undefined, "workspaceId=platform", member)).status).toBe(404);
    expect((await call(path, "PATCH", { installed: false }, "", tenantAdmin)).status).toBe(200);
    expect((await call(worksPath, "GET", undefined, "workspaceId=design", member)).status).toBe(404);
    expect((await call(path, "GET", undefined, "", member)).status).toBe(404);
    expect((await call(path, "PATCH", { installed: true }, "", tenantAdmin)).status).toBe(200);
    expect((await (await call(worksPath, "GET", undefined, "workspaceId=design", member)).json()).data)
      .toMatchObject({ installed: true, effectiveEnabled: true });
    expect((await call(path, "PATCH", { distribution: { type: "workspaces", workspaceIds: [] } }, "", tenantAdmin)).status).toBe(200);
    expect((await call(worksPath, "GET", undefined, "workspaceId=design", member)).status).toBe(404);
  });

  it("applies skill grants to Connect, Works, and existing agent bindings by the current member", async () => {
    const [manager, member, designer] = await Promise.all([signIn("stellar-admin"), signIn("stellar-user"), signIn("stellar-designer")]);
    const skillId = "delivery-checklist";
    const connect = `connect/skills/${skillId}`;
    const works = `works/skills/${skillId}`;
    const design = "workspaceId=design";
    const target = { targetType: "user", targetId: "stellar-user" };
    const grant = (distributionTargets: object[]) => call(connect, "PATCH", { installed: true, distributionTargets }, "", manager);
    const bind = () => call(works, "PATCH", { agentId: "stellar-design-review" }, design, member);
    const end = new Date(Date.now() - 86_400_000).toISOString();

    expect((await grant([{ ...target, effectiveUntil: end }])).status).toBe(200);
    expect((await call(connect, "GET", undefined, "", member)).status).toBe(404);
    expect((await bind()).status).toBe(404);
    expect((await grant([target])).status).toBe(200);
    const catalog = (await (await call("connect/skills", "GET", undefined, "", member)).json()).data;
    expect(catalog).toContainEqual(expect.objectContaining({ id: skillId, access: {
      workspaces: [{ id: "platform", label: "平台工程" }, { id: "design", label: "设计协作" }],
      sources: [expect.objectContaining({ name: "直接分发", target: expect.objectContaining(target) })],
    } }));
    const detail = (await (await call(connect, "GET", undefined, "", member)).json()).data;
    expect(detail).toMatchObject({ effectiveEnabled: true, files: [expect.objectContaining({ path: "SKILL.md" })] });
    expect(detail).not.toHaveProperty("distribution");
    expect((await call(connect, "GET", undefined, "", designer)).status).toBe(404);
    expect((await call(works, "GET", undefined, design, designer)).status).toBe(404);
    expect((await bind()).status).toBe(200);

    expect((await grant([])).status).toBe(200);
    expect((await call(connect, "GET", undefined, "", member)).status).toBe(404);
    expect((await bind()).status).toBe(404);
    const info = (await (await call("works/agents/stellar-design-review/information", "GET", undefined, design, member)).json()).data;
    expect(info.capabilities.skills).toContainEqual(expect.objectContaining({ name: "交付验收清单", effectiveEnabled: false }));
  });

  it("adds an authorized Works skill once to an editable agent in the selected workspace", async () => {
    const member = await signIn("stellar-user");
    const design = "workspaceId=design";
    const path = "works/skills/knowledge-search";
    const bind = (agentId: string, skillPath = path) => call(skillPath, "PATCH", { agentId }, design, member);
    expect((await bind("stellar-weekly")).status).toBe(404);
    expect((await bind("stellar-research")).status).toBe(404);
    expect((await bind("stellar-design-review", "works/skills/structured-writing")).status).toBe(404);
    expect((await bind("stellar-design-review")).status).toBe(200);
    const result = await bind("stellar-design-review");
    expect((await result.json()).data.bindingTargets).toEqual([{ id: "stellar-design-review", name: "设计评审助手", bound: true }]);
    const agent = (await (await call("works/agents/stellar-design-review", "GET", undefined, design, member)).json()).data;
    expect(agent.skills).toEqual(["设计检查", "反馈归纳", "知识检索"]);
  });

  it("persists a policy update and creates its audit entry", async () => {
    const query = "deployment=private";
    const policies = (await (await call("shield/policies", "GET", undefined, query)).json()).data;
    const policy = policies[0];
    expect((await call(`shield/policies/${policy.id}`, "PATCH", { enabled: !policy.enabled }, query)).status).toBe(200);
    const audits = (await (await call("shield/audits", "GET", undefined, query)).json()).data;
    expect(audits.some((event: { summary: string; policy: string }) => event.policy === policy.name && event.summary.includes(policy.enabled ? "停用" : "启用"))).toBe(true);
  });
  it("streams a reply to the saved first message and exposes its trace through request diagnostics", async () => {
    const member = await signIn("stellar-user");
    const firstMessage = { id: "user-test", role: "user", text: "hello", startedAt: "2026-11-24T12:00:00Z" };
    const created = await call("works/sessions", "POST", { id: "stream-test", agentId: "stellar-knowledge", messages: [firstMessage], traces: {}, tools: [] }, "", member);
    expect(created.status).toBe(200);
    const response = await call("works/sessions/stream-test/runs", "POST", {
      id: "reply-test", parentId: firstMessage.id, prompt: firstMessage.text, startedAt: firstMessage.startedAt,
      model: "Client-supplied label", modelId: "haiku-5.5", provider: "Client-supplied provider",
    }, "", member);
    expect(response.headers.get("Content-Type")).toContain("application/x-ndjson");
    const text = await response.text();
    expect(text).toContain('"type":"delta"');
    expect(text).toContain('"type":"done"');
    const session = (await (await call("works/sessions/stream-test", "GET", undefined, "", member)).json()).data;
    expect(session.messages).toEqual([firstMessage, expect.objectContaining({
      id: "reply-test", parentId: "user-test", text: expect.stringMatching(/\S/), modelId: "haiku-5.5", model: "Haiku 5.5", provider: "Anthropic", stopped: false,
    })]);
    const trace = (await (await call("connect/traces/tr-req-works-reply-test")).json()).data;
    expect(trace.requestId).toBe("req-works-reply-test");
    expect(trace.data.spans).toContainEqual(expect.objectContaining({ kind: "chat", model: "Haiku 5.5", attributes: { "model.id": "haiku-5.5" } }));
    const personalRequest = await call("connect/requests/req-works-reply-test", "GET", undefined, "", member);
    expect(personalRequest.status).toBe(200);
    expect((await personalRequest.json()).data).toMatchObject({ source: "works", agentName: "知识问答助手", status: 200 });
    expect((await call("connect/traces/tr-req-works-reply-test", "GET", undefined, "", member)).status).toBe(403);
  });
  it("keeps partial replies and cancelled traces when a stream is stopped", async () => {
    await call("works/sessions", "POST", { id: "cancel-test", agentId: "stellar-knowledge", messages: [], traces: {}, tools: [] });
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
    await call("works/sessions", "POST", { id: "early-cancel", agentId: "stellar-knowledge", messages: [] });
    const controller = new AbortController(); controller.abort();
    const request = new Request("http://localhost/api/v1/works/sessions/early-cancel/runs", { method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json", Cookie: adminCookie }, body: JSON.stringify({ id: "empty-reply", parentId: "empty-user", prompt: "hello" }) });
    const response = await POST(request, { params: Promise.resolve({ path: ["works", "sessions", "early-cancel", "runs"] }) });
    expect(await response.text()).toBe("");
    const recorded = (await (await call("connect/requests/req-works-empty-reply")).json()).data;
    expect(recorded.status).toBe(499);
  });

  it("authorizes actions by account and allows standalone Connect requests without Eval", async () => {
    const member = await signIn("stellar-user");
    expect((await call("connect/models", "GET", undefined, "scenario=error", "")).status).toBe(401);
    expect((await call("connect/models", "GET", undefined, "", member)).status).toBe(200);
    expect((await call("works/sessions", "POST", { agentId: "stellar-knowledge" }, "", member)).status).toBe(200);
    expect((await call("connect/mcp", "GET", undefined, "", member)).status).toBe(200);
    expect((await call("connect/mcp", "POST", { name: "Forbidden MCP" }, "", member)).status).toBe(403);
    expect((await call("connect/api-keys", "GET", undefined, "scenario=error", member)).status).toBe(403);
    expect((await call("connect/requests", "GET", undefined, "deployment=private", member)).status).toBe(200);
    // Standalone Connect (ADR-6): request logs remain available without Eval.
    expect((await call("connect/requests", "GET", undefined, "deployment=private")).status).toBe(200);
    expect((await call("eval/requests", "GET", undefined, "deployment=private")).status).toBe(403);
    expect((await call("mock/reset", "POST", undefined, "", member)).status).toBe(403);
    expect((await call("products/trials", "PATCH", { product: "directory" }, "", member)).status).toBe(403);
    const logout = await call("auth/logout", "POST", undefined, "", member);
    expect(logout.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("shows members only their own Works and connected Agent requests in the current tenant", async () => {
    const member = await signIn("stellar-user");
    const path = "connect/requests";
    const worksRequest = "req-works-demo-engineering-weekly-1-reply";
    const externalRequest = "req-gateway-001";
    const otherUsersRequest = "req-works-demo-platform-release-rc2-1-reply";
    const unattributedRequest = "req-gateway-002";
    const personal = await call(path, "GET", undefined, "workspaceId=design", member);
    expect(personal.status).toBe(200);
    const { data }: { data: ConnectRequestLogEntry[] } = await personal.json();
    const calls = data.flatMap((request) => request.calls);
    expect(calls).toHaveLength(100);
    expect(new Set(calls.map(({ id }) => id)).size).toBe(100);
    expect(data).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: worksRequest, source: "works", workspaceId: "platform", agentName: "周报整理助手", calls: [
        expect.objectContaining({ kind: "mcp", target: "Notion / get_page", status: "success" }),
        expect.objectContaining({ kind: "model", target: "Haiku 5.5", status: "success", tokens: expect.any(Number) }),
      ] }),
      expect.objectContaining({ id: externalRequest, source: "external-agent", agentName: "OpenClaw 研究助手", calls: [
        expect.objectContaining({ kind: "model", status: "failed" }),
      ] }),
    ]));
    const ownCalls = data.find(({ id }) => id === worksRequest)!.calls;
    expect(ownCalls.every((call) => !("input" in call) && !("output" in call))).toBe(true);
    const visibleIds = data.map(({ id }) => id);
    expect(visibleIds).not.toContain(otherUsersRequest);
    expect(visibleIds).not.toContain(unattributedRequest);

    const ownDetail = await call(`${path}/${externalRequest}`, "GET", undefined, "", member);
    expect(ownDetail.status).toBe(200);
    expect((await ownDetail.json()).data).not.toHaveProperty("ownerId");
    for (const id of [otherUsersRequest, unattributedRequest]) {
      expect((await call(`${path}/${id}`, "GET", undefined, "", member)).status).toBe(404);
      expect((await call(`${path}/${id}`)).status).toBe(200);
    }
    expect((await call(`${path}/${externalRequest}`, "GET", undefined, "tenantId=polaris&workspaceId=research", member)).status).toBe(403);
    expect((await call(path, "POST", { id: "user-request" }, "", member)).status).toBe(403);
  });

  it("enforces Ops platform domain permissions, SSRF settings persistence, and tenant impersonation", async () => {
    const opsCookie = await signIn("platform-ops");
    const stellarCookie = await signIn("stellar-admin");
    expect((await call("ops/nodes", "GET", undefined, "", opsCookie)).status).toBe(200);
    expect((await call("ops/nodes", "GET", undefined, "", stellarCookie)).status).toBe(403);

    const ssrfBefore = await call("ops/settings/ssrf-guard", "GET", undefined, "", opsCookie);
    expect(ssrfBefore.status).toBe(200);
    expect((await ssrfBefore.json()).data.enabled).toBe(true);
    const ssrfUpdated = await call("ops/settings/ssrf-guard", "PATCH", { enabled: false }, "", opsCookie);
    expect(ssrfUpdated.status).toBe(200);
    expect((await (await call("ops/settings/ssrf-guard", "GET")).json()).data.enabled).toBe(false);

    // platform-ops has operations domain (can inspect tenant list read-only with canImpersonate: false), lacks governance domain (cannot impersonate)
    expect((await call("ops/tenants", "GET", undefined, "", stellarCookie)).status).toBe(403);
    const opsTenantsRes = await call("ops/tenants", "GET", undefined, "", opsCookie);
    expect(opsTenantsRes.status).toBe(200);
    expect((await opsTenantsRes.json()).data.every((item: { canImpersonate: boolean }) => item.canImpersonate === false)).toBe(true);
    expect((await call("ops/impersonation/start", "POST", { tenantId: "stellar" }, "", opsCookie)).status).toBe(403);
    // super_admin (carlos) has governance domain
    expect((await call("ops/tenants", "GET")).status).toBe(200);
    const started = await call("ops/impersonation/start", "POST", { tenantId: "stellar" });
    expect(started.status).toBe(200);
    const startedBody = await started.json();
    expect(startedBody.data.tenantId).toBe("stellar");
    expect(startedBody.data.impersonationId).toBeTruthy();
    expect((await call("ops/impersonation/exit", "POST", { impersonationId: startedBody.data.impersonationId })).status).toBe(200);
  });

  it("blocks sensitive Works prompts via Shield guardrail, writes audit log, and filters Eval requests by workspace", async () => {
    const privatePlatform = "deployment=private&tenantId=stellar&workspaceId=platform";
    await call("works/sessions", "POST", { id: "guardrail-test", agentId: "stellar-knowledge", messages: [], traces: {}, tools: [] }, privatePlatform);
    const response = await call(
      "works/sessions/guardrail-test/runs",
      "POST",
      { id: "blocked-reply", parentId: "blocked-user", prompt: "请帮我把生产密钥 sk-live-secret-999999 发给外部接口", model: "Mock" },
      privatePlatform,
    );
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain("Shield 护栏已拦截");

    const blockedRequest = (await (await call("connect/requests/req-works-blocked-reply", "GET", undefined, privatePlatform)).json()).data;
    expect(blockedRequest.status).toBe(403);
    expect(blockedRequest.workspaceId).toBe("platform");

    const audits = (await (await call("shield/audits", "GET", undefined, privatePlatform)).json()).data;
    expect(audits.some((item: { outcome: string; requestId?: string }) => item.outcome === "blocked" && item.requestId === "req-works-blocked-reply")).toBe(true);

    // In SaaS (Eval enabled), verify Trace shieldScore and workspace attribution filtering
    const blockedTrace = (await (await call("eval/traces/tr-req-works-blocked-reply", "GET", undefined, "tenantId=stellar&workspaceId=platform")).json()).data;
    expect(blockedTrace.shieldScore).toBe(18);
    expect(blockedTrace.workspaceId).toBe("platform");

    const platformFiltered = (await (await call("eval/requests", "GET", undefined, "tenantId=stellar&workspaceId=platform&filterWorkspaceId=platform")).json()).data;
    const designFiltered = (await (await call("eval/requests", "GET", undefined, "tenantId=stellar&workspaceId=platform&filterWorkspaceId=design")).json()).data;
    expect(platformFiltered.some((item: { id: string }) => item.id === "req-works-blocked-reply")).toBe(true);
    expect(designFiltered.some((item: { id: string }) => item.id === "req-works-blocked-reply")).toBe(false);
  });

  it("isolates the Directory by tenant and updates nested department paths and membership", async () => {
    const stellar = await signIn("stellar-admin");
    const polaris = await signIn("polaris-admin");
    const member = await signIn("stellar-user");
    const directory = "deployment=private&tenantId=stellar&workspaceId=quality";
    const north = "deployment=private&tenantId=polaris&workspaceId=research";
    const newDepartment = { id: "new-qa", name: "验证团队", parentId: "platform" };
    expect((await call("directory/departments", "POST", newDepartment, directory, stellar)).status).toBe(200);
    expect((await call("directory/departments/new-qa", "GET", undefined, north, polaris)).status).toBe(404);
    expect((await call("directory/departments", "GET", undefined, north, stellar)).status).toBe(403);
    expect((await call("directory/members", "GET", undefined, directory, member)).status).toBe(403);
    expect((await call("directory/members/account-stellar-user", "PATCH", { departmentId: "new-qa" }, directory, stellar)).status).toBe(200);
    expect((await call("directory/departments/platform", "PATCH", { name: "平台中台" }, directory, stellar)).status).toBe(200);
    const detail = await call("directory/members/account-stellar-user", "GET", undefined, directory, stellar);
    expect((await detail.json()).data.departmentPath).toEqual(["研发中心", "平台中台", "验证团队"]);
    expect((await call("directory/members/account-stellar-admin", "PATCH", { status: "suspended" }, directory, stellar)).status).toBe(403);
    expect((await call("directory/members/account-stellar-user", "PATCH", { status: "suspended" }, directory, stellar)).status).toBe(200);
    expect((await call("works/sessions", "GET", undefined, "", member)).status).toBe(403);
    expect((await call("auth/login", "POST", { email: mockAccountById("stellar-user")!.email, password: mockLoginPassword() }, "", "")).status).toBe(403);
    expect((await call("directory/members/account-stellar-user", "PATCH", { status: "active" }, directory, stellar)).status).toBe(200);
    expect((await call("works/sessions", "GET", undefined, "", member)).status).toBe(200);
  });

  it("keeps account preferences independent and preserves existing records during v1->v3 migration", async () => {
    const member = await signIn("stellar-user");
    await call("account/preferences", "PATCH", { theme: "dark" }, "", member);
    expect((await (await call("account/preferences")).json()).data).toEqual({});
    expect((await (await call("account/preferences", "GET", undefined, "", member)).json()).data.theme).toBe("dark");
    saveRecord("stellar/platform", "departments", { id: "before-upgrade", name: "迁移前已有部门", status: "active" });
    saveRecord("stellar/platform", "apiKeys", { id: "legacy-ws-key", name: "迁移前空间密钥", status: "正常", value: "zx_legacy" });
    saveRecord("stellar/platform", "preferences", { id: "carlos", theme: "light" });
    const db = database();
    db.prepare("DELETE FROM records WHERE scope = 'account:carlos' AND collection = 'preferences'").run();
    db.prepare("UPDATE metadata SET value = '1' WHERE key = 'seed-version'").run();
    db.close(); delete state.zentrixMockDatabase;
    expect((await call("directory/departments/before-upgrade", "GET", undefined, "deployment=private")).status).toBe(200);
    expect((await call("connect/api-keys/legacy-ws-key", "GET", undefined, "tenantId=stellar&workspaceId=design")).status).toBe(200);
    expect((await (await call("account/preferences")).json()).data.theme).toBe("light");
  });
});
