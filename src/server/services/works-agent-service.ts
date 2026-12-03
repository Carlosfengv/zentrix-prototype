import { randomUUID } from "node:crypto";
import { z } from "zod";
import { canManageTenantAgents, hasWorkspacePermission, type WorkspaceAccess, type WorkspaceScope } from "@/features/workspace/workspace-scope";
import { worksAgentActions, worksAgentModels, type StoredWorksAgent, type WorksAgent, type WorksAgentAction, type WorksAgentSummary } from "@/lib/api/works-agents";
import { agentMindFilenames, agentResponseStyles } from "@/lib/api/works-agent-information";
import { enterpriseChannelProviders } from "@/lib/api/enterprise-channels";
import { worksAgentTemplates } from "../mock/works-agents";
import { getRecord, inTransaction, listRecords, saveRecord, type MockRecord } from "../repositories/database";
import { ApiError } from "./api-error";
import { readAgentChannelBindings } from "./enterprise-channel-state";
import { readAgentInformation } from "./works-agent-information";
import { readCapabilityCallRecords, readCapabilityCalls } from "./works-capability-calls";

const actionInput = z.strictObject({ action: z.enum(worksAgentActions) });
const actionLabels = { start: "启动智能体", stop: "停止智能体", restart: "重启智能体" };
const runtimeActions = { enable: "start", disable: "stop", restart: "restart" } as const;
const runtimeActionInput = z.strictObject({ action: z.enum(["enable", "disable", "restart"]) });
const creationInput = z.strictObject({
  templateId: z.string().min(1).max(160),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(400),
  modelId: z.enum(Object.keys(worksAgentModels) as (keyof typeof worksAgentModels)[]),
  skills: z.array(z.string()).max(10),
});
const profileInput = z.strictObject({
  name: creationInput.shape.name.optional(),
  description: creationInput.shape.description.optional(),
  modelId: creationInput.shape.modelId.optional(),
  responseStyle: z.enum(agentResponseStyles).optional(),
  mindFile: z.strictObject({ filename: z.enum(agentMindFilenames), content: z.string().max(20_000) }).optional(),
}).refine((input) => Object.keys(input).length > 0);

function allowedActions(agent: StoredWorksAgent): readonly WorksAgentAction[] {
  return agent.status === "running" ? ["stop", "restart"] : ["start"];
}

function changeRuntime(agent: StoredWorksAgent, action: WorksAgentAction, actor: string): StoredWorksAgent {
  if (!allowedActions(agent).includes(action)) throw new ApiError(409, "AGENT_STATE_CHANGED", "智能体状态已更新，请刷新后重试。");
  const event = { id: randomUUID(), time: new Date().toISOString(), summary: actionLabels[action], actor };
  return { ...agent, status: action === "stop" ? "stopped" : "running", events: [event, ...agent.events].slice(0, 20) };
}

function canReadAgent(agent: StoredWorksAgent, access: WorkspaceAccess) {
  return agent.visibility === "workspace" || agent.ownerId === access.account.id;
}

function agentScope(tenantId: string, workspaceId: string) {
  return `${tenantId}/${workspaceId}`;
}

export function listReadableWorksAgents(access: WorkspaceAccess, scope: WorkspaceScope) {
  if (!hasWorkspacePermission(access, "works", scope, "read")) return [];
  const manage = canManageTenantAgents(access, scope.tenantId);
  return (listRecords(agentScope(scope.tenantId, scope.workspaceId), "agents") as StoredWorksAgent[])
    .filter((agent) => manage || canReadAgent(agent, access));
}

export function isVisibleWorksSession(record: MockRecord, agents: Pick<ReadonlySet<string>, "has">, accountId: string): record is MockRecord & { agentId: string } {
  return typeof record.agentId === "string" && agents.has(record.agentId) &&
    (typeof record.agentSessionOwnerId !== "string" || record.agentSessionOwnerId === accountId);
}

function visibleWorkspaceSessions(scope: WorkspaceScope, agents: Pick<ReadonlySet<string>, "has">, accountId: string) {
  return listRecords(agentScope(scope.tenantId, scope.workspaceId), "sessions")
    .filter((session) => isVisibleWorksSession(session, agents, accountId));
}

export function readWorkspaceCapabilityCalls(access: WorkspaceAccess, scope: WorkspaceScope) {
  const agents = new Set(listReadableWorksAgents(access, scope).map(({ id }) => id));
  return readCapabilityCalls(visibleWorkspaceSessions(scope, agents, access.account.id));
}

