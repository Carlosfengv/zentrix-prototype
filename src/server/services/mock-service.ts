import { randomUUID } from "node:crypto";
import { z } from "zod";
import { connectModelsEndpoint } from "@/lib/api/connect-models";
import { connectModelProvidersPath } from "@/lib/api/connect-model-providers";
import { routingPath } from "@/lib/api/routing/catalog";
import { connectMyRequestsPath, connectRequestsPath } from "@/lib/api/connect-requests";
import {
  connectCredentialReviewPath, connectDemoCallsPath, connectDistributionOptionsPath, connectMyCredentialsPath, connectMyResourcesPath,
} from "@/lib/api/connect-resources";
import { distributionTargetsSchema } from "@/lib/api/capability-distribution";
import { connectChannelsPath, worksChannelIdentitiesPath, worksChannelsPath } from "@/lib/api/enterprise-channels";
import { evalReportDatasetPath, evalReportsPath } from "@/lib/api/eval-reports";
import { mcpWriteSchema } from "@/lib/api/mcp";
import { getWorksAgentDefaultModelId } from "@/lib/api/works-agents";
import { worksModelsPath } from "@/lib/api/works-models";
import {
  canImpersonateTenant,
  canManageTenantAgents,
  canReadDiagnostics,
  hasPlatformDomain,
  hasWorkspacePermission,
  productScopeMode,
  type PlatformDomain,
  type WorkspaceAccess,
  type WorkspacePermission,
} from "@/features/workspace/workspace-scope";
import { productAccess, productIds, type WorkspaceDeployment, type WorkspaceProduct } from "@/features/workspace/workspace-products";
import { workspaceExtensions } from "@/features/workspace/workspace-slots";
import {
  accountRecordScope,
  getRecord,
  getSetting,
  inTransaction,
  listRecords,
  platformRecordScope,
  removeRecord,
  resetDatabase,
  saveRecord,
  saveSetting,
  tenantRecordScope,
  updateSetting,
  type CollectionName,
  type MockRecord,
} from "../repositories/database";
import { accountAccess, demoTenants, mockAccountById } from "../mock/accounts";
import { hasSameOrigin, mockLoginPrefillEnabled } from "../mock/local-config";
import { ApiError } from "./api-error";
import { connectModelCatalogRecord, createGroupModelLookup, modelGroupDistribution, readConnectModel, updateConnectModel } from "./connect-model-service";
import { handleModelProviders } from "./connect-model-providers";
import { withConnectRequestCalls } from "./connect-request-log";
import { handleConnectRouting } from "./connect-routing";
import { buildConnectDistribution, distributionOptions } from "./connect-distribution";
import {
  changeConnectCredential, readConnectCredentialReview, readConnectCredentials, reviewConnectCredential,
  revokeDisconnectedMcpCredentials, runConnectDemoCall,
} from "./connect-demo-service";
import { readConnectMyResource, readConnectMyResources } from "./connect-my-resources";
import { changeDirectory, getDirectoryDepartment } from "./directory-service";
import { handleConnectChannels, handleWorksChannelIdentities, handleWorksChannels } from "./enterprise-channel-service";
import { handleEvalReportDataset, handleEvalReports } from "./eval-report-service";
import {
  credentialLoginCookie,
  loginAccounts,
  logoutCookie,
  mockLoginEnabled,
  mockLoginPrefill,
  mockSessionForAccount,
  requireActiveAccount,
  requireSession,
} from "./mock-session";
import { saveMessageTrace, streamMockRun } from "./mock-run";
import { handleWorksAgents, isVisibleWorksSession, listReadableWorksAgents, requireRunnableWorksAgent } from "./works-agent-service";
import { handleWorksFiles } from "./works-file-service";
import { resolveWorksRunModel, worksModelOptions } from "./works-model-service";
import { handleWorksScheduledTasks } from "./works-scheduled-task-service";
import { readWorksApplications } from "./works-application-service";
import { readMcpCatalogEntry, readMcpDetail } from "./mcp-catalog-view";
import { handleSkills } from "./skill-service";

type RouteDefinition = {
  collection: CollectionName;
  product: WorkspaceProduct | "ops";
  read?: WorkspacePermission;
  write?: WorkspacePermission;
  diagnostics?: boolean;
  platformDomain?: PlatformDomain;
};

