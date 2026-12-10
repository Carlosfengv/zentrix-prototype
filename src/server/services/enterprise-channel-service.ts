import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { canManageTenantAgents, hasWorkspacePermission, type WorkspaceAccess, type WorkspaceScope } from "@/features/workspace/workspace-scope";
import {
  directMessagePolicies, enterpriseChannelKinds, enterpriseChannelProviders,
  type ChannelBinding, type ChannelCall, type ChannelIdentity, type ChannelIdentityChallenge,
  type ChannelMessageReceipt, type ChannelProbe, type ChannelState, type ConnectChannelCatalog, type EnterpriseChannelKind,
  type EnterpriseConnection, type WorksAgentChannels, type WorksChannelCatalog,
} from "@/lib/api/enterprise-channels";
import { getWorksAgentDefaultModelId, type StoredWorksAgent } from "@/lib/api/works-agents";
import type { WorksMessage } from "@/lib/api/works";
import { channelExchangeCalls, mockChannelIdentityHint } from "../mock/enterprise-channels";
import { accountRecordScope, getRecord, inTransaction, listRecords, removeRecord, saveRecord, tenantRecordScope } from "../repositories/database";
import { ApiError } from "./api-error";
import {
  boundChannelState, channelAuthorization, channelState, channelWorkspaceScope, credentialExpired,
  readAgentChannelBindings, readChannelBindings, readChannelType, readEnterpriseConnection, readEnterpriseConnections, worksChannelConnection,
} from "./enterprise-channel-state";
import { saveMessageTrace } from "./mock-run";
import { isVisibleWorksSession, listEditableWorksAgents, listReadableWorksAgents, requireRunnableWorksAgent } from "./works-agent-service";

const kindInput = z.enum(enterpriseChannelKinds);
const credentialsInput = z.strictObject({ clientId: z.string().trim().min(6).max(120), secret: z.string().trim().min(8).max(240) });
const connectionInput = z.strictObject({
  kind: kindInput,
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(240),
  credentials: credentialsInput,
});
const changeInput = connectionInput.omit({ kind: true }).partial().extend({ enabled: z.boolean().optional() })
  .refine((value) => Object.keys(value).length > 0);
const bindingInput = z.strictObject({ directMessages: z.enum(directMessagePolicies) });
const channelPolicyInput = z.strictObject({
  enabled: z.boolean().optional(),
  workspaceIds: z.array(z.string().min(1).max(100)).max(30).optional(),
}).refine((value) => value.enabled !== undefined || value.workspaceIds !== undefined);
const messageInput = z.strictObject({ text: z.string().trim().min(1).max(600) });
const claimInput = z.strictObject({ code: z.string().trim().toUpperCase().regex(/^[A-F0-9]{4}-[A-F0-9]{4}$/) });
const probeTimes = { dingtalk: 176, feishu: 135, wecom: 204 };

function connectionNotFound() {
  return new ApiError(404, "CHANNEL_NOT_FOUND", "企业连接不存在或当前账号没有访问权限。");
}

function unsupported() {
  return new ApiError(404, "ENDPOINT_NOT_FOUND", "接口不存在。");
}

function requireConnection(scope: WorkspaceScope, id: string) {
  const connection = readEnterpriseConnection(scope, id);
  if (!connection) throw connectionNotFound();
  return connection;
}

function allowedWorkspaces(access: WorkspaceAccess, tenantId: string) {
  return (access.tenants.find(({ id }) => id === tenantId)?.workspaces ?? [])
    .filter(({ products }) => products.includes("works"));
}

function audit(access: WorkspaceAccess, storage: string, subject: string, action: string, detail: string) {
  saveRecord(storage, "enterpriseChannelAudit", {
    id: randomUUID(), at: new Date().toISOString(), subject, action, detail, actor: access.account.displayName,
  });
}

function credentialHint(clientId: string) {
  const visible = Math.min(4, Math.floor((clientId.length - 2) / 2));
  return `${clientId.slice(0, visible)}••••${clientId.slice(-visible)}`;
}