export function readWorkspaceCapabilityCallRecords(access: WorkspaceAccess, scope: WorkspaceScope, capabilityKey: string) {
  const accountId = access.account.id;
  const agentNames = new Map(listReadableWorksAgents(access, scope)
    .filter(({ ownerId }) => ownerId === accountId).map(({ id, name }) => [id, name]));
  if (!agentNames.size) return [];
  return readCapabilityCallRecords(visibleWorkspaceSessions(scope, agentNames, accountId), capabilityKey, agentNames);
}

export function listEditableWorksAgents(access: WorkspaceAccess, scope: WorkspaceScope) {
  if (!hasWorkspacePermission(access, "works", scope, "write")) return [];
  const manage = canManageTenantAgents(access, scope.tenantId);
  return (listRecords(agentScope(scope.tenantId, scope.workspaceId), "agents") as StoredWorksAgent[])
    .filter((agent) => manage || agent.ownerId === access.account.id);
}

function summarize(agent: StoredWorksAgent, workspaceLabel: string, channels: WorksAgent["channels"]): WorksAgentSummary {
  const { id, name, description, workspaceId, owner, visibility, status, version, createdAt } = agent;
  return {
    id, name, description, workspaceId, workspaceLabel, owner, visibility, status, version, createdAt,
    channelTypes: [...new Set(channels.map(({ name }) => name))],
  };
}

function agentChannels(tenantId: string, agent: StoredWorksAgent): WorksAgent["channels"] {
  return readAgentChannelBindings(tenantId, agent).map(({ kind, state }) => ({
    name: enterpriseChannelProviders[kind].label, status: state === "ready" ? "connected" : "offline",
  }));
}

function describeAgent(tenantId: string, agent: StoredWorksAgent, workspaceLabel: string, manage: boolean): WorksAgent {
  const { persona, model, modelId, skills, events } = agent;
  const channels = agentChannels(tenantId, agent);
  return {
    ...summarize(agent, workspaceLabel, channels), persona, model, modelId, skills, channels,
    allowedActions: manage ? allowedActions(agent) : [],
    ...(manage ? { events } : {}),
  };
}

function agentNotFound() {
  return new ApiError(404, "AGENT_NOT_FOUND", "智能体不存在或当前账号无权查看。");
}

export function requireRunnableWorksAgent(access: WorkspaceAccess, scope: WorkspaceScope, id: string) {
  const agent = getRecord(agentScope(scope.tenantId, scope.workspaceId), "agents", id) as StoredWorksAgent | undefined;
  if (!agent || !hasWorkspacePermission(access, "works", scope, "write") ||
    !(canManageTenantAgents(access, scope.tenantId) || canReadAgent(agent, access))) throw agentNotFound();
  if (agent.status !== "running") throw new ApiError(409, "AGENT_UNAVAILABLE", "智能体未运行，启动后可继续对话。");
  return agent;
}

