import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { mockRequest } from "./client";
import { useMockScope } from "./hooks";

export const evalReportsPath = "eval/reports";
export const evalReportDatasetPath = "eval/report-dataset";

export type EvalReportTimeRange = "1h" | "24h" | "7d" | "all";
export type EvalReportStatusFilter = "all" | "success" | "failed" | "degraded";
export type EvalReportSourceFilter = "all" | "works" | "external-agent" | "connect";

export type EvalReportQueryParams = {
  timeRange: EvalReportTimeRange;
  workspaceId: string;
  model: string;
  provider: string;
  status: EvalReportStatusFilter;
  source: EvalReportSourceFilter;
  search: string;
  selectedIds: string[];
  selectionOnly?: boolean;
};

export const defaultEvalReportQueryParams: EvalReportQueryParams = {
  timeRange: "7d",
  workspaceId: "all",
  model: "all",
  provider: "all",
  status: "all",
  source: "all",
  search: "",
  selectedIds: [],
};

export const evalReportQueryParamsSchema = z.object({
  timeRange: z.enum(["1h", "24h", "7d", "all"]).default("7d"),
  workspaceId: z.string().max(120).default("all"),
  model: z.string().max(120).default("all"),
  provider: z.string().max(120).default("all"),
  status: z.enum(["all", "success", "failed", "degraded"]).default("all"),
  source: z.enum(["all", "works", "external-agent", "connect"]).default("all"),
  search: z.string().max(200).default(""),
  selectedIds: z.array(z.string().max(160)).max(200).default([]),
  selectionOnly: z.boolean().optional(),
});

export type EvalDatasetRow = {
  id: string;
  timestamp: string;
  startedAt: number;
  workspaceId: string;
  workspaceLabel: string;
  source: "works" | "external-agent" | "connect";
  agentName: string;
  provider: string;
  model: string;
  requestedModel?: string;
  degraded: boolean;
  status: number;
  statusCategory: "success" | "failed" | "degraded";
  errorCode?: string;
  errorMessage?: string;
  durationMs: number;
  ttftMs?: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  ownerId?: string;
  traceId?: string;
  path: string;
  method: string;
  title: string;
};

export type EvalReportDatasetSummary = {
  totalRequests: number;
  successCount: number;
  errorCount: number;
  degradedCount: number;
  successRate: number;
  errorRate: number;
  degradedRate: number;
  avgDurationMs: number;
  p95DurationMs: number;
  avgTtftMs: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  totalCostUsd: number;
};

export type EvalTrendPoint = {
  bucket: string;
  label: string;
  timestamp: number;
  requests: number;
  errors: number;
  degraded: number;
  avgDurationMs: number;
  p95DurationMs: number;
  totalTokens: number;
  costUsd: number;
};

export type EvalModelAggregate = {
  model: string;
  provider: string;
  requests: number;
  errors: number;
  degraded: number;
  successRate: number;
  avgDurationMs: number;
  p95DurationMs: number;
  totalTokens: number;
  costUsd: number;
};

export type EvalWorkspaceAggregate = {
  workspaceId: string;
  label: string;
  requests: number;
  errors: number;
  successRate: number;
  totalTokens: number;
  costUsd: number;
};

export type EvalAgentAggregate = {
  agentName: string;
  source: string;
  requests: number;
  errors: number;
  totalTokens: number;
  costUsd: number;
};

export type EvalErrorAggregate = {
  code: string;
  label: string;
  count: number;
  share: number;
};

export type EvalReportDatasetMap = {
  overview: EvalReportDatasetSummary;
  trend_by_day: EvalTrendPoint[];
  by_model: EvalModelAggregate[];
  by_workspace: EvalWorkspaceAggregate[];
  by_agent: EvalAgentAggregate[];
  errors_by_code: EvalErrorAggregate[];
};

export type EvalReportScopeSummary = {
  tenantId: string;
  tenantLabel: string;
  mode: "tenant" | "workspace" | "personal";
  scopeLabel: string;
  allowedWorkspaces: { id: string; label: string }[];
  availableModels: string[];
  availableProviders: string[];
  totalBeforeFilter: number;
  filteredCount: number;
  selectedCount: number;
  canViewTraces: boolean;
  canWrite: boolean;
  canShareTenant: boolean;
  note?: string;
};