function channelCatalog(access: WorkspaceAccess, scope: WorkspaceScope, empty: boolean): ConnectChannelCatalog {
  const { tenantId } = scope;
  const canManage = hasWorkspacePermission(access, "connect", scope, "manage_agents");
  const workspaces = allowedWorkspaces(access, tenantId)
    .filter(({ permissions }) => canManage || permissions.includes("read"))
    .map(({ id, label }) => ({ id, label }));
  const workspaceIds = new Set(workspaces.map(({ id }) => id));
  const types = enterpriseChannelKinds.map((kind) => {
    const policy = readChannelType(tenantId, kind);
    return { ...policy, workspaceIds: empty ? [] : policy.workspaceIds.filter((id) => workspaceIds.has(id)) };
  });

  if (!canManage) {
    const grantedTypes = types.filter((type) => type.enabled && type.workspaceIds.length > 0);
    const grantedWorkspaces = new Set(grantedTypes.flatMap((type) => type.workspaceIds));
    return {
      canManage,
      workspaces: workspaces.filter(({ id }) => grantedWorkspaces.has(id)),
      types: grantedTypes.map((type) => ({ ...type, bindings: [], calls: [] })),
    };
  }

  const visibleAgents = new Map(workspaces.map(({ id }) => [
    id, new Set(listReadableWorksAgents(access, { tenantId, workspaceId: id }).map((agent) => agent.id)),
  ]));
  const bindings = empty ? [] : workspaces.flatMap((workspace) => {
    const scope = { tenantId, workspaceId: workspace.id };
    return readChannelBindings(scope).flatMap((binding) => {
      const agent = getRecord(channelWorkspaceScope(scope), "agents", binding.agentId) as StoredWorksAgent | undefined;
      const connection = readEnterpriseConnection(scope, binding.id);
      return agent && connection ? [{
        kind: connection.kind, workspaceId: workspace.id, agentId: agent.id, agentName: agent.name,
        connectionId: connection.id, connectionName: connection.name, state: boundChannelState(scope, connection, agent),
        lastMessageAt: binding.lastMessageAt,
      }] : [];
    });
  });
  const calls = empty ? [] : (listRecords(tenantRecordScope(tenantId), "enterpriseChannelCalls") as ChannelCall[])
    .filter(({ workspaceId }) => visibleAgents.has(workspaceId))
    .sort((left, right) => right.at.localeCompare(left.at));

  return {
    canManage,
    workspaces,
    types: types.map((type) => {
      const { kind } = type;
      return {
        ...type,
        bindings: bindings.filter((link) => link.kind === kind),
        calls: calls.filter((call) => call.kind === kind).slice(0, 50).map((call) => {
          const agents = visibleAgents.get(call.workspaceId);
          const session = call.sessionId && getRecord(channelWorkspaceScope({ tenantId, workspaceId: call.workspaceId }), "sessions", call.sessionId);
          return session && agents && isVisibleWorksSession(session, agents, access.account.id) && typeof session.title === "string"
            ? { ...call, session: { id: session.id, title: session.title, agentId: session.agentId } }
            : call;
        }),
      };
    }),
  };
}

export async function handleConnectChannels(request: Request, access: WorkspaceAccess, scope: WorkspaceScope, path: string[]) {
  const { tenantId } = scope;
  if (request.method === "GET" && path.length === 0) {
    return channelCatalog(access, scope, new URL(request.url).searchParams.get("scenario") === "empty");
  }
  if (path.length === 2 && path[0] === "types" && request.method === "PATCH") {
    const kind = kindInput.parse(path[1]);
    const input = channelPolicyInput.parse(await request.json());
    const storage = tenantRecordScope(tenantId);
    const workspaceIds = new Set(allowedWorkspaces(access, tenantId).map(({ id }) => id));
    if (input.workspaceIds?.some((id) => !workspaceIds.has(id))) {
      throw new ApiError(400, "INVALID_CHANNEL_WORKSPACE", "请选择本租户已开通 Works 的工作空间。");
    }
    return inTransaction(() => {
      const policy = readChannelType(tenantId, kind);
      const next = {
        kind, enabled: input.enabled ?? policy.enabled,
        workspaceIds: input.workspaceIds ? [...new Set([...policy.workspaceIds.filter((id) => !workspaceIds.has(id)), ...input.workspaceIds])] : policy.workspaceIds,
      };
      saveRecord(storage, "enterpriseChannelTypes", { id: kind, ...next });
      const subject = enterpriseChannelProviders[kind].label;
      if (next.enabled !== policy.enabled) audit(access, storage, subject, next.enabled ? "开放频道" : "关闭频道", "适用范围为当前租户");
      if (input.workspaceIds) {
        const labels = allowedWorkspaces(access, tenantId).filter(({ id }) => next.workspaceIds.includes(id)).map(({ label }) => label);
        audit(access, storage, subject, "更新 Workspace 授权", labels.length ? labels.join("、") : "当前范围内无授权");
      }
      return { ...next, workspaceIds: next.workspaceIds.filter((id) => workspaceIds.has(id)) };
    });
  }
  throw unsupported();
}

