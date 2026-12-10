import { canManageTenantAgents, type WorkspaceAccess, type WorkspaceScope } from "@/features/workspace/workspace-scope";
import { mcpResourceSchema, type McpCatalogEntry } from "@/lib/api/mcp";
import { mockMcpDetails } from "../mock/mcp-details";
import { mockMcpOverviews } from "../mock/mcp-overviews";
import type { MockRecord } from "../repositories/database";
import { activeTargets, distributionFromWorkspaces, type ConnectAudience } from "./connect-distribution";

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
  return connectMcpSources({ published, distribution, visibility }, access, { tenantId, workspaceId, accountId: access.account.id }).length > 0;
}

export function connectMcpSources(
  { published, distribution, visibility }: Pick<McpCatalogEntry, "published" | "distribution" | "visibility">,
  access: WorkspaceAccess,
  audience: ConnectAudience,
) {
  if (!published) return [];
  if (!distribution && visibility === "管理员" && canManageTenantAgents(access, audience.tenantId)) {
    return [{ name: "管理员可用", target: { targetType: "user" as const, targetId: audience.accountId, displayName: access.account.displayName, status: "effective" } }];
  }
  const grants = distribution ?? distributionFromWorkspaces(audience.tenantId, null, visibility === "所有用户" || visibility === "组织成员");
  return activeTargets(grants, audience).map((target) => ({ name: "直接分发", target }));
}
