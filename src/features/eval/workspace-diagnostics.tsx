"use client";

import dynamic from "next/dynamic";
import { useMemo, useState, type ReactNode, type RefObject } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { MobileDrawer } from "@/components/ui/mobile-drawer";
import { PageDescription } from "@/components/ui/page-layout";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { useIcons } from "@/lib/icon-context";
import type { ColumnDef } from "@tanstack/react-table";
import { traceForRequest, type GatewayRequest, type WorkspaceTrace } from "./workspace-trace-data";
import { useSessionTraceSpanIcon } from "./workspace-trace-icons";
import { WorkspaceLoadState, WorkspaceSurface } from "../workspace/zentrix-workspace-views";
import { evalTracePage } from "../workspace/workspace-products";
import { useMockCollection, useMockScope } from "@/lib/api/hooks";
import { mockRequest } from "@/lib/api/client";
import { useCreateEvalReport, type EvalReportQueryParams } from "@/lib/api/eval-reports";
import { toast } from "@/components/ui/toast";

export type OpenTrace = (trace: WorkspaceTrace, trigger: HTMLButtonElement) => void;

const AgentMessageTrace = dynamic(
  () => import("@/components/blocks/agent-message-trace-01").then(({ AgentMessageTrace }) => AgentMessageTrace),
  { loading: () => <p className="p-4 text-body text-fg-muted" role="status">正在加载链路…</p> },
);
const requestTime = new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "medium", timeZone: "Asia/Shanghai" });
const traceLabels = { ariaLabel: "调用链时间线", spanColumn: "Span", operationColumn: "操作", expandAll: "展开全部", collapseAll: "收起全部", chat: "模型", agent: "调用", tool: "工具", running: "运行中", success: "成功", error: "失败", cancelled: "已取消" };
const sessionTraceLabels = {
  ...traceLabels, loading: "正在加载链路…", empty: "本条回复暂无 Span。",
  noMatchingSpans: "没有符合筛选条件的 Span。", errorMessage: "无法显示调用链。",
};
const liveTraceLabels = {
  duration: "总耗时", cost: "费用", llmCalls: "模型调用", toolCalls: "工具调用", errors: "错误",
  live: "运行中", done: "已完成", failed: "失败", cancelled: "已取消", started: "开始时间", slowest: "最慢调用",
  input: "输入", output: "输出", inputTokens: "输入 Tokens", outputTokens: "输出 Tokens",
  close: "关闭 Span 详情", spanDetails: "Span 详情",
};