const routes: Record<string, RouteDefinition> = {
  [routingPath]: { collection: "routingRules", product: "connect", read: "manage_routing", write: "manage_routing" },
  [connectModelsEndpoint]: { collection: "models", product: "connect" },
  [connectModelProvidersPath]: { collection: "modelProviders", product: "connect", read: "manage_keys", write: "manage_keys" },
  "connect/mcp": { collection: "mcp", product: "connect", write: "manage_mcp" },
  "connect/skills": { collection: "skills", product: "connect", write: "manage_skills" },
  [connectChannelsPath]: { collection: "enterpriseChannels", product: "connect", read: "read", write: "manage_agents" },
  "connect/model-services": { collection: "modelServices", product: "connect", read: "manage_keys", write: "manage_keys" },
  "connect/api-keys": { collection: "apiKeys", product: "connect", read: "manage_keys", write: "manage_keys" },
  "connect/credentials": { collection: "credentials", product: "connect", read: "manage_keys", write: "manage_keys" },
  [connectRequestsPath]: { collection: "requests", product: "connect" },
  [connectMyRequestsPath]: { collection: "requests", product: "connect" },
  [connectMyResourcesPath]: { collection: "models", product: "connect" },
  [connectDistributionOptionsPath]: { collection: "members", product: "connect" },
  [connectMyCredentialsPath]: { collection: "connectDemoCredentials", product: "connect", write: "read" },
  [connectCredentialReviewPath]: { collection: "connectDemoCredentials", product: "connect", read: "manage_keys", write: "manage_keys" },
  [connectDemoCallsPath]: { collection: "requests", product: "connect", write: "read" },
  "connect/traces": { collection: "traces", product: "connect", diagnostics: true },
  "works/sessions": { collection: "sessions", product: "works", write: "write" },
  [worksModelsPath]: { collection: "preferences", product: "works", write: "read" },
  "works/files": { collection: "worksFiles", product: "works", write: "write" },
  "works/scheduled-tasks": { collection: "worksScheduledTasks", product: "works", write: "write" },
  "works/agents": { collection: "agents", product: "works" },
  [worksChannelsPath]: { collection: "worksChannelBindings", product: "works", write: "write" },
  [worksChannelIdentitiesPath]: { collection: "worksChannelIdentities", product: "works", write: "write" },
  "works/apps": { collection: "mcp", product: "works" },
  "works/skills": { collection: "skills", product: "works", write: "write" },
  "eval/requests": { collection: "requests", product: "eval", diagnostics: true },
  "eval/traces": { collection: "traces", product: "eval", diagnostics: true },
  [evalReportsPath]: { collection: "evalReports", product: "eval", write: "write" },
  [evalReportDatasetPath]: { collection: "requests", product: "eval" },
  "shield/policies": { collection: "policies", product: "shield", read: "manage_policies", write: "manage_policies" },
  "shield/audits": { collection: "audits", product: "shield" },
  "directory/members": { collection: "members", product: "directory", write: "write" },
  "directory/departments": { collection: "departments", product: "directory", write: "write" },
  "ops/nodes": { collection: "platformNodes", product: "ops", platformDomain: "operations" },
  "ops/settings": { collection: "platformSettings", product: "ops", platformDomain: "config" },
};

const bodySchema = z.record(z.string(), z.unknown());
const identifier = z.string().min(1).max(160);
const accountSelection = z.object({ accountId: identifier });
const impersonationStartSchema = z.object({ tenantId: identifier });
const credentials = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(1024),
});
const trialProductSchema = z.enum(productIds);
const trialUpdateSchema = z.union([
  z.object({ product: trialProductSchema }),
  z.object({ products: z.array(trialProductSchema) }),
]);
const extensionUpdateSchema = z.object({
  id: z.enum(workspaceExtensions.map(({ id }) => id)),
  enabled: z.boolean(),
});
const extensionSettingsSchema = z.record(z.string(), z.boolean());

