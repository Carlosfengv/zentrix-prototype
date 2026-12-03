"use client";

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ColumnDef, VisibilityState } from "@tanstack/react-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge, type BadgeStatus } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { chartColor, chartStatusColors } from "@/components/ui/chart-primitives";
import { CodeBlock } from "@/components/ui/code-block";
import { DataTable, DataTableColumnHeader, DataTableViewOptions, useDataTable, type DataTableControlLabels } from "@/components/ui/data-table";
import { DetailList, DetailListItem, DetailListLabel, DetailListValue } from "@/components/ui/detail-list";
import { InputCopy } from "@/components/ui/input-copy";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger } from "@/components/ui/select";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { TimeRangeHistogram, type TimeRangeHistogramRange, type TimeRangeHistogramSeries } from "@/components/ui/time-range-histogram";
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

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

const fullDateTime = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3,
  hourCycle: "h23", timeZone: "Asia/Shanghai",
});
const rangeDateTime = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Shanghai",
});
const timeMsOnly = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3, hourCycle: "h23", timeZone: "Asia/Shanghai",
});
const monthDay = new Intl.DateTimeFormat("en-CA", { month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai" });
const dayKeyFormat = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Shanghai" });
const shortDate = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", timeZone: "Asia/Shanghai" });
const shortHour = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Shanghai" });
const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 });
const compactNumber = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

const statuses = {
  success: { label: "成功", tone: "success" },
  failed: { label: "失败", tone: "danger" },
  degraded: { label: "已降级", tone: "warning" },
  cancelled: { label: "已取消", tone: "neutral" },
} satisfies Record<RequestLogStatus, { label: string; tone: BadgeStatus }>;

const kindLabels = { model: "MODEL", mcp: "MCP" } as const;
const sourceLabels = { works: "Works", "external-agent": "接入 Agent", gateway: "网关" } as const;
const sourceTypes = ["works", "external-agent", "gateway"] as const;

const timeRanges = [
  { value: "day", label: "最近 24 小时", days: 1 },
  { value: "week", label: "最近 7 天", days: 7 },
  { value: "month", label: "最近 30 天", days: 30 },
  { value: "all", label: "全部时间", days: 0 },
] as const;

const statusTrendSeries: TimeRangeHistogramSeries[] = [
  { dataKey: "normal", label: "正常", color: chartColor(1), inactiveColor: "var(--surface-raised)" },
  { dataKey: "degraded", label: "降级", color: chartStatusColors.warning, inactiveColor: "var(--surface-raised)" },
  { dataKey: "failed", label: "失败", color: chartStatusColors.danger, inactiveColor: "var(--surface-raised)" },
];

const kindTrendSeries: TimeRangeHistogramSeries[] = [
  { dataKey: "model", label: "MODEL", color: chartColor(1), inactiveColor: "var(--surface-raised)" },
  { dataKey: "mcp", label: "MCP", color: chartColor(2), inactiveColor: "var(--surface-raised)" },
];

const paginationLabels = {
  rowsPerPage: "每页行数", firstPage: "第一页", previousPage: "上一页", nextPage: "下一页", lastPage: "最后一页",
  pageSummary: (page: number, total: number) => `第 ${page} / ${total} 页`,
};

const tableControlLabels: DataTableControlLabels = {
  ascending: "升序排列",
  descending: "降序排列",
  resetSorting: "恢复默认排序",
  hideColumn: "隐藏此列",
  customizeColumns: "自定义列",
  dragToReorder: "拖拽排序或勾选显示列",
  reorderAndToggle: "自定义显示列与顺序",
  reorderColumn: (title) => `调整 ${title} 列顺序`,
  showColumn: (title) => `显示 ${title} 列`,
};

const copyLabels = {
  copy: "复制", copyToClipboard: "复制 Request ID", copied: "已复制", failed: "复制失败", copyFailed: "复制失败",
};

const codeBlockMessages = {
  copy: "复制 JSON", copied: "已复制", copyFailed: "复制失败", wrap: "自动换行", scroll: "横向滚动",
};

const unrecorded = "未记录";

function formatRange({ start, end }: TimeRangeHistogramRange) {
  return `${rangeDateTime.format(start)} 至 ${rangeDateTime.format(end)}`;
}

function formatDuration(value?: number) {
  if (value === undefined || !Number.isFinite(value)) return "—";
  if (value >= 1000) return `${(value / 1000).toFixed(value >= 10_000 ? 1 : 2)}s`;
  return `${Math.round(value)}ms`;
}

function formatCost(value?: number) {
  if (value === undefined || !Number.isFinite(value)) return "—";
  return `$${value.toFixed(value > 0 && value < 0.01 ? 4 : 3)}`;
}

function formatTokens(value?: number) {
  if (value === undefined || !Number.isFinite(value)) return "—";
  return value >= 1000 ? compactNumber.format(value) : number.format(value);
}

function formatBucketStep(intervalMs: number) {
  if (intervalMs < hour) return `每柱 ${Math.max(1, Math.round(intervalMs / minute))} 分钟`;
  if (intervalMs < day) {
    const hours = intervalMs / hour;
    return `每柱 ${hours >= 2 ? Math.round(hours) : hours.toFixed(1)} 小时`;
  }
  return `每柱 ${Math.max(1, Math.round(intervalMs / day))} 天`;
}

