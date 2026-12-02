import { randomUUID } from "node:crypto";
import {
  connectModelChangeSchema,
  type ConnectModelAvailability,
  type ConnectModelChange,
  type ConnectModelGroup,
  type OpenRouterModelReference,
} from "@/lib/api/connect-models";
import type { WorksPromptModel } from "@/lib/api/works-models";
import openRouterSnapshot from "../mock/openrouter-models.json";
import { getRecord, inTransaction, listRecords, saveRecord, type MockRecord } from "../repositories/database";
import { ApiError } from "./api-error";

const openRouterModels: Readonly<Partial<Record<string, Omit<OpenRouterModelReference, "capturedOn">>>> = openRouterSnapshot.models;
const formatTokens = new Intl.NumberFormat("en-US");

export function connectModelCatalogRecord(record: MockRecord): MockRecord {
  const item = { ...record };
  if (typeof item.displayName === "string") item.name = item.displayName;
  delete item.displayName;
  delete item.published;
  delete item.directDistribution;
  delete item.directWorkspaceIds;
  delete item.modelAudit;
  const reference = Object.hasOwn(openRouterModels, record.id) ? openRouterModels[record.id] : undefined;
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

function modelGroups(services: readonly MockRecord[], names: readonly string[]) {
  return services.filter(group =>
    Array.isArray(group.models) && group.models.some(model => typeof model === "string" && names.includes(model.toLowerCase()))
      && typeof group.name === "string" && typeof group.status === "string",
  );
}

function workspaceIds(value: unknown): string[] | null {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : null;
}

function coversWorkspace(targets: string[] | null, workspaceId?: string) {
  return targets === null || (workspaceId ? targets.includes(workspaceId) : targets.length > 0);
}

function modelAvailability(record: MockRecord, groups: readonly MockRecord[], canInvoke: boolean, workspaceId?: string): ConnectModelAvailability {
  if (record.published === false) return "unpublished";
  if (!canInvoke) return "forbidden";
  const direct = record.directDistribution !== false && coversWorkspace(workspaceIds(record.directWorkspaceIds), workspaceId);
  const inherited = groups.some(group => group.status === "正常" && coversWorkspace(workspaceIds(group.workspaceIds), workspaceId));
  return direct || inherited ? "available" : "not_distributed";
}

export function availableConnectChatModels(scope: string, workspaceId: string): WorksPromptModel[] {
  const services = listRecords(scope, "modelServices");
  return listRecords(scope, "models").flatMap(record => {
    if (record.category !== "chat" || modelAvailability(record, modelGroups(services, modelNames(record)), true, workspaceId) !== "available") return [];
    const name = typeof record.displayName === "string" ? record.displayName : typeof record.name === "string" ? record.name : record.id;
    const provider = typeof record.provider === "string" ? record.provider : "";
    const vendor = typeof record.vendor === "string" ? record.vendor.trim() : provider;
    return [{ id: record.id, name, vendor: vendor || "其他", provider: provider || vendor || "Zentrix" }];
  });
}

function describeConnectModel(scope: string, record: MockRecord, canManage: boolean, canInvoke: boolean, workspaceId?: string) {
  const published = record.published !== false;
  const directDistribution = record.directDistribution !== false;
  const directWorkspaceIds = workspaceIds(record.directWorkspaceIds);
  const names = modelNames(record);
  const groups = modelGroups(listRecords(scope, "modelServices"), names);
  const availability = modelAvailability(record, groups, canInvoke, workspaceId);
  const item = { ...connectModelCatalogRecord(record), availability };
  if (!canManage) return item;

  const recentCalls = listRecords(scope, "requests").flatMap(call =>
    (call.modelId === record.id || typeof call.model === "string" && names.includes(call.model.toLowerCase())) && typeof call.timestamp === "string"
      && typeof call.status === "number" && typeof call.durationMs === "number"
      ? [{ id: call.id, timestamp: call.timestamp, status: call.status, durationMs: call.durationMs }]
      : [],
  ).sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, 20);
  return {
    ...item,
    management: { published, directDistribution, directWorkspaceIds, groups: groups.map(({ id, name, status, usage }): ConnectModelGroup => ({
      id, name: String(name), status: String(status), usage: typeof usage === "string" ? usage : undefined,
    })), recentCalls, audit: Array.isArray(record.modelAudit) ? record.modelAudit : [] },
  };
}

export function readConnectModel(scope: string, id: string, canManage: boolean, canInvoke: boolean, workspaceId?: string) {
  return describeConnectModel(scope, modelRecord(scope, id), canManage, canInvoke, workspaceId);
}

export function updateConnectModel(scope: string, id: string, body: unknown, actor: string, canInvoke: boolean, allowedWorkspaceIds: readonly string[], workspaceId?: string) {
  const change = connectModelChangeSchema.parse(body);
  if (change.directWorkspaceIds) {
    if (change.directWorkspaceIds.some(id => !allowedWorkspaceIds.includes(id))) {
      throw new ApiError(400, "INVALID_WORKSPACE", "只能分发到当前租户的工作空间。");
    }
    change.directWorkspaceIds = [...new Set(change.directWorkspaceIds)].sort();
  }
  const model = inTransaction(() => {
    const previous = modelRecord(scope, id);
    const fields = (Object.keys(change) as (keyof ConnectModelChange)[]).filter(field => field === "directWorkspaceIds"
      ? JSON.stringify(workspaceIds(previous[field])) !== JSON.stringify(change[field])
      : previous[field] !== change[field]);
    if (!fields.length) return previous;
    const entry = { id: randomUUID(), timestamp: new Date().toISOString(), actor, fields };
    const history = Array.isArray(previous.modelAudit) ? previous.modelAudit : [];
    return saveRecord(scope, "models", { ...previous, ...change, modelAudit: [entry, ...history].slice(0, 30) });
  });
  return describeConnectModel(scope, model, true, canInvoke, workspaceId);
}
