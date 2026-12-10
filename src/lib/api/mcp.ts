import { z } from "zod";
import { capabilityDistributionSchema, distributionTargetsSchema, type DistributionTargetSelection } from "./capability-distribution";
import { mockRequest, type MockScope } from "./client";

export const mcpResourcesPath = "connect/mcp";
export const mcpResourcePath = (id: string) => `${mcpResourcesPath}/${encodeURIComponent(id)}`;

const categoryMetaSchema = z.object({ key: z.string().nullish(), raw: z.string().nullish() }).nullish();
const mcpOverviewSchema = z.object({ summary: z.string(), markdown: z.string() }).nullish();

const protectionSchema = z.object({
  rateLimitEnabled: z.boolean(),
  circuitBreakerEnabled: z.boolean(),
  requestsPerMinute: z.number().nonnegative(),
  timeoutSeconds: z.number().nonnegative(),
  concurrency: z.number().nonnegative(),
  overflowPolicy: z.string(),
  scope: z.string(),
});

export const mcpWriteSchema = z.looseObject({
  name: z.string().trim().min(1).max(200).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().optional(),
  overview: mcpOverviewSchema,
  status: z.enum(["enabled", "draft"]).optional(),
  published: z.boolean().optional(),
  type: z.string().optional(),
  version: z.string().optional(),
  category: z.string().optional(),
  categoryId: z.string().optional(),
  categories: z.array(z.string()).optional(),
  categoryMeta: categoryMetaSchema,
  visibility: z.string().optional(),
  brandIcon: z.string().optional(),
  iconName: z.string().optional(),
  securityLevel: z.string().optional(),
  protection: protectionSchema.optional(),
  distribution: capabilityDistributionSchema.optional(),
  distributionTargets: distributionTargetsSchema.optional(),
});

const mcpToolSchema = z.object({
  toolName: z.string(),
  description: z.string().nullish(),
  sideEffects: z.enum(["read", "write", "destructive"]),
  status: z.enum(["active", "stale", "removed", "excluded"]),
  discoveredAt: z.string(),
});

export const mcpResourceSchema = z.object({
  id: z.string().min(1),
  name: z.string().optional(),
  title: z.string().optional(),
  description: z.string().nullish(),
  overview: mcpOverviewSchema,
  status: z.string().optional(),
  published: z.boolean().optional(),
  version: z.string().optional(),
  type: z.string().optional(),
  category: z.string().nullish(),
  categoryId: z.string().optional(),
  categories: z.array(z.string()).optional(),
  categoryMeta: categoryMetaSchema,
  visibility: z.string().optional(),
  brandIcon: z.string().optional(),
  iconName: z.string().optional(),
  identity: z.string().nullish(),
  source: z.string().nullish(),
  providerName: z.string().nullish(),
  capabilityPublication: z.object({ version: z.string() }).nullish(),
  enterpriseCapability: z.object({ version: z.string(), source: z.string().optional(), riskTier: z.string().optional() }).nullish(),
  endpointDisplay: z.object({ policy: z.string(), visible: z.boolean(), value: z.string().nullish() }).nullish(),
  transport: z.string().nullish(),
  protocolFacts: z.object({ protocolVersion: z.string().nullish(), transport: z.string().nullish() }).nullish(),
  authMethod: z.string().nullish(),
  credentialsConfigured: z.boolean().optional(),
  trustTier: z.string().nullish(),
  callTimeoutMs: z.number().nonnegative().nullish(),
  probeTimeoutMs: z.number().nonnegative().nullish(),
  distribution: capabilityDistributionSchema.nullish(),
  tools: z.array(mcpToolSchema).optional(),
  usage: z.object({ callCount: z.number().nonnegative().nullish(), userCount: z.number().nonnegative().nullish() }).nullish(),
}).transform(resource => ({
  ...resource,
  name: resource.name ?? resource.title ?? resource.id,
  description: resource.description ?? "",
  status: resource.status ?? "draft",
  published: isMcpPublished(resource),
  category: resource.categoryMeta?.raw?.trim() || resource.category?.trim() || undefined,
  categoryId: resource.categoryMeta?.key?.trim() || resource.categoryId?.trim() || undefined,
}));
const mcpResourcesSchema = z.array(mcpResourceSchema);

export function isMcpPublished({ published, status }: { published?: unknown; status?: unknown }) {
  return typeof published === "boolean" ? published : status === "enabled";
}

export type McpResource = z.infer<typeof mcpResourceSchema>;
export type McpTool = z.infer<typeof mcpToolSchema>;
export type McpCatalogEntry = Pick<McpResource,
  "id" | "name" | "description" | "status" | "published" | "type" | "category" | "categoryId" | "visibility" | "distribution" | "iconName" | "brandIcon"
>;
export type McpChange = Partial<Pick<McpResource, "published" | "category" | "categoryId" | "categories" | "categoryMeta">> & {
  distributionTargets?: DistributionTargetSelection[];
};

export async function fetchMcpResources(scope: MockScope, signal?: AbortSignal) {
  return mcpResourcesSchema.parse(await mockRequest(mcpResourcesPath, { scope, signal }));
}

export async function fetchMcpResource(scope: MockScope, id: string, signal?: AbortSignal) {
  return mcpResourceSchema.parse(await mockRequest(mcpResourcePath(id), { scope, signal }));
}

export async function patchMcpResource(scope: MockScope, id: string, change: McpChange) {
  return mcpResourceSchema.parse(await mockRequest(mcpResourcePath(id), { scope, method: "PATCH", body: change }));
}
