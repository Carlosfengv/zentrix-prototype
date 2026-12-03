import { canManageTenantAgents, type WorkspaceAccess, type WorkspaceScope } from "@/features/workspace/workspace-scope";
import { mcpResourceSchema, type McpCatalogEntry } from "@/lib/api/mcp";
import { mockMcpDetails } from "../mock/mcp-details";
import { mockMcpOverviews } from "../mock/mcp-overviews";
import type { MockRecord } from "../repositories/database";

export function readMcpCatalogEntry(record: MockRecord): McpCatalogEntry {
  const { id, name, description, status, published, type, category, categoryId, visibility, distribution, iconName, brandIcon } = mcpResourceSchema.parse(record);
  return { id, name, description, status, published, type, category, categoryId, visibility, distribution, iconName, brandIcon };
}

export function readMcpDetail(record: MockRecord) {
  const seed = Object.hasOwn(mockMcpDetails, record.id) ? mockMcpDetails[record.id] : undefined;
  const overviewKey = typeof record.identity === "string" && Object.hasOwn(mockMcpOverviews, record.identity) ? record.identity : record.id;
  const overview = Object.hasOwn(mockMcpOverviews, overviewKey) ? mockMcpOverviews[overviewKey] : undefined;
  return mcpResourceSchema.parse({ ...seed, overview, ...record });
}

export function isWorksApplicationAvailable({ published, distribution, visibility }: McpCatalogEntry, { tenantId, workspaceId }: WorkspaceScope, access: WorkspaceAccess) {
  if (!distribution) return published && (visibility === "所有用户" || visibility === "组织成员" ||
    (visibility === "管理员" && canManageTenantAgents(access, tenantId)));
  return distribution.enabledForDistribution && !distribution.reachesNobody && distribution.targets.some((target) => target.status === "effective" && (
    (target.targetType === "tenant" && target.targetId === tenantId) ||
    (target.targetType === "workspace" && target.targetId === workspaceId) ||
    (target.targetType === "user" && target.targetId === access.account.id)
  ));
}
