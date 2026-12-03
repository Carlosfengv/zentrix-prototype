"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge, type BadgeStatus } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { chartColor } from "@/components/ui/chart-primitives";
import { Container, ContainerBody, ContainerHeader } from "@/components/ui/container";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { DetailList, DetailListItem, DetailListLabel, DetailListValue } from "@/components/ui/detail-list";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger } from "@/components/ui/select";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { TimeRangeHistogram, type TimeRangeHistogramRange } from "@/components/ui/time-range-histogram";
import { toast } from "@/components/ui/toast";
import { mockRequest } from "@/lib/api/client";
import { connectRequestsPath, type ConnectRequestLogEntry, type RequestLogCall, type RequestLogStatus } from "@/lib/api/connect-requests";
import { useMockCollection, useMockScope } from "@/lib/api/hooks";
import { useIcons } from "@/lib/icon-context";
import { cn } from "@/lib/utils";
import type { OpenTrace } from "../eval/workspace-diagnostics";
import type { WorkspaceTrace } from "../eval/workspace-trace-data";
import { WorkspaceLoadState, WorkspaceSurface } from "../workspace/zentrix-workspace-views";
import { getModelProviderIcon } from "./connect-model-icons";

const day = 86_400_000;
const dateTime = new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Shanghai" });
const shortDate = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", timeZone: "Asia/Shanghai" });
const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 });
const money = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "USD", minimumFractionDigits: 3, maximumFractionDigits: 4 });
const statuses = {
  success: { label: "成功", tone: "success" },
  failed: { label: "失败", tone: "danger" },
  degraded: { label: "已降级", tone: "warning" },
  cancelled: { label: "已取消", tone: "neutral" },
} satisfies Record<RequestLogStatus, { label: string; tone: BadgeStatus }>;
const kindLabels = { model: "模型", mcp: "MCP" } as const;
const sourceLabels = { works: "Works", "external-agent": "接入 Agent", gateway: "网关请求" } as const;
const sourceTypes = ["works", "external-agent", "gateway"] as const;
const timeRanges = [
  { value: "all", label: "全部时间", days: 0 },
  { value: "day", label: "最近 24 小时", days: 1 },
  { value: "week", label: "最近 7 天", days: 7 },
  { value: "month", label: "最近 30 天", days: 30 },
] as const;
const trendSeries = [
  { dataKey: "model", label: "模型", color: chartColor(1), inactiveColor: "var(--surface-raised)" },
  { dataKey: "mcp", label: "MCP", color: chartColor(2), inactiveColor: "var(--surface-base)" },
];
const paginationLabels = {
  rowsPerPage: "每页行数", firstPage: "第一页", previousPage: "上一页", nextPage: "下一页", lastPage: "最后一页",
  pageSummary: (page: number, total: number) => `第 ${page} / ${total} 页`,
};
const unrecorded = "未记录";

function formatRange({ start, end }: TimeRangeHistogramRange) {
  return `${dateTime.format(start)} 至 ${dateTime.format(end)}`;
}

function formatCost(value?: number) {
  return value === undefined ? "—" : money.format(value);
}

function requestSource(request: ConnectRequestLogEntry) {
  return request.source ?? "gateway";
}

function sourceLabel(request: ConnectRequestLogEntry) {
  return sourceLabels[requestSource(request)];
}

function agentSourceValue(request: ConnectRequestLogEntry) {
  if (!request.agentName) return undefined;
  return JSON.stringify([requestSource(request), request.source === "works" ? request.workspaceId : null, request.agentName]);
}

function usageTotal(calls: readonly RequestLogCall[], key: "tokens" | "costUsd") {
  const values = calls.flatMap((call) => call[key] === undefined ? [] : [call[key]]);
  return values.length ? values.reduce((total, value) => total + value, 0) : undefined;
}

