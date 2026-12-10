import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  productAccess,
  type WorkspaceDeployment,
  type WorkspaceProduct,
} from "@/features/workspace/workspace-products";
import {
  hasWorkspacePermission,
  type WorkspaceAccess,
  type WorkspaceScope,
} from "@/features/workspace/workspace-scope";
import { resolveWorkspaceSlots } from "@/features/workspace/workspace-slots";
import {
  maxRoutingRules,
  type RoutingCatalog,
  type RoutingHistoryEntry,
  type RoutingLimit,
  type RoutingOptions,
  type RoutingRule,
} from "@/lib/api/routing/catalog";
import { validateLimit } from "@/lib/api/routing/limit-validation";
import { definitionMap, type ConditionKind } from "@/lib/api/routing/rule-config";
import { serializeWorkflow, validateWorkflow } from "@/lib/api/routing/workflow-model";
import {
  getRecord,
  getSetting,
  inTransaction,
  listRecords,
  removeRecord,
  saveRecord,
  tenantRecordScope,
  type MockRecord,
} from "../repositories/database";
import { ApiError } from "./api-error";

const idSchema = z.string().trim().min(1).max(160);
const nameSchema = z.string().trim().min(1).max(120);
const text = z.string().max(2000);
const workflowSchema = z.object({
  name: nameSchema,
  logic: z.literal("and"),
  fallback: z.enum(["allow", "reject"]),
  conditions: z
    .array(
      z.object({
        id: idSchema,
        kind: z.custom<ConditionKind>((k) => definitionMap.has(k as ConditionKind)),
        operator: text,
        primary: text,
        secondary: text.optional(),
      }),
    )
    .max(100),
  actions: z
    .array(
      z.object({
        id: idSchema,
        type: text,
        phase: z.enum(["before", "after"]),
        primary: text.optional(),
        secondary: text.optional(),
      }),
    )
    .max(100),
});
const ruleInput = z.object({ id: idSchema.optional(), workflow: workflowSchema });
const windowSchema = z.object({
  id: idSchema,
  unit: z.enum(["秒", "分钟", "小时"]),
  count: z.int().positive(),
  burst: z.int().positive(),
});
const limitInput = z.object({
  id: idSchema.optional(),
  name: nameSchema,
  limitType: z.literal("限速（GCRA）"),
  dimension: idSchema,
  conditionLogic: z.literal("and"),
  conditions: z.array(z.object({ id: idSchema, field: idSchema, operator: idSchema, value: text })).max(100),
  windows: z.array(windowSchema).max(3),
  temporaryWindows: z.array(windowSchema).max(3),
  temporaryEnabled: z.boolean(),
  temporaryStart: text,
  temporaryEnd: text,
  action: z.enum(["reject", "queue", "reply"]),
  queueSize: z.int(),
  queueWaitMs: z.int(),
  replyContent: text,
  reasonCode: text,
  enabled: z.boolean(),
});
const batchIds = z
  .array(idSchema)
  .min(1)
  .max(maxRoutingRules)
  .refine((ids) => new Set(ids).size === ids.length);
const statusInput = z.object({ ids: batchIds, enabled: z.boolean() });
const orderInput = z.object({ order: batchIds });
type Collection = "routingRules" | "routingLimits";
type RoutingContext = WorkspaceScope & { deployment: WorkspaceDeployment };

function routingOptions(scope: string, access: WorkspaceAccess, ctx: RoutingContext): RoutingOptions {
  const products = productAccess(
    ctx.deployment,
    getSetting<WorkspaceProduct[]>(`trials:${ctx.deployment}`, []),
  ).enabled;
  const slots = resolveWorkspaceSlots(products, getSetting(`extensions:${ctx.deployment}`, {}));
  const canUseShield =
    slots["flow.canvas.action_nodes"].includes("shield-guardrail") &&
    hasWorkspacePermission(access, "shield", ctx, "manage_policies");
  const option = (record: MockRecord) => ({ value: record.id, label: String(record.name ?? record.id) });
  return {
    models: listRecords(scope, "models").map(option),
    modelServices: listRecords(scope, "modelServices").map(option),
    limits: listRecords(scope, "routingLimits")
      .filter((limit) => limit.enabled)
      .map(option),
    guardrails: canUseShield
      ? listRecords(scope, "policies")
          .filter((p) => p.enabled && p.phase === "输入")
          .map(option)
      : [],
  };
}

function existing(scope: string, collection: Collection, id: string) {
  const record = getRecord(scope, collection, id);
  if (!record) throw new ApiError(404, "NOT_FOUND", "这条配置已被移除。");
  return record;
}

function history(record: MockRecord | undefined, actor: string, action: string): RoutingHistoryEntry[] {
  return [{ at: new Date().toISOString(), actor, action }, ...((record?.history as RoutingHistoryEntry[]) ?? [])].slice(
    0,
    50,
  );
}

