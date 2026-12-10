"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { chartColor } from "@/components/ui/chart-primitives";
import { Container, ContainerBody, ContainerHeader } from "@/components/ui/container";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { TimeRangeHistogram, type TimeRangeHistogramRange } from "@/components/ui/time-range-histogram";
import type { ConnectModelRecord } from "@/lib/api/connect-models";
import { connectRequestsPath, type ConnectRequestLogEntry, type RequestLogCall } from "@/lib/api/connect-requests";
import { useMockCollection } from "@/lib/api/hooks";
import { useIcon } from "@/lib/icon-context";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";
import { ModelLogTable } from "./connect-model-log-records";
import { day, formatRange, modelLogRows, shortDate, statuses, timeRanges, trendBuckets, type ModelLogRow } from "./connect-request-log-data";

const kindOptions = [
  { value: "all", label: "全部类型" }, { value: "model", label: "模型" }, { value: "mcp", label: "MCP" },
];
const statusOptions = [{ value: "all", label: "全部状态" }, ...Object.entries(statuses).map(([value, { label }]) => ({ value, label }))];
const trendSeries = [
  { dataKey: "model", label: "模型", color: chartColor(1) },
  { dataKey: "mcp", label: "MCP", color: chartColor(2) },
];

function LogFilter({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return <Select size="md" value={value} onValueChange={onChange}>
    <SelectTrigger aria-label={label} className="w-full min-w-0"
      prefix={<><span>{label}</span><span aria-hidden className="h-4 w-px bg-border" /></>} />
    <SelectContent>{options.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
  </Select>;
}

function matchesSearch({ run, call }: ModelLogRow, term: string) {
  if (!term) return true;
  const matches = (values: (string | number | undefined)[]) => values.some(value => String(value ?? "").toLowerCase().includes(term));
  const matchesCall = (item: RequestLogCall) => matches([
    item.id, item.target, item.requestedModel, item.service, item.summary, item.httpStatus, item.errorCode, item.errorMessage,
  ]);
  return matches([run.id, run.traceId, run.title, run.inputMessage, run.outputMessage, run.credentialName, run.billingAttribution])
    || (call ? matchesCall(call) : run.calls.some(matchesCall));
}

export function ConnectModelCallLog({ model }: { model: ConnectModelRecord }) {
  const requests = useMockCollection<ConnectRequestLogEntry>(connectRequestsPath);
  if (requests.isPending || requests.isError) return <WorkspaceLoadState error={requests.error}
    loadingLabel="正在加载模型调用日志…" onRetry={() => void requests.refetch()} />;
  return <ModelCallLogView model={model} entries={requests.data} />;
}

function ModelCallLogView({ model, entries }: { model: ConnectModelRecord; entries: ConnectRequestLogEntry[] }) {
  const Search = useIcon("search");
  const [view, setView] = useState<"calls" | "runs">("calls");
  const [range, setRange] = useState("day");
  const [customRange, setCustomRange] = useState<TimeRangeHistogramRange>();
  const [kind, setKind] = useState("all");
  const [status, setStatus] = useState("all");
  const [billing, setBilling] = useState("all");
  const [query, setQuery] = useState("");
  const data = useMemo(() => modelLogRows(entries, model), [entries, model]);
  const rows: ModelLogRow[] = data[view];
  const chartRange = useMemo(() => {
    const times = data.runs.flatMap(({ run }) => [run.startedAt, ...run.calls.map(call => call.timestamp)]).filter(time => time > 0);
    const end = times.length ? Math.max(...times) : Date.now();
    const start = range === "all" && times.length ? Math.min(end - day, ...times) : end - 60 * day;
    return { start, end };
  }, [data.runs, range]);
  const preset = timeRanges.find(item => item.value === range) ?? timeRanges[0];
  const selection = customRange ?? (range === "all" ? chartRange : { start: chartRange.end - preset.days * day, end: chartRange.end });
  const billingOptions = useMemo(() => [
    { value: "all", label: "全部计费归属" },
    ...Array.from(new Set(data.runs.map(({ run }) => run.billingAttribution || "未记录"))).sort()
      .map(label => ({ value: label, label })),
  ], [data.runs]);
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return rows.filter(({ run, call }) =>
      (!call || kind === "all" || call.kind === kind)
      && (status === "all" || (call?.status ?? run.outcome) === status)
      && (billing === "all" || (run.billingAttribution || "未记录") === billing)
      && matchesSearch({ run, call }, term));
  }, [rows, kind, status, billing, query]);
  const visible = useMemo(() => filtered.filter(({ run, call }) => {
    const time = call?.timestamp ?? run.startedAt;
    return time >= selection.start && time <= selection.end;
  }), [filtered, selection.start, selection.end]);
  const trend = useMemo(() => rows.length
    ? trendBuckets(filtered.flatMap(({ run, call }) => call ? [call] : run.calls), chartRange).buckets : [],
  [rows.length, filtered, chartRange]);
  const count = (value: string) => visible.filter(({ run, call }) => (call?.status ?? run.outcome) === value).length;

  return <section aria-label="模型调用情况" className="@container w-full min-w-0">
    <Tabs value={view} onValueChange={value => setView(value === "runs" ? "runs" : "calls")} variant="segment" color="neutral">
      <TabsList aria-label="调用日志视角"><TabItem value="calls" label="按调用" /><TabItem value="runs" label="按回答" /></TabsList>
      <TabPanel key={view} value={view} className="mt-4 min-w-0 space-y-4">
        <section aria-label="调用日志筛选" className={`grid gap-3 @sm:grid-cols-2 ${view === "calls"
          ? "@min-[54rem]:grid-cols-[1.15fr_1fr_0.83fr_1.2fr_1fr]" : "@3xl:grid-cols-4"}`}>
          <LogFilter label="时间范围" value={customRange ? "custom" : range}
            options={customRange ? [...timeRanges, { value: "custom", label: "自定义范围" }] : timeRanges}
            onChange={value => { if (value !== "custom") { setCustomRange(undefined); setRange(value); } }} />
          {view === "calls" && <LogFilter label="调用类型" value={kind} options={kindOptions} onChange={setKind} />}
          <LogFilter label="状态" value={status} options={statusOptions} onChange={setStatus} />
          <LogFilter label="计费归属" value={billing} options={billingOptions} onChange={setBilling} />
          <InputGroup className="w-full min-w-0" size="md">
            <InputGroupAddon><Search aria-hidden size={16} /></InputGroupAddon>
            <InputGroupInput aria-label="搜索调用日志" placeholder={view === "calls" ? "搜索调用、Run ID 或模型" : "搜索问题或 Run ID"}
              value={query} onChange={event => setQuery(event.target.value)} />
          </InputGroup>
        </section>
        <Container>
          <ContainerHeader className="flex-wrap gap-3 px-4 py-2">
            <h3 className="text-body font-medium text-fg-default">调用趋势</h3>
            <div className="flex flex-wrap items-center gap-3 text-label text-fg-muted">
              {trendSeries.map(series => <span key={series.dataKey} className="inline-flex items-center gap-1.5">
                <span aria-hidden className="size-2 rounded-sm" style={{ backgroundColor: series.color }} />{series.label}
              </span>)}
              <span>当前：{customRange ? formatRange(customRange) : preset.label}</span>
            </div>
          </ContainerHeader>
          <ContainerBody className="p-3">
            <TimeRangeHistogram ariaLabel="调用趋势时间范围" data={trend} series={trendSeries} value={selection}
              onValueChange={setCustomRange} formatRange={formatRange} formatValue={value => `${value} 次`}
              rangeStartLabel={shortDate.format(chartRange.start)} rangeEndLabel={shortDate.format(chartRange.end)}
              instruction="拖动选区可整体移动" emptyContent="当前模型暂无调用趋势。" />
          </ContainerBody>
        </Container>
        <div className="flex flex-wrap items-center gap-2 text-label text-fg-muted" aria-live="polite">
          <span className="mr-2">显示 {visible.length.toLocaleString("zh-CN")} 条</span>
          <Badge size="sm" status="danger" variant="strong">错误 {count("failed")}</Badge>
          <Badge size="sm" status="warning" variant="strong">降级 {count("degraded")}</Badge>
          <span className="ml-2 text-fg-subtle">{view === "calls" ? "按时间倒序" : "按 Run 聚合"}</span>
        </div>
        <ModelLogTable rows={visible} view={view} emptyMessage={rows.length
          ? view === "calls" ? "没有找到匹配的调用日志。" : "没有找到匹配的回答日志。"
          : "当前模型暂无调用记录。"} />
      </TabPanel>
    </Tabs>
  </section>;
}
