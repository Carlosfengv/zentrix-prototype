import type { McpCatalogEntry } from "@/lib/api/mcp";
import type { WorkspaceAccess, WorkspaceScope } from "@/features/workspace/workspace-scope";
import { getRecord, listRecords, tenantRecordScope } from "../repositories/database";
import { ApiError } from "./api-error";
import { isWorksApplicationAvailable, readMcpCatalogEntry, readMcpDetail } from "./mcp-catalog-view";
import { readWorkspaceCapabilityCallRecords, readWorkspaceCapabilityCalls } from "./works-agent-service";

export function readWorksApplications(access: WorkspaceAccess, scope: WorkspaceScope, empty: boolean, id?: string) {
  const tenantScope = tenantRecordScope(scope.tenantId);
  const canSee = (entry: McpCatalogEntry) => isWorksApplicationAvailable(entry, scope, access);

  if (id) {
    const record = getRecord(tenantScope, "mcp", id);
    if (!record || !canSee(readMcpCatalogEntry(record))) throw new ApiError(404, "APP_NOT_FOUND", "当前工作空间中没有此应用。");
    const callRecords = readWorkspaceCapabilityCallRecords(access, scope, id);
    return { ...readMcpDetail(record), usage: { callCount: callRecords.length }, callRecords };
  }

  if (empty) return [];
  const calls = readWorkspaceCapabilityCalls(access, scope);
  return listRecords(tenantScope, "mcp").map(readMcpCatalogEntry).filter(canSee)
    .map((entry) => ({ ...entry, ...(calls.get(entry.id) ?? { callCount: 0 }) }));
}