function summarizeRun(request: ConnectRequestLogEntry) {
  const modelCalls = request.calls.filter(({ kind }) => kind === "model").length;
  const outcome: RequestLogStatus = request.status === 499 ? "cancelled" : request.status >= 400 ? "failed"
    : request.calls.some(({ status }) => status === "degraded") ? "degraded" : "success";
  return {
    ...request, outcome, modelCalls, mcpCalls: request.calls.length - modelCalls,
    tokens: usageTotal(request.calls, "tokens"), costUsd: usageTotal(request.calls, "costUsd"),
  };
}

type RunRow = ReturnType<typeof summarizeRun>;
type CallRow = RequestLogCall & { request: RunRow };
type Selection = { requestId: string; callId?: string };
type FilterOption = { value: string; label: string };
type FilterGroup = { label: string; options: FilterOption[] };

function sourceFilters(runs: readonly RunRow[]) {
  const options: FilterOption[] = [{ value: "all", label: "全部来源" }];
  const groups: FilterGroup[] = [];
  for (const source of sourceTypes) {
    const requests = runs.filter((run) => requestSource(run) === source);
    if (source === "gateway" && !requests.length) continue;
    options.push({ value: source, label: sourceLabels[source] });
    const agents = new Map<string, RunRow>();
    for (const request of requests) {
      const value = agentSourceValue(request);
      if (value) agents.set(value, request);
    }
    if (!agents.size) continue;
    const nameCounts = new Map<string, number>();
    for (const { agentName = "" } of agents.values()) {
      nameCounts.set(agentName, (nameCounts.get(agentName) ?? 0) + 1);
    }
    groups.push({
      label: source === "works" ? "Works 智能体" : sourceLabels[source],
      options: [...agents].map(([value, { agentName = "", workspaceId }]) => ({
        value,
        label: (nameCounts.get(agentName) ?? 0) > 1 ? `${agentName} · ${workspaceId ?? "工作空间未记录"}` : agentName,
      })).sort((a, b) => a.label.localeCompare(b.label, "zh-CN")),
    });
  }
  return { options, groups };
}

