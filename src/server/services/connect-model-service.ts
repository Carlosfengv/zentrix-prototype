import { randomUUID } from "node:crypto";
import { hasWorkspacePermission, type WorkspaceAccess } from "@/features/workspace/workspace-scope";
import { capabilityDistributionSchema } from "@/lib/api/capability-distribution";
import {
  connectModelChangeSchema,
  type ConnectGroupModel,
  type ConnectModelAvailability,
  type ConnectModelChange,
  type ConnectModelGroup,
  type OpenRouterModelReference,
} from "@/lib/api/connect-models";
import type { WorksPromptModel } from "@/lib/api/works-models";
import { groupModelReferences } from "../mock/connect-group-models";
import openRouterSnapshot from "../mock/openrouter-models.json";
import { getRecord, inTransaction, listRecords, saveRecord, tenantRecordScope, type MockRecord } from "../repositories/database";
import { ApiError } from "./api-error";
import { activeTargets, buildConnectDistribution, distributionFromWorkspaces, type ConnectAudience } from "./connect-distribution";
import { listModelProviderUpstreams } from "./connect-model-providers";

const openRouterModels: Readonly<Partial<Record<string, Omit<OpenRouterModelReference, "capturedOn">>>> = openRouterSnapshot.models;
const formatTokens = new Intl.NumberFormat("en-US");

function catalogReference(id: string) {
  return Object.hasOwn(openRouterModels, id) ? openRouterModels[id] : undefined;
}

export function connectModelCatalogRecord(record: MockRecord): MockRecord {
  const item = { ...record };
  if (typeof item.displayName === "string") item.name = item.displayName;
  delete item.displayName;
  delete item.published;
  delete item.directDistribution;
  delete item.directWorkspaceIds;
  delete item.distribution;
  delete item.modelAudit;
  const reference = catalogReference(record.id);
  if (reference) {
    item.openRouter = { ...reference, capturedOn: openRouterSnapshot.capturedOn };
    item.context = formatTokens.format(reference.contextTokens);
    const outputSize = reference.embeddingDimensions ?? reference.maxOutputTokens;
    item.maxOutput = outputSize === undefined ? undefined : formatTokens.format(outputSize);
  }
  return item;
}

function modelRecord(scope: string, id: string) {
  const model = getRecord(scope, "models", id);
  if (!model) throw new ApiError(404, "NOT_FOUND", "当前租户中没有这个模型。");
  return model;
}

function modelNames(record: MockRecord) {
  return [record.id, record.modelId, record.name].filter((value): value is string => typeof value === "string")
    .map(value => value.toLowerCase());
}

export function createGroupModelLookup(scope: string) {
  const catalog = new Map<string, MockRecord>();
  for (const model of listRecords(scope, "models")) {
    for (const name of modelNames(model)) catalog.set(name, model);
  }
  return (name: string): ConnectGroupModel => {
    const model = catalog.get(name.trim().toLowerCase());
    const modelId = typeof model?.modelId === "string" ? model.modelId : model?.id ?? name;
    const reference = (model && catalogReference(model.id)) ?? groupModelReferences.get(modelId.trim().toLowerCase());
    return {
      name, modelId, provider: typeof model?.provider === "string" ? model.provider : undefined,
      context: reference?.contextTokens ?? (typeof model?.context === "string" ? model.context : undefined),
      maxOutputTokens: reference?.maxOutputTokens,
      inputModalities: reference?.inputModalities, outputModalities: reference?.outputModalities,
    };
  };
}

function modelGroups(services: readonly MockRecord[], names: readonly string[]) {
  return services.filter(group =>
    Array.isArray(group.models) && group.models.some(model => typeof model === "string" && names.includes(model.toLowerCase()))
      && typeof group.name === "string" && typeof group.status === "string",
  );
}

function workspaceIds(value: unknown): string[] | null {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : null;
}

function modelDistribution(tenantId: string, record: MockRecord) {
  return capabilityDistributionSchema.safeParse(record.distribution).data
    ?? distributionFromWorkspaces(tenantId, record.directWorkspaceIds, record.directDistribution !== false);
}

export function modelGroupDistribution(tenantId: string, record: MockRecord) {
  return capabilityDistributionSchema.safeParse(record.distribution).data ?? distributionFromWorkspaces(tenantId, record.workspaceIds);
}

export function connectModelSources(record: MockRecord, services: readonly MockRecord[], audience: ConnectAudience) {
  if (record.published === false) return [];
  const { tenantId } = audience;
  const direct = activeTargets(modelDistribution(tenantId, record), audience).map((target) => ({ name: "直接分发", target }));
  const inherited = modelGroups(services, modelNames(record)).filter(({ status }) => status === "正常")
    .flatMap((group) => activeTargets(modelGroupDistribution(tenantId, group), audience)
      .map((target) => ({ name: String(group.name), target })));
  return [...direct, ...inherited];
}

