import { randomUUID } from "node:crypto";
import { z } from "zod";
import { mcpWriteSchema } from "@/lib/api/mcp";
import { accessibleTenants, defaultWorkspaceScope, type WorkspacePermission } from "@/features/workspace/workspace-scope";
import { productAccess, productIds, type WorkspaceDeployment, type WorkspaceProduct } from "@/features/workspace/workspace-products";
import { workspaceExtensions } from "@/features/workspace/workspace-slots";
import { collectionNames, getRecord, listRecords, removeRecord, saveRecord, getSetting, saveSetting, updateSetting, resetDatabase, type CollectionName, type MockRecord } from "../repositories/database";

import { streamMockRun, saveMessageTrace } from "./mock-run";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
const routes: Record<string, { collection: CollectionName; product: WorkspaceProduct; write: WorkspacePermission }> = {
  "connect/models": { collection: "models", product: "connect", write: "write" },
  "connect/mcp": { collection: "mcp", product: "connect", write: "write" },
  "connect/model-services": { collection: "modelServices", product: "connect", write: "manage_keys" },
  "connect/api-keys": { collection: "apiKeys", product: "connect", write: "manage_keys" },
  "connect/credentials": { collection: "credentials", product: "connect", write: "manage_keys" },
  "works/sessions": { collection: "sessions", product: "works", write: "write" },
  "eval/requests": { collection: "requests", product: "eval", write: "write" },
  "connect/requests": { collection: "requests", product: "connect", write: "write" },
  "connect/traces": { collection: "traces", product: "connect", write: "write" },
  "eval/traces": { collection: "traces", product: "eval", write: "write" },
  "shield/policies": { collection: "policies", product: "shield", write: "manage_policies" },
  "shield/audits": { collection: "audits", product: "shield", write: "manage_policies" },
  "directory/members": { collection: "members", product: "directory", write: "write" },
  "directory/departments": { collection: "departments", product: "directory", write: "write" },
};
const bodySchema = z.record(z.string(), z.unknown());
const identifier = z.string().min(1).max(160);
const trialProductSchema = z.enum(productIds);
const trialUpdateSchema = z.union([
  z.object({ product: trialProductSchema }),
  z.object({ products: z.array(trialProductSchema) }),
]);
const extensionUpdateSchema = z.object({
  id: z.enum(workspaceExtensions.map(({ id }) => id)),
  enabled: z.boolean(),
});
const extensionSettingsSchema = z.record(z.string(), z.boolean());

function context(url: URL) {
  const defaults = defaultWorkspaceScope();
  const tenantId = identifier.parse(url.searchParams.get("tenantId") ?? defaults.tenantId);
  const workspaceId = identifier.parse(url.searchParams.get("workspaceId") ?? defaults.workspaceId);
  const deployment: WorkspaceDeployment = url.searchParams.get("deployment") === "private" ? "private" : "saas";
  return { tenantId, workspaceId, deployment, scope: `${tenantId}/${workspaceId}` };
}
function authorize(url: URL, product: WorkspaceProduct, write?: WorkspacePermission) {
  const ctx = context(url);
  const trials = getSetting<WorkspaceProduct[]>(`trials:${ctx.deployment}`, []);
  if (!productAccess(ctx.deployment, trials).enabled.includes(product)) throw new ApiError(403, "PRODUCT_UNAVAILABLE", "当前产品尚未开通。");
  // Directory has tenant-level navigation; its mock data still belongs to the current tenant.
  const grants = accessibleTenants(product === "directory" ? "works" : product);
  const tenant = grants.find(item => item.id === ctx.tenantId);
  const workspace = tenant?.workspaces.find(item => item.id === ctx.workspaceId);
  if (!workspace || !workspace.permissions.includes("read")) throw new ApiError(403, "SCOPE_FORBIDDEN", "当前账号无权访问该空间。");
  if (write && (!workspace.permissions.includes(write) || url.searchParams.get("scenario") === "readonly")) throw new ApiError(403, "WRITE_FORBIDDEN", "当前空间没有执行此操作的权限。");
  return { ...ctx, scope: product === "directory" ? `${ctx.tenantId}/${ctx.tenantId === "stellar" ? "platform" : "research"}` : ctx.scope };
}

function requireRecord(scope: string, collection: CollectionName, id: string) {
  const record = getRecord(scope, collection, id);
  if (!record) throw new ApiError(404, "NOT_FOUND", "记录不存在，可能已被移除。");
  return record;
}

