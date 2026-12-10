"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { DetailList, DetailListItem, DetailListLabel, DetailListValue } from "@/components/ui/detail-list";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InlineNotice } from "@/components/ui/inline-notice";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { RequestLogCall, RequestLogStatus } from "@/lib/api/connect-requests";
import { displayValue, EMPTY_VALUE } from "@/lib/display-value";
import { useIcon } from "@/lib/icon-context";
import { cn } from "@/lib/utils";
import { getModelProviderIcon } from "./connect-model-icons";
import { formatCost, formatDuration, formatTokens, paginationLabels, statuses, type ModelLogRow } from "./connect-request-log-data";

const logTime = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZone: "Asia/Shanghai",
});

function Timestamp({ value, compact = false }: { value: number; compact?: boolean }) {
  return value > 0 ? <time dateTime={new Date(value).toISOString()}
    className={cn("font-mono tabular-nums text-fg-muted", compact ? "whitespace-normal" : "whitespace-nowrap")}>
    {logTime.format(value).replaceAll("/", "-")}
  </time> : EMPTY_VALUE;
}

function KindBadge({ kind }: { kind: RequestLogCall["kind"] }) {
  return <Badge size="sm" color={kind === "model" ? "blue" : "amber"}>{kind === "model" ? "模型" : "MCP"}</Badge>;
}

function StatusBadge({ value }: { value: RequestLogStatus }) {
  const { label, tone } = statuses[value];
  return <Badge size="sm" status={tone} variant={value === "failed" || value === "degraded" ? "strong" : "solid"}>{label}</Badge>;
}

function CallTarget({ call }: { call: RequestLogCall }) {
  const Logo = call.kind === "model" ? getModelProviderIcon(call.service) : undefined;
  const label = call.requestedModel && call.requestedModel !== call.target
    ? `${call.requestedModel} → ${call.target}` : call.target;
  return <div className="max-w-52">
    <div className="flex items-center gap-1.5 font-medium">
      {Logo && <Logo size={14} aria-hidden />}
      <span className="truncate" title={label}>{displayValue(label)}</span>
    </div>
    <p className="mt-0.5 truncate text-label text-fg-muted" title={call.service}>{displayValue(call.service)}</p>
  </div>;
}

function TextCell({ value, mono }: { value?: string; mono?: boolean }) {
  return <span className={`block max-w-48 truncate text-fg-muted ${mono ? "font-mono" : ""}`} title={value}>{displayValue(value)}</span>;
}

function column(id: string, label: ReactNode, size: number, render: (row: ModelLogRow) => ReactNode,
  { numeric, compact }: { numeric?: boolean; compact?: boolean } = {}): ColumnDef<ModelLogRow> {
  const contentClass = cn("block", numeric && "text-right tabular-nums", compact && "-mx-2.5 text-label");
  // Reserve the widths TanStack uses for sticky offsets, including the table cell's horizontal padding.
  const minWidth = `calc(${size}px - ${compact ? 1 : 6} * var(--spacing))`;
  return {
    id, size,
    header: () => <span className={contentClass} style={{ minWidth }}>{label}</span>,
    cell: ({ row }) => numeric || compact ? <span className={contentClass}>{render(row.original)}</span> : render(row.original),
  };
}

function logRowId({ run, call }: ModelLogRow) {
  return JSON.stringify([run.id, call?.id]);
}