function context(url: URL, defaults: WorkspaceAccess["defaultScope"]) {
  const tenantId = url.searchParams.get("tenantId") ?? defaults.tenantId;
  const workspaceId = url.searchParams.get("workspaceId") ?? defaults.workspaceId;
  const deployment: WorkspaceDeployment = url.searchParams.get("deployment") === "private" ? "private" : "saas";
  return {
    tenantId: tenantId ? identifier.parse(tenantId) : "",
    workspaceId: workspaceId ? identifier.parse(workspaceId) : "",
    deployment,
    scope: tenantId && workspaceId ? `${tenantId}/${workspaceId}` : "",
  };
}

function requirePlatformDomain(access: WorkspaceAccess, domain?: PlatformDomain) {
  if (!hasPlatformDomain(access.account, domain)) {
    throw new ApiError(403, "PLATFORM_FORBIDDEN", domain ? "当前平台账号缺少该权限域。" : "此操作需要平台管理员权限。");
  }
}

function listFilter(params: URLSearchParams) {
  const workspaceId = params.get("filterWorkspaceId");
  const query = params.get("q")?.trim().toLowerCase();
  const fields = (["provider", "category", "status"] as const).flatMap((field) => {
    const value = params.get(field);
    return value && value !== "all" ? [{ field, value }] : [];
  });
  return (record: { id: string; workspaceId?: unknown; provider?: unknown; category?: unknown; status?: unknown }) =>
    (!workspaceId || workspaceId === "all" || String(record.workspaceId ?? "") === workspaceId) &&
    (!query || JSON.stringify(record).toLowerCase().includes(query)) &&
    fields.every(({ field, value }) => String(record[field] ?? "") === value);
}

function authorize(access: WorkspaceAccess, ctx: ReturnType<typeof context>, route: RouteDefinition, method: string) {
  if (route.product === "ops") {
    requirePlatformDomain(access, route.platformDomain);
    return platformRecordScope();
  }
  const enabled = productAccess(ctx.deployment, getSetting<WorkspaceProduct[]>(`trials:${ctx.deployment}`, [])).enabled;
  if (!enabled.includes(route.product)) throw new ApiError(403, "PRODUCT_UNAVAILABLE", "当前产品尚未开通。");
  const creatingAgent = route.collection === "agents" && method === "POST";
  if (route.collection === "agents" && !creatingAgent && canManageTenantAgents(access, ctx.tenantId)) return tenantRecordScope(ctx.tenantId);
  if (route.diagnostics && !canReadDiagnostics(access, ctx, enabled)) {
    throw new ApiError(403, "DIAGNOSTICS_FORBIDDEN", "当前租户没有可用的 Eval 诊断权限。");
  }
  if (!hasWorkspacePermission(access, route.product, ctx, route.read)) {
    throw new ApiError(403, "SCOPE_FORBIDDEN", "当前账号无权访问该数据。");
  }
  const writePermission = creatingAgent ? "write" : route.write;
  if (method !== "GET" && (!writePermission || !hasWorkspacePermission(access, route.product, ctx, writePermission))) {
    throw new ApiError(403, "WRITE_FORBIDDEN", "当前账号没有执行此操作的权限。");
  }
  return productScopeMode(route.product) === "tenant" ? tenantRecordScope(ctx.tenantId) : ctx.scope;
}

async function applyScenario(url: URL, method: string) {
  const scenario = url.searchParams.get("scenario");
  if (scenario === "error") throw new ApiError(503, "MOCK_UNAVAILABLE", "模拟服务暂时不可用，请重试。");
  if (scenario === "slow") await new Promise(resolve => setTimeout(resolve, 700));
  if (scenario === "readonly" && method !== "GET") throw new ApiError(403, "WRITE_FORBIDDEN", "当前为只读演示场景。");
}

function requireRecord(scope: string, collection: CollectionName, id: string) {
  const record = getRecord(scope, collection, id);
  if (!record) throw new ApiError(404, "NOT_FOUND", "记录不存在，可能已被移除。");
  return record;
}

function sessionResponse(cookie: string, requestId: string) {
  return Response.json({ data: { ok: true }, requestId }, { headers: { "Set-Cookie": cookie, "Cache-Control": "no-store" } });
}