function Filter({ label, value, options, groups, onChange }: {
  label: string; value: string; options: readonly FilterOption[]; groups?: readonly FilterGroup[]; onChange: (value: string) => void;
}) {
  return <Select size="md" value={value} onValueChange={onChange}>
    <SelectTrigger aria-label={label} className="w-full min-w-0"
      prefix={<><span className="shrink-0">{label}</span><span aria-hidden className="h-4 w-px bg-border" /></>} />
    <SelectContent className="max-w-[var(--available-width)]">
      {options.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
      {groups?.map(({ label, options }) => <Fragment key={label}>
        <SelectSeparator />
        <SelectGroup aria-label={label}>
          <SelectLabel aria-hidden>{label}</SelectLabel>
          {options.map(({ value, label }) => <SelectItem key={value} value={value} title={label}>{label}</SelectItem>)}
        </SelectGroup>
      </Fragment>)}
    </SelectContent>
  </Select>;
}

function Outcome({ status }: { status: RequestLogStatus }) {
  return <Badge size="sm" status={statuses[status].tone}>{statuses[status].label}</Badge>;
}

function CallTime({ timestamp }: { timestamp: number }) {
  return timestamp > 0 ? <time dateTime={new Date(timestamp).toISOString()} className="whitespace-nowrap font-mono tabular-nums text-fg-muted">
    {dateTime.format(timestamp)}
  </time> : "—";
}

function TextCell({ value, className }: { value?: string; className?: string }) {
  return <span className={cn("block truncate", className)} title={value}>{value || "—"}</span>;
}

function Target({ call }: { call: RequestLogCall }) {
  const Logo = call.kind === "model" ? getModelProviderIcon(call.service) : undefined;
  const prefix = call.kind === "mcp" && call.service ? `${call.service} / ` : "";
  const target = prefix && call.target.startsWith(prefix) ? call.target.slice(prefix.length) : call.target;
  return <span className="inline-flex max-w-36 items-center gap-1.5 align-middle font-medium text-fg-default">
    {Logo && <Logo aria-hidden size={16} className="shrink-0" />}
    <TextCell value={target} />
  </span>;
}

const callColumns: ColumnDef<CallRow>[] = [
  { accessorKey: "timestamp", header: "时间", size: 138, cell: ({ row }) => <CallTime timestamp={row.original.timestamp} /> },
  { id: "source", header: "来源", size: 96, cell: ({ row }) => sourceLabel(row.original.request) },
  { id: "agentName", header: "智能体", size: 144, cell: ({ row }) => <TextCell value={row.original.request.agentName} className="max-w-36" /> },
  { accessorKey: "kind", header: "事件类型", size: 84, cell: ({ row }) => <Badge size="sm" color={row.original.kind === "model" ? "blue" : "orange"}>
    {kindLabels[row.original.kind]}
  </Badge> },
  { accessorKey: "target", header: "目标", size: 148, cell: ({ row }) => <Target call={row.original} /> },
  { accessorKey: "service", header: "提供方", size: 102, cell: ({ row }) => <TextCell value={row.original.service} className="max-w-24" /> },
  { id: "requestedModel", accessorKey: "requestedModel", header: "请求模型", size: 128,
    cell: ({ row }) => <TextCell value={row.original.requestedModel} className="max-w-28" /> },
  { accessorKey: "summary", header: "内容", size: 160,
    cell: ({ row }) => <TextCell value={row.original.summary} className="max-w-40 text-fg-default" /> },
  { accessorKey: "status", header: "状态", size: 76, cell: ({ row }) => <Outcome status={row.original.status} /> },
  { id: "requestId", header: "Request ID", size: 160,
    cell: ({ row }) => <TextCell value={row.original.request.id} className="max-w-36 font-mono" /> },
  { accessorKey: "costUsd", size: 80, header: () => <span className="block text-right">费用</span>,
    cell: ({ row }) => <span className="block whitespace-nowrap text-right tabular-nums">{formatCost(row.original.costUsd)}</span> },
];
const callColumnsWithoutRequestedModel = callColumns.filter(({ id }) => id !== "requestedModel");

const runColumns: ColumnDef<RunRow>[] = [
  { accessorKey: "startedAt", header: "开始时间", size: 138, cell: ({ row }) => <CallTime timestamp={row.original.startedAt} /> },
  { accessorKey: "title", header: "回答", size: 204, cell: ({ row }) => <TextCell value={row.original.title} className="max-w-48 font-medium text-fg-default" /> },
  { id: "source", header: "来源", size: 96, cell: ({ row }) => sourceLabel(row.original) },
  { accessorKey: "agentName", header: "智能体", size: 144, cell: ({ row }) => <TextCell value={row.original.agentName} className="max-w-36" /> },
  { accessorKey: "outcome", header: "状态", size: 76, cell: ({ row }) => <Outcome status={row.original.outcome} /> },
  { accessorKey: "modelCalls", header: "模型调用", size: 86, cell: ({ row }) => number.format(row.original.modelCalls) },
  { accessorKey: "mcpCalls", header: "MCP 调用", size: 89, cell: ({ row }) => number.format(row.original.mcpCalls) },
  { accessorKey: "tokens", header: "Token", size: 70, cell: ({ row }) => row.original.tokens === undefined ? "—" : number.format(row.original.tokens) },
  { accessorKey: "durationMs", header: "耗时", size: 92, cell: ({ row }) => <span className="whitespace-nowrap tabular-nums">{number.format(row.original.durationMs)} ms</span> },
  { accessorKey: "id", header: "Request ID", size: 160, cell: ({ row }) => <TextCell value={row.original.id} className="max-w-36 font-mono" /> },
  { accessorKey: "costUsd", size: 80, header: () => <span className="block text-right">费用</span>,
    cell: ({ row }) => <span className="block whitespace-nowrap text-right tabular-nums">{formatCost(row.original.costUsd)}</span> },
];

function RequestTable<T extends { id: string }>({ data, columns, label, onOpen }: {
  data: T[]; columns: ColumnDef<T>[]; label: string; onOpen?: (row: T) => void;
}) {
  const { table } = useDataTable({ data, columns, getRowId: ({ id }) => id, initialState: { pagination: { pageSize: 25, pageIndex: 0 } } });
  return <DataTable<T> role="region" aria-label={label} table={table} density="compact" emptyMessage="没有匹配的请求。" showPagination={data.length > 25}
    paginationProps={{ labels: paginationLabels, pageSizeOptions: [25, 50] }} onRowActivate={onOpen && ((row) => onOpen(row.original))} />;
}

function LogSummary({ statuses }: { statuses: readonly RequestLogStatus[] }) {
  return <div className="flex flex-wrap items-center gap-2 text-label text-fg-muted">
    <span className="mr-1">显示 {number.format(statuses.length)} 条</span>
    <Badge size="sm" status="danger" variant="strong">错误 {statuses.filter((status) => status === "failed").length}</Badge>
    <Badge size="sm" status="warning" variant="strong">降级 {statuses.filter((status) => status === "degraded").length}</Badge>
    <span className="ml-1 text-fg-subtle">按时间倒序</span>
  </div>;
}

function trendBuckets(calls: readonly RequestLogCall[], range: TimeRangeHistogramRange) {
  const bucketCount = 60;
  const interval = (range.end - range.start) / bucketCount;
  const buckets = Array.from({ length: bucketCount }, (_, index) => {
    const start = range.start + index * interval;
    return { start, end: range.start + (index + 1) * interval, label: shortDate.format(start), model: 0, mcp: 0 };
  });
  for (const { timestamp, kind } of calls) {
    if (timestamp < range.start || timestamp > range.end) continue;
    const index = Math.min(bucketCount - 1, Math.floor((timestamp - range.start) / interval));
    buckets[index][kind]++;
  }
  return buckets;
}

export function ConnectRequestLog({ title, onTraceOpen }: { title: string; onTraceOpen?: OpenTrace }) {
  const scope = useMockScope();
  const { search: Search } = useIcons();
  const requests = useMockCollection<ConnectRequestLogEntry>(connectRequestsPath);
  const [view, setView] = useState<"calls" | "runs">("calls");
  const [range, setRange] = useState("all");
  const [customRange, setCustomRange] = useState<TimeRangeHistogramRange>();
  const [source, setSource] = useState("all");
  const [kind, setKind] = useState("all");
  const [status, setStatus] = useState("all");
  const [billing, setBilling] = useState("all");
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [now] = useState(Date.now);

  const { runs, calls, historyRange, billingOptions, sources } = useMemo(() => {
    const runs = (requests.data ?? []).map(summarizeRun).sort((a, b) => b.startedAt - a.startedAt);
    const calls = runs.flatMap((request) => request.calls.map((call): CallRow => ({ ...call, request })))
      .sort((a, b) => b.timestamp - a.timestamp);
    const end = Math.max(now, calls[0]?.timestamp ?? 0);
    const earliest = calls.at(-1)?.timestamp;
    return {
      runs, calls,
      historyRange: { start: Math.min(end - 60 * day, earliest && earliest > 0 ? earliest : end), end },
      billingOptions: [...new Set(runs.map((run) => run.billingAttribution || unrecorded))].sort(),
      sources: sourceFilters(runs),
    };
  }, [now, requests.data]);
  const period = timeRanges.find(({ value }) => value === range);
  const windowRange = range === "custom" && customRange ? customRange
    : { start: period?.days ? historyRange.end - period.days * day : historyRange.start, end: historyRange.end };
  const rangeLabel = range === "custom" ? formatRange(windowRange) : period?.label;
  const matchesTime = (timestamp: number) => timestamp >= windowRange.start && timestamp <= windowRange.end;
  const term = query.trim().toLowerCase();
  const sourceValue = [...sources.options, ...sources.groups.flatMap(({ options }) => options)]
    .some(({ value }) => value === source) ? source : "all";
  const matchesRequest = (request: RunRow) =>
    (sourceValue === "all" || requestSource(request) === sourceValue || agentSourceValue(request) === sourceValue)
    && (billing === "all" || (request.billingAttribution || unrecorded) === billing);
  const matchesQuery = (request: RunRow, call?: RequestLogCall) => !term ||
    [request.id, request.traceId, request.title, request.path, sourceLabel(request), request.agentName, call?.id, call?.target, call?.summary, call?.service]
      .join(" ").toLowerCase().includes(term);
  const matchedCalls = calls.filter((call) => (kind === "all" || kind === call.kind)
    && (status === "all" || status === call.status) && matchesRequest(call.request) && matchesQuery(call.request, call));
  const matchedRuns = runs.filter((run) => (status === "all" || status === run.outcome) && matchesRequest(run)
    && (matchesQuery(run) || run.calls.some((call) => matchesQuery(run, call))));
  const visibleCalls = matchedCalls.filter(({ timestamp }) => matchesTime(timestamp));
  const visibleRuns = matchedRuns.filter(({ startedAt }) => matchesTime(startedAt));
  const visibleCallColumns = calls.some(({ requestedModel }) => requestedModel) ? callColumns : callColumnsWithoutRequestedModel;
  const buckets = calls.length ? trendBuckets(view === "calls" ? matchedCalls : matchedRuns.flatMap(({ calls }) => calls), historyRange) : [];
  const selectedRun = selection && runs.find(({ id }) => id === selection.requestId);
  const selectedCall = selectedRun && selectedRun.calls.find(({ id }) => id === selection?.callId);
  const detail = selectedCall || selectedRun;

  async function openTrace(trigger: HTMLButtonElement) {
    if (!selectedRun || !selectedRun.traceId || !onTraceOpen) return;
    try {
      const trace = await mockRequest<WorkspaceTrace>(`connect/traces/${encodeURIComponent(selectedRun.traceId)}`, { scope });
      setSelection(null);
      onTraceOpen(trace, trigger);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "无法加载链路。");
    }
  }

  return <WorkspaceSurface title={title} bodyClassName="pb-16">
    {requests.isError ? <WorkspaceLoadState error={requests.error} onRetry={() => void requests.refetch()} />
      : requests.isPending ? <WorkspaceLoadState loadingLabel="正在加载请求日志…" onRetry={() => void requests.refetch()} /> : <>
        <Tabs className="@container flex min-w-0 flex-col gap-4" color="neutral" variant="segment" value={view} onValueChange={(value) => setView(value === "runs" ? "runs" : "calls")}>
          <TabsList aria-label="请求日志视图">
            <TabItem value="calls" label="按调用" />
            <TabItem value="runs" label="按回答" />
          </TabsList>
          <div aria-label="请求筛选" role="toolbar" className={`grid min-w-0 gap-3 @sm:grid-cols-2 @2xl:grid-cols-3 ${view === "calls" ? "@5xl:grid-cols-6" : "@5xl:grid-cols-5"}`}>
            <Filter label="时间范围" value={range} onChange={setRange}
              options={range === "custom" ? [...timeRanges, { value: "custom", label: "自定义范围" }] : timeRanges} />
            <Filter label="来源" value={sourceValue} onChange={setSource} options={sources.options} groups={sources.groups} />
            {view === "calls" && <Filter label="调用类型" value={kind} onChange={setKind} options={[
              { value: "all", label: "全部类型" }, { value: "model", label: "模型" }, { value: "mcp", label: "MCP" },
            ]} />}
            <Filter label="状态" value={status} onChange={setStatus} options={[
              { value: "all", label: "全部状态" }, ...Object.entries(statuses).map(([value, { label }]) => ({ value, label })),
            ]} />
            <Filter label="计费归属" value={billing} onChange={setBilling} options={[
              { value: "all", label: "全部归属" }, ...billingOptions.map((label) => ({ value: label, label })),
            ]} />
            <InputGroup className="min-w-0 w-full border-border hover:border-border" size="md">
              <InputGroupAddon className="pr-2"><Search aria-hidden size={16} /></InputGroupAddon>
              <InputGroupInput aria-label="搜索请求" className="h-full min-h-0" placeholder="搜索 ID、模型或内容"
                value={query} onChange={(event) => setQuery(event.target.value)} />
            </InputGroup>
          </div>
          <Container>
            <ContainerHeader className="flex-wrap gap-3 px-4 py-2">
              <h2 className="text-body font-medium text-fg-default">调用趋势</h2>
              <div className="flex flex-wrap items-center gap-3 text-label text-fg-muted">
                {trendSeries.map(({ dataKey, color, label }) => <span key={dataKey} className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="size-2 rounded-sm" style={{ backgroundColor: color }} />{label}
                </span>)}
                <span>{rangeLabel}</span>
              </div>
            </ContainerHeader>
            <ContainerBody className="p-3">
              <TimeRangeHistogram ariaLabel="调用趋势时间范围" data={buckets} series={trendSeries} value={windowRange}
                formatRange={formatRange} formatValue={(value) => `${number.format(value)} 次`}
                emptyContent="暂无调用趋势。" instruction="拖动选区筛选时间"
                rangeStartLabel={shortDate.format(historyRange.start)} rangeEndLabel={shortDate.format(historyRange.end)}
                onValueChange={(nextRange) => { setCustomRange(nextRange); setRange("custom"); }} />
            </ContainerBody>
          </Container>
          <TabPanel value="calls" className="space-y-3">
            <LogSummary statuses={visibleCalls.map(({ status }) => status)} />
            <RequestTable data={visibleCalls} columns={visibleCallColumns} label="按调用请求日志"
              onOpen={(call) => setSelection({ requestId: call.request.id, callId: call.id })} />
          </TabPanel>
          <TabPanel value="runs" className="space-y-3">
            <LogSummary statuses={visibleRuns.map(({ outcome }) => outcome)} />
            <RequestTable data={visibleRuns} columns={runColumns} label="按回答请求日志"
              onOpen={(run) => setSelection({ requestId: run.id })} />
          </TabPanel>
        </Tabs>
        <Dialog open={Boolean(selectedRun)} onOpenChange={(open) => { if (!open) setSelection(null); }}>
          {selectedRun && <DialogContent size="lg" className="max-h-[80svh] overflow-y-auto" closeButtonLabel="关闭请求详情">
            <DialogHeader>
              <DialogTitle>{selectedCall ? "调用详情" : "回答详情"}</DialogTitle>
              <DialogDescription className="break-all font-mono">{selectedRun.id}</DialogDescription>
            </DialogHeader>
            <DetailList>
              {([
                [selectedCall ? "目标" : "回答", selectedCall?.target ?? selectedRun.title],
                ["状态", <Outcome key="status" status={selectedCall?.status ?? selectedRun.outcome} />],
                ["来源", sourceLabel(selectedRun)],
                ["智能体", selectedRun.agentName ?? "—"],
                ["计费归属", selectedRun.billingAttribution || unrecorded],
                ["时间", <CallTime key="time" timestamp={selectedCall?.timestamp ?? selectedRun.startedAt} />],
                ["耗时", detail?.durationMs === undefined ? "—" : `${number.format(detail.durationMs)} ms`],
                ["Token", detail?.tokens === undefined ? "—" : number.format(detail.tokens)],
                ["费用", formatCost(detail?.costUsd)],
              ] satisfies [string, ReactNode][]).map(([label, value]) => <DetailListItem key={label}>
                <DetailListLabel>{label}</DetailListLabel><DetailListValue>{value}</DetailListValue>
              </DetailListItem>)}
            </DetailList>
            {!selectedCall && <RequestTable data={selectedRun.calls.map((call) => ({ ...call, request: selectedRun }))}
              columns={visibleCallColumns} label="回答包含的调用" />}
            {onTraceOpen && selectedRun.traceId && <Button variant="tertiary" size="sm" onClick={(event) => void openTrace(event.currentTarget)}>查看 Trace</Button>}
          </DialogContent>}
        </Dialog>
      </>}
  </WorkspaceSurface>;
}