function canManageConnections(access: WorkspaceAccess, scope: WorkspaceScope) {
  return hasWorkspacePermission(access, "works", scope, "write") &&
    (hasWorkspacePermission(access, "works", scope, "manage_agents") || canManageTenantAgents(access, scope.tenantId));
}

async function handleConnectionConfiguration(request: Request, access: WorkspaceAccess, scope: WorkspaceScope, path: string[]) {
  if (!canManageConnections(access, scope)) {
    throw new ApiError(403, "CHANNEL_CONFIGURATION_FORBIDDEN", "只有工作空间或租户管理员可以管理机器人连接。");
  }
  const storage = channelWorkspaceScope(scope);
  if (path.length === 0 && request.method === "POST") {
    const { credentials, ...input } = connectionInput.parse(await request.json());
    return inTransaction(() => {
      const authorization = channelAuthorization(scope, input.kind);
      if (authorization) throw channelStateError(authorization);
      const connection: EnterpriseConnection = {
        ...input, id: randomUUID(), enabled: true,
        clientIdHint: credentialHint(credentials.clientId), credentialUpdatedAt: new Date().toISOString(), createdBy: access.account.displayName,
      };
      saveRecord(storage, "enterpriseChannels", connection);
      audit(access, storage, connection.name, "创建机器人连接", enterpriseChannelProviders[connection.kind].label);
      return connection;
    });
  }
  if (path.length === 2 && path[1] === "probe" && request.method === "POST") {
    return inTransaction(() => {
      const connection = requireConnection(scope, path[0]);
      const authorization = channelAuthorization(scope, connection.kind);
      if (authorization) throw channelStateError(authorization);
      const at = new Date().toISOString();
      const lastProbe: ChannelProbe = credentialExpired(connection)
        ? { at, status: "expired" }
        : { at, status: "healthy", latencyMs: probeTimes[connection.kind] };
      saveRecord(storage, "enterpriseChannels", { ...connection, lastProbe });
      audit(access, storage, connection.name, "验证连通性", lastProbe.status === "healthy" ? `连通正常 · ${lastProbe.latencyMs} ms` : "凭据已过期，等待轮换");
      return lastProbe;
    });
  }
  if (path.length !== 1 || request.method !== "PATCH") throw unsupported();
  const { credentials, ...input } = changeInput.parse(await request.json());
  return inTransaction(() => {
    const connection = requireConnection(scope, path[0]);
    const authorization = channelAuthorization(scope, connection.kind);
    if (authorization) throw channelStateError(authorization);
    const updated: EnterpriseConnection = { ...connection, ...input };
    if (input.enabled !== undefined && input.enabled !== connection.enabled) {
      audit(access, storage, updated.name, input.enabled ? "启用机器人连接" : "停用机器人连接", "已更新连接状态");
    }
    if (credentials) {
      updated.clientIdHint = credentialHint(credentials.clientId);
      updated.credentialUpdatedAt = new Date().toISOString();
      delete updated.credentialExpiresAt;
      delete updated.lastProbe;
      audit(access, storage, updated.name, "轮换凭据", "新凭据待验证");
    }
    if (input.name !== undefined || input.description !== undefined) audit(access, storage, updated.name, "更新连接信息", "已保存名称和说明");
    saveRecord(storage, "enterpriseChannels", updated);
    return updated;
  });
}

