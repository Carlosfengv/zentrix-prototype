import type { McpCatalogEntry } from "@/lib/api/mcp";
import { canManageTenantAgents, type WorkspaceAccess, type WorkspaceScope } from "@/features/workspace/workspace-scope";
import { getRecord, listRecords, tenantRecordScope } from "../repositories/database";
import { ApiError } from "./api-error";
import { readMcpCatalogEntry, readMcpDetail } from "./mcp-catalog-view";

export function isWorksApplicationAvailable({ published, distribution, visibility }: McpCatalogEntry, { tenantId, workspaceId }: WorkspaceScope, accountId: string) {
  if (!distribution) return published && (visibility === "所有用户" || visibility === "组织成员");
  return distribution.enabledForDistribution && !distribution.reachesNobody && distribution.targets.some((target) => target.status === "effective" && (
    (target.targetType === "tenant" && target.targetId === tenantId) ||
    (target.targetType === "workspace" && target.targetId === workspaceId) ||
    (target.targetType === "user" && target.targetId === accountId)
  ));
}

export function readWorksApplications(access: WorkspaceAccess, { tenantId, workspaceId }: WorkspaceScope, empty: boolean, id?: string) {
  const scope = tenantRecordScope(tenantId);
  const canManage = canManageTenantAgents(access, tenantId);

  function canSee(entry: McpCatalogEntry) {
    return canManage || isWorksApplicationAvailable(entry, { tenantId, workspaceId }, access.account.id);
  }

  if (id) {
    const record = getRecord(scope, "mcp", id);
    if (!record || !canSee(readMcpCatalogEntry(record))) throw new ApiError(404, "APP_NOT_FOUND", "当前工作空间中没有此应用。");
    return readMcpDetail(record);
  }

  return empty ? [] : listRecords(scope, "mcp").map(readMcpCatalogEntry).filter(canSee);
}