export type EvalReportDatasetResponse = {
  rows: EvalDatasetRow[];
  datasets: EvalReportDatasetMap;
  scopeSummary: EvalReportScopeSummary;
};

export type EvalReportThinkingStep = {
  label: string;
  detail: string;
  status: "done" | "error";
};

export type EvalReportRevisionSource = "ai" | "manual" | "restore";

export type EvalReportRevision = {
  id: string;
  version: number;
  source: EvalReportRevisionSource;
  title: string;
  summary: string;
  markdown: string;
  datasets: EvalReportDatasetMap;
  queryParams: EvalReportQueryParams;
  scopeLabel: string;
  messageId?: string;
  createdAt: string;
  createdBy: string;
};

export type EvalReportMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  revisionId?: string;
  revisionVersion?: number;
  revisionTitle?: string;
  revisionSummary?: string;
  steps?: EvalReportThinkingStep[];
  contextLabel?: string;
  referencedBlockId?: string;
};

export type EvalReportShareMode = "snapshot" | "live";
export type EvalReportShareAudience = "private" | "workspaces" | "tenant";

export type EvalReportShareConfig = {
  enabled: boolean;
  mode: EvalReportShareMode;
  audience: EvalReportShareAudience;
  workspaceIds: string[];
  snapshotRevisionId?: string;
  updatedAt?: string;
  updatedBy?: string;
};

export type EvalReportSummary = {
  id: string;
  tenantId: string;
  title: string;
  ownerId: string;
  ownerName: string;
  activeRevisionId?: string;
  revisionCount: number;
  latestVersion: number;
  latestSummary: string;
  scopeLabel: string;
  share: EvalReportShareConfig;
  createdAt: string;
  updatedAt: string;
  isOwner: boolean;
  canEdit: boolean;
  canShare: boolean;
  viewerMode: "owner" | "snapshot" | "live";
};

export type EvalReport = {
  id: string;
  tenantId: string;
  title: string;
  ownerId: string;
  ownerName: string;
  queryParams: EvalReportQueryParams;
  activeRevisionId?: string;
  revisions: EvalReportRevision[];
  messages: EvalReportMessage[];
  share: EvalReportShareConfig;
  createdAt: string;
  updatedAt: string;
  isOwner: boolean;
  canEdit: boolean;
  canShare: boolean;
  canShareTenant: boolean;
  allowedWorkspaces: { id: string; label: string }[];
  viewerMode: "owner" | "snapshot" | "live";
  viewerNotice?: string;
  effectiveDatasets?: EvalReportDatasetMap;
};

export const kpiValueFormatSchema = z.enum(["integer", "percent", "ms", "usd", "tokens"]);
export type EvalMetricFormat = z.infer<typeof kpiValueFormatSchema>;

export const kpiBlockSchema = z.object({
  id: z.string().min(1).max(80),
  datasetRef: z.literal("overview").default("overview"),
  items: z.array(z.object({
    key: z.enum([
      "totalRequests",
      "successCount",
      "errorCount",
      "degradedCount",
      "successRate",
      "errorRate",
      "degradedRate",
      "avgDurationMs",
      "p95DurationMs",
      "avgTtftMs",
      "totalInputTokens",
      "totalOutputTokens",
      "totalTokens",
      "totalCostUsd",
    ]),
    label: z.string().min(1).max(60),
    format: kpiValueFormatSchema,
    tone: z.enum(["default", "positive", "warning", "critical"]).optional(),
  })).min(1).max(6),
});

export type EvalKpiBlockSpec = z.infer<typeof kpiBlockSchema>;

export const chartDatasetRefSchema = z.enum(["trend_by_day", "by_model", "by_workspace", "by_agent", "errors_by_code"]);
export type EvalChartDatasetRef = z.infer<typeof chartDatasetRefSchema>;