function ensureValid(issues: { message: string }[]) {
  if (issues.length) throw new ApiError(400, "INVALID_CONFIGURATION", issues[0].message);
}

export async function handleConnectRouting(
  request: Request,
  access: WorkspaceAccess,
  ctx: RoutingContext,
  path: string[],
) {
  const scope = tenantRecordScope(ctx.tenantId);
  const [section, id] = path;
  const actor = access.account.displayName;
  const method = request.method;
  if (!section && method === "GET") {
    const empty = new URL(request.url).searchParams.get("scenario") === "empty";
    const rules = empty ? [] : (listRecords(scope, "routingRules") as RoutingRule[]);
    const limits = empty ? [] : (listRecords(scope, "routingLimits") as RoutingLimit[]);
    return {
      rules: rules.sort((a, b) => a.priority - b.priority),
      limits: limits.sort((a, b) => a.order - b.order),
      options: routingOptions(scope, access, ctx),
    } satisfies RoutingCatalog;
  }
  if ((section !== "rules" && section !== "limits") || path.length > 2)
    throw new ApiError(404, "ENDPOINT_NOT_FOUND", "接口不存在。");
  const collection = section === "rules" ? "routingRules" : "routingLimits";
  if (method === "GET" && id) return existing(scope, collection, id);
  if (method !== "POST" && method !== "PATCH" && method !== "DELETE")
    throw new ApiError(405, "METHOD_NOT_ALLOWED", "不支持此操作。");
  const body: unknown = method === "DELETE" && id ? undefined : await request.json();
  return inTransaction(() => {
    if (method === "DELETE") {
      const ids = id ? [id] : z.object({ ids: batchIds }).parse(body).ids;
      for (const item of ids) {
        existing(scope, collection, item);
        removeRecord(scope, collection, item);
      }
      return { deleted: ids.length };
    }
    if (method === "PATCH" && !id) {
      const reorder = section === "rules" && orderInput.safeParse(body);
      if (reorder && reorder.success) {
        const { order } = reorder.data;
        if (order.length !== listRecords(scope, collection).length)
          throw new ApiError(409, "ORDER_CHANGED", "规则清单已变更，请刷新后重新排序。");
        order.forEach((key, index) => {
          const record = existing(scope, collection, key);
          const priority = (index + 1) * 10;
          if (priority !== record.priority)
            saveRecord(scope, collection, { ...record, priority, history: history(record, actor, "调整优先级") });
        });
        return { order };
      }
      const { ids, enabled } = statusInput.parse(body);
      const options = section === "rules" && enabled ? routingOptions(scope, access, ctx) : undefined;
      for (const key of ids) {
        const record = existing(scope, collection, key);
        if (record.enabled === enabled) continue;
        if (options) ensureValid(validateWorkflow(workflowSchema.parse(record.workflow), options));
        saveRecord(scope, collection, {
          ...record,
          enabled,
          history: history(record, actor, enabled ? "启用" : "停用"),
        });
      }
      return { ids, enabled };
    }
    if (method === "POST" && id) throw new ApiError(405, "METHOD_NOT_ALLOWED", "请在清单中创建配置。");
    const previous = id ? existing(scope, collection, id) : undefined;
    const log = history(previous, actor, previous ? "修改配置" : "创建");
    const rows = listRecords(scope, collection);
    const createId = (requested?: string) => {
      const key = id ?? requested ?? randomUUID();
      if (!previous && rows.some((row) => row.id === key))
        throw new ApiError(409, "ALREADY_EXISTS", "这条配置已存在。");
      return key;
    };
    if (section === "rules") {
      if (!previous && rows.length >= maxRoutingRules)
        throw new ApiError(409, "RULE_LIMIT", "每个租户最多保存 500 条规则。");
      const input = ruleInput.parse(body);
      ensureValid(validateWorkflow(input.workflow, routingOptions(scope, access, ctx)));
      return saveRecord(scope, collection, {
        ...serializeWorkflow(input.workflow),
        id: createId(input.id),
        history: log,
        enabled: previous?.enabled ?? false,
        priority: previous?.priority ?? Math.max(0, ...rows.map((row) => Number(row.priority))) + 10,
      });
    }
    const input = limitInput.parse(body);
    const key = createId(input.id);
    const limit: RoutingLimit = {
      ...input,
      id: key,
      enabled: previous ? Boolean(previous.enabled) : input.enabled,
      code: String(previous?.code ?? key),
      order: Number(previous?.order ?? Math.max(990, ...rows.map((row) => Number(row.order))) + 10),
      history: log,
    };
    ensureValid(validateLimit(limit));
    return saveRecord(scope, collection, limit);
  });
}