export async function handleMockRequest(request: Request, segments: string[]) {
  const url = new URL(request.url), method = request.method;
  if (url.searchParams.get("scenario") === "error") throw new ApiError(503, "MOCK_UNAVAILABLE", "模拟服务暂时不可用，请重试。");
  if (url.searchParams.get("scenario") === "slow") await new Promise(resolve => setTimeout(resolve, 700));
  const ctx = context(url);
  if (segments.join("/") === "bootstrap" && method === "GET") {
    const trials = getSetting<WorkspaceProduct[]>(`trials:${ctx.deployment}`, []);
    return { user: getRecord(ctx.scope, "profile", "carlos"), deployment: ctx.deployment, defaultScope: defaultWorkspaceScope(), trials, products: productAccess(ctx.deployment, trials), tenants: accessibleTenants("connect") };
  }
  if (segments.join("/") === "mock/reset" && method === "POST") { resetDatabase(); return { reset: true }; }
  if (segments.join("/") === "products/trials" && method === "PATCH") {
    if (ctx.deployment !== "saas") throw new ApiError(403, "TRIAL_UNAVAILABLE", "私有化部署按许可证开通产品。");
    const key = `trials:${ctx.deployment}`;
    const body = trialUpdateSchema.parse(await request.json());
    if ("product" in body) {
      return updateSetting<WorkspaceProduct[]>(key, [], current => [...new Set([...current, body.product])]);
    }
    return saveSetting(key, [...new Set(body.products)]);
  }
  if (segments.join("/") === "extensions") {
    const key = `extensions:${ctx.deployment}`;
    if (method === "GET") return getSetting(key, {});
    if (method === "PATCH") {
      const body = await request.json();
      const change = extensionUpdateSchema.safeParse(body);
      if (change.success) {
        const { id, enabled } = change.data;
        return updateSetting<Record<string, boolean>>(key, {}, current => ({ ...current, [id]: enabled }));
      }
      return saveSetting(key, extensionSettingsSchema.parse(body));
    }
  }
  if (segments[0] === "account" && ["profile", "preferences"].includes(segments[1])) {
    const collection = segments[1] as "profile" | "preferences";
    if (method === "GET") return getRecord("stellar/platform", collection, "carlos") ?? {};
    if (method === "PATCH") return saveRecord("stellar/platform", collection, { ...getRecord("stellar/platform", collection, "carlos"), ...bodySchema.parse(await request.json()), id: "carlos" });
  }
  const route = routes[segments.slice(0, 2).join("/")];
  if (!route) throw new ApiError(404, "ENDPOINT_NOT_FOUND", "接口不存在。");
  const scope = authorize(url, route.product, method === "GET" ? undefined : route.write).scope;
  const id = segments[2];
  if (segments[0] === "works" && segments[1] === "sessions" && id && segments[3] === "runs" && method === "POST") return streamMockRun(request, scope, id);
  if (method === "GET") {
    if (id) return requireRecord(scope, route.collection, identifier.parse(id));
    let records = url.searchParams.get("scenario") === "empty" ? [] : listRecords(scope, route.collection);
    const query = url.searchParams.get("q")?.trim().toLowerCase();
    if (query) records = records.filter(record => JSON.stringify(record).toLowerCase().includes(query));
    for (const field of ["provider", "category", "status"]) {
      const value = url.searchParams.get(field);
      if (value && value !== "all") records = records.filter(record => String(record[field]) === value);
    }
    return records;
  }
  if (method === "DELETE") {
    if (!id) throw new ApiError(400, "ID_REQUIRED", "请指定要删除的记录。");
    requireRecord(scope, route.collection, id); removeRecord(scope, route.collection, id); return { id, deleted: true };
  }
  if (method === "POST" || method === "PATCH") {
    const body = await request.json();
    const input = route.collection === "mcp" ? mcpWriteSchema.parse(body) : bodySchema.parse(body);
    if (typeof input.name === "string") input.name = z.string().trim().min(1).max(200).parse(input.name);
    if (typeof input.title === "string") input.title = z.string().trim().min(1).max(200).parse(input.title);
    const recordId = identifier.parse(id ?? input.id ?? randomUUID());
    const previous = method === "PATCH" ? requireRecord(scope, route.collection, recordId) : undefined;
    if (method === "POST" && getRecord(scope, route.collection, recordId)) throw new ApiError(409, "ALREADY_EXISTS", "该记录已存在。");
    if (method === "POST" && typeof input.name !== "string" && typeof input.title !== "string") throw new ApiError(400, "NAME_REQUIRED", "请填写名称或标题。");
    const record: MockRecord = { ...previous, ...input, id: recordId };
    saveRecord(scope, route.collection, record);
    if (route.collection === "sessions" && Array.isArray(record.messages)) {
      for (const message of record.messages) if (message && typeof message === "object" && "id" in message && "role" in message && "text" in message) saveMessageTrace(scope, message as Parameters<typeof saveMessageTrace>[1]);
    }
    if (route.collection === "policies" && typeof input.enabled === "boolean" && input.enabled !== previous?.enabled) {
      saveRecord(scope, "audits", { id: `audit-${randomUUID()}`, time: new Date().toISOString(), kind: "configuration", summary: `${input.enabled ? "启用" : "停用"}${record.name}`, policy: record.name, actor: "Carlos", outcome: "updated" });
    }
    return record;
  }
  throw new ApiError(405, "METHOD_NOT_ALLOWED", "不支持此操作。");
}

export { collectionNames };
