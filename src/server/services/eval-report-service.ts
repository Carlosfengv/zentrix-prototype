import { randomUUID } from "node:crypto";
import { z } from "zod";
import { EMPTY_VALUE } from "@/lib/display-value";
import {
  chartBlockSchema,
  defaultEvalReportQueryParams,
  evalReportQueryParamsSchema,
  formatEvalMetric,
  type EvalAgentAggregate,
  type EvalChartBlockSpec,
  type EvalChartDatasetRef,
  type EvalDatasetRow,
  type EvalErrorAggregate,
  type EvalModelAggregate,
  type EvalReport,
  type EvalReportDatasetMap,
  type EvalReportDatasetResponse,
  type EvalReportDatasetSummary,
  type EvalReportMessage,
  type EvalReportQueryParams,
  type EvalReportRevision,
  type EvalReportScopeSummary,
  type EvalReportSummary,
  type EvalReportThinkingStep,
  type EvalTrendPoint,
  type EvalWorkspaceAggregate,
} from "@/lib/api/eval-reports";
import { hasWorkspacePermission, type WorkspaceAccess } from "@/features/workspace/workspace-scope";
import { getRecord, listRecords, removeRecord, saveRecord, tenantRecordScope, type MockRecord } from "../repositories/database";
import { ApiError } from "./api-error";
import { withConnectRequestCalls } from "./connect-request-log";
import { liveReportContent, viewerQueryParams } from "./eval-report-live-view";
import type { StoredEvalReport } from "../mock/eval-report-seeds";

const createReportSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  queryParams: evalReportQueryParamsSchema.partial().optional(),
});

const updateReportSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  queryParams: evalReportQueryParamsSchema.optional(),
});

const generateReportSchema = z.object({
  prompt: z.string().trim().min(1).max(2000),
  queryParams: evalReportQueryParamsSchema.default(defaultEvalReportQueryParams),
  baseRevisionId: z.string().max(120).optional(),
  referencedBlockId: z.string().max(120).optional(),
});

const manualRevisionSchema = z.object({
  markdown: z.string().min(1).max(80_000),
  title: z.string().trim().min(1).max(160).optional(),
  summary: z.string().trim().max(240).optional(),
  queryParams: evalReportQueryParamsSchema.optional(),
});

const restoreRevisionSchema = z.object({
  revisionId: z.string().trim().min(1).max(160),
});

const shareReportSchema = z.object({
  enabled: z.boolean(),
  mode: z.enum(["snapshot", "live"]),
  audience: z.enum(["private", "workspaces", "tenant"]),
  workspaceIds: z.array(z.string().max(120)).max(20).optional(),
  snapshotRevisionId: z.string().max(160).optional(),
});

type ResolvedEvalReportScope = {
  tenantId: string;
  tenantLabel: string;
  mode: "tenant" | "workspace" | "personal";
  scopeLabel: string;
  allowedWorkspaces: { id: string; label: string }[];
  allowedWorkspaceIds: Set<string>;
  canViewAllTenant: boolean;
  canViewTraces: boolean;
  canWrite: boolean;
  canShareTenant: boolean;
};

function resolveEvalScope(access: WorkspaceAccess, tenantId: string): ResolvedEvalReportScope {
  const tenant = access.tenants.find(({ id }) => id === tenantId);
  if (!tenant) throw new ApiError(403, "SCOPE_FORBIDDEN", "当前账号无权访问该租户。");
  if (!tenant.tenantProducts.includes("eval") || !tenant.tenantPermissions.includes("read")) {
    throw new ApiError(403, "SCOPE_FORBIDDEN", "当前账号没有 Eval 分析权限。");
  }
  const canViewAllTenant = hasWorkspacePermission(access, "eval", { tenantId, workspaceId: "" }, "view_connect_requests");
  const canWrite = tenant.tenantPermissions.includes("write") ||
    tenant.workspaces.some((space) => space.permissions.includes("write"));
  const allowedWorkspaces = tenant.workspaces.map(({ id, label }) => ({ id, label }));
  const allowedWorkspaceIds = new Set(allowedWorkspaces.map(({ id }) => id));
  const mode = canViewAllTenant ? "tenant" : access.account.role === "member" ? "personal" : "workspace";
  const scopeLabel = mode === "tenant"
    ? `${tenant.label} · 全部工作空间`
    : mode === "personal"
      ? `${tenant.label} · 本人调用（${allowedWorkspaces.map(({ label }) => label).join(" / ") || "无空间"}）`
      : `${tenant.label} · ${allowedWorkspaces.map(({ label }) => label).join(" / ")}`;
  return {
    tenantId,
    tenantLabel: tenant.label,
    mode,
    scopeLabel,
    allowedWorkspaces,
    allowedWorkspaceIds,
    canViewAllTenant,
    canViewTraces: canViewAllTenant,
    canWrite,
    canShareTenant: canViewAllTenant,
  };
}

function percentile(values: number[], ratio: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1));
  return sorted[index];
}

function round(value: number, digits = 4): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function errorLabelForCode(code: string): string {
  if (code.includes("504") || code.includes("TIMEOUT")) return "504 上游超时";
  if (code.includes("429") || code.includes("RATE")) return "429 速率限制";
  if (code.includes("502") || code.includes("BAD_GATEWAY")) return "502 网关重置";
  if (code.includes("499")) return "499 客户端取消";
  return code;
}

function normalizeRows(
  access: WorkspaceAccess,
  resolved: ResolvedEvalReportScope,
  emptyScenario: boolean,
): EvalDatasetRow[] {
  if (emptyScenario) return [];
  const scope = tenantRecordScope(resolved.tenantId);
  const rawRequests = listRecords(scope, "requests");
  const authorized = rawRequests.filter((record) => {
    const workspaceId = typeof record.workspaceId === "string" ? record.workspaceId : "";
    if (resolved.canViewAllTenant) return true;
    const ownerId = typeof record.ownerId === "string" ? record.ownerId : "";
    if (resolved.mode === "personal") {
      if (ownerId !== access.account.id) return false;
      return !workspaceId || resolved.allowedWorkspaceIds.has(workspaceId);
    }
    return Boolean(workspaceId && resolved.allowedWorkspaceIds.has(workspaceId));
  });

  const enriched = withConnectRequestCalls(scope, authorized);
  const workspaceLabels = new Map(resolved.allowedWorkspaces.map(({ id, label }) => [id, label]));
  const traces = new Map(listRecords(scope, "traces").map((item) => [item.id, item]));

  return enriched.map((entry): EvalDatasetRow => {
    const rec = entry as MockRecord & {
      title: string;
      startedAt: number;
      traceId?: string;
      calls: {
        kind: "model" | "mcp";
        target: string;
        requestedModel?: string;
        service?: string;
        status: string;
        httpStatus?: number;
        durationMs?: number;
        ttftMs?: number;
        tokens?: number;
        costUsd?: number;
        errorCode?: string;
        errorMessage?: string;
      }[];
    };
    const modelCall = rec.calls.find((call) => call.kind === "model") ?? rec.calls[0];
    const trace = rec.traceId ? traces.get(rec.traceId) as { data?: { spans?: { kind?: string; usage?: { inputTokens?: number; outputTokens?: number; costUsd?: number } }[] } } | undefined : undefined;
    const chatSpan = trace?.data?.spans?.find((span) => span.kind === "chat");
    const status = typeof rec.status === "number" ? rec.status : modelCall?.httpStatus ?? 200;
    const requestedModel = typeof rec.requestedModel === "string" ? rec.requestedModel : modelCall?.requestedModel;
    const model = typeof rec.model === "string" ? rec.model : modelCall?.target ?? "未知模型";
    const degraded = status < 400 && Boolean((requestedModel && requestedModel !== model) || modelCall?.status === "degraded");
    const statusCategory: EvalDatasetRow["statusCategory"] = status >= 400 ? "failed" : degraded ? "degraded" : "success";
    const inputTokens = typeof chatSpan?.usage?.inputTokens === "number" ? chatSpan.usage.inputTokens : 0;
    const outputTokens = typeof chatSpan?.usage?.outputTokens === "number" ? chatSpan.usage.outputTokens : 0;
    const totalTokens = inputTokens + outputTokens || (modelCall?.tokens ?? 0);
    const costUsd = typeof chatSpan?.usage?.costUsd === "number"
      ? chatSpan.usage.costUsd
      : typeof modelCall?.costUsd === "number"
        ? modelCall.costUsd
        : status < 400 && totalTokens > 0
          ? round((totalTokens / 1000) * 0.006, 4)
          : 0;
    const workspaceId = typeof rec.workspaceId === "string" && rec.workspaceId ? rec.workspaceId : "tenant-direct";
    const workspaceLabel = workspaceId === "tenant-direct"
      ? "租户直调"
      : workspaceLabels.get(workspaceId) ?? (typeof rec.billingAttribution === "string" ? rec.billingAttribution : workspaceId);
    const sourceRaw = rec.source;
    const source: EvalDatasetRow["source"] = sourceRaw === "works" || sourceRaw === "external-agent" ? sourceRaw : "connect";
    const durationMs = typeof rec.durationMs === "number" ? rec.durationMs : modelCall?.durationMs ?? 0;
    const ttftMs = status < 400 ? (typeof rec.ttftMs === "number" ? rec.ttftMs : modelCall?.ttftMs) : undefined;
    const startedAt = rec.startedAt || (typeof rec.timestamp === "string" ? Date.parse(rec.timestamp) || 0 : 0);

    return {
      id: rec.id,
      timestamp: typeof rec.timestamp === "string" ? rec.timestamp : new Date(startedAt || Date.now()).toISOString(),
      startedAt,
      workspaceId,
      workspaceLabel,
      source,
      agentName: typeof rec.agentName === "string" && rec.agentName ? rec.agentName : source === "connect" ? "直连 API" : "默认智能体",
      provider: typeof rec.provider === "string" && rec.provider ? rec.provider : modelCall?.service || "Gateway",
      model,
      requestedModel,
      degraded,
      status,
      statusCategory,
      errorCode: status >= 400 ? (modelCall?.errorCode ?? (typeof rec.errorCode === "string" ? rec.errorCode : `HTTP_${status}`)) : undefined,
      errorMessage: status >= 400 ? (modelCall?.errorMessage ?? (typeof rec.errorMessage === "string" ? rec.errorMessage : undefined)) : undefined,
      durationMs,
      ttftMs,
      inputTokens,
      outputTokens,
      totalTokens,
      costUsd: round(costUsd, 4),
      ownerId: typeof rec.ownerId === "string" ? rec.ownerId : undefined,
      traceId: rec.traceId,
      path: typeof rec.path === "string" ? rec.path : "/v1/responses",
      method: typeof rec.method === "string" ? rec.method : "POST",
      title: rec.title || model,
    };
  }).sort((a, b) => b.startedAt - a.startedAt);
}