export async function handleWorksAgents(request: Request, access: WorkspaceAccess, scope: WorkspaceScope, id?: string, information = false) {
  const manage = canManageTenantAgents(access, scope.tenantId);
  const tenant = access.tenants.find((grant) => grant.id === scope.tenantId);
  const workspaces = (tenant?.workspaces ?? []).filter((workspace) => manage || workspace.id === scope.workspaceId);

  function findAgent() {
    if (!id) throw new ApiError(400, "ID_REQUIRED", "请指定智能体。");
    for (const workspace of workspaces) {
      const storageScope = agentScope(scope.tenantId, workspace.id);
      const agent = getRecord(storageScope, "agents", id) as StoredWorksAgent | undefined;
      if (agent && (manage || canReadAgent(agent, access))) return { agent, workspace, storageScope };
    }
    throw agentNotFound();
  }

  if (information) {
    const readOnly = new URL(request.url).searchParams.get("scenario") === "readonly";
    const canEdit = (agent: StoredWorksAgent) => manage || (agent.ownerId === access.account.id && hasWorkspacePermission(access, "works", scope, "write"));
    const present = (agent: StoredWorksAgent, label: string) => readAgentInformation(
      agent, describeAgent(scope.tenantId, agent, label, manage), scope, access,
      { canEdit: !readOnly && canEdit(agent), canManage: !readOnly && manage }, manage, readOnly,
    );

    if (request.method === "GET") {
      const { agent, workspace } = findAgent();
      return present(agent, workspace.label);
    }
    if (request.method !== "PATCH") throw new ApiError(405, "METHOD_NOT_ALLOWED", "不支持此操作。");
    const input = z.union([runtimeActionInput, profileInput]).parse(await request.json());
    return inTransaction(() => {
      const { agent, workspace, storageScope } = findAgent();
      if ("action" in input) {
        if (!manage) throw new ApiError(403, "WRITE_FORBIDDEN", "当前账号没有智能体管理权限。");
        const updated = changeRuntime(agent, runtimeActions[input.action], access.account.displayName);
        saveRecord(storageScope, "agents", updated);
        return present(updated, workspace.label);
      }
      if (!canEdit(agent)) throw new ApiError(403, "WRITE_FORBIDDEN", "当前账号无权修改此智能体。");
      const { modelId, mindFile, ...profile } = input;
      const event = {
        id: randomUUID(), time: new Date().toISOString(), actor: access.account.displayName, type: "configuration" as const,
        summary: mindFile ? `更新 ${mindFile.filename}` : modelId ? "更新默认模型" : "更新智能体配置",
      };
      const updated: StoredWorksAgent = {
        ...agent, ...profile,
        ...(modelId && { modelId, model: worksAgentModels[modelId] }),
        ...(mindFile && { mindFiles: { ...agent.mindFiles, [mindFile.filename]: mindFile.content } }),
        events: [event, ...agent.events].slice(0, 20),
      };
      saveRecord(storageScope, "agents", updated);
      return present(updated, workspace.label);
    });
  }

  if (request.method === "GET") {
    const empty = new URL(request.url).searchParams.get("scenario") === "empty";
    if (id === "templates") return empty ? [] : worksAgentTemplates;
    if (id) {
      const { agent, workspace } = findAgent();
      return describeAgent(scope.tenantId, agent, workspace.label, manage);
    }
    if (empty) return [];
    return workspaces.flatMap((workspace) => (listRecords(agentScope(scope.tenantId, workspace.id), "agents") as StoredWorksAgent[])
      .filter((agent) => manage || canReadAgent(agent, access))
      .map((agent) => summarize(agent, workspace.label, agentChannels(scope.tenantId, agent))))
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  if (request.method === "POST" && !id) {
    const workspace = workspaces.find((item) => item.id === scope.workspaceId);
    if (!workspace || !hasWorkspacePermission(access, "works", scope, "write")) {
      throw new ApiError(403, "WRITE_FORBIDDEN", "当前账号没有在此工作空间创建智能体的权限。");
    }
    const { templateId, name, description, modelId, skills } = creationInput.parse(await request.json());
    const template = worksAgentTemplates.find((item) => item.id === templateId);
    if (!template) throw new ApiError(404, "TEMPLATE_NOT_FOUND", "Persona 模板不存在，请重新选择。");
    if (skills.some((skill) => !template.skills.includes(skill))) {
      throw new ApiError(400, "INVALID_TEMPLATE_SKILL", "请选择此 Persona 模板提供的技能。");
    }
    const createdAt = new Date().toISOString();
    const { id: ownerId, displayName: owner } = access.account;
    const agent: StoredWorksAgent = {
      id: randomUUID(), name, description, workspaceId: workspace.id, ownerId, owner,
      visibility: "private", status: "running", version: "2026.11", createdAt,
      persona: template.name, personaId: template.id, modelId, model: worksAgentModels[modelId],
      skills: template.skills.filter((skill) => skills.includes(skill)), channels: [],
      appIds: template.mcpServers?.map(({ id }) => id),
      events: [{ id: randomUUID(), time: createdAt, summary: "创建智能体", actor: owner }],
    };
    saveRecord(agentScope(scope.tenantId, workspace.id), "agents", agent);
    return describeAgent(scope.tenantId, agent, workspace.label, manage);
  }

  if (!manage) throw new ApiError(403, "WRITE_FORBIDDEN", "当前账号没有智能体管理权限。");
  if (request.method !== "PATCH") throw new ApiError(405, "METHOD_NOT_ALLOWED", "不支持此操作。");
  const { action } = actionInput.parse(await request.json());
  return inTransaction(() => {
    const { agent, workspace, storageScope } = findAgent();
    const updated = changeRuntime(agent, action, access.account.displayName);
    saveRecord(storageScope, "agents", updated);
    return describeAgent(scope.tenantId, updated, workspace.label, manage);
  });
}