export function GatewayRequestLog({ title, onTraceOpen, workspaces, onOpenReport }: {
  title: string;
  onTraceOpen?: OpenTrace;
  workspaces?: readonly { id: string; label: string }[];
  onOpenReport?: (report: { id: string; name: string; initialFilter?: Partial<EvalReportQueryParams> }) => void;
}) {
  const icons = useIcons();
  const requests = useMockCollection<GatewayRequest>("eval/requests");
  const scope = useMockScope();
  const createReport = useCreateEvalReport();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"all" | "failed">("all");
  const [workspaceFilter, setWorkspaceFilter] = useState("all");
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 25 });
  const workspaceLabels = useMemo(() => new Map((workspaces ?? []).map(({ id, label }) => [id, label])), [workspaces]);
  const records = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (requests.data ?? []).filter((record) =>
      (status === "all" || record.status >= 400) &&
      (workspaceFilter === "all" || record.workspaceId === workspaceFilter) &&
      (!term || `${record.id} ${record.path} ${record.model} ${record.status} ${record.agentName ?? ""}`
        .toLowerCase().includes(term)),
    ).sort((left, right) => right.timestamp.localeCompare(left.timestamp));
  }, [query, status, workspaceFilter, requests.data]);
  const columns = useMemo(() => {
    const definitions: ColumnDef<GatewayRequest>[] = [
      { accessorKey: "timestamp", header: "时间", cell: ({ row }) => requestTime.format(new Date(row.original.timestamp)) },
      { accessorKey: "path", header: "请求", cell: ({ row }) => <span className="font-mono">{row.original.method} {row.original.path}</span> },
      { accessorKey: "id", header: "Request ID", cell: ({ row }) => <span className="font-mono">{row.original.id}</span> },
      ...(workspaces && workspaces.length > 0 ? [{
        id: "workspaceId",
        header: "工作空间",
        cell: ({ row }: { row: { original: GatewayRequest } }) => row.original.workspaceId ? (workspaceLabels.get(row.original.workspaceId) ?? row.original.workspaceId) : "租户直调",
      }] : []),
      { accessorKey: "model", header: "模型" },
      { accessorKey: "status", header: "状态", cell: ({ row }) => <Badge status={row.original.status >= 400 ? "danger" : "success"} size="sm" variant="dot">{row.original.status}</Badge> },
      { accessorKey: "durationMs", header: "耗时", cell: ({ row }) => `${row.original.durationMs.toLocaleString("zh-CN")} ms` },
    ];
    if (onTraceOpen) definitions.push({
      id: "trace",
      header: "链路",
      cell: ({ row }) => (
        <Button
          aria-label={`查看 Trace ${row.original.id}`}
          onClick={async (event) => {
            const trigger = event.currentTarget;
            const traceId = traceForRequest(row.original).data.id;
            try {
              const trace = await mockRequest<WorkspaceTrace>(`eval/traces/${encodeURIComponent(traceId)}`, { scope });
              onTraceOpen(trace, trigger);
            } catch (error) { toast.error(error instanceof Error ? error.message : "无法加载链路。"); }
          }}
          size="sm"
          type="button"
          variant="ghost"
        >
          查看 Trace
        </Button>
      ),
    });
    return definitions;
  }, [onTraceOpen, scope, workspaces, workspaceLabels]);
  const { table } = useDataTable({
    columns,
    data: records,
    getRowId: (record) => record.id,
    state: { pagination },
    onPaginationChange: setPagination,
  });

  return (
    <WorkspaceSurface
      title={title}
      actions={onOpenReport ? (
        <Button
          size="sm"
          variant="tertiary"
          type="button"
          disabled={createReport.isPending}
          onClick={async () => {
            const initialFilter: Partial<EvalReportQueryParams> = {
              workspaceId: workspaceFilter,
              status: status === "failed" ? "failed" : "all",
              search: query,
            };
            try {
              const created = await createReport.mutateAsync({ queryParams: initialFilter });
              onOpenReport({ id: created.id, name: created.title, initialFilter });
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "创建分析报表失败。");
            }
          }}
        >
          转入报表分析
        </Button>
      ) : undefined}
    >
      <PageDescription className="mt-0">{onTraceOpen ? "查看示例网关的单次请求及其执行链路。" : "查看示例网关的单次请求。"}</PageDescription>
      {requests.error ? <WorkspaceLoadState error={requests.error} onRetry={() => void requests.refetch()} /> : <DataTable
        aria-label="网关请求"
        className="mt-4"
        emptyMessage="没有匹配的请求。"
        paginationProps={{ pageSizeOptions: [10, 25, 50], labels: { rowsPerPage: "每页行数", firstPage: "第一页", previousPage: "上一页", nextPage: "下一页", lastPage: "最后一页", pageSummary: (page, total) => `第 ${page} / ${total} 页` } }}
        table={table}
        isLoading={requests.isPending}
      >
        <div aria-label="请求筛选" className="flex flex-wrap items-center gap-2" role="toolbar">
          <InputGroup className="w-full sm:max-w-sm" size="md">
            <InputGroupAddon><icons.search aria-hidden size={16} /></InputGroupAddon>
            <InputGroupInput
              aria-label="搜索请求"
              onChange={(event) => {
                setQuery(event.target.value);
                setPagination((current) => ({ ...current, pageIndex: 0 }));
              }}
              placeholder="搜索 Request ID、路径、模型或状态…"
              value={query}
            />
          </InputGroup>
          {workspaces && workspaces.length > 0 && (
            <Select
              value={workspaceFilter}
              onValueChange={(value) => {
                setWorkspaceFilter(value);
                setPagination((current) => ({ ...current, pageIndex: 0 }));
              }}
            >
              <SelectTrigger aria-label="按工作空间筛选" />
              <SelectContent>
                <SelectItem value="all">全部工作空间</SelectItem>
                {workspaces.map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <Button
            active={status === "failed"}
            aria-pressed={status === "failed"}
            onClick={() => {
              setStatus((current) => current === "all" ? "failed" : "all");
              setPagination((current) => ({ ...current, pageIndex: 0 }));
            }}
            size="md"
            type="button"
            variant="tertiary"
          >
            仅失败
          </Button>
        </div>
      </DataTable>}
    </WorkspaceSurface>
  );
}

function TraceIdentity({ trace }: { trace: WorkspaceTrace }) {
  return (
    <dl className="grid min-w-0 gap-2 text-label text-fg-muted sm:grid-cols-2">
      <div className="min-w-0"><dt>Trace ID</dt><dd className="break-all font-mono text-fg-default">{trace.data.id}</dd></div>
      <div className="min-w-0"><dt>Request ID</dt><dd className="break-all font-mono text-fg-default">{trace.requestId}</dd></div>
    </dl>
  );
}

export function SessionMessageTrace({ trace, onOpenInEval, showShieldScore }: {
  trace: WorkspaceTrace;
  onOpenInEval: () => void;
  showShieldScore: boolean;
}) {
  const { "arrow-right": ArrowIcon } = useIcons();
  const renderSpanIcon = useSessionTraceSpanIcon(trace.data.spans);
  return <div className="flex min-h-0 flex-1 flex-col gap-3 p-3">
    <header className="flex shrink-0 flex-wrap items-start gap-2">
      <div className="min-w-48 flex-1 space-y-2">
        <TraceIdentity trace={trace} />
        {showShieldScore && trace.shieldScore !== undefined && (
          <p className="text-label text-fg-muted">Shield 安全评分（示例） <span className="font-medium text-fg-default">{trace.shieldScore} / 100</span></p>
        )}
      </div>
      <Button type="button" size="sm" variant="tertiary" className="ml-auto" trailingIcon={ArrowIcon} onClick={onOpenInEval}>在 Eval 中查看</Button>
    </header>
    <div className="min-h-0 flex-1">
      <AgentMessageTrace
        key={trace.data.id}
        variant="live"
        heading="执行概览"
        data={trace.data}
        description={trace.title}
        defaultExpandedDepth={3}
        labels={sessionTraceLabels}
        liveLabels={liveTraceLabels}
        renderSpanIcon={renderSpanIcon}
        locale="zh-CN"
        className="h-full"
      />
    </div>
  </div>;
}

function TraceSummary({ trace, headerAction, onOpenInEval, showShieldScore }: {
  trace: WorkspaceTrace;
  headerAction?: ReactNode;
  onOpenInEval?: () => void;
  showShieldScore: boolean;
}) {
  const { "arrow-right": ArrowIcon } = useIcons();
  return <>
    <header className="shrink-0 space-y-3 border-b-hairline border-border p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-heading font-semibold text-fg-default">Trace 诊断</h2>
          <p className="mt-1 text-body text-fg-muted">{trace.title}</p>
        </div>
        {headerAction}
      </div>
      <TraceIdentity trace={trace} />
      {showShieldScore && trace.shieldScore !== undefined && (
        <p className="text-label text-fg-muted">Shield 安全评分（示例） <span className="font-medium text-fg-default">{trace.shieldScore} / 100</span></p>
      )}
    </header>
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <h3 className="mb-2 text-title font-semibold">Span 概览</h3>
      <ol className="divide-y divide-border-subtle">
        {trace.data.spans.map((span) => (
          <li key={span.id} className="flex min-w-0 items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <div className="text-body font-medium text-fg-default">{span.name}</div>
              <div className="break-words font-mono text-label text-fg-muted">{span.operation}</div>
            </div>
            {span.durationMs !== undefined && <span className="shrink-0 text-label tabular-nums text-fg-muted">{span.durationMs} ms</span>}
            <Badge size="sm" status={span.status === "error" ? "danger" : span.status === "cancelled" ? "neutral" : span.status === "running" ? "info" : "success"} variant="dot">
              {traceLabels[span.status]}
            </Badge>
          </li>
        ))}
      </ol>
    </div>
    <footer className="flex shrink-0 justify-end border-t-hairline border-border p-4">
      {onOpenInEval
        ? <Button trailingIcon={ArrowIcon} onClick={onOpenInEval} type="button">在 Eval 中查看完整链路</Button>
        : <p className="text-body text-fg-muted">当前部署未开通 Zentrix Eval。</p>}
    </footer>
  </>;
}

export function TraceDrawer({ open, trace, onClose, onOpenInEval, showShieldScore, triggerRef }: {
  open: boolean;
  trace: WorkspaceTrace | null;
  onClose: () => void;
  onOpenInEval?: () => void;
  showShieldScore: boolean;
  triggerRef: RefObject<HTMLElement | null>;
}) {
  const { x: CloseIcon } = useIcons();
  return (
    <MobileDrawer
      ariaLabel="Trace 诊断"
      onClose={onClose}
      open={open}
      panelClassName="flex w-full max-w-xl flex-col overflow-hidden p-0"
      side="end"
      triggerRef={triggerRef}
    >
      {trace && <TraceSummary trace={trace} showShieldScore={showShieldScore} onOpenInEval={onOpenInEval}
        headerAction={<Button aria-label="关闭 Trace" iconOnly leadingIcon={CloseIcon} onClick={onClose} size="sm" variant="ghost" />} />}
    </MobileDrawer>
  );
}

export function TraceDetail({ trace, sourceLabel, onBack, onReturn }: { trace: WorkspaceTrace; sourceLabel?: string; onBack: () => void; onReturn?: () => void }) {
  const { "arrow-left": BackIcon } = useIcons();
  return (
    <WorkspaceSurface title={trace.title} breadcrumb={{ label: evalTracePage.label, onBack }} actions={onReturn && sourceLabel && (
      <Button leadingIcon={BackIcon} onClick={onReturn} size="sm" variant="tertiary">返回{sourceLabel}</Button>
    )}>
      <div className="flex h-full min-h-0 flex-col gap-4">
        <header className="shrink-0 space-y-3">
          <TraceIdentity trace={trace} />
        </header>
        <div className="min-h-0 flex-1">
          <AgentMessageTrace data={trace.data} defaultExpandedDepth={3} labels={traceLabels} locale="zh-CN" />
        </div>
      </div>
    </WorkspaceSurface>
  );
}
