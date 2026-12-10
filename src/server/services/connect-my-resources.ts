import { hasWorkspacePermission, type WorkspaceAccess } from "@/features/workspace/workspace-scope";
import type { ConnectModelCatalogItem } from "@/lib/api/connect-models";
import type { ConnectMyResources, ConnectResourceAccess, ConnectResourceKind } from "@/lib/api/connect-resources";
import { getRecord, listRecords, tenantRecordScope, type MockRecord } from "../repositories/database";
import { ApiError } from "./api-error";
import { collectResourceAccess, connectWorkspaces } from "./connect-distribution";
import { connectModelCatalogRecord, connectModelSources } from "./connect-model-service";
import { connectMcpSources, readMcpCatalogEntry, readMcpDetail } from "./mcp-catalog-view";

function resourceAccess(access: WorkspaceAccess, tenantId: string, kind: ConnectResourceKind, record: MockRecord, groups: readonly MockRecord[]): ConnectResourceAccess {
  const workspaces = connectWorkspaces(access, tenantId);
  const audience = { tenantId, accountId: access.account.id };
  if (kind === "model") {
    if (!hasWorkspacePermission(access, "connect", { ...audience, workspaceId: "" }, "invoke_models")) return { workspaces: [], sources: [] };
    return collectResourceAccess(workspaces, (workspaceId) => connectModelSources(record, groups, { ...audience, workspaceId }));
  }
  const entry = readMcpCatalogEntry(record);
  return collectResourceAccess(workspaces, (workspaceId) => connectMcpSources(entry, access, { ...audience, workspaceId }));
}

function personalMcpEntry(record: MockRecord) {
  const entry = readMcpCatalogEntry(record);
  return { ...entry, distribution: undefined, visibility: undefined };
}

export function readConnectMyResources(access: WorkspaceAccess, tenantId: string, empty: boolean): ConnectMyResources {
  const workspaces = connectWorkspaces(access, tenantId);
  if (empty) return { workspaces, models: [], mcp: [] };
  const scope = tenantRecordScope(tenantId);
  const groups = listRecords(scope, "modelServices");
  const models = listRecords(scope, "models").flatMap((record) => {
    const entitlement = resourceAccess(access, tenantId, "model", record, groups);
    return entitlement.workspaces.length ? [{ ...connectModelCatalogRecord(record) as unknown as ConnectModelCatalogItem, access: entitlement }] : [];
  });
  const mcp = listRecords(scope, "mcp").flatMap((record) => {
    const entitlement = resourceAccess(access, tenantId, "mcp", record, groups);
    return entitlement.workspaces.length ? [{ ...personalMcpEntry(record), access: entitlement }] : [];
  });
  return { workspaces, models, mcp };
}

export function readConnectMyResource(access: WorkspaceAccess, tenantId: string, kind: ConnectResourceKind, id: string) {
  const scope = tenantRecordScope(tenantId);
  const record = getRecord(scope, kind === "model" ? "models" : "mcp", id);
  if (record) {
    const entitlement = resourceAccess(access, tenantId, kind, record, kind === "model" ? listRecords(scope, "modelServices") : []);
    if (entitlement.workspaces.length) {
      if (kind === "model") return { ...connectModelCatalogRecord(record), availability: "available", access: entitlement };
      return { ...readMcpDetail(record), ...personalMcpEntry(record), endpointDisplay: undefined, credentialsConfigured: undefined, usage: undefined, access: entitlement };
    }
  }
  throw new ApiError(404, "RESOURCE_UNAVAILABLE", `该资源已不可用，请返回「${kind === "model" ? "模型中心" : "应用连接"}」。`);
}