export const chartBlockSchema = z.object({
  id: z.string().min(1).max(80),
  type: z.enum(["bar", "line", "area", "pie"]),
  title: z.string().min(1).max(120),
  subtitle: z.string().max(180).optional(),
  datasetRef: chartDatasetRefSchema,
  xKey: z.string().min(1).max(60),
  series: z.array(z.object({
    key: z.string().min(1).max(60),
    label: z.string().min(1).max(60),
    format: kpiValueFormatSchema.default("integer"),
    color: z.string().max(40).optional(),
  })).min(1).max(4),
  stacked: z.boolean().optional(),
  orientation: z.enum(["vertical", "horizontal"]).optional(),
  height: z.number().int().min(160).max(420).optional(),
});

export type EvalChartBlockSpec = z.infer<typeof chartBlockSchema>;

export function formatEvalMetric(value: unknown, format: EvalMetricFormat): string {
  const num = typeof value === "number" && Number.isFinite(value) ? value : 0;
  switch (format) {
    case "percent":
      return `${(num * 100).toFixed(1)}%`;
    case "ms":
      return num >= 1000 ? `${(num / 1000).toFixed(2)} s` : `${Math.round(num).toLocaleString("zh-CN")} ms`;
    case "usd":
      return `$${num < 0.01 && num > 0 ? num.toFixed(4) : num.toFixed(3)}`;
    case "tokens":
      return num >= 10_000 ? `${(num / 1000).toFixed(1)}K` : Math.round(num).toLocaleString("zh-CN");
    default:
      return Math.round(num).toLocaleString("zh-CN");
  }
}

export function buildDatasetQueryString(params: EvalReportQueryParams): string {
  const search = new URLSearchParams();
  if (params.timeRange !== "7d") search.set("timeRange", params.timeRange);
  if (params.workspaceId && params.workspaceId !== "all") search.set("filterWorkspaceId", params.workspaceId);
  if (params.model && params.model !== "all") search.set("model", params.model);
  if (params.provider && params.provider !== "all") search.set("provider", params.provider);
  if (params.status && params.status !== "all") search.set("status", params.status);
  if (params.source && params.source !== "all") search.set("source", params.source);
  if (params.search.trim()) search.set("q", params.search.trim());
  if (params.selectedIds.length > 0) search.set("selectedIds", params.selectedIds.join(","));
  if (params.selectionOnly) search.set("selectionOnly", "true");
  const text = search.toString();
  return text ? `?${text}` : "";
}

export function useEvalReportDataset(params: EvalReportQueryParams, enabled = true) {
  const scope = useMockScope();
  const qs = buildDatasetQueryString(params);
  return useQuery({
    queryKey: [
      "eval-report-dataset",
      scope.accountId ?? "",
      scope.deployment,
      scope.tenantId,
      scope.workspaceId,
      scope.scenario ?? "normal",
      qs,
    ],
    queryFn: ({ signal }) => mockRequest<EvalReportDatasetResponse>(`${evalReportDatasetPath}${qs}`, { scope, signal }),
    enabled: enabled && Boolean(scope.tenantId),
  });
}

export function useEvalReports(enabled = true) {
  const scope = useMockScope();
  return useQuery({
    queryKey: [
      "eval-reports",
      scope.accountId ?? "",
      scope.deployment,
      scope.tenantId,
      scope.scenario ?? "normal",
    ],
    queryFn: ({ signal }) => mockRequest<EvalReportSummary[]>(evalReportsPath, { scope, signal }),
    enabled: enabled && Boolean(scope.tenantId),
  });
}

export function useEvalReport(reportId: string | undefined, enabled = true) {
  const scope = useMockScope();
  return useQuery({
    queryKey: [
      "eval-report",
      scope.accountId ?? "",
      scope.deployment,
      scope.tenantId,
      scope.scenario ?? "normal",
      reportId ?? "",
    ],
    queryFn: ({ signal }) => mockRequest<EvalReport>(`${evalReportsPath}/${encodeURIComponent(reportId!)}`, { scope, signal }),
    enabled: enabled && Boolean(scope.tenantId && reportId),
  });
}

export function useCreateEvalReport() {
  const scope = useMockScope();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { title?: string; queryParams?: Partial<EvalReportQueryParams> }) =>
      mockRequest<EvalReport>(evalReportsPath, { scope, method: "POST", body: input }),
    onSuccess: (report) => {
      void queryClient.invalidateQueries({ queryKey: ["eval-reports"] });
      queryClient.setQueryData(
        ["eval-report", scope.accountId ?? "", scope.deployment, scope.tenantId, scope.scenario ?? "normal", report.id],
        report,
      );
    },
  });
}

