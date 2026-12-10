import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createChatThreadDemoReply } from "@/components/blocks/chat-thread-01/chat-thread-demo-data";
import type { GatewayRequest, WorkspaceTrace } from "@/features/eval/workspace-trace-data";
import { hasWorkspacePermission, type WorkspaceAccess } from "@/features/workspace/workspace-scope";
import { connectModelInvocationPath } from "@/lib/api/connect-models";
import {
  connectCredentialActionSchema, connectDemoCallSchema,
  type ConnectCredential, type ConnectCredentialResult, type ConnectDemoCallInput, type ConnectDemoCallResult,
} from "@/lib/api/connect-resources";
import { accountAccess, mockAccountById } from "../mock/accounts";
import { getRecord, inTransaction, listRecords, saveRecord, tenantRecordScope, type MockRecord } from "../repositories/database";
import { ApiError } from "./api-error";
import { connectWorkspaces, requireConnectAudience, type ConnectAudience } from "./connect-distribution";
import { connectModelSources } from "./connect-model-service";
import { connectMcpSources, readMcpCatalogEntry, readMcpDetail } from "./mcp-catalog-view";

const credentialCollection = "connectDemoCredentials" as const;
const gatewayOrigin = "https://gateway.zentrix.example";

function seededCredentials(access: WorkspaceAccess, tenantId: string): ConnectCredential[] {
  if (tenantId !== "stellar" || access.account.id !== "stellar-user") return [];
  const common = {
    kind: "model-key", status: "active", ownerId: access.account.id, ownerName: access.account.displayName,
    workspaceId: "platform", workspaceLabel: "平台工程", createdAt: "2026-11-25T02:00:00.000Z",
  } as const;
  return [
    { ...common, id: "key-weekly", name: "研发周报", prefix: "zx_demo_8a16", resourceIds: ["haiku-5.5"], resourceNames: ["Haiku 5.5"] },
    { ...common, id: "key-platform", name: "平台工程联调", prefix: "zx_demo_1b72", resourceIds: ["haiku-5.5", "sonnet-5.5"], resourceNames: ["Haiku 5.5", "Sonnet 5.5"] },
    { ...common, id: "key-quota-sample", name: "限额验证", prefix: "zx_demo_7c43", resourceIds: ["sonnet-5.5"], resourceNames: ["Sonnet 5.5"], limited: true },
    { ...common, id: "key-rejected-sample", name: "工单摘要", status: "rejected", reviewNote: "请补充调用方系统与使用场景后重新申请。",
      resourceIds: ["sonnet-5.5"], resourceNames: ["Sonnet 5.5"] },
    { ...common, id: "mcp-expired-sample", name: "客服服务台", kind: "mcp-token", prefix: "mcp_demo_26a1",
      expiresAt: "2026-11-25T10:00:00.000Z", resourceIds: ["service-desk"], resourceNames: ["客服服务台"] },
  ];
}

function credentialStatus(credential: ConnectCredential): ConnectCredential {
  if (credential.status === "active" && credential.expiresAt && Date.parse(credential.expiresAt) <= Date.now()) {
    return { ...credential, status: "expired" };
  }
  return credential;
}

