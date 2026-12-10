"use client";

import { displayValue, EMPTY_VALUE } from "@/lib/display-value";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ColumnDef, RowSelectionState, Updater } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataGrid, useDataGrid } from "@/components/ui/data-grid";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import {
  defaultEvalReportQueryParams,
  formatEvalMetric,
  type EvalDatasetRow,
  type EvalReportDatasetResponse,
  type EvalReportQueryParams,
  type EvalReportSourceFilter,
  type EvalReportStatusFilter,
  type EvalReportTimeRange,
} from "@/lib/api/eval-reports";
import { mockRequest } from "@/lib/api/client";
import { useMockScope } from "@/lib/api/hooks";
import { useIcons } from "@/lib/icon-context";
import type { OpenTrace } from "../workspace-diagnostics";
import type { WorkspaceTrace } from "../workspace-trace-data";
import { WorkspaceLoadState } from "../../workspace/zentrix-workspace-views";

const timeFormatter = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Asia/Shanghai",
});

const timeRangeOptions: readonly { value: EvalReportTimeRange; label: string }[] = [
  { value: "1h", label: "近 1 小时" },
  { value: "24h", label: "近 24 小时" },
  { value: "7d", label: "近 7 天" },
  { value: "all", label: "全部时间" },
];

const statusOptions: readonly { value: EvalReportStatusFilter; label: string }[] = [
  { value: "all", label: "全部状态" },
  { value: "success", label: "成功 (2xx)" },
  { value: "failed", label: "失败 (4xx/5xx)" },
  { value: "degraded", label: "已降级" },
];

const sourceOptions: readonly { value: EvalReportSourceFilter; label: string }[] = [
  { value: "all", label: "全部来源" },
  { value: "works", label: "Works" },
  { value: "external-agent", label: "外部 Agent" },
  { value: "connect", label: "Connect" },
];

type GridRow = EvalDatasetRow & {
  timeText: string;
  modelDisplay: string;
  errorDisplay: string;
};