export function useGenerateEvalReport(reportId: string) {
  const scope = useMockScope();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      prompt: string;
      queryParams: EvalReportQueryParams;
      baseRevisionId?: string;
      referencedBlockId?: string;
    }) => mockRequest<EvalReport>(`${evalReportsPath}/${encodeURIComponent(reportId)}/generate`, {
      scope,
      method: "POST",
      body: input,
    }),
    onSuccess: (report) => {
      void queryClient.invalidateQueries({ queryKey: ["eval-reports"] });
      queryClient.setQueryData(
        ["eval-report", scope.accountId ?? "", scope.deployment, scope.tenantId, scope.scenario ?? "normal", report.id],
        report,
      );
    },
  });
}

export function useSaveEvalReportManual(reportId: string) {
  const scope = useMockScope();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { markdown: string; title?: string; summary?: string; queryParams?: EvalReportQueryParams }) =>
      mockRequest<EvalReport>(`${evalReportsPath}/${encodeURIComponent(reportId)}/revisions`, {
        scope,
        method: "POST",
        body: input,
      }),
    onSuccess: (report) => {
      void queryClient.invalidateQueries({ queryKey: ["eval-reports"] });
      queryClient.setQueryData(
        ["eval-report", scope.accountId ?? "", scope.deployment, scope.tenantId, scope.scenario ?? "normal", report.id],
        report,
      );
    },
  });
}

export function useRestoreEvalReportRevision(reportId: string) {
  const scope = useMockScope();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (revisionId: string) =>
      mockRequest<EvalReport>(`${evalReportsPath}/${encodeURIComponent(reportId)}/restore`, {
        scope,
        method: "POST",
        body: { revisionId },
      }),
    onSuccess: (report) => {
      void queryClient.invalidateQueries({ queryKey: ["eval-reports"] });
      queryClient.setQueryData(
        ["eval-report", scope.accountId ?? "", scope.deployment, scope.tenantId, scope.scenario ?? "normal", report.id],
        report,
      );
    },
  });
}

export function useShareEvalReport(reportId: string) {
  const scope = useMockScope();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (share: {
      enabled: boolean;
      mode: EvalReportShareMode;
      audience: EvalReportShareAudience;
      workspaceIds?: string[];
      snapshotRevisionId?: string;
    }) => mockRequest<EvalReport>(`${evalReportsPath}/${encodeURIComponent(reportId)}/share`, {
      scope,
      method: "PATCH",
      body: share,
    }),
    onSuccess: (report) => {
      void queryClient.invalidateQueries({ queryKey: ["eval-reports"] });
      queryClient.setQueryData(
        ["eval-report", scope.accountId ?? "", scope.deployment, scope.tenantId, scope.scenario ?? "normal", report.id],
        report,
      );
    },
  });
}

export function useUpdateEvalReportMeta(reportId: string) {
  const scope = useMockScope();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { title?: string; queryParams?: EvalReportQueryParams }) =>
      mockRequest<EvalReport>(`${evalReportsPath}/${encodeURIComponent(reportId)}`, {
        scope,
        method: "PATCH",
        body: input,
      }),
    onSuccess: (report) => {
      void queryClient.invalidateQueries({ queryKey: ["eval-reports"] });
      queryClient.setQueryData(
        ["eval-report", scope.accountId ?? "", scope.deployment, scope.tenantId, scope.scenario ?? "normal", report.id],
        report,
      );
    },
  });
}

export function useDeleteEvalReport() {
  const scope = useMockScope();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reportId: string) =>
      mockRequest<{ deleted: string }>(`${evalReportsPath}/${encodeURIComponent(reportId)}`, {
        scope,
        method: "DELETE",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["eval-reports"] });
    },
  });
}

export function useDuplicateEvalReport() {
  const scope = useMockScope();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reportId: string) =>
      mockRequest<EvalReport>(`${evalReportsPath}/${encodeURIComponent(reportId)}/duplicate`, {
        scope,
        method: "POST",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["eval-reports"] });
    },
  });
}