function workspaceConnections(access: WorkspaceAccess, scope: WorkspaceScope, includeConfiguration = false) {
  const bindings = readChannelBindings(scope);
  const visible = new Map(listReadableWorksAgents(access, scope).map((agent) => [agent.id, agent.name]));
  return readEnterpriseConnections(scope).flatMap((connection) => {
    const binding = bindings.find(({ id }) => id === connection.id);
    const item = worksChannelConnection(scope, connection);
    if (!includeConfiguration && (item.state === "revoked" || item.state === "type_closed")) return [];
    const { enabled, clientIdHint, credentialUpdatedAt, credentialExpiresAt, lastProbe } = connection;
    return [{
      ...item, boundAgentName: binding ? visible.get(binding.agentId) ?? "已绑定其他智能体" : undefined,
      configuration: includeConfiguration ? { enabled, clientIdHint, credentialUpdatedAt, credentialExpiresAt, lastProbe } : undefined,
    }];
  });
}

function requireAgent(access: WorkspaceAccess, scope: WorkspaceScope, id: string, edit = false) {
  const agent = listReadableWorksAgents(access, scope).find((item) => item.id === id);
  if (!agent) throw new ApiError(404, "AGENT_NOT_FOUND", "智能体不存在或当前账号无权查看。");
  if (edit && !listEditableWorksAgents(access, scope).some((item) => item.id === id)) {
    throw new ApiError(403, "CHANNEL_BINDING_FORBIDDEN", "只有智能体编辑者可以管理渠道绑定。");
  }
  return agent;
}

function channelStateError(state: ChannelState) {
  if (state === "revoked") return new ApiError(403, "CHANNEL_NOT_AUTHORIZED", "当前工作空间没有此频道的授权，请联系 Connect 管理员。");
  if (state === "type_closed") return new ApiError(403, "CHANNEL_NOT_AUTHORIZED", "此频道已在 Connect 关闭，请联系租户管理员。");
  return new ApiError(409, "CHANNEL_NOT_READY", state === "expired" ? "机器人凭据已过期，请在 Works 轮换凭据。" : "机器人连接未就绪，请在 Works 检查连接状态。");
}

function identityStorageId(tenantId: string, kind: EnterpriseChannelKind) {
  return `${tenantId}/${kind}`;
}

function receiveChannelMessage(access: WorkspaceAccess, scope: WorkspaceScope, connection: EnterpriseConnection, binding: ChannelBinding, text: string): ChannelMessageReceipt {
  const state = channelState(scope, connection);
  if (state !== "ready") throw channelStateError(state);
  const agent = requireRunnableWorksAgent(access, scope, binding.agentId);
  if (binding.directMessages === "linked_identity" && !getRecord(accountRecordScope(access.account.id), "worksChannelIdentities", identityStorageId(scope.tenantId, connection.kind))) {
    throw new ApiError(403, "CHANNEL_IDENTITY_REQUIRED", "此智能体仅接受已绑定 IM 身份的私聊。请先在 IM 工具中绑定。");
  }
  const id = randomUUID();
  const durationMs = 746;
  const repliedAt = new Date().toISOString();
  const receivedAt = new Date(Date.parse(repliedAt) - durationMs).toISOString();
  const received: WorksMessage = { id: `in-${id}`, role: "user", text, startedAt: receivedAt };
  const reply = agent.id === "stellar-ticket-digest" && /SUP-481/i.test(text)
    ? "**SUP-481** 已分派给陆遥，最新状态为等待回归结果。请在回归完成后更新工单记录，再同步给客服值班同事。"
    : `已收到你发给「${agent.name}」的私聊。消息由「${connection.name}」接入，并已生成一条可在 Works 查看来源的会话记录。`;
  const replied: WorksMessage = {
    id: `out-${id}`, parentId: received.id, role: "assistant", text: reply, startedAt: receivedAt,
    modelId: getWorksAgentDefaultModelId(agent), model: agent.model,
    metrics: { durationMs, inputTokens: Math.ceil(text.length * 1.2) + 24, outputTokens: Math.ceil(reply.length * 1.2), ttftMs: 194 },
  };
  const title = `${enterpriseChannelProviders[connection.kind].label}私聊 · ${text.replace(/\s+/g, " ").slice(0, 34)}`;
  const channelSource = { kind: connection.kind, connectionName: connection.name };
  const session = { id: `im-${id}`, title, agentId: agent.id };
  const storage = channelWorkspaceScope(scope);
  const tenantStorage = tenantRecordScope(scope.tenantId);
  saveRecord(storage, "sessions", {
    ...session, agent: agent.name, agentModelId: replied.modelId, agentSessionOwnerId: access.account.id,
    description: `${connection.name}的私聊消息`, updatedAt: repliedAt, messages: [received, replied], tools: [], channelSource,
  });
  const traceId = saveMessageTrace(tenantStorage, replied, { workspaceId: scope.workspaceId, ownerId: access.account.id, agentName: agent.name });
  for (const call of channelExchangeCalls({
    ...channelSource, agentId: agent.id, agentName: agent.name, workspaceId: scope.workspaceId,
  }, session.id, receivedAt, repliedAt, traceId)) {
    saveRecord(tenantStorage, "enterpriseChannelCalls", call);
  }
  saveRecord(storage, "worksChannelBindings", { ...binding, lastMessageAt: repliedAt });
  saveRecord(storage, "enterpriseChannels", { ...connection, lastMessageAt: repliedAt });
  return { id: `im-receipt-${id.slice(0, 8)}`, channel: connection.kind, receivedAt, repliedAt, reply, session };
}