export async function handleMockRequest(request: Request, segments: string[], requestId: string) {
  const url = new URL(request.url), method = request.method, path = segments.join("/");
  if (!mockLoginEnabled()) throw new ApiError(404, "MOCK_DISABLED", "Mock 演示已关闭。");
  if (method !== "GET" && request.headers.get("sec-fetch-site") === "cross-site") throw new ApiError(403, "ORIGIN_FORBIDDEN", "请从 Zentrix 工作台执行此操作。");
  if (path === "auth/login" && method === "POST") {
    const { email, password } = credentials.parse(await request.json());
    return sessionResponse(credentialLoginCookie(request, email, password), requestId);
  }
  if (path === "auth/mock-credentials" && method === "POST") {
    if (!mockLoginPrefillEnabled(request.headers.get("host"))) {
      throw new ApiError(404, "MOCK_PREFILL_DISABLED", "当前环境未开启 Mock 填表。");
    }
    if (!hasSameOrigin(request)) throw new ApiError(403, "ORIGIN_FORBIDDEN", "请从 Zentrix 登录页填入演示账号。");
    const { accountId } = accountSelection.parse(await request.json());
    return mockLoginPrefill(accountId);
  }
  if (path === "auth/logout" && method === "POST") return sessionResponse(logoutCookie(request), requestId);
  const { account, sessionId } = requireSession(request);
  requireActiveAccount(account);
  if (path === "auth/switch" && method === "POST") {
    const { accountId } = accountSelection.parse(await request.json());
    return sessionResponse(mockSessionForAccount(request, accountId), requestId);
  }
  const access = accountAccess(account);
  const ctx = context(url, access.defaultScope);
  if (path === "bootstrap" && method === "GET") {
    const trials = getSetting<WorkspaceProduct[]>(`trials:${ctx.deployment}`, []);
    return { access, sessionId, accounts: loginAccounts(), trials, products: productAccess(ctx.deployment, trials) };
  }
  if (path === "mock/reset" && method === "POST") {
    requirePlatformDomain(access, "governance");
    resetDatabase();
    return { reset: true };
  }
  if (path === "products/trials" && method === "PATCH") {
    requirePlatformDomain(access, "governance");
    if (ctx.deployment !== "saas") throw new ApiError(403, "TRIAL_UNAVAILABLE", "私有化部署按许可证开通产品。");
    const key = `trials:${ctx.deployment}`;
    const body = trialUpdateSchema.parse(await request.json());
    if ("product" in body) {
      return updateSetting<WorkspaceProduct[]>(key, [], current => [...new Set([...current, body.product])]);
    }
    return saveSetting(key, [...new Set(body.products)]);
  }
  if (path === "extensions") {
    const key = `extensions:${ctx.deployment}`;
    if (method === "GET") return getSetting(key, {});
    if (method === "PATCH") {
      requirePlatformDomain(access, "governance");
      const body = await request.json();
      const change = extensionUpdateSchema.safeParse(body);
      if (change.success) {
        const { id, enabled } = change.data;
        return updateSetting<Record<string, boolean>>(key, {}, current => ({ ...current, [id]: enabled }));
      }
      return saveSetting(key, extensionSettingsSchema.parse(body));
    }
  }
  if (path === "ops/tenants" && method === "GET") {
    if (!hasPlatformDomain(access.account, "governance") && !hasPlatformDomain(access.account, "operations")) {
      throw new ApiError(403, "PLATFORM_FORBIDDEN", "当前账号缺少查看租户列表的平台权限。");
    }
    return demoTenants.map((tenant) => ({
      id: tenant.id,
      label: tenant.label,
      monogram: tenant.monogram,
      status: "active",
      workspaceCount: tenant.workspaces.length,
      memberCount: listRecords(tenantRecordScope(tenant.id), "members").length,
      requestCount: listRecords(tenantRecordScope(tenant.id), "requests").length,
      canImpersonate: canImpersonateTenant(access),
    }));
  }
  if (path === "ops/impersonation/start" && method === "POST") {
    if (!canImpersonateTenant(access)) {
      throw new ApiError(403, "PLATFORM_GOVERNANCE_REQUIRED", "仅持有平台治理域权限的管理员可发起租户代登。");
    }
    const { tenantId } = impersonationStartSchema.parse(await request.json());
    const target = demoTenants.find((item) => item.id === tenantId);
    if (!target) throw new ApiError(404, "TENANT_NOT_FOUND", "目标租户不存在。");
    const impersonationId = `imp-${randomUUID()}`;
    saveRecord(tenantRecordScope(target.id), "audits", {
      id: `audit-${randomUUID()}`,
      time: new Date().toISOString(),
      kind: "configuration",
      summary: `平台管理员发起代登进入 ${target.label}`,
      policy: "平台代登审计",
      actor: account.displayName,
      outcome: "updated",
    });
    return { impersonationId, tenantId: target.id, tenantLabel: target.label };
  }
  if (path === "ops/impersonation/exit" && method === "POST") {
    if (!canImpersonateTenant(access)) {
      throw new ApiError(403, "PLATFORM_GOVERNANCE_REQUIRED", "无权退出代登会话。");
    }
    const body = bodySchema.parse(await request.json().catch(() => ({})));
    const tenantId = typeof body.tenantId === "string" ? body.tenantId : undefined;
    if (tenantId && demoTenants.some((item) => item.id === tenantId)) {
      saveRecord(tenantRecordScope(tenantId), "audits", {
        id: `audit-${randomUUID()}`,
        time: new Date().toISOString(),
        kind: "configuration",
        summary: "平台管理员退出租户代登并返回 Ops",
        policy: "平台代登审计",
        actor: account.displayName,
        outcome: "updated",
      });
    }
    return { exited: true };
  }
  if (path === "account/profile" || path === "account/preferences") {
    const collection = segments[1] as "profile" | "preferences";
    const scope = accountRecordScope(account.id);
    await applyScenario(url, method);
    if (method === "GET") return getRecord(scope, collection, account.id) ?? {};
    if (method === "PATCH") return saveRecord(scope, collection, { ...getRecord(scope, collection, account.id), ...bodySchema.parse(await request.json()), id: account.id });
  }
  const routePath = segments.slice(0, 2).join("/");
  const definition = routes[routePath];
  if (!definition) throw new ApiError(404, "ENDPOINT_NOT_FOUND", "接口不存在。");
  const agentInformation = definition.collection === "agents" && segments.length === 4 && segments[3] === "information";
  const modelDetail = routePath === connectModelsEndpoint && segments.length === 3;
  const route: RouteDefinition = agentInformation ? { ...definition, write: "write" }
    : modelDetail && method === "PATCH" ? { ...definition, write: "manage_models" }
    : definition;
  const scope = authorize(access, ctx, route, method);
  if (url.searchParams.has("scenario")) {
    await applyScenario(url, method);
    requireActiveAccount(account);
    authorize(access, ctx, route, method);
  }
  const id = segments[2];
  if (routePath === connectModelProvidersPath) return handleModelProviders(request, scope, access.account.displayName, segments.slice(2));
  if (routePath === routingPath) return handleConnectRouting(request, access, ctx, segments.slice(2));
  if (routePath === connectMyResourcesPath) {
    const empty = url.searchParams.get("scenario") === "empty";
    if (!id) return readConnectMyResources(access, ctx.tenantId, empty);
    if ((id !== "model" && id !== "mcp") || segments.length !== 4 || empty) {
      throw new ApiError(404, "RESOURCE_UNAVAILABLE", "当前没有可查看的资源。");
    }
    return readConnectMyResource(access, ctx.tenantId, id, identifier.parse(segments[3]));
  }
  if (routePath === connectDistributionOptionsPath) {
    if (!(["manage_models", "manage_mcp", "manage_keys", "manage_skills"] as const).some((permission) =>
      hasWorkspacePermission(access, "connect", ctx, permission))) {
      throw new ApiError(403, "READ_FORBIDDEN", "当前账号没有资源分发权限。");
    }
    if (id) throw new ApiError(404, "ENDPOINT_NOT_FOUND", "接口不存在。");
    return distributionOptions(access, ctx.tenantId);
  }
  if (routePath === connectMyCredentialsPath) {
    if (!id && method === "GET") return url.searchParams.get("scenario") === "empty" ? [] : readConnectCredentials(access, ctx.tenantId);
    if (!id && method === "POST") return changeConnectCredential(access, ctx.tenantId, await request.json());
    throw new ApiError(405, "METHOD_NOT_ALLOWED", "不支持此操作。");
  }
  if (routePath === connectCredentialReviewPath) {
    if (!id && method === "GET") return readConnectCredentialReview(ctx.tenantId);
    if (id && segments.length === 3 && method === "PATCH") return reviewConnectCredential(ctx.tenantId, identifier.parse(id), await request.json());
    throw new ApiError(405, "METHOD_NOT_ALLOWED", "不支持此操作。");
  }
  if (routePath === connectDemoCallsPath) {
    if (!id && method === "POST") return runConnectDemoCall(access, ctx.tenantId, await request.json());
    throw new ApiError(405, "METHOD_NOT_ALLOWED", "不支持此操作。");
  }
  if (routePath === connectChannelsPath) return handleConnectChannels(request, access, ctx, segments.slice(2));
  if (routePath === evalReportDatasetPath) return handleEvalReportDataset(request, access, ctx.tenantId);
  if (routePath === evalReportsPath) return handleEvalReports(request, access, ctx.tenantId, segments.slice(2));
  if (routePath === worksChannelsPath) return handleWorksChannels(request, access, ctx, segments.slice(2));
  if (routePath === worksChannelIdentitiesPath) return handleWorksChannelIdentities(request, access, ctx, segments.slice(2));
  if (routePath === worksModelsPath) {
    if (id || (method !== "GET" && method !== "PATCH")) throw new ApiError(404, "ENDPOINT_NOT_FOUND", "接口不存在。");
    return worksModelOptions(access, ctx, method === "GET" && url.searchParams.get("scenario") === "empty", method === "PATCH" ? await request.json() : undefined);
  }
  if (route.collection === "worksFiles") return handleWorksFiles(request, scope, access, ctx, segments.slice(2));
  if (route.collection === "worksScheduledTasks") {
    const { enabled } = productAccess(ctx.deployment, getSetting<WorkspaceProduct[]>(`trials:${ctx.deployment}`, []));
    return handleWorksScheduledTasks(request, scope, access, ctx, enabled, segments.slice(2));
  }
  if ((routePath === connectModelsEndpoint || routePath === "connect/mcp") && segments.length > 3) {
    throw new ApiError(404, "ENDPOINT_NOT_FOUND", "接口不存在。");
  }
  const memberCatalog = method === "GET" && (
    (routePath === connectModelsEndpoint && !hasWorkspacePermission(access, "connect", ctx, "manage_models")) ||
    (routePath === "connect/mcp" && !hasWorkspacePermission(access, "connect", ctx, "manage_mcp"))
  );
  if (memberCatalog) {
    const model = routePath === connectModelsEndpoint;
    const empty = url.searchParams.get("scenario") === "empty";
    if (id) {
      if (empty) throw new ApiError(404, "RESOURCE_UNAVAILABLE", "当前没有可查看的资源。");
      return readConnectMyResource(access, ctx.tenantId, model ? "model" : "mcp", identifier.parse(id));
    }
    const granted = readConnectMyResources(access, ctx.tenantId, empty);
    return (model ? granted.models : granted.mcp).filter(listFilter(url.searchParams));
  }
  if (modelDetail) {
    const modelId = identifier.parse(id);
    const audience = { ...ctx, accountId: account.id };
    if (method === "PATCH") {
      return updateConnectModel(access, audience, modelId, await request.json());
    }
    return readConnectModel(access, audience, modelId);
  }
  if (route.collection === "skills") {
    if (segments.length > 3) throw new ApiError(404, "ENDPOINT_NOT_FOUND", "接口不存在。");
    return handleSkills(request, segments[0] === "connect" ? "connect" : "works", access, ctx, id ? identifier.parse(id) : undefined);
  }
  if (route.collection === "agents") {
    if (segments.length > 3 && !agentInformation) throw new ApiError(404, "ENDPOINT_NOT_FOUND", "接口不存在。");
    return handleWorksAgents(request, access, ctx, id ? identifier.parse(id) : undefined, agentInformation);
  }
  if (route.product === "works" && route.collection === "mcp") {
    if (segments.length > 3) throw new ApiError(404, "ENDPOINT_NOT_FOUND", "接口不存在。");
    return readWorksApplications(access, ctx, url.searchParams.get("scenario") === "empty", id ? identifier.parse(id) : undefined);
  }
  const enabledProducts = productAccess(ctx.deployment, getSetting<WorkspaceProduct[]>(`trials:${ctx.deployment}`, [])).enabled;
  const hideTraces = route.collection === "sessions" && !canReadDiagnostics(access, ctx, enabledProducts);
  const sessionAgents = route.collection === "sessions"
    ? new Set(listReadableWorksAgents(access, ctx).map(({ id }) => id))
    : undefined;
  const connectRequests = route.product === "connect" && route.collection === "requests";
  const ownRequests = connectRequests && (routePath === connectMyRequestsPath || !hasWorkspacePermission(access, "connect", ctx, "view_connect_requests"));
  const isVisible = (record: MockRecord) => (!ownRequests || record.ownerId === account.id)
    && (!sessionAgents || isVisibleWorksSession(record, sessionAgents, account.id));
  const groupModel = route.collection === "modelServices" ? createGroupModelLookup(scope) : undefined;

  function getVisibleRecord(recordId: string) {
    const record = requireRecord(scope, route.collection, recordId);
    if (!isVisible(record)) throw new ApiError(404, "NOT_FOUND", "记录不存在，可能已被移除。");
    return record;
  }

  function present(record: MockRecord): MockRecord {
    if (route.collection === "models") return connectModelCatalogRecord(record);
    if (route.collection === "mcp") return method === "GET" && !id ? readMcpCatalogEntry(record) : readMcpDetail(record);
    if (groupModel) {
      const names = Array.isArray(record.models) ? record.models.filter((name): name is string => typeof name === "string") : [];
      return { ...record, members: names.map(groupModel), distribution: modelGroupDistribution(ctx.tenantId, record) };
    }
    if (route.collection === "requests") {
      const summary = { ...record };
      if (connectRequests && !summary.callerName && typeof record.ownerId === "string") {
        summary.callerName = mockAccountById(record.ownerId)?.displayName;
      }
      delete summary.ownerId;
      return summary;
    }
    if (!hideTraces) return record;
    const visible = { ...record };
    delete visible.traces;
    return visible;
  }
  if (segments[0] === "works" && segments[1] === "sessions" && id && segments[3] === "runs" && method === "POST") {
    const session = getVisibleRecord(identifier.parse(id));
    const agent = requireRunnableWorksAgent(access, ctx, identifier.parse(session.agentId));
    return streamMockRun(request, scope, tenantRecordScope(ctx.tenantId), { workspaceId: ctx.workspaceId, ownerId: account.id, agentName: agent.name }, id,
      modelId => resolveWorksRunModel(access, ctx, modelId ?? session.agentModelId ?? getWorksAgentDefaultModelId(agent)),
      { enabled: enabledProducts.includes("shield"), actor: account.displayName });
  }
  if (method === "GET") {
    if (id && route.collection === "departments") return getDirectoryDepartment(scope, identifier.parse(id));
    if (id) {
      const record = present(getVisibleRecord(identifier.parse(id)));
      return connectRequests ? withConnectRequestCalls(scope, [record])[0] : record;
    }
    const records = url.searchParams.get("scenario") === "empty" ? []
      : listRecords(scope, route.collection).filter(isVisible).map(present).filter(listFilter(url.searchParams));
    return connectRequests ? withConnectRequestCalls(scope, records) : records;
  }
  if (route.collection === "members" || route.collection === "departments") {
    if (method === "DELETE" && !id) throw new ApiError(400, "ID_REQUIRED", "请指定要删除的记录。");
    const tenant = access.tenants.find(item => item.id === ctx.tenantId)!;
    const body = method === "DELETE" ? undefined : await request.json();
    return changeDirectory(scope, tenant.label, account.id, route.collection, method, id, body);
  }
  if (method === "DELETE") {
    if (!id) throw new ApiError(400, "ID_REQUIRED", "请指定要删除的记录。");
    const record = getVisibleRecord(id);
    if (route.collection === "mcp") {
      inTransaction(() => {
        removeRecord(scope, route.collection, id);
        revokeDisconnectedMcpCredentials(ctx.tenantId, { ...record, published: false });
      });
    } else removeRecord(scope, route.collection, id);
    return { id, deleted: true };
  }
  if (method === "POST" || method === "PATCH") {
    const body = await request.json();
    const input = route.collection === "mcp" ? mcpWriteSchema.parse(body) : bodySchema.parse(body);
    if (route.collection === "mcp" && typeof input.published !== "boolean" && typeof input.status === "string") {
      input.published = input.status === "enabled";
    }
    if (typeof input.name === "string") input.name = z.string().trim().min(1).max(200).parse(input.name);
    if (typeof input.title === "string") input.title = z.string().trim().min(1).max(200).parse(input.title);
    const recordId = identifier.parse(id ?? input.id ?? randomUUID());
    const previous = method === "PATCH" ? getVisibleRecord(recordId) : undefined;
    if (route.collection === "sessions") {
      const initialModelId = input.initialModelId;
      delete input.initialModelId;
      delete input.agentSessionOwnerId;
      delete input.agentModelId;
      if (previous) {
        delete input.agentId;
        delete input.agent;
      } else {
        if (input.agentId === undefined) throw new ApiError(400, "AGENT_REQUIRED", "请选择智能体。");
        const agent = requireRunnableWorksAgent(access, ctx, identifier.parse(input.agentId));
        if (initialModelId !== undefined) resolveWorksRunModel(access, ctx, identifier.parse(initialModelId));
        Object.assign(input, { agentId: agent.id, agentModelId: getWorksAgentDefaultModelId(agent), agent: agent.name, title: `${agent.name} · 新会话`, agentSessionOwnerId: account.id });
      }
      input.updatedAt = new Date().toISOString();
    }
    if (method === "POST" && getRecord(scope, route.collection, recordId)) throw new ApiError(409, "ALREADY_EXISTS", "该记录已存在。");
    if (method === "POST" && typeof input.name !== "string" && typeof input.title !== "string") throw new ApiError(400, "NAME_REQUIRED", "请填写名称或标题。");
    const record: MockRecord = {
      ...previous,
      ...input,
      id: recordId,
      ...(route.collection === "platformSettings" ? { updatedAt: new Date().toISOString(), updatedBy: account.displayName } : {}),
    };
    if (route.collection === "mcp" || route.collection === "modelServices") {
      if (route.collection === "modelServices") delete record.members;
      if (input.distributionTargets !== undefined) {
        record.distribution = buildConnectDistribution(access, ctx.tenantId, distributionTargetsSchema.parse(input.distributionTargets));
        delete record.distributionTargets;
      } else if (route.collection === "modelServices" && "workspaceIds" in input && !("distribution" in input)) {
        delete record.distribution;
      }
    }
    if (route.collection === "mcp") {
      inTransaction(() => {
        saveRecord(scope, route.collection, record);
        revokeDisconnectedMcpCredentials(ctx.tenantId, record);
      });
    } else saveRecord(scope, route.collection, record);
    if (route.collection === "sessions" && Array.isArray(input.messages)) {
      const tenantScope = tenantRecordScope(ctx.tenantId);
      const agent = typeof record.agentId === "string" ? getRecord(scope, "agents", record.agentId) : undefined;
      const agentName = typeof agent?.name === "string" ? agent.name : undefined;
      for (const message of input.messages) {
        if (message && typeof message === "object" && "id" in message && "role" in message && "text" in message) {
          saveMessageTrace(tenantScope, message as Parameters<typeof saveMessageTrace>[1], { workspaceId: ctx.workspaceId, ownerId: account.id, agentName });
        }
      }
    }
    if (route.collection === "policies" && typeof input.enabled === "boolean" && input.enabled !== previous?.enabled) {
      saveRecord(scope, "audits", { id: `audit-${randomUUID()}`, time: new Date().toISOString(), kind: "configuration", summary: `${input.enabled ? "启用" : "停用"}${record.name}`, policy: record.name, actor: account.displayName, outcome: "updated" });
    }
    return present(record);
  }
  throw new ApiError(405, "METHOD_NOT_ALLOWED", "不支持此操作。");
}