export function readConnectCredentials(access: WorkspaceAccess, tenantId: string): ConnectCredential[] {
  const credentials = new Map(seededCredentials(access, tenantId).map((credential) => [credential.id, credential]));
  for (const record of listRecords(tenantRecordScope(tenantId), credentialCollection) as ConnectCredential[]) {
    if (record.ownerId === access.account.id) credentials.set(record.id, record);
  }
  return [...credentials.values()].map(credentialStatus).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function getOwnCredential(access: WorkspaceAccess, tenantId: string, id: string) {
  return readConnectCredentials(access, tenantId).find((credential) => credential.id === id);
}

function activePersonalAuthorization(access: WorkspaceAccess, audience: ConnectAudience, resourceId: string) {
  return readConnectCredentials(access, audience.tenantId).some((credential) =>
    credential.kind === "mcp-oauth" && credential.status === "active" && credential.workspaceId === audience.workspaceId
      && credential.resourceIds.includes(resourceId));
}

function modelGranted(access: WorkspaceAccess, audience: ConnectAudience, record: MockRecord, groups: readonly MockRecord[]) {
  return hasWorkspacePermission(access, "connect", audience, "invoke_models") && connectModelSources(record, groups, audience).length > 0;
}

function modelName(record: MockRecord) {
  return String(record.displayName || record.name || record.id);
}

function resourceUnavailable() {
  return new ApiError(404, "RESOURCE_UNAVAILABLE", "该资源在所选工作空间不可用。");
}

function baseCredential(access: WorkspaceAccess, audience: ConnectAudience) {
  return {
    id: randomUUID(), ownerId: access.account.id, ownerName: access.account.displayName, workspaceId: audience.workspaceId,
    workspaceLabel: connectWorkspaces(access, audience.tenantId).find(({ id }) => id === audience.workspaceId)?.label ?? audience.workspaceId,
    createdAt: new Date().toISOString(),
  };
}

function publicSampleToken(id: string) {
  return `mcp_demo_${id.replaceAll("-", "")}`;
}

export function changeConnectCredential(access: WorkspaceAccess, tenantId: string, input: unknown): ConnectCredentialResult {
  const action = connectCredentialActionSchema.parse(input);
  const scope = tenantRecordScope(tenantId);
  if (action.action === "revoke") {
    const existing = getOwnCredential(access, tenantId, action.id);
    if (!existing) throw new ApiError(404, "CREDENTIAL_NOT_FOUND", "当前账号没有这项凭据。");
    const credential: ConnectCredential = { ...existing, status: "revoked" };
    saveRecord(scope, credentialCollection, credential);
    return { credential };
  }
  const audience = requireConnectAudience(access, tenantId, action.workspaceId);
  if (action.action === "apply") {
    const groups = listRecords(scope, "modelServices");
    const modelIds = [...new Set(action.modelIds)];
    const modelNames = modelIds.map((id) => {
      const model = getRecord(scope, "models", id);
      if (!model || !modelGranted(access, audience, model, groups)) throw resourceUnavailable();
      return modelName(model);
    });
    return inTransaction(() => {
      const pending = readConnectCredentials(access, tenantId).find((credential) => credential.kind === "model-key"
        && credential.status === "pending" && credential.workspaceId === audience.workspaceId && credential.name === action.name
        && credential.purpose === action.purpose && JSON.stringify([...credential.resourceIds].sort()) === JSON.stringify([...modelIds].sort()));
      if (pending) return { credential: pending };
      const credential: ConnectCredential = {
        ...baseCredential(access, audience), kind: "model-key", status: "pending",
        name: action.name, purpose: action.purpose, resourceIds: modelIds, resourceNames: modelNames,
      };
      saveRecord(scope, credentialCollection, credential);
      return { credential };
    });
  }
  const record = getRecord(scope, "mcp", action.resourceId);
  if (!record || !connectMcpSources(readMcpCatalogEntry(record), access, audience).length) throw resourceUnavailable();
  const mcp = readMcpDetail(record);
  const personalAuthorization = mcp.authMethod === "oauth";
  if (action.action === "authorize" && !personalAuthorization) {
    throw new ApiError(400, "AUTHORIZATION_NOT_NEEDED", "此服务使用企业连接凭据。");
  }
  if (action.action === "issue" && personalAuthorization && !activePersonalAuthorization(access, audience, mcp.id)) {
    throw new ApiError(403, "MCP_AUTHORIZATION_REQUIRED", "请先完成个人授权，再获取连接配置。");
  }
  const base = baseCredential(access, audience);
  const credential: ConnectCredential = {
    ...base,
    kind: action.action === "authorize" ? "mcp-oauth" : "mcp-token",
    status: "active", name: mcp.name, resourceIds: [mcp.id], resourceNames: [mcp.name],
    ...(action.action === "issue" ? {
      prefix: publicSampleToken(base.id).slice(0, 15),
      expiresAt: new Date(Date.now() + action.hours * 3_600_000).toISOString(),
    } : {}),
  };
  saveRecord(scope, credentialCollection, credential);
  if (action.action === "authorize") return { credential };
  return {
    credential,
    configuration: JSON.stringify({
      mcpServers: {
        [mcp.id]: {
          type: "streamable-http",
          url: `${gatewayOrigin}/mcp/${encodeURIComponent(mcp.id)}`,
          headers: { Authorization: `Bearer ${publicSampleToken(credential.id)}` },
        },
      },
    }, null, 2),
  };
}

export function readConnectCredentialReview(tenantId: string) {
  return (listRecords(tenantRecordScope(tenantId), credentialCollection) as ConnectCredential[])
    .map(credentialStatus).filter(({ kind }) => kind === "model-key" || kind === "mcp-token")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const reviewSchema = z.object({ action: z.enum(["approve", "reject", "revoke"]), note: z.string().trim().max(240).optional() });

export function reviewConnectCredential(tenantId: string, id: string, input: unknown) {
  const scope = tenantRecordScope(tenantId);
  const { action, note } = reviewSchema.parse(input);
  return inTransaction(() => {
    const credential = getRecord(scope, credentialCollection, id) as ConnectCredential | undefined;
    if (!credential) throw new ApiError(404, "CREDENTIAL_NOT_FOUND", "该凭据已不存在。");
    if (action === "revoke" && credential.kind === "mcp-token") {
      return saveRecord(scope, credentialCollection, { ...credential, status: "revoked" });
    }
    if (credential.kind !== "model-key" || credential.status !== "pending" || action === "revoke") {
      throw new ApiError(409, "APPLICATION_PROCESSED", "这项申请已经处理，请刷新列表。");
    }
    if (action === "reject") {
      return saveRecord(scope, credentialCollection, { ...credential, status: "rejected", reviewNote: note || "请确认调用用途和模型范围后重新申请。" });
    }
    const owner = mockAccountById(credential.ownerId);
    if (!owner) throw resourceUnavailable();
    const ownerAccess = accountAccess(owner);
    const audience = requireConnectAudience(ownerAccess, tenantId, credential.workspaceId);
    const groups = listRecords(scope, "modelServices");
    const granted = credential.resourceIds.every((modelId) => {
      const model = getRecord(scope, "models", modelId);
      return model && modelGranted(ownerAccess, audience, model, groups);
    });
    if (!granted) throw new ApiError(409, "APPLICATION_SCOPE_CHANGED", "申请的模型授权已变化，请驳回后让成员重新申请。");
    return saveRecord(scope, credentialCollection, { ...credential, status: "active", prefix: `zx_demo_${id.slice(0, 4)}` });
  });
}

export function revokeDisconnectedMcpCredentials(tenantId: string, record: MockRecord) {
  const scope = tenantRecordScope(tenantId);
  const mcp = readMcpCatalogEntry(record);
  for (const credential of listRecords(scope, credentialCollection) as ConnectCredential[]) {
    if (credential.kind === "model-key" || credential.status !== "active" || !credential.resourceIds.includes(mcp.id)) continue;
    const owner = mockAccountById(credential.ownerId);
    const audience = { tenantId, workspaceId: credential.workspaceId, accountId: credential.ownerId };
    if (!owner || !connectMcpSources(mcp, accountAccess(owner), audience).length) {
      saveRecord(scope, credentialCollection, { ...credential, status: "revoked" });
    }
  }
}

type CallFailure = { errorCode: string; errorMessage: string; httpStatus: number };

function validateDemoCall(access: WorkspaceAccess, audience: ConnectAudience, input: ConnectDemoCallInput, record: MockRecord,
  credential: ConnectCredential | undefined, granted: boolean): CallFailure | undefined {
  if (input.credentialId) {
    if (credential?.status === "expired" && credential.workspaceId === audience.workspaceId) {
      return { errorCode: "CREDENTIAL_EXPIRED", errorMessage: "当前凭据已到期，请重新获取连接配置或更换密钥。", httpStatus: 401 };
    }
    if (!credential || credential.status !== "active" || credential.workspaceId !== audience.workspaceId
      || credential.kind !== (input.kind === "model" ? "model-key" : "mcp-token")) {
      return { errorCode: "CREDENTIAL_UNAVAILABLE", errorMessage: "当前凭据已失效或不适用于所选工作空间，请选择可用凭据。", httpStatus: 401 };
    }
  }
  if (input.kind === "model") {
    if (!granted) return {
      errorCode: credential?.resourceIds.includes(record.id) ? "MODEL_OUTSIDE_OWNER_SCOPE" : "MODEL_UNAVAILABLE",
      errorMessage: "当前模型已不可用，请联系管理员核对分发范围。", httpStatus: 403,
    };
    if (!credential && record.category !== "chat") {
      return { errorCode: "KEY_REQUIRED", errorMessage: "此模型需要通过 API 密钥接入。", httpStatus: 400 };
    }
    if (credential && !credential.resourceIds.includes(record.id)) {
      return { errorCode: "MODEL_NOT_ON_KEY", errorMessage: "当前密钥未包含此模型，请选择其他密钥或申请授权。", httpStatus: 403 };
    }
  } else {
    const mcp = readMcpDetail(record);
    if (!granted) {
      return { errorCode: "MCP_UNAVAILABLE", errorMessage: "该 MCP 服务已不可用，请联系管理员。", httpStatus: 403 };
    }
    if (mcp.authMethod === "oauth" && !activePersonalAuthorization(access, audience, record.id)) {
      return { errorCode: "MCP_AUTHORIZATION_REQUIRED", errorMessage: "请先完成个人授权。", httpStatus: 403 };
    }
    if (!credential?.resourceIds.includes(record.id)) {
      return { errorCode: "MCP_TOKEN_REQUIRED", errorMessage: "请先获取此 MCP 服务的连接配置。", httpStatus: 401 };
    }
    if (!mcp.tools?.some((tool) => tool.toolName === input.toolName && tool.status === "active")) {
      return { errorCode: "TOOL_UNAVAILABLE", errorMessage: "请选择当前可调用的工具。", httpStatus: 400 };
    }
  }
  if (credential?.limited) return { errorCode: "TOKEN_QUOTA_EXHAUSTED", errorMessage: "该密钥本周期的示例额度已用完，请选择其他密钥。", httpStatus: 429 };
}

export function runConnectDemoCall(access: WorkspaceAccess, tenantId: string, body: unknown): ConnectDemoCallResult {
  const input = connectDemoCallSchema.parse(body);
  const audience = requireConnectAudience(access, tenantId, input.workspaceId);
  const scope = tenantRecordScope(tenantId);
  const record = getRecord(scope, input.kind === "model" ? "models" : "mcp", input.resourceId);
  if (!record) throw resourceUnavailable();
  const credential = input.credentialId ? getOwnCredential(access, tenantId, input.credentialId) : undefined;
  const granted = input.kind === "model"
    ? modelGranted(access, audience, record, listRecords(scope, "modelServices"))
    : connectMcpSources(readMcpCatalogEntry(record), access, audience).length > 0;
  const canNameResource = granted || credential?.resourceIds.includes(record.id);
  const failure = validateDemoCall(access, audience, input, record, credential, granted);
  const requestId = `req-connect-${randomUUID().slice(0, 12)}`;
  const timestamp = new Date().toISOString();
  const model = input.kind === "model";
  const toolName = input.toolName ?? "";
  const name = canNameResource ? modelName(record) : model ? "模型" : "MCP 服务";
  const target = model || !toolName || !canNameResource ? name : `${name} / ${toolName}`;
  const provider = model && canNameResource ? String(record.provider ?? "Zentrix") : name;
  const durationMs = failure ? 31 : model ? 682 : 164;
  const invocationPath = connectModelInvocationPath(record.id, record.typeLabel);
  const parameters = model && invocationPath === "/chat/completions" ? input.parameters : undefined;
  const reply = failure ? undefined
    : model ? invocationPath === "/embeddings" ? "已返回示例向量 [0.0162, -0.0274, 0.0111, 0.0048, …]"
      : invocationPath === "/rerank" ? "已返回示例排序。文档 1 的相关度为 0.94，文档 2 的相关度为 0.61。"
      : invocationPath === "/chat/completions" ? createChatThreadDemoReply(input.prompt ?? "请给出今日工作的简短摘要。", "zh-CN")
      : "调用已完成，原型以文本展示本次模拟结果。"
    : toolName === "get_ticket"
      ? "工单 ZT-1842 · 待跟进\n优先级 P2 · 客服运营\n当前分派给平台工程队列。"
      : `${toolName} 执行完成，已返回${name}的示例结果。`;
  // Keep the response cap consistent with the demo's three-character token estimate.
  const text = reply && parameters ? reply.slice(0, parameters.max_tokens * 3).replace(/[\uD800-\uDBFF]$/u, "") : reply;
  const inputTokens = model && text ? Math.ceil((input.prompt?.length ?? 0) / 3) : 0;
  const outputTokens = model && text && invocationPath === "/chat/completions" ? Math.ceil(text.length / 3) : 0;
  const tokens = model && text ? inputTokens + outputTokens : undefined;
  const title = model ? credential ? "模型 API 调用" : "Connect 模型试用" : "MCP 工具调用";
  const path = model ? `/v1${invocationPath}` : "/mcp/tools/call";
  const trace: WorkspaceTrace = {
    title, requestId, workspaceId: audience.workspaceId,
    data: {
      id: `tr-${requestId}`, startedAt: timestamp,
      spans: [{
        id: `span-${requestId}`, parentId: null, kind: model ? "chat" : "tool", name: target,
        operation: model ? invocationPath.slice(1).replaceAll("/", ".") : canNameResource ? `${record.id}.${toolName || "connect"}` : "mcp.call",
        startOffsetMs: 0, durationMs, status: failure ? "error" : "success",
        ...(model ? { model: name, provider, ...(tokens !== undefined ? { usage: { inputTokens, outputTokens } } : {}) } : {}),
        ...(parameters ? { attributes: {
          "gen_ai.request.temperature": parameters.temperature,
          "gen_ai.request.top_p": parameters.top_p,
          "gen_ai.request.max_tokens": parameters.max_tokens,
        } } : {}),
        ...(failure ? { error: { code: failure.errorCode, message: failure.errorMessage } } : {}),
      }],
    },
  };
  const request: GatewayRequest & MockRecord = {
    id: requestId, timestamp, method: "POST", path, model: name, provider, title, target,
    callKind: input.kind, workspaceId: audience.workspaceId, status: failure?.httpStatus ?? 200, durationMs, source: "connect",
    ownerId: access.account.id, callerName: access.account.displayName, credentialName: credential?.name,
    ...(model && canNameResource ? { modelId: record.id } : {}),
    ...(model ? { inputMessage: input.prompt, outputMessage: text } : {}),
    ...(failure ? { errorCode: failure.errorCode, errorMessage: failure.errorMessage } : {}),
  };
  inTransaction(() => {
    saveRecord(scope, "requests", request);
    saveRecord(scope, "traces", { ...trace, id: trace.data.id });
  });
  return { requestId, status: failure ? "failed" : "success", target, durationMs, text, tokens, parameters, errorCode: failure?.errorCode, errorMessage: failure?.errorMessage };
}