function simulateChannelMessage(access: WorkspaceAccess, scope: WorkspaceScope, agentId: string, connectionId: string, text: string) {
  const result = inTransaction(() => {
    const agent = requireAgent(access, scope, agentId);
    const connection = requireConnection(scope, connectionId);
    const binding = getRecord(channelWorkspaceScope(scope), "worksChannelBindings", connectionId) as ChannelBinding | undefined;
    if (binding?.agentId !== agent.id) throw connectionNotFound();
    try {
      return { receipt: receiveChannelMessage(access, scope, connection, binding, text) };
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      const blocked: ChannelCall = {
        id: randomUUID(), kind: connection.kind, workspaceId: scope.workspaceId, agentId, agentName: agent.name,
        connectionName: connection.name, at: new Date().toISOString(), direction: "inbound",
        status: error.status === 403 ? "blocked" : "failed", error: { code: error.code, message: error.message },
      };
      saveRecord(tenantRecordScope(scope.tenantId), "enterpriseChannelCalls", blocked);
      return { error };
    }
  });
  if (result.error) throw result.error;
  return result.receipt;
}

export async function handleWorksChannels(request: Request, access: WorkspaceAccess, scope: WorkspaceScope, path: string[]) {
  const method = request.method;
  const [agentId, connectionId, action] = path;
  const empty = new URL(request.url).searchParams.get("scenario") === "empty";
  if (agentId === "connections") return handleConnectionConfiguration(request, access, scope, path.slice(1));
  if (method === "GET" && path.length === 0) {
    const canManage = canManageConnections(access, scope);
    return {
      canManage, authorizedKinds: enterpriseChannelKinds.filter((kind) => !channelAuthorization(scope, kind)),
      connections: empty ? [] : workspaceConnections(access, scope, canManage),
    } satisfies WorksChannelCatalog;
  }
  if (method === "GET" && path.length === 1) {
    const agent = requireAgent(access, scope, agentId);
    return {
      canEdit: listEditableWorksAgents(access, scope).some(({ id }) => id === agentId),
      available: empty ? [] : workspaceConnections(access, scope).filter(({ boundAgentName, state }) => !boundAgentName && state === "ready"),
      bound: empty ? [] : readAgentChannelBindings(scope.tenantId, agent),
    } satisfies WorksAgentChannels;
  }
  if (path.length === 3 && action === "simulate" && method === "POST") {
    const { text } = messageInput.parse(await request.json());
    return simulateChannelMessage(access, scope, agentId, connectionId, text);
  }
  if (path.length !== 2 || !["POST", "PATCH", "DELETE"].includes(method)) throw unsupported();
  const settings = method !== "DELETE" ? bindingInput.parse(await request.json()) : undefined;
  return inTransaction(() => {
    const agent = requireAgent(access, scope, agentId, true);
    const connection = requireConnection(scope, connectionId);
    const storage = channelWorkspaceScope(scope);
    const previous = getRecord(storage, "worksChannelBindings", connectionId) as ChannelBinding | undefined;
    const boundHere = previous?.agentId === agent.id;
    if (method === "DELETE" || method === "PATCH") {
      if (!previous || !boundHere) throw connectionNotFound();
      if (method === "DELETE") {
        removeRecord(storage, "worksChannelBindings", connectionId);
        audit(access, storage, connection.name, "解除智能体绑定", agent.name);
        return { id: connectionId, deleted: true };
      }
    }
    const state = channelState(scope, connection);
    if (state !== "ready") throw channelStateError(state);
    if (previous && !boundHere) throw new ApiError(409, "CHANNEL_ALREADY_BOUND", "该连接已绑定到此工作空间的其他智能体。");
    const binding: ChannelBinding = {
      id: connectionId, agentId, directMessages: settings?.directMessages ?? "workspace",
      boundAt: previous?.boundAt ?? new Date().toISOString(), lastMessageAt: previous?.lastMessageAt,
    };
    saveRecord(storage, "worksChannelBindings", binding);
    audit(access, storage, connection.name, previous ? "更新私聊策略" : "绑定智能体", agent.name);
    return binding;
  });
}