function applyRowFilters(rows: readonly EvalDatasetRow[], params: EvalReportQueryParams): EvalDatasetRow[] {
  const latestTimestamp = rows.reduce((max, row) => Math.max(max, row.startedAt), 0);
  const windowMs = params.timeRange === "1h" ? 3_600_000
    : params.timeRange === "24h" ? 86_400_000
    : params.timeRange === "7d" ? 7 * 86_400_000
    : null;
  const term = params.search.trim().toLowerCase();

  return rows.filter((row) => {
    if (windowMs !== null && latestTimestamp > 0 && row.startedAt < latestTimestamp - windowMs) return false;
    if (params.workspaceId !== "all" && row.workspaceId !== params.workspaceId) return false;
    if (params.model !== "all" && row.model !== params.model) return false;
    if (params.provider !== "all" && row.provider !== params.provider) return false;
    if (params.status !== "all" && row.statusCategory !== params.status) return false;
    if (params.source !== "all" && row.source !== params.source) return false;
    if (term) {
      const haystack = `${row.id} ${row.model} ${row.provider} ${row.workspaceLabel} ${row.agentName} ${row.path} ${row.status} ${row.errorCode ?? ""} ${row.title}`.toLowerCase();
      if (!haystack.includes(term)) return false;
    }
    return true;
  });
}