function modelAvailability(record: MockRecord, services: readonly MockRecord[], canInvoke: boolean, audience: ConnectAudience): ConnectModelAvailability {
  if (record.published === false) return "unpublished";
  if (!canInvoke) return "forbidden";
  return connectModelSources(record, services, audience).length ? "available" : "not_distributed";
}

export function availableConnectChatModels(audience: ConnectAudience): WorksPromptModel[] {
  const scope = tenantRecordScope(audience.tenantId);
  const services = listRecords(scope, "modelServices");
  return listRecords(scope, "models").flatMap(record => {
    if (record.category !== "chat" || !connectModelSources(record, services, audience).length) return [];
    const name = typeof record.displayName === "string" ? record.displayName : typeof record.name === "string" ? record.name : record.id;
    const provider = typeof record.provider === "string" ? record.provider : "";
    const vendor = typeof record.vendor === "string" ? record.vendor.trim() : provider;
    return [{ id: record.id, name, vendor: vendor || "其他", provider: provider || vendor || "Zentrix" }];
  });
}

function describeConnectModel(scope: string, record: MockRecord, access: WorkspaceAccess, audience: ConnectAudience) {
  const published = record.published !== false;
  const distribution = modelDistribution(audience.tenantId, record);
  const directDistribution = distribution.enabledForDistribution && !distribution.reachesNobody;
  const directWorkspaceIds = workspaceIds(record.directWorkspaceIds);
  const names = modelNames(record);
  const groups = modelGroups(listRecords(scope, "modelServices"), names);
  const availability = modelAvailability(record, groups, hasWorkspacePermission(access, "connect", audience, "invoke_models"), audience);
  const item = { ...connectModelCatalogRecord(record), availability };
  if (!hasWorkspacePermission(access, "connect", audience, "manage_models")) return item;

  const upstreams = hasWorkspacePermission(access, "connect", audience, "manage_keys")
    ? listModelProviderUpstreams(scope, record.id) : undefined;
  const recentCalls = listRecords(scope, "requests").flatMap(call =>
    (call.modelId === record.id || typeof call.model === "string" && names.includes(call.model.toLowerCase())) && typeof call.timestamp === "string"
      && typeof call.status === "number" && typeof call.durationMs === "number"
      ? [{ id: call.id, timestamp: call.timestamp, status: call.status, durationMs: call.durationMs }]
      : [],
  ).sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 20);
  return {
    ...item,
    management: { published, directDistribution, directWorkspaceIds, distribution, upstreams, groups: groups.map((group): ConnectModelGroup => ({
      id: group.id, name: String(group.name), status: String(group.status), usage: typeof group.usage === "string" ? group.usage : undefined,
      distribution: modelGroupDistribution(audience.tenantId, group),
    })), recentCalls, audit: Array.isArray(record.modelAudit) ? record.modelAudit : [] },
  };
}

export function readConnectModel(access: WorkspaceAccess, audience: ConnectAudience, id: string) {
  const scope = tenantRecordScope(audience.tenantId);
  return describeConnectModel(scope, modelRecord(scope, id), access, audience);
}

export function updateConnectModel(access: WorkspaceAccess, audience: ConnectAudience, id: string, body: unknown) {
  const { tenantId } = audience;
  const scope = tenantRecordScope(tenantId);
  const { distributionTargets, ...change } = connectModelChangeSchema.parse(body);
  const allowedWorkspaceIds = access.tenants.find((tenant) => tenant.id === tenantId)?.workspaces.map(({ id }) => id) ?? [];
  if (change.directWorkspaceIds) {
    if (change.directWorkspaceIds.some(id => !allowedWorkspaceIds.includes(id))) {
      throw new ApiError(400, "INVALID_WORKSPACE", "只能分发到当前租户的工作空间。");
    }
    change.directWorkspaceIds = [...new Set(change.directWorkspaceIds)].sort();
  }
  const distribution = distributionTargets && buildConnectDistribution(access, tenantId, distributionTargets);
  const model = inTransaction(() => {
    const previous = modelRecord(scope, id);
    const fields: (keyof ConnectModelChange)[] = (Object.keys(change) as (keyof typeof change)[]).filter(field => field === "directWorkspaceIds"
      ? JSON.stringify(workspaceIds(previous[field])) !== JSON.stringify(change[field])
      : previous[field] !== change[field]);
    if (distribution && JSON.stringify(modelDistribution(tenantId, previous)) !== JSON.stringify(distribution)) fields.push("distributionTargets");
    if (!fields.length) return previous;
    const entry = { id: randomUUID(), timestamp: new Date().toISOString(), actor: access.account.displayName, fields };
    const history = Array.isArray(previous.modelAudit) ? previous.modelAudit : [];
    const updated: MockRecord = { ...previous, ...change, modelAudit: [entry, ...history].slice(0, 30) };
    if (distribution) updated.distribution = distribution;
    else if ("directDistribution" in change || "directWorkspaceIds" in change) delete updated.distribution;
    return saveRecord(scope, "models", updated);
  });
  return describeConnectModel(scope, model, access, audience);
}