type StoredChannelIdentity = Omit<ChannelIdentity, "id"> & { id: string; kind: EnterpriseChannelKind };
type StoredChannelChallenge = ChannelIdentityChallenge & { id: string; connectionId: string };

export async function handleWorksChannelIdentities(request: Request, access: WorkspaceAccess, scope: WorkspaceScope, path: string[]) {
  const storage = accountRecordScope(access.account.id);
  const method = request.method;
  const challengeId = channelWorkspaceScope(scope);
  if (method === "GET" && path.length === 0) {
    if (new URL(request.url).searchParams.get("scenario") === "empty") return [];
    return (listRecords(storage, "worksChannelIdentities") as StoredChannelIdentity[])
      .filter(({ id }) => id.startsWith(`${scope.tenantId}/`))
      .map(({ kind, displayName, identityHint, linkedAt }): ChannelIdentity => ({ id: kind, displayName, identityHint, linkedAt }));
  }
  if (method === "POST" && path.length === 2 && path[1] === "code") {
    return inTransaction(() => {
      const connection = requireConnection(scope, path[0]);
      const state = channelState(scope, connection);
      if (state !== "ready") throw channelStateError(state);
      const token = randomBytes(4).toString("hex").toUpperCase();
      const challenge: ChannelIdentityChallenge = {
        code: `${token.slice(0, 4)}-${token.slice(4)}`, kind: connection.kind, expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
        identityHint: mockChannelIdentityHint(scope.tenantId, access.account.id, connection.kind),
      };
      saveRecord(storage, "worksChannelChallenges", { ...challenge, id: challengeId, connectionId: connection.id });
      return challenge;
    });
  }
  if (method === "DELETE" && path.length === 1) {
    const kind = kindInput.parse(path[0]);
    return { deleted: removeRecord(storage, "worksChannelIdentities", identityStorageId(scope.tenantId, kind)) };
  }
  if (method !== "POST" || path.length !== 0) throw unsupported();
  const { code } = claimInput.parse(await request.json());
  return inTransaction(() => {
    const challenge = getRecord(storage, "worksChannelChallenges", challengeId) as StoredChannelChallenge | undefined;
    if (!challenge || challenge.code !== code || Date.parse(challenge.expiresAt) <= Date.now()) {
      throw new ApiError(400, "CHANNEL_CODE_INVALID", "短码无效或已过期，请重新获取。");
    }
    const connection = requireConnection(scope, challenge.connectionId);
    const state = channelState(scope, connection);
    if (state !== "ready") throw channelStateError(state);
    const identity: ChannelIdentity = { id: challenge.kind, displayName: access.account.displayName, identityHint: challenge.identityHint, linkedAt: new Date().toISOString() };
    saveRecord(storage, "worksChannelIdentities", { ...identity, id: identityStorageId(scope.tenantId, challenge.kind), kind: challenge.kind });
    removeRecord(storage, "worksChannelChallenges", challengeId);
    return identity;
  });
}