export function aggregateRows(rows: readonly EvalDatasetRow[]): EvalReportDatasetMap {
  const totalRequests = rows.length;
  const errorRows = rows.filter((row) => row.statusCategory === "failed");
  const degradedRows = rows.filter((row) => row.statusCategory === "degraded");
  const successCount = totalRequests - errorRows.length;
  const durations = rows.map((row) => row.durationMs);
  const ttfts = rows.map((row) => row.ttftMs).filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  const totalInputTokens = rows.reduce((sum, row) => sum + row.inputTokens, 0);
  const totalOutputTokens = rows.reduce((sum, row) => sum + row.outputTokens, 0);
  const totalTokens = rows.reduce((sum, row) => sum + row.totalTokens, 0);
  const totalCostUsd = round(rows.reduce((sum, row) => sum + row.costUsd, 0), 4);

  const overview: EvalReportDatasetSummary = {
    totalRequests,
    successCount,
    errorCount: errorRows.length,
    degradedCount: degradedRows.length,
    successRate: totalRequests ? round(successCount / totalRequests, 4) : 0,
    errorRate: totalRequests ? round(errorRows.length / totalRequests, 4) : 0,
    degradedRate: totalRequests ? round(degradedRows.length / totalRequests, 4) : 0,
    avgDurationMs: totalRequests ? Math.round(durations.reduce((a, b) => a + b, 0) / totalRequests) : 0,
    p95DurationMs: Math.round(percentile(durations, 0.95)),
    avgTtftMs: ttfts.length ? Math.round(ttfts.reduce((a, b) => a + b, 0) / ttfts.length) : 0,
    totalInputTokens,
    totalOutputTokens,
    totalTokens,
    totalCostUsd,
  };

  // Bucket by day (or hour if span <= 24h)
  const spanMs = rows.length >= 2 ? rows[0].startedAt - rows[rows.length - 1].startedAt : 0;
  const hourly = spanMs > 0 && spanMs <= 36 * 3_600_000;
  const bucketMap = new Map<string, { label: string; timestamp: number; rows: EvalDatasetRow[] }>();
  for (const row of rows) {
    const date = new Date(row.startedAt);
    const key = hourly
      ? `${date.toISOString().slice(0, 13)}:00`
      : date.toISOString().slice(0, 10);
    const label = hourly
      ? `${String(date.getMonth() + 1).padStart(2, "0")}/${String(date.getDate()).padStart(2, "0")} ${String(date.getHours()).padStart(2, "0")}:00`
      : `${String(date.getMonth() + 1).padStart(2, "0")}/${String(date.getDate()).padStart(2, "0")}`;
    const bucketTs = hourly
      ? Date.parse(`${key}:00.000Z`)
      : Date.parse(`${key}T00:00:00.000Z`);
    const entry = bucketMap.get(key) ?? { label, timestamp: bucketTs, rows: [] };
    entry.rows.push(row);
    bucketMap.set(key, entry);
  }
  const trend_by_day: EvalTrendPoint[] = [...bucketMap.entries()]
    .sort((a, b) => a[1].timestamp - b[1].timestamp)
    .map(([bucket, item]) => {
      const durs = item.rows.map((r) => r.durationMs);
      return {
        bucket,
        label: item.label,
        timestamp: item.timestamp,
        requests: item.rows.length,
        errors: item.rows.filter((r) => r.statusCategory === "failed").length,
        degraded: item.rows.filter((r) => r.statusCategory === "degraded").length,
        avgDurationMs: Math.round(durs.reduce((a, b) => a + b, 0) / item.rows.length),
        p95DurationMs: Math.round(percentile(durs, 0.95)),
        totalTokens: item.rows.reduce((sum, r) => sum + r.totalTokens, 0),
        costUsd: round(item.rows.reduce((sum, r) => sum + r.costUsd, 0), 4),
      };
    });

  const modelGroups = new Map<string, EvalDatasetRow[]>();
  for (const row of rows) {
    const list = modelGroups.get(row.model) ?? [];
    list.push(row);
    modelGroups.set(row.model, list);
  }
  const by_model: EvalModelAggregate[] = [...modelGroups.entries()]
    .map(([model, group]) => {
      const errors = group.filter((r) => r.statusCategory === "failed").length;
      const degraded = group.filter((r) => r.statusCategory === "degraded").length;
      const durs = group.map((r) => r.durationMs);
      return {
        model,
        provider: group[0]?.provider ?? "Gateway",
        requests: group.length,
        errors,
        degraded,
        successRate: round((group.length - errors) / group.length, 4),
        avgDurationMs: Math.round(durs.reduce((a, b) => a + b, 0) / group.length),
        p95DurationMs: Math.round(percentile(durs, 0.95)),
        totalTokens: group.reduce((sum, r) => sum + r.totalTokens, 0),
        costUsd: round(group.reduce((sum, r) => sum + r.costUsd, 0), 4),
      };
    })
    .sort((a, b) => b.costUsd - a.costUsd || b.requests - a.requests);

  const wsGroups = new Map<string, { label: string; rows: EvalDatasetRow[] }>();
  for (const row of rows) {
    const entry = wsGroups.get(row.workspaceId) ?? { label: row.workspaceLabel, rows: [] };
    entry.rows.push(row);
    wsGroups.set(row.workspaceId, entry);
  }
  const by_workspace: EvalWorkspaceAggregate[] = [...wsGroups.entries()]
    .map(([workspaceId, { label, rows: group }]) => {
      const errors = group.filter((r) => r.statusCategory === "failed").length;
      return {
        workspaceId,
        label,
        requests: group.length,
        errors,
        successRate: round((group.length - errors) / group.length, 4),
        totalTokens: group.reduce((sum, r) => sum + r.totalTokens, 0),
        costUsd: round(group.reduce((sum, r) => sum + r.costUsd, 0), 4),
      };
    })
    .sort((a, b) => b.requests - a.requests);

  const agentGroups = new Map<string, { source: string; rows: EvalDatasetRow[] }>();
  for (const row of rows) {
    const entry = agentGroups.get(row.agentName) ?? { source: row.source, rows: [] };
    entry.rows.push(row);
    agentGroups.set(row.agentName, entry);
  }
  const by_agent: EvalAgentAggregate[] = [...agentGroups.entries()]
    .map(([agentName, { source, rows: group }]) => ({
      agentName,
      source,
      requests: group.length,
      errors: group.filter((r) => r.statusCategory === "failed").length,
      totalTokens: group.reduce((sum, r) => sum + r.totalTokens, 0),
      costUsd: round(group.reduce((sum, r) => sum + r.costUsd, 0), 4),
    }))
    .sort((a, b) => b.requests - a.requests)
    .slice(0, 8);

  const errorGroups = new Map<string, number>();
  for (const row of errorRows) {
    const key = `${row.status} ${row.errorCode ?? "ERROR"}`;
    errorGroups.set(key, (errorGroups.get(key) ?? 0) + 1);
  }
  const errors_by_code: EvalErrorAggregate[] = [...errorGroups.entries()]
    .map(([code, count]) => ({
      code,
      label: errorLabelForCode(code),
      count,
      share: errorRows.length ? round(count / errorRows.length, 4) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  return { overview, trend_by_day, by_model, by_workspace, by_agent, errors_by_code };
}

export function queryEvalReportDataset(
  access: WorkspaceAccess,
  tenantId: string,
  paramsInput: Partial<EvalReportQueryParams>,
  emptyScenario = false,
): EvalReportDatasetResponse {
  const resolved = resolveEvalScope(access, tenantId);
  const params = evalReportQueryParamsSchema.parse({ ...defaultEvalReportQueryParams, ...paramsInput });
  const allRows = normalizeRows(access, resolved, emptyScenario);
  const filteredRows = applyRowFilters(allRows, params);
  const selectedSet = new Set(params.selectedIds);
  const activeRows = selectedSet.size > 0 || params.selectionOnly
    ? filteredRows.filter((row) => selectedSet.has(row.id))
    : filteredRows;
  const datasets = aggregateRows(activeRows);

  const availableModels = [...new Set(allRows.map((row) => row.model))].sort();
  const availableProviders = [...new Set(allRows.map((row) => row.provider))].sort();

  const scopeSummary: EvalReportScopeSummary = {
    tenantId: resolved.tenantId,
    tenantLabel: resolved.tenantLabel,
    mode: resolved.mode,
    scopeLabel: resolved.scopeLabel,
    allowedWorkspaces: resolved.allowedWorkspaces,
    availableModels,
    availableProviders,
    totalBeforeFilter: allRows.length,
    filteredCount: filteredRows.length,
    selectedCount: selectedSet.size > 0 ? activeRows.length : 0,
    canViewTraces: resolved.canViewTraces,
    canWrite: resolved.canWrite,
    canShareTenant: resolved.canShareTenant,
    note: resolved.mode === "personal"
      ? "当前为普通成员视角，已自动收敛为您本人发起且归属授权工作空间的调用数据。"
      : undefined,
  };

  return { rows: filteredRows, datasets, scopeSummary };
}

function parseQueryParamsFromUrl(url: URL): EvalReportQueryParams {
  const selectedRaw = url.searchParams.get("selectedIds") ?? "";
  return evalReportQueryParamsSchema.parse({
    timeRange: url.searchParams.get("timeRange") ?? "7d",
    workspaceId: url.searchParams.get("filterWorkspaceId") ?? "all",
    model: url.searchParams.get("model") ?? "all",
    provider: url.searchParams.get("provider") ?? "all",
    status: url.searchParams.get("status") ?? "all",
    source: url.searchParams.get("source") ?? "all",
    search: url.searchParams.get("q") ?? "",
    selectedIds: selectedRaw ? selectedRaw.split(",").map((item) => item.trim()).filter(Boolean) : [],
    selectionOnly: url.searchParams.get("selectionOnly") === "true",
  });
}

function canViewReport(access: WorkspaceAccess, resolved: ResolvedEvalReportScope, report: StoredEvalReport): {
  visible: boolean;
  isOwner: boolean;
  viewerMode: "owner" | "snapshot" | "live";
  canEdit: boolean;
  canShare: boolean;
} {
  const isOwner = report.ownerId === access.account.id;
  if (isOwner) {
    return {
      visible: true,
      isOwner: true,
      viewerMode: "owner",
      canEdit: resolved.canWrite,
      canShare: resolved.canWrite,
    };
  }
  if (resolved.canViewAllTenant && (report.share.enabled || access.account.role === "super_admin")) {
    return {
      visible: true,
      isOwner: false,
      viewerMode: report.share.enabled ? report.share.mode : "live",
      canEdit: access.account.role === "super_admin",
      canShare: access.account.role === "super_admin",
    };
  }
  if (!report.share.enabled || report.share.audience === "private") {
    return { visible: false, isOwner: false, viewerMode: "snapshot", canEdit: false, canShare: false };
  }
  if (report.share.audience === "tenant") {
    return { visible: true, isOwner: false, viewerMode: report.share.mode, canEdit: false, canShare: false };
  }
  if (report.share.audience === "workspaces") {
    const overlap = report.share.workspaceIds.some((id) => resolved.allowedWorkspaceIds.has(id));
    return { visible: overlap, isOwner: false, viewerMode: report.share.mode, canEdit: false, canShare: false };
  }
  return { visible: false, isOwner: false, viewerMode: "snapshot", canEdit: false, canShare: false };
}

function reportViewRevision(report: StoredEvalReport, snapshot: boolean) {
  if (snapshot) return report.revisions.find(({ id }) => id === report.share.snapshotRevisionId);
  return report.revisions.find(({ id }) => id === report.activeRevisionId) ?? report.revisions.at(-1);
}

function recipientShare(report: StoredEvalReport, resolved: ResolvedEvalReportScope) {
  return {
    ...report.share,
    workspaceIds: report.share.workspaceIds.filter((id) => resolved.allowedWorkspaceIds.has(id)),
    snapshotRevisionId: report.share.mode === "snapshot" ? report.share.snapshotRevisionId : undefined,
  };
}

function revisionMetadata({ id, version, source, createdAt, createdBy }: EvalReportRevision) {
  return { id, version, source, createdAt, createdBy };
}

function seedPreviewDatasets(access: WorkspaceAccess, report: StoredEvalReport, emptyScenario: boolean) {
  const latest = report.revisions.at(-1);
  if (!latest || !/^rev-(stellar|polaris)-/.test(latest.id)) return undefined;
  if (report.share.enabled && report.share.mode === "snapshot" && report.share.snapshotRevisionId === latest.id) return undefined;
  return queryEvalReportDataset(access, report.tenantId, latest.queryParams, emptyScenario).datasets;
}

function presentReport(
  access: WorkspaceAccess,
  resolved: ResolvedEvalReportScope,
  report: StoredEvalReport,
  emptyScenario = false,
): EvalReport {
  const perm = canViewReport(access, resolved, report);
  if (!perm.visible) throw new ApiError(403, "REPORT_FORBIDDEN", "当前账号无权查看该报表。");

  const permissions = {
    isOwner: perm.isOwner, canEdit: perm.canEdit, canShare: perm.canShare, viewerMode: perm.viewerMode,
    canShareTenant: resolved.canShareTenant, allowedWorkspaces: resolved.allowedWorkspaces,
  };
  if (!perm.isOwner && report.share.enabled) {
    const snapshot = report.share.mode === "snapshot";
    const source = reportViewRevision(report, snapshot);
    const shared = {
      ...permissions, id: report.id, tenantId: report.tenantId, ownerId: report.ownerId,
      ownerName: report.ownerName, createdAt: report.createdAt, share: recipientShare(report, resolved), messages: [],
    };
    if (snapshot) {
      if (!source) throw new ApiError(404, "REVISION_NOT_FOUND", "分享的快照版本不存在。");
      const { title, markdown, summary, datasets, scopeLabel, queryParams: params } = source;
      const queryParams = {
        ...params, search: "", selectedIds: [],
        selectionOnly: Boolean(params.selectionOnly || params.selectedIds.length || params.search),
      };
      const revision = { ...revisionMetadata(source), title, markdown, summary, datasets, scopeLabel, queryParams };
      return {
        ...shared, title, updatedAt: report.share.updatedAt ?? source.createdAt, queryParams,
        activeRevisionId: source.id, revisions: [revision], effectiveDatasets: datasets,
        viewerNotice: `静态快照 · v${source.version} · ${scopeLabel} · 由 ${report.ownerName} 分享`,
      };
    }

    const data = queryEvalReportDataset(access, resolved.tenantId, report.queryParams, emptyScenario);
    const queryParams = viewerQueryParams(report.queryParams, data);
    const scopeLabel = describeContext(data.scopeSummary, queryParams);
    const revision = source && {
      ...revisionMetadata(source), title: report.title, datasets: data.datasets, scopeLabel, queryParams,
      ...liveReportContent(report.title, source.markdown, data, scopeLabel),
    };
    return {
      ...shared, title: report.title, updatedAt: report.updatedAt, queryParams,
      activeRevisionId: revision?.id, revisions: revision ? [revision] : [], effectiveDatasets: data.datasets,
      viewerNotice: `动态权限视图 · ${resolved.scopeLabel} · 命中 ${data.datasets.overview.totalRequests} 条调用`,
    };
  }

  return { ...report, ...permissions, effectiveDatasets: seedPreviewDatasets(access, report, emptyScenario) };
}

function summarizeReport(
  access: WorkspaceAccess,
  resolved: ResolvedEvalReportScope,
  report: StoredEvalReport,
): EvalReportSummary | null {
  const perm = canViewReport(access, resolved, report);
  if (!perm.visible) return null;
  const shared = !perm.isOwner && report.share.enabled;
  const snapshot = shared && report.share.mode === "snapshot";
  const latest = reportViewRevision(report, snapshot);
  if (snapshot && !latest) return null;
  const live = shared && !snapshot;
  return {
    id: report.id,
    tenantId: report.tenantId,
    title: snapshot && latest ? latest.title : report.title,
    ownerId: report.ownerId,
    ownerName: report.ownerName,
    activeRevisionId: latest?.id,
    revisionCount: shared ? Number(Boolean(latest)) : report.revisions.length,
    latestVersion: latest?.version ?? 0,
    latestSummary: live && latest ? "按当前账号权限实时计算" : latest?.summary ?? "尚未生成报表内容",
    scopeLabel: live ? resolved.scopeLabel : latest?.scopeLabel ?? resolved.scopeLabel,
    share: shared ? recipientShare(report, resolved) : report.share,
    createdAt: report.createdAt,
    updatedAt: snapshot && latest ? report.share.updatedAt ?? latest.createdAt : report.updatedAt,
    isOwner: perm.isOwner,
    canEdit: perm.canEdit,
    canShare: perm.canShare,
    viewerMode: perm.viewerMode,
  };
}

function timeRangeLabel(range: EvalReportQueryParams["timeRange"]): string {
  return range === "1h" ? "近 1 小时" : range === "24h" ? "近 24 小时" : range === "7d" ? "近 7 天" : "全部时间";
}

function describeContext(scopeSummary: EvalReportScopeSummary, params: EvalReportQueryParams): string {
  const parts = [timeRangeLabel(params.timeRange)];
  if (params.workspaceId !== "all") {
    const label = scopeSummary.allowedWorkspaces.find(({ id }) => id === params.workspaceId)?.label ?? params.workspaceId;
    parts.push(`空间：${label}`);
  } else {
    parts.push(scopeSummary.scopeLabel);
  }
  if (params.status !== "all") {
    parts.push(params.status === "failed" ? "仅失败" : params.status === "degraded" ? "仅降级" : "仅成功");
  }
  if (params.model !== "all") parts.push(`模型：${params.model}`);
  if (params.selectionOnly || params.selectedIds.length) parts.push(`已勾选 ${scopeSummary.selectedCount} 条`);
  else parts.push(`${scopeSummary.filteredCount} 条调用`);
  return parts.join(" · ");
}

function formatChartBlock(spec: EvalChartBlockSpec): string {
  return `\`\`\`chart\n${JSON.stringify(spec, null, 2)}\n\`\`\``;
}

function buildInitialReportMarkdown(
  prompt: string,
  datasets: EvalReportDatasetMap,
  contextLabel: string,
): { title: string; summary: string; markdown: string; assistantReply: string } {
  const { overview, by_model, by_workspace, by_agent, errors_by_code } = datasets;
  const lower = prompt.toLowerCase();
  const focusErrors = /错|失败|超时|5xx|504|429|限流|异常|降级|根因|error|timeout|fail/i.test(lower);
  const focusWorkspace = /空间|workspace|agent|智能体|部门|消耗|归因|token/i.test(lower);

  const topModel = by_model[0];
  const topWorkspace = by_workspace[0];
  const topError = errors_by_code[0];
  const topAgent = by_agent[0];

  if (focusErrors) {
    const title = "AI 网关异常、超时与降级根因分析";
    const summary = `定位 ${overview.errorCount} 次失败与 ${overview.degradedCount} 次降级，输出错误码分布与修复建议`;
    const errorBullets = errors_by_code.length > 0
      ? errors_by_code.map((item) => `- **${item.label}**（\`${item.code}\`）：共 **${item.count} 次**，占失败总量 **${formatEvalMetric(item.share, "percent")}**。`).join("\n")
      : "- 当前筛选范围内未出现 4xx/5xx 失败记录，整体可用性表现稳定。";

    const chart1: EvalChartBlockSpec = errors_by_code.length > 0
      ? {
          id: "chart-errors-share",
          type: "pie",
          title: "失败错误码占比分布",
          subtitle: `累计 ${overview.errorCount} 次失败请求`,
          datasetRef: "errors_by_code",
          xKey: "label",
          series: [{ key: "count", label: "失败次数", format: "integer" }],
          height: 230,
        }
      : {
          id: "chart-model-success",
          type: "bar",
          title: "各模型成功率与调用对比",
          subtitle: "无失败样本，展示各模型请求分布",
          datasetRef: "by_model",
          xKey: "model",
          series: [{ key: "requests", label: "调用量", format: "integer" }],
          height: 230,
        };

    const chart2: EvalChartBlockSpec = {
      id: "chart-latency-trend",
      type: "line",
      title: "P95 延迟与平均耗时趋势",
      subtitle: "按时间分桶观测尾部延迟毛刺",
      datasetRef: "trend_by_day",
      xKey: "label",
      series: [
        { key: "p95DurationMs", label: "P95 延迟", format: "ms" },
        { key: "avgDurationMs", label: "平均耗时", format: "ms" },
      ],
      height: 230,
    };

    const markdown = `# ${title}

> 数据口径：${contextLabel}

\`\`\`kpi
{
  "id": "kpi-error-overview",
  "datasetRef": "overview",
  "items": [
    { "key": "totalRequests", "label": "统计调用量", "format": "integer" },
    { "key": "errorCount", "label": "失败次数", "format": "integer", "tone": "${overview.errorCount > 0 ? "critical" : "positive"}" },
    { "key": "degradedCount", "label": "自动降级次数", "format": "integer", "tone": "${overview.degradedCount > 0 ? "warning" : "default"}" },
    { "key": "p95DurationMs", "label": "P95 耗时", "format": "ms", "tone": "warning" }
  ]
}
\`\`\`

## 1. 异常类型分布

${errorBullets}

${formatChartBlock(chart1)}

## 2. 延迟趋势与模型稳定性

当前平均耗时 **${formatEvalMetric(overview.avgDurationMs, "ms")}**，P95 耗时 **${formatEvalMetric(overview.p95DurationMs, "ms")}**${topModel ? `；调用量最高的模型为 \`${topModel.model}\`（成功率 ${formatEvalMetric(topModel.successRate, "percent")}）` : ""}。

${formatChartBlock(chart2)}

## 3. 根因研判与整改建议

1. **优先治理高频失败通道**${topError ? `：\`${topError.label}\` 占比最高（${formatEvalMetric(topError.share, "percent")}），建议为高超时上游配置备用路由与断路器。` : "：保持当前超时与重试策略，并设置 P95 告警基线。"}
2. **控制自动降级影响面**：当前共发生 **${overview.degradedCount} 次**自动降级，建议在复杂推理型智能体中显式锁定兜底模型等级。
3. **追踪单条异常链路**：可切回上方数据源筛选「仅失败」，点击「查看 Trace」定位具体上游 Span。`;

    return {
      title,
      summary,
      markdown,
      assistantReply: `已完成异常与延迟分析并生成 **v1 报表**（统计 **${overview.totalRequests}** 条调用，识别 **${overview.errorCount}** 条失败与 **${overview.degradedCount}** 条降级）。你可以点击图表右上角「引用修改」调整图表类型，或继续追问补充排查维度。`,
    };
  }

  if (focusWorkspace) {
    const title = "工作空间与智能体 Token 消耗归因报表";
    const summary = `按工作空间与智能体拆解 ${formatEvalMetric(overview.totalTokens, "tokens")} Tokens 与 ${formatEvalMetric(overview.totalCostUsd, "usd")} 费用`;

    const chart1: EvalChartBlockSpec = {
      id: "chart-workspace-tokens",
      type: "bar",
      title: "各工作空间 Token 消耗与调用量",
      subtitle: "按当前有权访问的工作空间汇总",
      datasetRef: "by_workspace",
      xKey: "label",
      series: [{ key: "totalTokens", label: "总 Tokens", format: "tokens" }],
      height: 230,
    };

    const chart2: EvalChartBlockSpec = {
      id: "chart-agent-cost",
      type: "bar",
      title: "热门智能体预估费用对比",
      subtitle: "按费用与调用频次识别核心消费主体",
      datasetRef: "by_agent",
      xKey: "agentName",
      series: [{ key: "costUsd", label: "预估费用", format: "usd" }],
      height: 230,
    };

    const workspaceRows = by_workspace.map((item) =>
      `| ${item.label} | ${item.requests} | ${formatEvalMetric(item.successRate, "percent")} | ${formatEvalMetric(item.totalTokens, "tokens")} | ${formatEvalMetric(item.costUsd, "usd")} |`,
    ).join("\n");

    const markdown = `# ${title}

> 数据口径：${contextLabel}

\`\`\`kpi
{
  "id": "kpi-workspace-overview",
  "datasetRef": "overview",
  "items": [
    { "key": "totalRequests", "label": "总调用量", "format": "integer" },
    { "key": "totalTokens", "label": "总 Tokens", "format": "tokens" },
    { "key": "totalCostUsd", "label": "预估总费用", "format": "usd" },
    { "key": "avgTtftMs", "label": "平均 TTFT", "format": "ms" }
  ]
}
\`\`\`

## 1. 工作空间消耗归因

${topWorkspace ? `**${topWorkspace.label}** 为当前消耗最高的工作空间，共发起 **${topWorkspace.requests} 次**调用，消耗 **${formatEvalMetric(topWorkspace.totalTokens, "tokens")} Tokens**（约 **${formatEvalMetric(topWorkspace.costUsd, "usd")}**）。` : "当前范围内暂无工作空间分布数据。"}

${formatChartBlock(chart1)}

| 工作空间 | 调用量 | 成功率 | 总 Tokens | 预估费用 |
| --- | ---: | ---: | ---: | ---: |
${workspaceRows || `| ${EMPTY_VALUE} | 0 | 0% | 0 | $0.000 |`}

## 2. 智能体消费 Top 分布

${topAgent ? `最高频智能体为 **${topAgent.agentName}**（${topAgent.requests} 次调用，约 ${formatEvalMetric(topAgent.costUsd, "usd")}）。` : ""}

${formatChartBlock(chart2)}

## 3. 成本治理建议

1. **分级路由高频低复杂任务**：对常规摘要与周报整理类智能体优先路由至轻量模型，降低单次 Token 成本。
2. **建立空间配额监控**：结合工作空间费用占比设置月度配额提醒，避免外部 Agent 循环调用引发异常账单。`;

    return {
      title,
      summary,
      markdown,
      assistantReply: `已生成工作空间与智能体归因报表 **v1**，涵盖 **${by_workspace.length}** 个工作空间与 **${by_agent.length}** 个活跃智能体的确定性统计。如需切换为饼图占比或增加模型对比章节，直接告诉我即可。`,
    };
  }

  // Default: Executive Cost + Latency Weekly Overview
  const title = "AI 网关成本、效能与稳定性分析报表";
  const summary = `汇总 ${overview.totalRequests} 次调用、${formatEvalMetric(overview.totalCostUsd, "usd")} 费用及模型对比分析`;
  const chart1: EvalChartBlockSpec = {
    id: "chart-cost-by-model",
    type: "bar",
    title: "各模型预估费用对比",
    subtitle: "展示当前范围内不同模型的调用成本分布",
    datasetRef: "by_model",
    xKey: "model",
    series: [{ key: "costUsd", label: "预估费用", format: "usd" }],
    height: 240,
  };
  const chart2: EvalChartBlockSpec = {
    id: "chart-daily-trend",
    type: "area",
    title: "调用量与失败趋势",
    subtitle: "按时间分桶追踪流量峰值与错误波动",
    datasetRef: "trend_by_day",
    xKey: "label",
    series: [
      { key: "requests", label: "请求数", format: "integer" },
      { key: "errors", label: "失败数", format: "integer" },
    ],
    height: 230,
  };

  const modelTable = by_model.map((item) =>
    `| ${item.model} | ${item.provider} | ${item.requests} | ${formatEvalMetric(item.successRate, "percent")} | ${formatEvalMetric(item.p95DurationMs, "ms")} | ${formatEvalMetric(item.costUsd, "usd")} |`,
  ).join("\n");

  const markdown = `# ${title}

> 数据口径：${contextLabel}

\`\`\`kpi
{
  "id": "kpi-exec-overview",
  "datasetRef": "overview",
  "items": [
    { "key": "totalRequests", "label": "总调用量", "format": "integer" },
    { "key": "successRate", "label": "整体成功率", "format": "percent", "tone": "positive" },
    { "key": "p95DurationMs", "label": "P95 延迟", "format": "ms", "tone": "warning" },
    { "key": "totalCostUsd", "label": "预估总费用", "format": "usd" }
  ]
}
\`\`\`

## 1. 核心摘要

在当前筛选范围内，AI 网关共处理 **${overview.totalRequests} 次**请求，整体成功率 **${formatEvalMetric(overview.successRate, "percent")}**，平均首字延迟（TTFT）**${formatEvalMetric(overview.avgTtftMs, "ms")}**，累计消耗 **${formatEvalMetric(overview.totalTokens, "tokens")} Tokens**，预估费用 **${formatEvalMetric(overview.totalCostUsd, "usd")}**。${topModel ? `费用占比最高的模型为 \`${topModel.model}\`（${formatEvalMetric(topModel.costUsd, "usd")}）。` : ""}

## 2. 模型成本与效能对比

${formatChartBlock(chart1)}

| 模型 | 供应商 | 调用量 | 成功率 | P95 延迟 | 预估费用 |
| --- | --- | ---: | ---: | ---: | ---: |
${modelTable || `| ${EMPTY_VALUE} | ${EMPTY_VALUE} | 0 | 0% | 0 ms | $0.000 |`}

## 3. 流量与异常变化趋势

${formatChartBlock(chart2)}

## 4. 后续优化建议

1. **优化高延迟模型路由**：针对 P95 延迟较高的请求路径开启流式首字优化与超时回退策略。
2. **持续监控失败率**：当前失败 **${overview.errorCount} 次**${topError ? `，以 \`${topError.label}\` 为主` : ""}，建议结合上方数据源筛选失败记录进一步下钻 Trace。
3. **按需分层选型**：高频结构化整理任务可逐步迁移至性价比更高的轻量模型。`;

  return {
    title,
    summary,
    markdown,
    assistantReply: `已基于当前权限范围的 **${overview.totalRequests}** 条网关调用生成 **v1 报表**，包含 4 项核心 KPI、模型成本对比图、调用趋势图与明细表格。你可以直接在右侧上下对照核验数据，或继续对话局部修改图表与文案。`,
  };
}

function modifyReportMarkdown(
  base: EvalReportRevision,
  prompt: string,
  datasets: EvalReportDatasetMap,
  contextLabel: string,
  referencedBlockId?: string,
): { title: string; summary: string; markdown: string; assistantReply: string } {
  const lower = prompt.toLowerCase();
  let markdown = base.markdown;
  const changes: string[] = [];

  // Keep scope quote updated
  markdown = markdown.replace(/^> 数据口径：.*$/m, `> 数据口径：${contextLabel}`);

  const wantsType: EvalChartBlockSpec["type"] | undefined =
    /折线|趋势图|line/i.test(lower) ? "line"
    : /面积|area/i.test(lower) ? "area"
    : /饼图|环形|占比|pie|donut/i.test(lower) ? "pie"
    : /柱状|条形|bar/i.test(lower) ? "bar"
    : undefined;

  const wantsDataset: { ref: EvalChartDatasetRef; xKey: string; label: string } | undefined =
    /工作空间|空间|workspace/i.test(lower) ? { ref: "by_workspace", xKey: "label", label: "按工作空间分组" }
    : /智能体|agent/i.test(lower) ? { ref: "by_agent", xKey: "agentName", label: "按智能体分组" }
    : /错误|失败码|状态码|error/i.test(lower) ? { ref: "errors_by_code", xKey: "label", label: "按错误码分布" }
    : /趋势|按天|每日|时间|daily|trend/i.test(lower) ? { ref: "trend_by_day", xKey: "label", label: "按时间趋势" }
    : /模型|model/i.test(lower) ? { ref: "by_model", xKey: "model", label: "按模型分组" }
    : undefined;

  const wantsMetric: { key: string; label: string; format: "integer" | "percent" | "ms" | "usd" | "tokens" } | undefined =
    /p95|延迟|耗时|latency/i.test(lower) ? { key: "p95DurationMs", label: "P95 延迟", format: "ms" }
    : /token/i.test(lower) ? { key: "totalTokens", label: "总 Tokens", format: "tokens" }
    : /费用|成本|cost|预算/i.test(lower) ? { key: "costUsd", label: "预估费用", format: "usd" }
    : /调用量|请求数|次数|requests/i.test(lower) ? { key: "requests", label: "调用量", format: "integer" }
    : undefined;

  // Replace matching chart fence (either referenced block or first chart block)
  if (wantsType || wantsDataset || wantsMetric || referencedBlockId) {
    let matched = false;
    markdown = markdown.replace(/```chart\n([\s\S]*?)```/g, (full, jsonText: string) => {
      if (matched) return full;
      try {
        const parsed = chartBlockSchema.parse(JSON.parse(jsonText));
        if (referencedBlockId && parsed.id !== referencedBlockId) return full;
        matched = true;
        const nextDatasetRef = wantsDataset?.ref ?? parsed.datasetRef;
        const nextXKey = wantsDataset?.xKey ?? parsed.xKey;
        const nextType = wantsType ?? parsed.type;
        let nextSeries = parsed.series;
        if (nextDatasetRef === "errors_by_code") {
          nextSeries = [{ key: "count", label: "失败次数", format: "integer" }];
        } else if (wantsMetric) {
          // Ensure metric exists on target dataset
          const key = nextDatasetRef === "by_workspace" || nextDatasetRef === "by_agent"
            ? (wantsMetric.key === "p95DurationMs" ? "requests" : wantsMetric.key)
            : wantsMetric.key;
          const label = key === "requests" && wantsMetric.key === "p95DurationMs" ? "调用量" : wantsMetric.label;
          const format = key === "requests" && wantsMetric.key === "p95DurationMs" ? "integer" : wantsMetric.format;
          nextSeries = [{ key, label, format }];
        } else if (wantsDataset && parsed.datasetRef !== nextDatasetRef) {
          nextSeries = [{ key: "costUsd", label: "预估费用", format: "usd" }];
        }

        const nextTitle = wantsDataset
          ? `${wantsDataset.label} · ${nextSeries[0]?.label ?? "指标"}对比`
          : wantsType
            ? `${parsed.title.replace(/（.*?）$/, "")}（${nextType === "line" ? "折线图" : nextType === "area" ? "面积图" : nextType === "pie" ? "占比图" : "柱状图"}）`
            : parsed.title;

        const updated: EvalChartBlockSpec = {
          ...parsed,
          type: nextType,
          datasetRef: nextDatasetRef,
          xKey: nextXKey,
          series: nextSeries,
          title: nextTitle,
        };
        changes.push(`更新图表「${updated.title}」`);
        return formatChartBlock(updated);
      } catch {
        return full;
      }
    });
  }

  // Add workspace table or new section if requested
  if (/补充.*建议|优化建议|行动项|action/i.test(lower) && !markdown.includes("补充行动清单")) {
    markdown += `\n\n## 补充行动清单\n\n| 优先级 | 优化方向 | 预期收益 | 责任范围 |\n| --- | --- | --- | --- |\n| P0 | 为高频超时上游配置自动 Fallback 与超时阈值 | 降低 504 失败率与 P95 尾部延迟 | 网关路由策略 |\n| P1 | 对高频摘要类智能体切换高性价比轻量模型 | 预计节省 20%~35% Token 费用 | 工作空间负责人 |\n| P2 | 开启异常率与日预算阈值告警 | 提前发现外部 Agent 异常突增 | Eval 告警中心 |`;
    changes.push("补充结构化行动清单表格");
  }

  if (/延迟|p95|ttft/i.test(lower) && !markdown.includes("chart-p95-added")) {
    const p95Chart: EvalChartBlockSpec = {
      id: "chart-p95-added",
      type: "line",
      title: "P95 延迟趋势补充视图",
      subtitle: `当前整体 P95 为 ${formatEvalMetric(datasets.overview.p95DurationMs, "ms")}`,
      datasetRef: "trend_by_day",
      xKey: "label",
      series: [
        { key: "p95DurationMs", label: "P95 延迟", format: "ms" },
        { key: "avgDurationMs", label: "平均耗时", format: "ms" },
      ],
      height: 220,
    };
    markdown += `\n\n## 延迟稳定性补充分析\n\n当前统计窗口内平均首字延迟 **${formatEvalMetric(datasets.overview.avgTtftMs, "ms")}**，整体 P95 延迟 **${formatEvalMetric(datasets.overview.p95DurationMs, "ms")}**。\n\n${formatChartBlock(p95Chart)}`;
    changes.push("新增 P95 延迟趋势折线图与文字解读");
  }

  if (/精简|摘要|tl;dr|一页纸/i.test(lower)) {
    const summaryBanner = `> **管理层一页纸摘要**：共处理 **${datasets.overview.totalRequests}** 次调用，成功率 **${formatEvalMetric(datasets.overview.successRate, "percent")}**，P95 延迟 **${formatEvalMetric(datasets.overview.p95DurationMs, "ms")}**，总费用 **${formatEvalMetric(datasets.overview.totalCostUsd, "usd")}**。\n\n`;
    if (!markdown.includes("管理层一页纸摘要")) {
      markdown = markdown.replace(/^(# .+\n\n)/, `$1${summaryBanner}`);
      changes.push("在顶部增加管理层一页纸摘要");
    }
  }

  if (changes.length === 0) {
    const topWorkspace = datasets.by_workspace[0];
    const topModel = datasets.by_model[0];
    markdown += `\n\n## 追问补充解读\n\n针对「${prompt.slice(0, 60)}」补充核验结果：\n- 当前口径共覆盖 **${datasets.overview.totalRequests} 条**网关调用，成功 **${datasets.overview.successCount} 条**、失败 **${datasets.overview.errorCount} 条**。\n${topModel ? `- 费用最高模型为 \`${topModel.model}\`（${formatEvalMetric(topModel.costUsd, "usd")}，${topModel.requests} 次调用）。\n` : ""}${topWorkspace ? `- 主要流量集中在 **${topWorkspace.label}**（${topWorkspace.requests} 次调用）。` : ""}`;
    changes.push("新增针对追问的数据核验章节");
  }

  const summary = changes.join("；");
  return {
    title: base.title,
    summary,
    markdown,
    assistantReply: `已基于 **v${base.version}** 生成新版本（${summary}）。你可以在右侧切至 **变更对比（Diff）** 核对具体改动，或随时回滚到历史版本。`,
  };
}

export async function handleEvalReportDataset(request: Request, access: WorkspaceAccess, tenantId: string) {
  if (request.method !== "GET") throw new ApiError(405, "METHOD_NOT_ALLOWED", "不支持此操作。");
  const url = new URL(request.url);
  const params = parseQueryParamsFromUrl(url);
  const emptyScenario = url.searchParams.get("scenario") === "empty";
  return queryEvalReportDataset(access, tenantId, params, emptyScenario);
}

export async function handleEvalReports(
  request: Request,
  access: WorkspaceAccess,
  tenantId: string,
  segments: string[],
) {
  const method = request.method;
  const url = new URL(request.url);
  const emptyScenario = url.searchParams.get("scenario") === "empty";
  const resolved = resolveEvalScope(access, tenantId);
  const scope = tenantRecordScope(tenantId);
  const [reportId, action] = segments;

  // GET /api/v1/eval/reports
  if (!reportId && method === "GET") {
    if (emptyScenario) return [];
    const records = listRecords(scope, "evalReports") as unknown as StoredEvalReport[];
    return records
      .map((record) => summarizeReport(access, resolved, record))
      .filter((item): item is EvalReportSummary => item !== null)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  // POST /api/v1/eval/reports
  if (!reportId && method === "POST") {
    if (!resolved.canWrite) throw new ApiError(403, "WRITE_FORBIDDEN", "当前账号只有报表只读权限。");
    const input = createReportSchema.parse(await request.json().catch(() => ({})));
    const now = new Date().toISOString();
    const id = `rep-${randomUUID().slice(0, 8)}`;
    const queryParams = evalReportQueryParamsSchema.parse({ ...defaultEvalReportQueryParams, ...input.queryParams });
    const report: StoredEvalReport = {
      id,
      tenantId,
      title: input.title ?? "未命名数据分析报表",
      ownerId: access.account.id,
      ownerName: access.account.displayName,
      queryParams,
      revisions: [],
      messages: [],
      share: {
        enabled: false,
        mode: "snapshot",
        audience: "private",
        workspaceIds: [],
      },
      createdAt: now,
      updatedAt: now,
    };
    saveRecord(scope, "evalReports", report as unknown as MockRecord);
    return presentReport(access, resolved, report, emptyScenario);
  }

  if (!reportId) throw new ApiError(405, "METHOD_NOT_ALLOWED", "不支持此操作。");
  const existing = getRecord(scope, "evalReports", reportId) as unknown as StoredEvalReport | undefined;
  if (!existing) throw new ApiError(404, "REPORT_NOT_FOUND", "报表不存在，可能已被删除。");
  const perm = canViewReport(access, resolved, existing);
  if (!perm.visible) throw new ApiError(403, "REPORT_FORBIDDEN", "当前账号无权访问该报表。");

  // GET /api/v1/eval/reports/:id
  if (!action && method === "GET") {
    return presentReport(access, resolved, existing, emptyScenario);
  }

  // PATCH /api/v1/eval/reports/:id
  if (!action && method === "PATCH") {
    if (!perm.canEdit) throw new ApiError(403, "WRITE_FORBIDDEN", "当前账号无权修改该报表。");
    const input = updateReportSchema.parse(await request.json());
    const updated: StoredEvalReport = {
      ...existing,
      ...(input.title ? { title: input.title } : {}),
      ...(input.queryParams ? { queryParams: input.queryParams } : {}),
      updatedAt: new Date().toISOString(),
    };
    saveRecord(scope, "evalReports", updated as unknown as MockRecord);
    return presentReport(access, resolved, updated, emptyScenario);
  }

  // DELETE /api/v1/eval/reports/:id
  if (!action && method === "DELETE") {
    if (!perm.canEdit) throw new ApiError(403, "WRITE_FORBIDDEN", "当前账号无权删除该报表。");
    removeRecord(scope, "evalReports", reportId);
    return { deleted: reportId };
  }

  // POST /api/v1/eval/reports/:id/duplicate
  if (action === "duplicate" && method === "POST") {
    if (!resolved.canWrite) throw new ApiError(403, "WRITE_FORBIDDEN", "当前账号只有只读权限，无法复制报表。");
    const now = new Date().toISOString();
    const copyId = `rep-${randomUUID().slice(0, 8)}`;
    const view = presentReport(access, resolved, existing, emptyScenario);
    const sourceRev = view.revisions.find((revision) => revision.id === view.activeRevisionId) ?? view.revisions.at(-1);
    const copiedRevisions: EvalReportRevision[] = sourceRev ? [{
      ...sourceRev,
      id: `rev-${randomUUID().slice(0, 8)}`,
      version: 1,
      datasets: view.effectiveDatasets ?? sourceRev.datasets,
      messageId: undefined,
      createdAt: now,
      createdBy: access.account.displayName,
    }] : [];
    const copy: StoredEvalReport = {
      id: copyId,
      tenantId,
      title: `${view.title}（副本）`,
      ownerId: access.account.id,
      ownerName: access.account.displayName,
      queryParams: view.queryParams,
      activeRevisionId: copiedRevisions[0]?.id,
      revisions: copiedRevisions,
      messages: [],
      share: { enabled: false, mode: "snapshot", audience: "private", workspaceIds: [] },
      createdAt: now,
      updatedAt: now,
    };
    saveRecord(scope, "evalReports", copy as unknown as MockRecord);
    return presentReport(access, resolved, copy, emptyScenario);
  }

  // POST /api/v1/eval/reports/:id/generate
  if (action === "generate" && method === "POST") {
    if (!perm.canEdit) throw new ApiError(403, "WRITE_FORBIDDEN", "当前账号无权修改该报表，可先复制为个人副本。");
    const input = generateReportSchema.parse(await request.json());
    const data = queryEvalReportDataset(access, tenantId, input.queryParams, emptyScenario);
    if (data.datasets.overview.totalRequests === 0) {
      throw new ApiError(400, "EMPTY_DATASET", "当前筛选范围暂无网关调用数据，请放宽筛选条件后再生成报表。");
    }

    const now = new Date().toISOString();
    const contextLabel = describeContext(data.scopeSummary, input.queryParams);
    const baseRev = input.baseRevisionId
      ? existing.revisions.find((r) => r.id === input.baseRevisionId)
      : existing.revisions.find((r) => r.id === existing.activeRevisionId) ?? existing.revisions.at(-1);

    const generated = baseRev
      ? modifyReportMarkdown(baseRev, input.prompt, data.datasets, contextLabel, input.referencedBlockId)
      : buildInitialReportMarkdown(input.prompt, data.datasets, contextLabel);

    const nextVersion = (existing.revisions.at(-1)?.version ?? 0) + 1;
    const userMessageId = `msg-u-${randomUUID().slice(0, 8)}`;
    const assistantMessageId = `msg-a-${randomUUID().slice(0, 8)}`;
    const revisionId = `rev-${randomUUID().slice(0, 8)}`;

    const steps: EvalReportThinkingStep[] = [
      { label: "校验权限与数据边界", detail: data.scopeSummary.scopeLabel, status: "done" },
      {
        label: "执行确定性指标聚合",
        detail: `汇总 ${data.datasets.overview.totalRequests} 条调用 · 成功率 ${formatEvalMetric(data.datasets.overview.successRate, "percent")} · 费用 ${formatEvalMetric(data.datasets.overview.totalCostUsd, "usd")}`,
        status: "done",
      },
      {
        label: baseRev ? `生成增量修订 v${nextVersion}` : "编排 Chart + Markdown 报表",
        detail: generated.summary,
        status: "done",
      },
    ];

    const revision: EvalReportRevision = {
      id: revisionId,
      version: nextVersion,
      source: "ai",
      title: existing.title === "未命名数据分析报表" ? generated.title : existing.title,
      summary: generated.summary,
      markdown: generated.markdown,
      datasets: data.datasets,
      queryParams: input.queryParams,
      scopeLabel: contextLabel,
      messageId: assistantMessageId,
      createdAt: now,
      createdBy: access.account.displayName,
    };

    const userMsg: EvalReportMessage = {
      id: userMessageId,
      role: "user",
      text: input.prompt,
      createdAt: now,
      contextLabel,
      referencedBlockId: input.referencedBlockId,
    };

    const assistantMsg: EvalReportMessage = {
      id: assistantMessageId,
      role: "assistant",
      text: generated.assistantReply,
      createdAt: now,
      revisionId,
      revisionVersion: nextVersion,
      revisionTitle: revision.title,
      revisionSummary: generated.summary,
      steps,
    };

    const updated: StoredEvalReport = {
      ...existing,
      title: existing.title === "未命名数据分析报表" ? generated.title : existing.title,
      queryParams: input.queryParams,
      activeRevisionId: revisionId,
      revisions: [...existing.revisions, revision],
      messages: [...existing.messages, userMsg, assistantMsg],
      updatedAt: now,
    };
    saveRecord(scope, "evalReports", updated as unknown as MockRecord);
    return presentReport(access, resolved, updated, emptyScenario);
  }

  // POST /api/v1/eval/reports/:id/revisions (manual edit save)
  if (action === "revisions" && method === "POST") {
    if (!perm.canEdit) throw new ApiError(403, "WRITE_FORBIDDEN", "当前账号无权编辑该报表。");
    const input = manualRevisionSchema.parse(await request.json());
    const now = new Date().toISOString();
    const queryParams = input.queryParams ?? existing.queryParams;
    const data = queryEvalReportDataset(access, tenantId, queryParams, emptyScenario);
    const prev = existing.revisions.at(-1);
    const nextVersion = (prev?.version ?? 0) + 1;
    const revisionId = `rev-${randomUUID().slice(0, 8)}`;
    const revision: EvalReportRevision = {
      id: revisionId,
      version: nextVersion,
      source: "manual",
      title: input.title ?? existing.title,
      summary: input.summary || "手工编辑报表正文与图表配置",
      markdown: input.markdown,
      datasets: data.datasets.overview.totalRequests > 0 ? data.datasets : (prev?.datasets ?? data.datasets),
      queryParams,
      scopeLabel: prev?.scopeLabel ?? describeContext(data.scopeSummary, queryParams),
      createdAt: now,
      createdBy: access.account.displayName,
    };
    const updated: StoredEvalReport = {
      ...existing,
      ...(input.title ? { title: input.title } : {}),
      queryParams,
      activeRevisionId: revisionId,
      revisions: [...existing.revisions, revision],
      updatedAt: now,
    };
    saveRecord(scope, "evalReports", updated as unknown as MockRecord);
    return presentReport(access, resolved, updated, emptyScenario);
  }

  // POST /api/v1/eval/reports/:id/restore
  if (action === "restore" && method === "POST") {
    if (!perm.canEdit) throw new ApiError(403, "WRITE_FORBIDDEN", "当前账号无权恢复历史版本。");
    const { revisionId: targetId } = restoreRevisionSchema.parse(await request.json());
    const target = existing.revisions.find((r) => r.id === targetId);
    if (!target) throw new ApiError(404, "REVISION_NOT_FOUND", "目标历史版本不存在。");
    const now = new Date().toISOString();
    const nextVersion = (existing.revisions.at(-1)?.version ?? 0) + 1;
    const restoredId = `rev-${randomUUID().slice(0, 8)}`;
    const restored: EvalReportRevision = {
      ...target,
      id: restoredId,
      version: nextVersion,
      source: "restore",
      summary: `恢复自 v${target.version}（${target.summary}）`,
      createdAt: now,
      createdBy: access.account.displayName,
    };
    const updated: StoredEvalReport = {
      ...existing,
      activeRevisionId: restoredId,
      revisions: [...existing.revisions, restored],
      updatedAt: now,
    };
    saveRecord(scope, "evalReports", updated as unknown as MockRecord);
    return presentReport(access, resolved, updated, emptyScenario);
  }

  // PATCH /api/v1/eval/reports/:id/share
  if (action === "share" && method === "PATCH") {
    if (!perm.canShare) throw new ApiError(403, "WRITE_FORBIDDEN", "当前账号无权修改该报表的分享设置。");
    const input = shareReportSchema.parse(await request.json());
    if (input.audience === "tenant" && !resolved.canShareTenant) {
      throw new ApiError(403, "SHARE_SCOPE_FORBIDDEN", "普通成员不可分享至全租户，请选择仅自己或本人获授的工作空间。");
    }
    const workspaceIds = (input.workspaceIds ?? []).filter((id) => resolved.allowedWorkspaceIds.has(id));
    if (input.enabled && input.audience === "workspaces" && workspaceIds.length === 0) {
      throw new ApiError(400, "WORKSPACES_REQUIRED", "请至少选择一个您有权限的工作空间。");
    }
    const enabled = input.enabled && input.audience !== "private";
    let snapshotRevisionId: string | undefined;
    let revisions = existing.revisions;
    if (enabled && input.mode === "snapshot") {
      snapshotRevisionId = input.snapshotRevisionId ?? existing.share.snapshotRevisionId ?? existing.activeRevisionId ?? existing.revisions.at(-1)?.id;
      if (!existing.revisions.some(({ id }) => id === snapshotRevisionId)) {
        throw new ApiError(400, "SNAPSHOT_REVISION_REQUIRED", "请选择一个已生成的报表版本再分享快照。");
      }
      if (snapshotRevisionId === revisions.at(-1)?.id) {
        const preview = seedPreviewDatasets(access, existing, emptyScenario);
        if (preview) revisions = revisions.map((rev) => rev.id === snapshotRevisionId ? { ...rev, datasets: preview } : rev);
      }
    }
    const now = new Date().toISOString();
    const updated: StoredEvalReport = {
      ...existing,
      revisions,
      share: {
        enabled,
        mode: input.mode,
        audience: input.enabled ? input.audience : "private",
        workspaceIds: input.audience === "workspaces" ? workspaceIds : [],
        snapshotRevisionId,
        updatedAt: now,
        updatedBy: access.account.displayName,
      },
      updatedAt: now,
    };
    saveRecord(scope, "evalReports", updated as unknown as MockRecord);
    return presentReport(access, resolved, updated, emptyScenario);
  }

  throw new ApiError(405, "METHOD_NOT_ALLOWED", "不支持此操作。");
}