export function ModelLogTable({ rows, view, emptyMessage }: {
  rows: ModelLogRow[];
  view: "calls" | "runs";
  emptyMessage: string;
}) {
  const Arrow = useIcon("arrow-right");
  const tableRef = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const selected = selectedId && rows.find(row => logRowId(row) === selectedId);
  useEffect(() => {
    const frame = tableRef.current;
    if (!frame) return;
    const measure = () => setCompact(frame.clientWidth < 480);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);
  const columns = useMemo(() => {
    const status = column("status", "状态", 85, ({ run, call }) => <StatusBadge value={call?.status ?? run.outcome} />);
    return [
      column("time", view === "calls" ? "时间" : "开始时间", compact ? 64 : 144,
        ({ run, call }) => <Timestamp value={call?.timestamp ?? run.startedAt} compact={compact} />, { compact }),
      ...(view === "calls" ? [
        column("kind", "事件类型", compact ? 52 : 96, ({ call }) => call && <KindBadge kind={call.kind} />, { compact }),
        column("target", "目标", 208, ({ call }) => call && <CallTarget call={call} />),
        column("content", "内容", 208, ({ call }) => <TextCell value={call?.summary} />),
        status,
        column("requestId", "Request ID", 160, ({ run }) => <TextCell value={run.id} mono />),
        column("code", "Code", 68, ({ run, call }) => <span className="font-mono">{displayValue(call?.httpStatus ?? run.status)}</span>),
      ] : [
        column("runId", "Run ID", 160, ({ run }) => <TextCell value={run.traceId ?? run.id} mono />),
        status,
        column("input", "输入消息", 208, ({ run }) => <TextCell value={run.inputMessage || (run.title && `摘要 · ${run.title}`)} />),
        column("answer", "回答结果", 208, ({ run }) => <TextCell value={run.outputMessage || run.errorMessage} />),
        column("calls", "调用", 130, ({ run }) => `MODEL ${run.modelCalls} / MCP ${run.mcpCalls}`),
      ]),
      column("tokens", "Token", 78, ({ run, call }) => formatTokens((call ?? run).tokens), { numeric: true }),
      column("duration", "耗时", 78, ({ run, call }) => formatDuration((call ?? run).durationMs), { numeric: true }),
      column("inspect", <span className="sr-only">查看</span>, 52, row =>
        <Button type="button" variant="ghost" size="sm" iconOnly aria-label={`检查 ${row.call?.id ?? row.run.traceId ?? row.run.id}`}
          onClick={() => setSelectedId(logRowId(row))}><Arrow size={16} aria-hidden /></Button>),
      column("cost", "费用", compact ? 54 : view === "calls" ? 96 : 80,
        ({ run, call }) => formatCost((call ?? run).costUsd), { numeric: true, compact }),
    ];
  }, [view, Arrow, compact]);
  const { table } = useDataTable({
    data: rows, columns,
    getRowId: logRowId,
    state: { columnPinning: { left: view === "calls" ? ["time", "kind"] : ["time"], right: ["cost"] } },
  });
  return <>
    <DataTable ref={tableRef} role="region" aria-label={view === "calls" ? "模型调用日志" : "模型回答日志"} table={table}
      emptyState={<p className="sticky left-0 max-w-[calc(100cqw-2px)] whitespace-normal p-8 text-center text-body text-fg-muted">{emptyMessage}</p>}
      onRowActivate={({ id }) => setSelectedId(id)} showPagination={rows.length > 0}
      paginationProps={{ labels: paginationLabels, pageSizeOptions: [10, 20, 50] }} />
    <Dialog open={Boolean(selected)} onOpenChange={open => { if (!open) setSelectedId(undefined); }}>
      {selected && <ModelLogDetails row={selected} />}
    </Dialog>
  </>;
}

function ModelLogDetails({ row }: { row: ModelLogRow }) {
  const { run, call } = row;
  const metrics = call ?? run;
  const error = call ? call.errorMessage ?? call.errorCode : run.errorMessage ?? run.errorCode;
  const requestFacts: [string, ReactNode][] = [["Request ID", run.id], ["Run ID", run.traceId ?? run.id]];
  if (call) {
    requestFacts.push(["调用 ID", call.id], [call.kind === "model" ? "请求模型" : "工具", call.requestedModel ?? call.target]);
    if (call.kind === "model") requestFacts.push(["实际模型", call.target]);
    requestFacts.push(["服务", call.service]);
  } else {
    requestFacts.push(["输入消息", run.inputMessage], ["回答结果", run.outputMessage ?? run.errorMessage],
      ["调用", `MODEL ${run.modelCalls} / MCP ${run.mcpCalls}`]);
  }
  requestFacts.push(["状态码", call?.httpStatus ?? run.status]);
  const usageFacts: [string, ReactNode][] = [
    ["计费归属", run.billingAttribution], ["凭据", run.credentialName],
    ["耗时", formatDuration(metrics.durationMs)], ["Token", metrics.tokens?.toLocaleString("zh-CN")], ["费用", formatCost(metrics.costUsd)],
  ];
  if (metrics.ttftMs !== undefined) usageFacts.push(["首 Token 延迟", formatDuration(metrics.ttftMs)]);
  return <DialogContent size="lg" closeButtonLabel="关闭日志详情" className="max-h-[80dvh] max-w-[760px] overflow-y-auto">
      <DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <DialogTitle>{call ? "调用检查" : "回答链路"}</DialogTitle>
          {call && <KindBadge kind={call.kind} />}<StatusBadge value={call?.status ?? run.outcome} />
        </div>
        <DialogDescription><Timestamp value={call?.timestamp ?? run.startedAt} /> · {call?.summary ?? run.title}</DialogDescription>
      </DialogHeader>
      {error && <InlineNotice tone="danger" variant="emphasized">{error}</InlineNotice>}
      <div className="grid gap-x-6 sm:grid-cols-2">
        {[requestFacts, usageFacts].map(facts => <DetailList key={facts[0][0]}>
          {facts.map(([label, value]) => <DetailListItem key={label}><DetailListLabel>{label}</DetailListLabel>
            <DetailListValue className="wrap-anywhere">{displayValue(value)}</DetailListValue></DetailListItem>)}
        </DetailList>)}
      </div>
      {!call && <Table aria-label="回答链路中的调用" variant="bordered" size="sm">
        <TableHeader><TableRow>{["事件", "调用目标", "事件摘要", "状态", "Code", "耗时", "费用"].map(label =>
          <TableHead key={label} scope="col" className="whitespace-nowrap">{label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{[...run.calls].sort((a, b) => a.timestamp - b.timestamp).map(item => <TableRow key={item.id}>
          <TableCell><KindBadge kind={item.kind} /></TableCell><TableCell><CallTarget call={item} /></TableCell>
          <TableCell>{item.summary}</TableCell><TableCell><StatusBadge value={item.status} /></TableCell>
          <TableCell>{displayValue(item.httpStatus)}</TableCell><TableCell>{formatDuration(item.durationMs)}</TableCell>
          <TableCell>{formatCost(item.costUsd)}</TableCell>
        </TableRow>)}</TableBody>
      </Table>}
    </DialogContent>;
}
