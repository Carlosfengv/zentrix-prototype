import { z } from "zod";
import { mockRequest, type MockScope } from "./client";

export const mcpResourcesPath = "connect/mcp";
export const mcpResourcePath = (id: string) => `${mcpResourcesPath}/${encodeURIComponent(id)}`;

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
  status: z.enum(["enabled", "draft"]).optional(),
  type: z.string().optional(),
  version: z.string().optional(),
  category: z.string().optional(),
  categoryId: z.string().optional(),
  categories: z.array(z.string()).optional(),
  visibility: z.string().optional(),
  brandIcon: z.string().optional(),
  iconName: z.string().optional(),
  securityLevel: z.string().optional(),
  protection: protectionSchema.optional(),
});
const mcpResourceSchema = mcpWriteSchema.extend({ id: z.string().min(1) }).transform(resource => ({
  ...resource,
  name: resource.name ?? resource.title ?? resource.id,
  description: resource.description ?? "",
  status: resource.status ?? "draft",
}));
const mcpResourcesSchema = z.array(mcpResourceSchema);

export type McpResource = z.infer<typeof mcpResourceSchema>;
export type McpChange = Partial<Pick<McpResource, "status" | "category" | "categories" | "securityLevel" | "protection">>;

export async function fetchMcpResources(scope: MockScope, signal?: AbortSignal) {
  return mcpResourcesSchema.parse(await mockRequest(mcpResourcesPath, { scope, signal }));
}

export async function fetchMcpResource(scope: MockScope, id: string, signal?: AbortSignal) {
  return mcpResourceSchema.parse(await mockRequest(mcpResourcePath(id), { scope, signal }));
}

export async function patchMcpResource(scope: MockScope, id: string, change: McpChange) {
  return mcpResourceSchema.parse(await mockRequest(mcpResourcePath(id), { scope, method: "PATCH", body: change }));
}