function percentile95(values: readonly (number | undefined)[]) {
  const valid = values.filter((v): v is number => v !== undefined && Number.isFinite(v)).sort((a, b) => a - b);
  if (!valid.length) return undefined;
  return valid[Math.min(valid.length - 1, Math.floor(valid.length * 0.95))];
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
  const failedCall = request.calls.find(({ status }) => status === "failed");
  const degradedCall = request.calls.find(({ status }) => status === "degraded");
  const firstTtft = request.calls.find(({ ttftMs }) => ttftMs !== undefined)?.ttftMs;
  return {
    ...request,
    outcome,
    modelCalls,
    mcpCalls: request.calls.length - modelCalls,
    tokens: usageTotal(request.calls, "tokens"),
    costUsd: usageTotal(request.calls, "costUsd"),
    ttftMs: firstTtft,
    errorCode: failedCall?.errorCode,
    errorMessage: failedCall?.errorMessage,
    degradedFrom: degradedCall?.requestedModel,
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

function CompactSelect({ label, value, options, groups, onChange, className }: {
  label: string; value: string; options: readonly FilterOption[]; groups?: readonly FilterGroup[]; onChange: (value: string) => void; className?: string;
}) {
  return <Select size="md" value={value} onValueChange={onChange}>
    <SelectTrigger aria-label={label} className={cn("w-auto min-w-0 max-w-48", className)} />
    <SelectContent>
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

function StatusBadge({ status, httpStatus }: { status: RequestLogStatus; httpStatus?: number }) {
  const showCode = httpStatus !== undefined && ((status === "failed" && httpStatus >= 400) || (status === "success" && httpStatus === 200));
  const text = status === "failed" && showCode ? `${httpStatus} ${statuses[status].label}` : statuses[status].label;
  return <Badge size="sm" status={statuses[status].tone} className="font-mono">{text}</Badge>;
}

function KindBadge({ kind }: { kind: "model" | "mcp" }) {
  return <Badge size="sm" status={kind === "model" ? "info" : "neutral"} className="min-w-13 justify-center font-mono tracking-wide">
    {kindLabels[kind]}
  </Badge>;
}

function LogTimestamp({ timestamp, status, anchorDayKey }: { timestamp: number; status: RequestLogStatus; anchorDayKey: string }) {
  const marker = status === "failed" ? "bg-danger-strong" : status === "degraded" ? "bg-warning-strong" : "bg-transparent";
  if (timestamp <= 0) return <span className="block font-mono text-fg-subtle">—</span>;
  const sameDay = dayKeyFormat.format(timestamp) === anchorDayKey;
  return <div className="flex items-center gap-2 whitespace-nowrap font-mono tabular-nums" title={fullDateTime.format(timestamp)}>
    <span aria-hidden className={cn("h-4 w-0.5 shrink-0 rounded-full", marker)} />
    <time dateTime={new Date(timestamp).toISOString()} className="text-fg-muted">
      {!sameDay && <span className="mr-1.5 text-fg-subtle">{monthDay.format(timestamp)}</span>}
      {timeMsOnly.format(timestamp)}
    </time>
  </div>;
}

function AgentSourceCell({ request }: { request: RunRow }) {
  const { brain: Brain, rocket: Rocket, globe: Globe } = useIcons();
  const src = requestSource(request);
  const Icon = src === "works" ? Brain : src === "external-agent" ? Rocket : Globe;
  const agent = request.agentName || sourceLabel(request);
  const suffix = request.agentName ? `/${sourceLabel(request)}` : "";
  return <div className="flex min-w-0 max-w-60 items-center gap-1.5" title={`${agent} ${suffix}`}>
    <Icon aria-hidden size={15} className="block shrink-0 text-fg-subtle" />
    <span className="min-w-0 truncate text-fg-default">{agent}</span>
    {suffix && <span className="shrink-0 font-mono text-fg-subtle">{suffix}</span>}
  </div>;
}

function CallTargetCell({ call }: { call: RequestLogCall }) {
  const { layers: Layers } = useIcons();
  const Logo = call.kind === "model" ? getModelProviderIcon(call.service) : undefined;
  const prefix = call.kind === "mcp" && call.service ? `${call.service} / ` : "";
  const target = prefix && call.target.startsWith(prefix) ? call.target.slice(prefix.length) : call.target;
  const detailText = call.status === "failed"
    ? (call.errorMessage ?? call.summary)
    : call.status === "degraded" && call.requestedModel
      ? `降级自 ${call.requestedModel}`
      : call.summary;
  const detailTone = call.status === "failed" ? "text-fg-danger" : call.status === "degraded" ? "text-fg-warning" : "text-fg-subtle";
  return <div className="flex min-w-0 max-w-xl items-center gap-1.5" title={[target, call.service, detailText].filter(Boolean).join(" · ")}>
    {Logo ? <Logo aria-hidden size={16} className="block shrink-0" /> : <Layers aria-hidden size={15} className="block shrink-0 text-fg-subtle" />}
    <span className="shrink-0 font-mono font-medium text-fg-default">{target}</span>
    {call.service && <span className="shrink-0 font-mono text-fg-subtle">· {call.service}</span>}
    {detailText && <span className={cn("min-w-0 truncate", detailTone)}>· {detailText}</span>}
  </div>;
}

function LatencyCell({ durationMs, ttftMs }: { durationMs?: number; ttftMs?: number }) {
  const slow = durationMs !== undefined && durationMs >= 3000;
  return <span className="block whitespace-nowrap text-right font-mono tabular-nums">
    <span className={slow ? "text-fg-warning" : "text-fg-default"}>{formatDuration(durationMs)}</span>
    <span className="text-fg-subtle"> / </span>
    <span className="text-fg-muted">{formatDuration(ttftMs)}</span>
  </span>;
}

function UsageCell({ tokens, costUsd }: { tokens?: number; costUsd?: number }) {
  if (tokens === undefined && costUsd === undefined) {
    return <span className="block text-right font-mono text-fg-subtle">—</span>;
  }
  return <span className="block whitespace-nowrap text-right font-mono tabular-nums" title={tokens !== undefined ? `${number.format(tokens)} tokens` : undefined}>
    {tokens !== undefined && <span className="text-fg-subtle">{formatTokens(tokens)} · </span>}
    <span className="text-fg-muted">{formatCost(costUsd)}</span>
  </span>;
}

function trendBuckets(calls: readonly RequestLogCall[], range: TimeRangeHistogramRange) {
  const bucketCount = 56;
  const span = Math.max(1, range.end - range.start);
  const interval = span / bucketCount;
  const labelFormat = span <= 2 * day ? shortHour : shortDate;
  const buckets = Array.from({ length: bucketCount }, (_, index) => {
    const start = range.start + index * interval;
    return {
      start,
      end: range.start + (index + 1) * interval,
      label: labelFormat.format(start),
      normal: 0,
      degraded: 0,
      failed: 0,
      model: 0,
      mcp: 0,
    };
  });
  for (const { timestamp, kind, status } of calls) {
    if (timestamp < range.start || timestamp > range.end) continue;
    const index = Math.min(bucketCount - 1, Math.floor((timestamp - range.start) / interval));
    const bucket = buckets[index];
    bucket[kind]++;
    if (status === "failed") bucket.failed++;
    else if (status === "degraded") bucket.degraded++;
    else bucket.normal++;
  }
  return { buckets, interval };
}

function buildInspectorJson(run: RunRow, call?: RequestLogCall) {
  if (call) {
    return JSON.stringify({
      requestId: run.id,
      callId: call.id,
      traceId: run.traceId ?? null,
      timestamp: call.timestamp > 0 ? new Date(call.timestamp).toISOString() : null,
      kind: call.kind,
      status: call.status,
      httpStatus: call.httpStatus ?? run.status,
      source: requestSource(run),
      agent: run.agentName ?? null,
      workspaceId: run.workspaceId ?? null,
      billingAttribution: run.billingAttribution ?? null,
      target: call.target,
      requestedModel: call.requestedModel ?? null,
      provider: call.service ?? null,
      path: `${run.method} ${run.path}`,
      metrics: {
        durationMs: call.durationMs ?? null,
        ttftMs: call.ttftMs ?? null,
        tokens: call.tokens ?? null,
        costUsd: call.costUsd ?? null,
      },
      ...(call.errorCode || call.errorMessage ? { error: { code: call.errorCode ?? null, message: call.errorMessage ?? null } } : {}),
      summary: call.summary,
    }, null, 2);
  }
  return JSON.stringify({
    requestId: run.id,
    traceId: run.traceId ?? null,
    startedAt: run.startedAt > 0 ? new Date(run.startedAt).toISOString() : null,
    status: run.outcome,
    httpStatus: run.status,
    source: requestSource(run),
    agent: run.agentName ?? null,
    workspaceId: run.workspaceId ?? null,
    billingAttribution: run.billingAttribution ?? null,
    path: `${run.method} ${run.path}`,
    title: run.title,
    metrics: {
      durationMs: run.durationMs,
      ttftMs: run.ttftMs ?? null,
      modelCalls: run.modelCalls,
      mcpCalls: run.mcpCalls,
      tokens: run.tokens ?? null,
      costUsd: run.costUsd ?? null,
    },
    ...(run.errorCode || run.errorMessage ? { error: { code: run.errorCode ?? null, message: run.errorMessage ?? null } } : {}),
  }, null, 2);
}

export function ConnectRequestLog({ title, onTraceOpen }: { title: string; onTraceOpen?: OpenTrace }) {
  const scope = useMockScope();
  const {
    search: Search,
    x: Close,
    "rotate-ccw": Refresh,
    "chevron-up": ChevronUp,
    "chevron-down": ChevronDown,
    clock: Clock,
  } = useIcons();
  const requests = useMockCollection<ConnectRequestLogEntry>(connectRequestsPath);

  const [view, setView] = useState<"calls" | "runs">("calls");
  const [range, setRange] = useState("week");
  const [customRange, setCustomRange] = useState<TimeRangeHistogramRange>();
  const [trendMode, setTrendMode] = useState<"status" | "kind">("status");
  const [showTrend, setShowTrend] = useState(true);
  const [source, setSource] = useState("all");
  const [kind, setKind] = useState("all");
  const [status, setStatus] = useState("all");
  const [billing, setBilling] = useState("all");
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [inspectorTab, setInspectorTab] = useState<"overview" | "raw">("overview");
  const [callColumnVisibility, setCallColumnVisibility] = useState<VisibilityState>({
    requestId: false,
    billingAttribution: false,
    requestedModel: false,
  });
  const [runColumnVisibility, setRunColumnVisibility] = useState<VisibilityState>({
    id: false,
    billingAttribution: false,
  });

  const { runs, calls, latestTimestamp, earliestTimestamp, billingOptions, sources } = useMemo(() => {
    const runs = (requests.data ?? []).map(summarizeRun).sort((a, b) => b.startedAt - a.startedAt);
    const calls = runs.flatMap((request) => request.calls.map((call): CallRow => ({ ...call, request })))
      .sort((a, b) => b.timestamp - a.timestamp);
    const validTimestamps = calls.map(({ timestamp }) => timestamp).filter((ts) => ts > 0);
    const latestTimestamp = validTimestamps[0] ?? Date.now();
    const earliestTimestamp = validTimestamps.at(-1) ?? latestTimestamp - 7 * day;
    return {
      runs,
      calls,
      latestTimestamp,
      earliestTimestamp,
      billingOptions: [...new Set(runs.map((run) => run.billingAttribution || unrecorded))].sort(),
      sources: sourceFilters(runs),
    };
  }, [requests.data]);

  const anchorDayKey = useMemo(() => dayKeyFormat.format(latestTimestamp), [latestTimestamp]);

  const presetPeriod = timeRanges.find(({ value }) => value === range);
  const chartRange = useMemo<TimeRangeHistogramRange>(() => {
    if (range === "all") {
      return { start: Math.min(earliestTimestamp, latestTimestamp - day), end: latestTimestamp };
    }
    const days = presetPeriod?.days ?? 7;
    return { start: latestTimestamp - days * day, end: latestTimestamp };
  }, [earliestTimestamp, latestTimestamp, presetPeriod?.days, range]);

  const windowRange = range === "custom" && customRange ? customRange : chartRange;
  const rangeLabel = range === "custom" ? formatRange(windowRange) : presetPeriod?.label ?? "最近 7 天";

  const matchesTime = (timestamp: number) => timestamp >= windowRange.start && timestamp <= windowRange.end;
  const term = query.trim().toLowerCase();
  const sourceValue = [...sources.options, ...sources.groups.flatMap(({ options }) => options)]
    .some(({ value }) => value === source) ? source : "all";

  const matchesRequest = (request: RunRow) =>
    (sourceValue === "all" || requestSource(request) === sourceValue || agentSourceValue(request) === sourceValue)
    && (billing === "all" || (request.billingAttribution || unrecorded) === billing);

  const matchesQuery = (request: RunRow, call?: RequestLogCall) => !term ||
    [
      request.id, request.traceId, request.title, request.path, sourceLabel(request), request.agentName,
      call?.id, call?.target, call?.requestedModel, call?.summary, call?.service, call?.errorCode, call?.errorMessage,
      call?.httpStatus !== undefined ? String(call.httpStatus) : "",
    ].join(" ").toLowerCase().includes(term);

  const matchedCalls = useMemo(() => calls.filter((call) =>
    (kind === "all" || kind === call.kind)
    && (status === "all" || status === call.status)
    && matchesRequest(call.request)
    && matchesQuery(call.request, call)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [calls, kind, status, sourceValue, billing, term]);

  const matchedRuns = useMemo(() => runs.filter((run) =>
    (status === "all" || status === run.outcome)
    && matchesRequest(run)
    && (matchesQuery(run) || run.calls.some((call) => matchesQuery(run, call)))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [runs, status, sourceValue, billing, term]);

  const visibleCalls = useMemo(() => matchedCalls.filter(({ timestamp }) => matchesTime(timestamp)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [matchedCalls, windowRange.start, windowRange.end]);
  const visibleRuns = useMemo(() => matchedRuns.filter(({ startedAt }) => matchesTime(startedAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [matchedRuns, windowRange.start, windowRange.end]);

  const { buckets, interval: bucketInterval } = useMemo(() => {
    const sourceCalls = view === "calls" ? matchedCalls : matchedRuns.flatMap(({ calls }) => calls);
    return calls.length ? trendBuckets(sourceCalls, chartRange) : { buckets: [], interval: hour };
  }, [calls.length, chartRange, matchedCalls, matchedRuns, view]);

  const activeStatuses = view === "calls" ? visibleCalls.map(({ status }) => status) : visibleRuns.map(({ outcome }) => outcome);
  const failedCount = activeStatuses.filter((item) => item === "failed").length;
  const degradedCount = activeStatuses.filter((item) => item === "degraded").length;
  const p95Latency = useMemo(() => percentile95(
    view === "calls" ? visibleCalls.map(({ durationMs }) => durationMs) : visibleRuns.map(({ durationMs }) => durationMs),
  ), [view, visibleCalls, visibleRuns]);

  const hasActiveFilters = sourceValue !== "all" || (view === "calls" && kind !== "all") || status !== "all" || billing !== "all" || term.length > 0 || range === "custom";

  function resetFilters() {
    setSource("all");
    setKind("all");
    setStatus("all");
    setBilling("all");
    setQuery("");
    if (range === "custom") {
      setCustomRange(undefined);
      setRange("week");
    }
  }

  const callColumns = useMemo<ColumnDef<CallRow>[]>(() => [
    {
      accessorKey: "timestamp",
      meta: { label: "时间" },
      enableHiding: false,
      size: 184,
      header: ({ column }) => <DataTableColumnHeader column={column} label="时间" labels={tableControlLabels} />,
      cell: ({ row }) => <LogTimestamp timestamp={row.original.timestamp} status={row.original.status} anchorDayKey={anchorDayKey} />,
    },
    {
      accessorKey: "kind",
      meta: { label: "类型" },
      size: 80,
      header: "类型",
      cell: ({ row }) => <div className="flex items-center"><KindBadge kind={row.original.kind} /></div>,
    },
    {
      accessorKey: "status",
      meta: { label: "状态" },
      enableHiding: false,
      size: 108,
      header: "状态",
      cell: ({ row }) => <div className="flex items-center"><StatusBadge status={row.original.status} httpStatus={row.original.httpStatus} /></div>,
    },
    {
      id: "agent",
      accessorFn: (row) => `${row.request.agentName ?? ""} ${sourceLabel(row.request)}`,
      meta: { label: "智能体 · 来源" },
      size: 236,
      header: "智能体 · 来源",
      cell: ({ row }) => <AgentSourceCell request={row.original.request} />,
    },
    {
      accessorKey: "target",
      meta: { label: "调用目标" },
      enableHiding: false,
      size: 340,
      header: "调用目标 (模型 · 供应商 / 摘要)",
      cell: ({ row }) => <CallTargetCell call={row.original} />,
    },
    {
      id: "requestedModel",
      accessorKey: "requestedModel",
      meta: { label: "请求模型" },
      size: 136,
      header: "请求模型",
      cell: ({ row }) => <span className="block max-w-36 truncate font-mono text-fg-muted">{row.original.requestedModel ?? "—"}</span>,
    },
    {
      id: "billingAttribution",
      accessorFn: (row) => row.request.billingAttribution || unrecorded,
      meta: { label: "计费归属" },
      size: 116,
      header: "计费归属",
      cell: ({ row }) => <span className="block max-w-28 truncate text-fg-muted">{row.original.request.billingAttribution || unrecorded}</span>,
    },
    {
      id: "requestId",
      accessorFn: (row) => row.request.id,
      meta: { label: "Request ID" },
      size: 180,
      header: "Request ID",
      cell: ({ row }) => <span className="block max-w-44 truncate font-mono text-fg-subtle" title={row.original.request.id}>{row.original.request.id}</span>,
    },
    {
      accessorKey: "durationMs",
      meta: { label: "耗时 / TTFT" },
      size: 152,
      header: ({ column }) => <div className="flex justify-end"><DataTableColumnHeader column={column} label="耗时 / TTFT" labels={tableControlLabels} /></div>,
      cell: ({ row }) => <LatencyCell durationMs={row.original.durationMs} ttftMs={row.original.ttftMs} />,
    },
    {
      accessorKey: "costUsd",
      meta: { label: "Token · 费用" },
      size: 144,
      header: ({ column }) => <div className="flex justify-end"><DataTableColumnHeader column={column} label="Token · 费用" labels={tableControlLabels} /></div>,
      cell: ({ row }) => <UsageCell tokens={row.original.tokens} costUsd={row.original.costUsd} />,
    },
  ], [anchorDayKey]);

  const runColumns = useMemo<ColumnDef<RunRow>[]>(() => [
    {
      accessorKey: "startedAt",
      meta: { label: "开始时间" },
      enableHiding: false,
      size: 184,
      header: ({ column }) => <DataTableColumnHeader column={column} label="开始时间" labels={tableControlLabels} />,
      cell: ({ row }) => <LogTimestamp timestamp={row.original.startedAt} status={row.original.outcome} anchorDayKey={anchorDayKey} />,
    },
    {
      accessorKey: "outcome",
      meta: { label: "状态" },
      enableHiding: false,
      size: 108,
      header: "状态",
      cell: ({ row }) => <div className="flex items-center"><StatusBadge status={row.original.outcome} httpStatus={row.original.status} /></div>,
    },
    {
      id: "agent",
      accessorFn: (row) => `${row.agentName ?? ""} ${sourceLabel(row)}`,
      meta: { label: "智能体 · 来源" },
      size: 236,
      header: "智能体 · 来源",
      cell: ({ row }) => <AgentSourceCell request={row.original} />,
    },
    {
      accessorKey: "title",
      meta: { label: "回答摘要" },
      enableHiding: false,
      size: 340,
      header: "回答摘要 · 调用组成",
      cell: ({ row }) => {
        const run = row.original;
        return <div className="flex min-w-0 max-w-xl items-center gap-2" title={run.errorMessage ?? run.title}>
          <span className="min-w-0 truncate text-fg-default">{run.title}</span>
          <span className="shrink-0 font-mono text-label text-fg-subtle">{run.modelCalls}M{run.mcpCalls > 0 ? ` · ${run.mcpCalls}MCP` : ""}</span>
          {run.outcome === "failed" && run.errorMessage && <span className="min-w-0 truncate text-fg-danger">· {run.errorMessage}</span>}
        </div>;
      },
    },
    {
      id: "billingAttribution",
      accessorFn: (row) => row.billingAttribution || unrecorded,
      meta: { label: "计费归属" },
      size: 116,
      header: "计费归属",
      cell: ({ row }) => <span className="block max-w-28 truncate text-fg-muted">{row.original.billingAttribution || unrecorded}</span>,
    },
    {
      accessorKey: "id",
      meta: { label: "Request ID" },
      size: 180,
      header: "Request ID",
      cell: ({ row }) => <span className="block max-w-44 truncate font-mono text-fg-subtle" title={row.original.id}>{row.original.id}</span>,
    },
    {
      accessorKey: "durationMs",
      meta: { label: "耗时 / TTFT" },
      size: 152,
      header: ({ column }) => <div className="flex justify-end"><DataTableColumnHeader column={column} label="耗时 / TTFT" labels={tableControlLabels} /></div>,
      cell: ({ row }) => <LatencyCell durationMs={row.original.durationMs} ttftMs={row.original.ttftMs} />,
    },
    {
      accessorKey: "costUsd",
      meta: { label: "Token · 费用" },
      size: 144,
      header: ({ column }) => <div className="flex justify-end"><DataTableColumnHeader column={column} label="Token · 费用" labels={tableControlLabels} /></div>,
      cell: ({ row }) => <UsageCell tokens={row.original.tokens} costUsd={row.original.costUsd} />,
    },
  ], [anchorDayKey]);

  const { table: callTable } = useDataTable({
    data: visibleCalls,
    columns: callColumns,
    getRowId: ({ id }) => id,
    state: { columnVisibility: callColumnVisibility },
    onColumnVisibilityChange: setCallColumnVisibility,
    initialState: { pagination: { pageSize: 25, pageIndex: 0 } },
  });

  const { table: runTable } = useDataTable({
    data: visibleRuns,
    columns: runColumns,
    getRowId: ({ id }) => id,
    state: { columnVisibility: runColumnVisibility },
    onColumnVisibilityChange: setRunColumnVisibility,
    initialState: { pagination: { pageSize: 25, pageIndex: 0 } },
  });

  const selectedRun = selection ? runs.find(({ id }) => id === selection.requestId) : undefined;
  const selectedCall = selectedRun && selection?.callId ? selectedRun.calls.find(({ id }) => id === selection.callId) : undefined;
  const activeRowId = view === "calls" ? (selection?.callId ?? null) : (selection?.requestId ?? null);

  const callRows = callTable.getRowModel().rows;
  const runRows = runTable.getRowModel().rows;
  const visibleSelectionOrder = useMemo<Selection[]>(() => (
    view === "calls"
      ? callRows.map(({ original }) => ({ requestId: original.request.id, callId: original.id }))
      : runRows.map(({ original }) => ({ requestId: original.id }))
  ), [callRows, runRows, view]);

  const currentSelectionIndex = selection
    ? visibleSelectionOrder.findIndex((item) => item.requestId === selection.requestId && item.callId === selection.callId)
    : -1;

  useEffect(() => {
    if (!selection) return;
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) {
        return;
      }
      if (event.key === "Escape") {
        setSelection(null);
      } else if (event.key === "ArrowDown" && currentSelectionIndex >= 0 && currentSelectionIndex < visibleSelectionOrder.length - 1) {
        event.preventDefault();
        setSelection(visibleSelectionOrder[currentSelectionIndex + 1]);
      } else if (event.key === "ArrowUp" && currentSelectionIndex > 0) {
        event.preventDefault();
        setSelection(visibleSelectionOrder[currentSelectionIndex - 1]);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentSelectionIndex, selection, visibleSelectionOrder]);

  async function openTrace(trigger: HTMLButtonElement) {
    if (!selectedRun || !selectedRun.traceId || !onTraceOpen) return;
    try {
      const trace = await mockRequest<WorkspaceTrace>(`connect/traces/${encodeURIComponent(selectedRun.traceId)}`, { scope });
      onTraceOpen(trace, trigger);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "无法加载链路。");
    }
  }

  const inspectorStatus = selectedCall?.status ?? selectedRun?.outcome ?? "success";
  const inspectorHttpStatus = selectedCall?.httpStatus ?? selectedRun?.status;
  const inspectorError = selectedCall?.errorMessage ?? selectedRun?.errorMessage;
  const inspectorErrorCode = selectedCall?.errorCode ?? selectedRun?.errorCode;
  const inspectorDuration = selectedCall?.durationMs ?? selectedRun?.durationMs;
  const inspectorTtft = selectedCall?.ttftMs ?? selectedRun?.ttftMs;
  const inspectorTokens = selectedCall?.tokens ?? selectedRun?.tokens;
  const inspectorCost = selectedCall?.costUsd ?? selectedRun?.costUsd;
  const inspectorJson = useMemo(() => (selectedRun ? buildInspectorJson(selectedRun, selectedCall) : ""), [selectedCall, selectedRun]);

  const titleActions = <div className="flex flex-wrap items-center gap-2">
    <TabsList aria-label="请求日志视图">
      <TabItem value="calls" label="按调用" />
      <TabItem value="runs" label="按回答" />
    </TabsList>
    <Select size="sm" value={range} onValueChange={(next) => { if (next !== "custom") setCustomRange(undefined); setRange(next); }}>
      <SelectTrigger aria-label="时间范围" className="w-auto min-w-0" prefix={<Clock aria-hidden size={14} className="shrink-0 text-fg-subtle" />} />
      <SelectContent>
        {timeRanges.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
        {range === "custom" && <SelectItem value="custom">自定义框选</SelectItem>}
      </SelectContent>
    </Select>
    <Button size="sm" variant="tertiary" onClick={() => setShowTrend((open) => !open)}>
      {showTrend ? "隐藏趋势" : "显示趋势"}
    </Button>
    <Button size="sm" variant="tertiary" iconOnly aria-label="刷新请求日志" onClick={() => void requests.refetch()}>
      <Refresh aria-hidden size={15} />
    </Button>
  </div>;

  return <Tabs
    className="flex h-full min-h-0 min-w-0 flex-col"
    color="default"
    variant="segment"
    value={view}
    onValueChange={(value) => {
      setView(value === "runs" ? "runs" : "calls");
      setSelection(null);
    }}
  >
    <WorkspaceSurface title={title} actions={titleActions} bodyClassName="flex min-h-0 flex-col gap-3 pb-6">
      {requests.isError ? <WorkspaceLoadState error={requests.error} onRetry={() => void requests.refetch()} />
        : requests.isPending ? <WorkspaceLoadState loadingLabel="正在加载请求日志…" onRetry={() => void requests.refetch()} /> : <>
          <div aria-label="请求筛选" role="toolbar" className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <InputGroup className="w-full sm:w-64 lg:w-72 border-border hover:border-border" size="md">
                <InputGroupAddon className="pr-1.5 text-fg-subtle"><Search aria-hidden size={15} /></InputGroupAddon>
                <InputGroupInput
                  aria-label="搜索请求"
                  className="h-full min-h-0"
                  placeholder="搜索模型、MCP、智能体或 ID"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                {query && <InputGroupAddon align="inline-end" className="pl-1">
                  <button
                    type="button"
                    aria-label="清空搜索"
                    onClick={() => setQuery("")}
                    className="inline-flex size-5 items-center justify-center rounded-sm text-fg-subtle hover:bg-hover hover:text-fg-default"
                  >
                    <Close aria-hidden size={13} />
                  </button>
                </InputGroupAddon>}
              </InputGroup>
              <CompactSelect label="来源" value={sourceValue} onChange={setSource} options={sources.options} groups={sources.groups} />
              {view === "calls" && <CompactSelect label="调用类型" value={kind} onChange={setKind} options={[
                { value: "all", label: "全部类型" }, { value: "model", label: "MODEL" }, { value: "mcp", label: "MCP" },
              ]} />}
              <CompactSelect label="状态" value={status} onChange={setStatus} options={[
                { value: "all", label: "全部状态" }, ...Object.entries(statuses).map(([value, { label }]) => ({ value, label })),
              ]} />
              <CompactSelect label="计费归属" value={billing} onChange={setBilling} options={[
                { value: "all", label: "全部归属" }, ...billingOptions.map((label) => ({ value: label, label })),
              ]} />
              {hasActiveFilters && <Button size="md" variant="ghost" onClick={resetFilters}>重置</Button>}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2 font-mono text-label tabular-nums text-fg-muted">
              <span>{number.format(activeStatuses.length)} 条</span>
              <button
                type="button"
                aria-pressed={status === "failed"}
                onClick={() => setStatus((current) => current === "failed" ? "all" : "failed")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-label transition-colors",
                  status === "failed"
                    ? "border-danger-border/40 bg-danger-surface text-fg-danger"
                    : failedCount > 0
                      ? "border-border bg-surface-floating text-fg-danger hover:bg-danger-surface-subtle"
                      : "border-border-subtle bg-surface-base text-fg-subtle hover:bg-hover",
                )}
              >
                <span aria-hidden className={cn("size-1.5 rounded-full", failedCount > 0 ? "bg-danger-strong" : "bg-fg-subtle")} />
                失败 {failedCount}
              </button>
              <button
                type="button"
                aria-pressed={status === "degraded"}
                onClick={() => setStatus((current) => current === "degraded" ? "all" : "degraded")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-label transition-colors",
                  status === "degraded"
                    ? "border-warning-border/40 bg-warning-surface text-fg-warning"
                    : degradedCount > 0
                      ? "border-border bg-surface-floating text-fg-warning hover:bg-warning-surface-subtle"
                      : "border-border-subtle bg-surface-base text-fg-subtle hover:bg-hover",
                )}
              >
                <span aria-hidden className={cn("size-1.5 rounded-full", degradedCount > 0 ? "bg-warning-strong" : "bg-fg-subtle")} />
                降级 {degradedCount}
              </button>
              {p95Latency !== undefined && <span className="hidden text-fg-subtle 2xl:inline">P95 {formatDuration(p95Latency)}</span>}
              {view === "calls"
                ? <DataTableViewOptions table={callTable} labels={tableControlLabels} />
                : <DataTableViewOptions table={runTable} labels={tableControlLabels} />}
            </div>
          </div>

          {showTrend && <section aria-label="调用趋势" className="rounded-xl border border-border bg-surface-floating">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-body font-medium text-fg-default">调用趋势</span>
                <span className="font-mono text-label text-fg-subtle">{formatBucketStep(bucketInterval)}</span>
                <span aria-hidden className="text-border">·</span>
                <span className="font-mono text-label text-fg-muted">{rangeLabel}</span>
                {range === "custom" && <button
                  type="button"
                  onClick={() => { setCustomRange(undefined); setRange("week"); }}
                  className="text-label text-fg-brand hover:underline"
                >
                  清除选区
                </button>}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-label text-fg-muted">
                {(trendMode === "status" ? statusTrendSeries : kindTrendSeries).map(({ dataKey, color, label }) => (
                  <span key={dataKey} className="inline-flex items-center gap-1.5">
                    <span aria-hidden className="size-2 rounded-xs" style={{ backgroundColor: color }} />
                    {label}
                  </span>
                ))}
                <div role="group" aria-label="直方图维度" className="inline-flex rounded-md border border-border-subtle bg-surface-base p-0.5">
                  <button
                    type="button"
                    aria-pressed={trendMode === "status"}
                    onClick={() => setTrendMode("status")}
                    className={cn("rounded-xs px-2 py-0.5 text-label transition-colors", trendMode === "status" ? "bg-surface-floating font-medium text-fg-default shadow-control" : "text-fg-muted hover:text-fg-default")}
                  >
                    按状态
                  </button>
                  <button
                    type="button"
                    aria-pressed={trendMode === "kind"}
                    onClick={() => setTrendMode("kind")}
                    className={cn("rounded-xs px-2 py-0.5 text-label transition-colors", trendMode === "kind" ? "bg-surface-floating font-medium text-fg-default shadow-control" : "text-fg-muted hover:text-fg-default")}
                  >
                    按类型
                  </button>
                </div>
              </div>
            </div>
            <div className="px-3 py-2">
              <TimeRangeHistogram
                ariaLabel="调用趋势时间范围"
                chartClassName="h-14"
                data={buckets}
                series={trendMode === "status" ? statusTrendSeries : kindTrendSeries}
                value={windowRange}
                formatRange={formatRange}
                formatValue={(value) => `${number.format(value)} 次`}
                emptyContent="当前时间范围暂无调用趋势。"
                instruction="拖动选区筛选时间"
                rangeStartLabel={chartRange.end - chartRange.start <= 2 * day ? shortHour.format(chartRange.start) : shortDate.format(chartRange.start)}
                rangeEndLabel={chartRange.end - chartRange.start <= 2 * day ? shortHour.format(chartRange.end) : shortDate.format(chartRange.end)}
                onValueChange={(nextRange) => { setCustomRange(nextRange); setRange("custom"); }}
              />
            </div>
          </section>}

          <div className="flex min-h-0 flex-1 flex-col items-start gap-3 lg:flex-row">
            <div className="min-w-0 flex-1 w-full">
              <TabPanel value="calls">
                <DataTable<CallRow>
                  role="region"
                  aria-label="按调用请求日志"
                  table={callTable}
                  density="compact"
                  className="[&_tbody_tr[data-row-id]]:h-8 [&_tbody_tr[data-row-id]>td]:py-0"
                  stickyHeader
                  scrollAreaMaxHeight={showTrend ? "calc(100dvh - 19.5rem)" : "calc(100dvh - 12rem)"}
                  activeRowId={activeRowId}
                  emptyMessage="没有匹配的调用日志。"
                  showPagination={visibleCalls.length > 25}
                  paginationProps={{ labels: paginationLabels, pageSizeOptions: [25, 50] }}
                  onRowActivate={(row) => setSelection({ requestId: row.original.request.id, callId: row.original.id })}
                />
              </TabPanel>
              <TabPanel value="runs">
                <DataTable<RunRow>
                  role="region"
                  aria-label="按回答请求日志"
                  table={runTable}
                  density="compact"
                  className="[&_tbody_tr[data-row-id]]:h-8 [&_tbody_tr[data-row-id]>td]:py-0"
                  stickyHeader
                  scrollAreaMaxHeight={showTrend ? "calc(100dvh - 19.5rem)" : "calc(100dvh - 12rem)"}
                  activeRowId={activeRowId}
                  emptyMessage="没有匹配的回答日志。"
                  showPagination={visibleRuns.length > 25}
                  paginationProps={{ labels: paginationLabels, pageSizeOptions: [25, 50] }}
                  onRowActivate={(row) => setSelection({ requestId: row.original.id })}
                />
              </TabPanel>
            </div>

            {selectedRun && <aside
              aria-label={selectedCall ? "调用详情面板" : "回答详情面板"}
              className="flex w-full shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-surface-floating lg:w-[400px] xl:w-[440px]"
              style={{ maxHeight: showTrend ? "calc(100dvh - 19.5rem)" : "calc(100dvh - 12rem)" }}
            >
              <div className="flex items-center justify-between gap-2 border-b border-border-subtle px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  {selectedCall
                    ? <KindBadge kind={selectedCall.kind} />
                    : <Badge size="sm" status="neutral" className="font-mono">RUN</Badge>}
                  <StatusBadge status={inspectorStatus} httpStatus={inspectorHttpStatus} />
                  <span className="truncate font-mono text-body font-medium text-fg-default">
                    {selectedCall ? selectedCall.target : selectedRun.title}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    size="xs"
                    variant="tertiary"
                    iconOnly
                    aria-label="上一条日志"
                    disabled={currentSelectionIndex <= 0}
                    onClick={() => currentSelectionIndex > 0 && setSelection(visibleSelectionOrder[currentSelectionIndex - 1])}
                  >
                    <ChevronUp aria-hidden size={14} />
                  </Button>
                  <Button
                    size="xs"
                    variant="tertiary"
                    iconOnly
                    aria-label="下一条日志"
                    disabled={currentSelectionIndex < 0 || currentSelectionIndex >= visibleSelectionOrder.length - 1}
                    onClick={() => currentSelectionIndex >= 0 && currentSelectionIndex < visibleSelectionOrder.length - 1 && setSelection(visibleSelectionOrder[currentSelectionIndex + 1])}
                  >
                    <ChevronDown aria-hidden size={14} />
                  </Button>
                  <Button size="xs" variant="tertiary" iconOnly aria-label="关闭请求详情" onClick={() => setSelection(null)}>
                    <Close aria-hidden size={14} />
                  </Button>
                </div>
              </div>

              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5">
                <InputCopy value={selectedRun.id} labels={copyLabels} />

                {inspectorStatus === "failed" && <Alert status="danger">
                  <AlertTitle className="font-mono">{inspectorErrorCode ?? `HTTP ${inspectorHttpStatus ?? "ERROR"}`}</AlertTitle>
                  <AlertDescription>{inspectorError ?? "请求调用失败，请在链路追踪中查看上游响应详情。"}</AlertDescription>
                </Alert>}

                {inspectorStatus === "degraded" && (selectedCall?.requestedModel || selectedRun.degradedFrom) && <Alert status="warning">
                  <AlertTitle>触发路由降级</AlertTitle>
                  <AlertDescription className="font-mono">
                    {selectedCall?.requestedModel ?? selectedRun.degradedFrom} → {selectedCall?.target ?? selectedRun.model}
                  </AlertDescription>
                </Alert>}

                <div className="grid grid-cols-3 divide-x divide-border-subtle rounded-lg border border-border-subtle bg-surface-raised">
                  <div className="px-2.5 py-2">
                    <div className="text-label text-fg-subtle">耗时 / TTFT</div>
                    <div className="mt-0.5 font-mono text-body font-medium tabular-nums text-fg-default">
                      {formatDuration(inspectorDuration)}
                      <span className="text-fg-subtle"> / {formatDuration(inspectorTtft)}</span>
                    </div>
                  </div>
                  <div className="px-2.5 py-2">
                    <div className="text-label text-fg-subtle">Token</div>
                    <div className="mt-0.5 font-mono text-body font-medium tabular-nums text-fg-default">
                      {inspectorTokens !== undefined ? number.format(inspectorTokens) : "—"}
                    </div>
                  </div>
                  <div className="px-2.5 py-2">
                    <div className="text-label text-fg-subtle">费用</div>
                    <div className="mt-0.5 font-mono text-body font-medium tabular-nums text-fg-default">
                      {formatCost(inspectorCost)}
                    </div>
                  </div>
                </div>

                <Tabs value={inspectorTab} onValueChange={(next) => setInspectorTab(next === "raw" ? "raw" : "overview")} variant="underline" color="default" className="flex flex-col gap-3">
                  <TabsList aria-label="详情视图">
                    <TabItem value="overview" label="概览" />
                    <TabItem value="raw" label="原始日志 JSON" />
                  </TabsList>

                  <TabPanel value="overview" className="space-y-3">
                    <DetailList>
                      {([
                        ["时间", <span key="t" className="font-mono tabular-nums">{fullDateTime.format(selectedCall?.timestamp ?? selectedRun.startedAt)}</span>],
                        ["来源", sourceLabel(selectedRun)],
                        ["智能体", selectedRun.agentName ?? "—"],
                        ["提供方", selectedCall?.service ?? selectedRun.provider ?? "—"],
                        ["接口路径", <span key="p" className="font-mono">{selectedRun.method} {selectedRun.path}</span>],
                        ["计费归属", selectedRun.billingAttribution || unrecorded],
                        ["摘要", selectedCall?.summary ?? selectedRun.title],
                      ] satisfies [string, ReactNode][]).map(([label, value]) => <DetailListItem key={label}>
                        <DetailListLabel>{label}</DetailListLabel>
                        <DetailListValue>{value}</DetailListValue>
                      </DetailListItem>)}
                    </DetailList>

                    {!selectedCall && selectedRun.calls.length > 0 && <div className="space-y-1.5">
                      <div className="text-body font-medium text-fg-muted">包含的调用 ({selectedRun.calls.length})</div>
                      <div className="divide-y divide-border-subtle overflow-hidden rounded-lg border border-border-subtle bg-surface-base">
                        {selectedRun.calls.map((call) => (
                          <button
                            key={call.id}
                            type="button"
                            onClick={() => setSelection({ requestId: selectedRun.id, callId: call.id })}
                            className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left text-body transition-colors hover:bg-hover"
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <KindBadge kind={call.kind} />
                              <span className="truncate font-mono text-fg-default">{call.target}</span>
                            </span>
                            <span className="shrink-0 font-mono tabular-nums text-fg-muted">
                              {formatDuration(call.durationMs)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {agentSourceValue(selectedRun) && <Button size="sm" variant="tertiary" onClick={() => setSource(agentSourceValue(selectedRun) ?? "all")}>
                        仅看此智能体
                      </Button>}
                      <Button size="sm" variant="tertiary" onClick={() => setQuery(selectedRun.id)}>
                        筛选同 Request ID
                      </Button>
                    </div>
                  </TabPanel>

                  <TabPanel value="raw">
                    <CodeBlock
                      file={{ name: `${selectedCall?.id ?? selectedRun.id}.json`, contents: inspectorJson, lang: "json" }}
                      options={{ overflow: "wrap" }}
                      messages={codeBlockMessages}
                    />
                  </TabPanel>
                </Tabs>
              </div>

              {onTraceOpen && selectedRun.traceId && <div className="flex items-center justify-between border-t border-border-subtle bg-surface-raised px-3.5 py-2">
                <span className="truncate font-mono text-label text-fg-subtle">{selectedRun.traceId}</span>
                <Button variant="tertiary" size="sm" onClick={(event) => void openTrace(event.currentTarget)}>
                  查看完整 Trace
                </Button>
              </div>}
            </aside>}
          </div>
        </>}
    </WorkspaceSurface>
  </Tabs>;
}
