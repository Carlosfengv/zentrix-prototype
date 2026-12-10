import type { BadgeStatus } from "@/components/ui/badge";
import type { TimeRangeHistogramRange } from "@/components/ui/time-range-histogram";
import type { ConnectModelCatalogItem } from "@/lib/api/connect-models";
import type { ConnectRequestLogEntry, RequestLogCall, RequestLogStatus } from "@/lib/api/connect-requests";
import { EMPTY_VALUE } from "@/lib/display-value";

export const day = 86_400_000;
export const shortDate = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", timeZone: "Asia/Shanghai" });
export const shortHour = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Shanghai" });
export const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 });
const compactNumber = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const rangeDateTime = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Shanghai",
});

export const statuses = {
  success: { label: "成功", tone: "success" },
  failed: { label: "失败", tone: "danger" },
  degraded: { label: "已降级", tone: "warning" },
  cancelled: { label: "已取消", tone: "neutral" },
} satisfies Record<RequestLogStatus, { label: string; tone: BadgeStatus }>;

export const timeRanges = [
  { value: "day", label: "最近 24 小时", days: 1 },
  { value: "week", label: "最近 7 天", days: 7 },
  { value: "month", label: "最近 30 天", days: 30 },
  { value: "all", label: "全部时间", days: 0 },
] as const;

export const paginationLabels = {
  rowsPerPage: "每页行数", firstPage: "第一页", previousPage: "上一页", nextPage: "下一页", lastPage: "最后一页",
  pageSummary: (page: number, total: number) => `第 ${page} / ${total} 页`,
};

export function formatRange({ start, end }: TimeRangeHistogramRange) {
  return `${rangeDateTime.format(start)} 至 ${rangeDateTime.format(end)}`;
}

export function formatDuration(value?: number) {
  if (value === undefined || !Number.isFinite(value)) return EMPTY_VALUE;
  if (value >= 1000) return `${(value / 1000).toFixed(value >= 10_000 ? 1 : 2)}s`;
  return `${Math.round(value)}ms`;
}

export function formatCost(value?: number) {
  if (value === undefined || !Number.isFinite(value)) return EMPTY_VALUE;
  return `$${value.toFixed(value > 0 && value < 0.01 ? 4 : 3)}`;
}

export function formatTokens(value?: number) {
  if (value === undefined || !Number.isFinite(value)) return EMPTY_VALUE;
  return value >= 1000 ? compactNumber.format(value) : number.format(value);
}

function usageTotal(calls: readonly RequestLogCall[], key: "tokens" | "costUsd") {
  const values = calls.flatMap((call) => call[key] === undefined ? [] : [call[key]]);
  return values.length ? values.reduce((total, value) => total + value, 0) : undefined;
}

export function summarizeRun(request: ConnectRequestLogEntry) {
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

export type RunRow = ReturnType<typeof summarizeRun>;

export type ModelLogRow = { run: RunRow; call?: RequestLogCall };

export function modelLogRows(entries: readonly ConnectRequestLogEntry[], model: Pick<ConnectModelCatalogItem, "id" | "modelId" | "name">) {
  const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, "-");
  const ids = [model.id, model.modelId].filter((id): id is string => Boolean(id)).map(normalize);
  const names = [...ids, normalize(model.name)];
  function matchesModel(call: RequestLogCall) {
    if (call.kind !== "model") return false;
    const actual = normalize(call.target);
    const requested = call.requestedModel && normalize(call.requestedModel);
    return (call.modelId ? ids.includes(normalize(call.modelId)) : names.includes(actual))
      || Boolean(requested && requested !== actual && names.includes(requested));
  }
  const runs = entries.filter(entry => entry.calls.some(matchesModel))
    .map(summarizeRun).sort((a, b) => b.startedAt - a.startedAt);
  const calls = runs.flatMap(run => run.calls
    .filter(call => call.kind === "mcp" || matchesModel(call))
    .map(call => ({ run, call }))).sort((a, b) => b.call.timestamp - a.call.timestamp);
  return { calls, runs: runs.map(run => ({ run })) };
}

export function trendBuckets(calls: readonly RequestLogCall[], range: TimeRangeHistogramRange) {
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