export function EvalReportDataGrid({
  queryParams,
  onQueryParamsChange,
  dataset,
  isLoading,
  error,
  onRetry,
  onAskWithData,
  onTraceOpen,
  compact = false,
}: {
  queryParams: EvalReportQueryParams;
  onQueryParamsChange: (next: EvalReportQueryParams) => void;
  dataset?: EvalReportDatasetResponse;
  isLoading?: boolean;
  error?: Error | null;
  onRetry: () => void;
  onAskWithData?: () => void;
  onTraceOpen?: OpenTrace;
  compact?: boolean;
}) {
  const icons = useIcons();
  const SearchIcon = icons.search;
  const scope = useMockScope();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const gridHostRef = useRef<HTMLDivElement | null>(null);
  const [gridHeight, setGridHeight] = useState(compact ? 280 : 520);

  useEffect(() => {
    const node = gridHostRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      if (node.clientHeight > 0) setGridHeight(Math.max(160, node.clientHeight));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const rows = useMemo<GridRow[]>(() => (dataset?.rows ?? []).map((row) => ({
    ...row,
    timeText: timeFormatter.format(new Date(row.timestamp)),
    modelDisplay: row.degraded ? `${row.model} (降级)` : row.model,
    errorDisplay: displayValue(row.errorCode),
  })), [dataset?.rows]);

  const summary = dataset?.datasets.overview;
  const scopeSummary = dataset?.scopeSummary;

  const hasCustomFilters =
    queryParams.timeRange !== "7d" ||
    queryParams.workspaceId !== "all" ||
    queryParams.model !== "all" ||
    queryParams.status !== "all" ||
    queryParams.source !== "all" ||
    queryParams.search.trim().length > 0;

  const updateParams = (patch: Partial<EvalReportQueryParams>) => {
    onQueryParamsChange({ ...queryParams, ...patch });
  };

  const rowSelection = useMemo<RowSelectionState>(
    () => Object.fromEntries(queryParams.selectedIds.map((id) => [id, true])),
    [queryParams.selectedIds],
  );

  const handleRowSelectionChange = (updater: Updater<RowSelectionState>) => {
    const nextState = typeof updater === "function" ? updater(rowSelection) : updater;
    const selectedIds = Object.entries(nextState)
      .filter(([, checked]) => Boolean(checked))
      .map(([id]) => id);
    onQueryParamsChange({ ...queryParams, selectedIds, selectionOnly: false });
  };

  const workspaceSelectOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const ws of scopeSummary?.allowedWorkspaces ?? []) map.set(ws.label, ws.label);
    for (const row of rows) map.set(row.workspaceLabel, row.workspaceLabel);
    return [...map.keys()].map((label) => ({ label, value: label, color: "blue" as const }));
  }, [scopeSummary?.allowedWorkspaces, rows]);

  const columns = useMemo<ColumnDef<GridRow>[]>(() => {
    const defs: ColumnDef<GridRow>[] = [
      {
        id: "select",
        size: 44,
        minSize: 44,
        maxSize: 44,
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        header: ({ table }) => (
          <div className="flex size-full items-center justify-center">
            <Checkbox
              aria-label="选择全部请求"
              checked={table.getIsAllRowsSelected()}
              indeterminate={table.getIsSomeRowsSelected() && !table.getIsAllRowsSelected()}
              onCheckedChange={(value) => table.toggleAllRowsSelected(Boolean(value))}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="flex size-full items-center justify-center px-2">
            <Checkbox
              aria-label={`选择请求 ${row.original.id}`}
              checked={row.getIsSelected()}
              onCheckedChange={(value) => row.toggleSelected(Boolean(value))}
            />
          </div>
        ),
      },
      {
        id: "timeText",
        accessorKey: "timeText",
        header: "时间",
        size: 138,
        meta: { label: "时间", cell: { variant: "short-text" } },
      },
      {
        id: "workspaceLabel",
        accessorKey: "workspaceLabel",
        header: "工作空间",
        size: 118,
        meta: {
          label: "工作空间",
          cell: { variant: "select", options: workspaceSelectOptions },
        },
      },
      {
        id: "agentName",
        accessorKey: "agentName",
        header: "智能体",
        size: 152,
        meta: { label: "智能体", cell: { variant: "short-text" } },
      },
      {
        id: "source",
        accessorKey: "source",
        header: "来源",
        size: 108,
        meta: {
          label: "来源",
          cell: {
            variant: "select",
            options: [
              { label: "Works", value: "works", color: "purple" },
              { label: "外部 Agent", value: "external-agent", color: "cyan" },
              { label: "Connect", value: "connect", color: "gray" },
            ],
          },
        },
      },
      {
        id: "modelDisplay",
        accessorKey: "modelDisplay",
        header: "模型",
        size: 150,
        meta: { label: "模型", cell: { variant: "short-text" } },
      },
      {
        id: "statusCategory",
        accessorKey: "statusCategory",
        header: "结果",
        size: 100,
        meta: {
          label: "结果",
          cell: {
            variant: "select",
            options: [
              { label: "成功", value: "success", color: "green" },
              { label: "已降级", value: "degraded", color: "amber" },
              { label: "失败", value: "failed", color: "red" },
            ],
          },
        },
      },
      {
        id: "status",
        accessorKey: "status",
        header: "状态码",
        size: 84,
        meta: { label: "状态码", cell: { variant: "number" } },
      },
      {
        id: "errorDisplay",
        accessorKey: "errorDisplay",
        header: "错误码",
        size: 146,
        meta: { label: "错误码", cell: { variant: "short-text" } },
      },
      {
        id: "durationMs",
        accessorKey: "durationMs",
        header: "耗时 (ms)",
        size: 106,
        meta: { label: "耗时 (ms)", cell: { variant: "number" } },
      },
      {
        id: "ttftMs",
        accessorKey: "ttftMs",
        header: "TTFT (ms)",
        size: 102,
        meta: { label: "TTFT (ms)", cell: { variant: "number" } },
      },
      {
        id: "totalTokens",
        accessorKey: "totalTokens",
        header: "Tokens",
        size: 98,
        meta: { label: "Tokens", cell: { variant: "number" } },
      },
      {
        id: "costUsd",
        accessorKey: "costUsd",
        header: "费用 ($)",
        size: 96,
        meta: { label: "费用 ($)", cell: { variant: "number" } },
      },
    ];

    if (scopeSummary?.canViewTraces && onTraceOpen) {
      defs.push({
        id: "actions",
        header: "链路",
        size: 82,
        minSize: 82,
        enableSorting: false,
        enableResizing: false,
        cell: ({ row }) => (
          <div className="flex size-full items-center justify-center px-1.5">
            {row.original.traceId ? (
              <Button
                size="xs"
                variant="ghost"
                type="button"
                onClick={async (event) => {
                  event.stopPropagation();
                  const trigger = event.currentTarget;
                  try {
                    const trace = await mockRequest<WorkspaceTrace>(
                      `eval/traces/${encodeURIComponent(row.original.traceId!)}`,
                      { scope },
                    );
                    onTraceOpen(trace, trigger);
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "无法加载 Trace 链路。");
                  }
                }}
              >
                Trace
              </Button>
            ) : (
              <span className="text-label text-fg-subtle">{EMPTY_VALUE}</span>
            )}
          </div>
        ),
      });
    }

    return defs;
  }, [workspaceSelectOptions, scopeSummary?.canViewTraces, onTraceOpen, scope]);

  const grid = useDataGrid({
    data: rows,
    columns,
    getRowId: (row) => row.id,
    readOnly: true,
    enableSearch: true,
    rowHeight: "short",
    interactionRef: containerRef,
    state: { rowSelection },
    onRowSelectionChange: handleRowSelectionChange,
    initialState: {
      columnPinning: { left: ["select"] },
    },
  });

  if (error) {
    return (
      <div className="p-4">
        <WorkspaceLoadState error={error} onRetry={onRetry} />
      </div>
    );
  }

  return (
    <div ref={containerRef} className="flex min-h-0 flex-1 flex-col overflow-hidden" data-slot="eval-report-data-grid">
      {/* Deterministic live summary strip */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-hairline border-border bg-surface-raised/40 px-4 py-2">
        <div className="flex flex-wrap items-center gap-3 text-label tabular-nums">
          <span className="text-fg-muted">
            调用 <strong className="font-semibold text-fg-default">{summary?.totalRequests ?? 0}</strong>
          </span>
          <span className="text-fg-muted">
            成功率 <strong className="font-semibold text-fg-success">{formatEvalMetric(summary?.successRate ?? 0, "percent")}</strong>
          </span>
          <span className="text-fg-muted">
            P95 <strong className="font-semibold text-fg-default">{formatEvalMetric(summary?.p95DurationMs ?? 0, "ms")}</strong>
          </span>
          <span className="text-fg-muted">
            Tokens <strong className="font-semibold text-fg-default">{formatEvalMetric(summary?.totalTokens ?? 0, "tokens")}</strong>
          </span>
          <span className="text-fg-muted">
            预估费用 <strong className="font-semibold text-fg-default">{formatEvalMetric(summary?.totalCostUsd ?? 0, "usd")}</strong>
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {(queryParams.selectedIds.length > 0 || queryParams.selectionOnly) && (
            <>
              <Badge size="sm" status="info">已勾选 {queryParams.selectedIds.length} 条</Badge>
              <Button size="xs" variant="ghost" type="button" onClick={() => onQueryParamsChange({ ...queryParams, selectedIds: [], selectionOnly: false })}>
                清除勾选
              </Button>
            </>
          )}
          {onAskWithData && (
            <Button size="xs" variant="tertiary" type="button" onClick={onAskWithData}>
              基于当前数据提问
            </Button>
          )}
        </div>
      </div>

      {/* Filter toolbar */}
      <div
        role="toolbar"
        aria-label="数据源筛选"
        className="flex shrink-0 flex-wrap items-center gap-2 border-b-hairline border-border bg-surface-floating px-4 py-2"
      >
        <Select
          size="sm"
          value={queryParams.timeRange}
          onValueChange={(value) => updateParams({ timeRange: (value || "7d") as EvalReportTimeRange })}
        >
          <SelectTrigger aria-label="时间范围" className="min-w-28" />
          <SelectContent>
            {timeRangeOptions.map((item) => (
              <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {(scopeSummary?.allowedWorkspaces.length ?? 0) > 0 && (
          <Select
            size="sm"
            value={queryParams.workspaceId}
            onValueChange={(value) => updateParams({ workspaceId: value || "all" })}
          >
            <SelectTrigger aria-label="工作空间" className="min-w-32" />
            <SelectContent>
              <SelectItem value="all">全部空间</SelectItem>
              {scopeSummary?.allowedWorkspaces.map((ws) => (
                <SelectItem key={ws.id} value={ws.id}>{ws.label}</SelectItem>
              ))}
              {scopeSummary?.mode === "tenant" && <SelectItem value="tenant-direct">租户直调</SelectItem>}
            </SelectContent>
          </Select>
        )}

        <Select
          size="sm"
          value={queryParams.model}
          onValueChange={(value) => updateParams({ model: value || "all" })}
        >
          <SelectTrigger aria-label="模型筛选" className="min-w-32" />
          <SelectContent>
            <SelectItem value="all">全部模型</SelectItem>
            {(scopeSummary?.availableModels ?? []).map((model) => (
              <SelectItem key={model} value={model}>{model}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          size="sm"
          value={queryParams.status}
          onValueChange={(value) => updateParams({ status: (value || "all") as EvalReportStatusFilter })}
        >
          <SelectTrigger aria-label="状态筛选" className="min-w-28" />
          <SelectContent>
            {statusOptions.map((item) => (
              <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          size="sm"
          value={queryParams.source}
          onValueChange={(value) => updateParams({ source: (value || "all") as EvalReportSourceFilter })}
        >
          <SelectTrigger aria-label="来源筛选" className="min-w-28" />
          <SelectContent>
            {sourceOptions.map((item) => (
              <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <InputGroup className="w-44 flex-1 sm:max-w-56">
          <InputGroupAddon align="inline-start">
            <SearchIcon aria-hidden className="size-3.5 text-fg-subtle" />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="搜索请求或智能体"
            placeholder="搜索模型、Agent、错误码…"
            value={queryParams.search}
            onChange={(event) => updateParams({ search: event.target.value })}
          />
        </InputGroup>

        {hasCustomFilters && (
          <Button
            size="sm"
            variant="ghost"
            type="button"
            onClick={() => updateParams({ ...defaultEvalReportQueryParams, selectedIds: queryParams.selectedIds })}
          >
            重置
          </Button>
        )}
      </div>

      {scopeSummary?.note && (
        <div className="shrink-0 border-b-hairline border-border bg-surface-raised/20 px-4 py-1.5 text-label text-fg-muted">
          {scopeSummary.note}
        </div>
      )}

      {/* Square-cornered edge-to-edge Zeron DataGrid */}
      <div ref={gridHostRef} className="min-h-0 flex-1 overflow-hidden">
        {isLoading ? (
          <div className="space-y-2 p-4">
            <Skeleton className="h-8 w-full rounded-none" />
            <Skeleton className="h-8 w-full rounded-none" />
            <Skeleton className="h-8 w-full rounded-none" />
            <Skeleton className="h-8 w-full rounded-none" />
          </div>
        ) : rows.length === 0 ? (
          <div className="flex h-full items-center justify-center p-6">
            <Empty reason="no-data" scope="inline" density="compact">
              <EmptyHeader>
                <EmptyTitle>暂无匹配的网关调用数据</EmptyTitle>
                <EmptyDescription>当前权限与筛选条件下没有可展示的记录，请尝试放宽筛选条件。</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </div>
        ) : (
          <DataGrid
            {...grid}
            height={gridHeight}
            stretchColumns
            className="h-full [&_[data-slot=grid]]:h-full [&_[data-slot=grid]]:rounded-none [&_[data-slot=grid]]:border-0"
          />
        )}
      </div>
    </div>
  );
}
