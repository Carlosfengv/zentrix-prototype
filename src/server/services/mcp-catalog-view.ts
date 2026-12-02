import { mcpResourceSchema, type McpCatalogEntry } from "@/lib/api/mcp";
import { mockMcpDetails } from "../mock/mcp-details";
import type { MockRecord } from "../repositories/database";

export function readMcpCatalogEntry(record: MockRecord): McpCatalogEntry {
  const { id, name, description, status, published, type, category, categoryId, visibility, distribution, iconName, brandIcon } = mcpResourceSchema.parse(record);
  return { id, name, description, status, published, type, category, categoryId, visibility, distribution, iconName, brandIcon };
}

export function readMcpDetail(record: MockRecord) {
  const seed = Object.hasOwn(mockMcpDetails, record.id) ? mockMcpDetails[record.id] : undefined;
  return mcpResourceSchema.parse({ ...seed, ...record });
}
