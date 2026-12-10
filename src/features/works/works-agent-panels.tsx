"use client";

import { displayValue, EMPTY_VALUE } from "@/lib/display-value";
import { useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import type { ColumnDef } from "@tanstack/react-table";
import { ResourceListItemIcon } from "@/components/blocks/resource-list-table-01";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { DetailList, DetailListItem, DetailListLabel, DetailListValue } from "@/components/ui/detail-list";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InfoItem, InfoItemContent, InfoItemDescription, InfoItemLeading, InfoItemTitle } from "@/components/ui/info-item";
import { Input } from "@/components/ui/input";
import { MetricCard } from "@/components/ui/metric-card";
import { PageDescription } from "@/components/ui/page-layout";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import type { AgentActivity, AgentActivityType, AgentAuditEntry, AgentCapability, AgentMemory, AgentUsageRow, WorksAgentInformation } from "@/lib/api/works-agent-information";
import { mcpListIconProps } from "../connect/mcp-resource-view";
import { formatAgentTime } from "./works-agent-display";
import { WorksLastCallTime } from "./works-last-call-time";

const CodeBlock = dynamic(() => import("@/components/ui/code-block").then((module) => module.CodeBlock));
const printNumber = new Intl.NumberFormat("zh-CN");

function AgentDataTable<T extends { id: string }>({ columns, data, label, empty, children, onOpen }: {
  columns: ColumnDef<T>[];
  data: T[];
  label: string;
  empty: string;
  children?: ReactNode;
  onOpen?: (record: T) => void;
}) {
  const { table } = useDataTable({ columns, data, getRowId: ({ id }) => id });
  return <DataTable<T> table={table} aria-label={label} emptyMessage={empty} showPagination={data.length > 10}
    onRowActivate={onOpen && ((row) => onOpen(row.original))}>{children}</DataTable>;
}

const capabilityColumns: ColumnDef<AgentCapability>[] = [
  { accessorKey: "source", header: "来源" },
  { accessorKey: "version", header: "版本", cell: ({ row }) => displayValue(row.original.version) },
  { accessorKey: "effectiveEnabled", header: "状态", cell: ({ row }) => <Badge size="sm" variant="dot" status={row.original.effectiveEnabled ? "success" : "warning"}>
    {row.original.effectiveEnabled ? "已启用" : "当前空间不可用"}
  </Badge> },
  { accessorKey: "callCount", header: "调用次数", cell: ({ row }) => <span className="tabular-nums">{printNumber.format(row.original.callCount ?? 0)}</span> },
  { accessorKey: "lastCalledAt", header: "最近调用时间", cell: ({ row }) => <WorksLastCallTime value={row.original.lastCalledAt} /> },
];

export function AgentCapabilitiesPanel({ kind, capabilities, onOpen }: {
  kind: "apps" | "skills";
  capabilities: readonly AgentCapability[];
  onOpen?: (id: string, name: string) => void;
}) {
  const [search, setSearch] = useState("");
  const label = kind === "apps" ? "应用" : "技能";
  const data = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return capabilities.filter(({ name, description }) => `${name} ${description}`.toLowerCase().includes(keyword));
  }, [capabilities, search]);
  const columns = useMemo<ColumnDef<AgentCapability>[]>(() => [
    {
      accessorKey: "name", header: "名称", cell: ({ row }) => {
        const { id, name, description, effectiveEnabled, catalogId } = row.original;
        const { iconName, brandIcon } = mcpListIconProps(row.original);
        return <InfoItem className="min-w-36 max-w-96 gap-2.5 p-0" title={description || name}>
          <InfoItemLeading className="border-hairline border-border bg-surface-overlay text-fg-brand">
            <ResourceListItemIcon resource={{ id, name, description, status: effectiveEnabled ? "enabled" : "draft", brandIcon,
              iconName: iconName ?? (kind === "apps" ? "grid" : "file-text") }} />
          </InfoItemLeading>
          <InfoItemContent>
            <InfoItemTitle>{onOpen && catalogId
              ? <button type="button" className="block max-w-full cursor-pointer truncate rounded-sm text-left outline-none focus-visible:ring-1 focus-visible:ring-focus-ring"
                onClick={() => onOpen(catalogId, name)}>{name}</button>
              : <span className="block truncate">{name}</span>}</InfoItemTitle>
            {description && <InfoItemDescription className="truncate">{description}</InfoItemDescription>}
          </InfoItemContent>
        </InfoItem>;
      },
    },
    ...capabilityColumns,
  ], [kind, onOpen]);
  return <AgentDataTable columns={columns} data={data} label={`已添加的${label}`} empty={`暂无匹配的${label}。`}>
    <Input aria-label={`搜索已添加的${label}`} placeholder={`搜索${label}`} className="w-full sm:max-w-xs" value={search} onChange={(event) => setSearch(event.target.value)} />
  </AgentDataTable>;
}

const eventLabels = { startup: "运行与启动", user_message: "用户消息", automations: "定时任务", tool_call: "工具调用", configuration: "配置变更" } satisfies Record<AgentActivityType, string>;
const eventColumns: ColumnDef<AgentActivity>[] = [
  { accessorKey: "message", header: "事件", cell: ({ row }) => <div className="min-w-40 max-w-xl"><span className="font-medium">{row.original.message}</span>
    {row.original.details && <p className="text-label text-fg-muted">{row.original.details}</p>}</div> },
  { accessorKey: "eventType", header: "类型", cell: ({ row }) => eventLabels[row.original.eventType] },
  { accessorKey: "severity", header: "级别", cell: ({ row }) => <Badge size="sm" status={row.original.severity === "error" ? "danger" : row.original.severity === "warn" ? "warning" : "neutral"}>
    {{ error: "错误", warn: "警告", info: "信息" }[row.original.severity]}
  </Badge> },
  { accessorKey: "source", header: "来源" },
  { accessorKey: "createdAt", header: "时间", cell: ({ row }) => formatAgentTime(row.original.createdAt) },
];

export function AgentEventsPanel({ events }: { events: readonly AgentActivity[] }) {
  const [filter, setFilter] = useState("all");
  const data = useMemo(() => events.filter((event) => filter === "all" || filter === event.eventType), [events, filter]);
  return <AgentDataTable columns={eventColumns} data={data} label="运行历史" empty="暂无运行记录。">
    <Select value={filter} onValueChange={setFilter}>
      <SelectTrigger aria-label="事件类型" />
      <SelectContent>
        <SelectItem value="all">全部事件</SelectItem>
        {Object.entries(eventLabels).map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
      </SelectContent>
    </Select>
  </AgentDataTable>;
}

const memoryCategory = { long_term: "长期记忆", daily: "每日记录" };
const memoryColumns: ColumnDef<AgentMemory>[] = [
  { accessorKey: "title", header: "记忆", cell: ({ row }) => <><div className="font-medium">{row.original.title}</div><div className="font-mono text-label text-fg-muted">{row.original.path}</div></> },
  { accessorKey: "category", header: "类型", cell: ({ row }) => memoryCategory[row.original.category] },
  { accessorKey: "updatedAt", header: "更新时间", cell: ({ row }) => formatAgentTime(row.original.updatedAt) },
];

export function AgentMemoryPanel({ memory }: { memory: readonly AgentMemory[] }) {
  const [selected, setSelected] = useState<AgentMemory>();
  const data = useMemo(() => [...memory], [memory]);
  return <>
    <AgentDataTable columns={memoryColumns} data={data} label="智能体记忆" empty="暂无已保存的记忆。" onOpen={setSelected} />
    <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(undefined); }}>
      {selected && <DialogContent size="sm" closeButtonLabel="关闭">
        <DialogHeader><DialogTitle>{selected.title}</DialogTitle><DialogDescription>{memoryCategory[selected.category]} · {selected.path}</DialogDescription></DialogHeader>
        <p className="whitespace-pre-wrap text-body text-fg-default">{selected.excerpt}</p>
      </DialogContent>}
    </Dialog>
  </>;
}

const usageColumns: ColumnDef<AgentUsageRow>[] = [
  { accessorKey: "title", header: "会话" }, { accessorKey: "modelName", header: "模型" }, { accessorKey: "llmCalls", header: "调用次数" },
  { id: "tokens", header: "Token", accessorFn: (row) => row.tokenInput + row.tokenOutput, cell: ({ row }) => printNumber.format(row.original.tokenInput + row.original.tokenOutput) },
  { accessorKey: "lastMessageAt", header: "最近消息", cell: ({ row }) => formatAgentTime(row.original.lastMessageAt) },
];

export function AgentUsagePanel({ usage, statistics, onOpenSession }: {
  usage: readonly AgentUsageRow[];
  statistics: WorksAgentInformation["statistics"];
  onOpenSession?: (session: { id: string; title: string }) => void;
}) {
  const data = useMemo(() => [...usage], [usage]);
  const columns = useMemo<ColumnDef<AgentUsageRow>[]>(() => !onOpenSession ? usageColumns : [...usageColumns, {
    id: "open", header: "操作", cell: ({ row }) => {
      const { sessionId, title } = row.original;
      return sessionId ? <Button size="sm" variant="ghost" onClick={() => onOpenSession({ id: sessionId, title })}>查看会话</Button> : EMPTY_VALUE;
    },
  }], [onOpenSession]);
  const counters = [["本月模型调用", statistics.monthlyLlmCalls], ["本月 Token", statistics.monthlyTokenTotal],
    ["输入 Token", statistics.monthlyTokenInput], ["输出 Token", statistics.monthlyTokenOutput]] as const;
  return <div className="space-y-4">
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {counters.map(([label, value]) => <MetricCard key={label} label={label} value={printNumber.format(value)} />)}
    </div>
    <AgentDataTable columns={columns} data={data} label="会话用量" empty="暂无会话用量。" />
  </div>;
}

const auditColumns: ColumnDef<AgentAuditEntry>[] = [
  { accessorKey: "timestamp", header: "时间", cell: ({ row }) => formatAgentTime(row.original.timestamp) }, { accessorKey: "action", header: "操作" },
  { accessorKey: "userName", header: "操作人" },
  { accessorKey: "outcome", header: "结果", cell: ({ row }) => <Badge size="sm" status={row.original.outcome === "success" ? "success" : "danger"}>{row.original.outcome === "success" ? "成功" : "失败"}</Badge> },
];

export function AgentAuditPanel({ audit }: { audit: readonly AgentAuditEntry[] }) {
  const [selected, setSelected] = useState<AgentAuditEntry>();
  const data = useMemo(() => [...audit], [audit]);
  return <>
    <AgentDataTable columns={auditColumns} data={data} label="智能体操作审计" empty="暂无操作审计。" onOpen={setSelected} />
    <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(undefined); }}>
      {selected && <DialogContent size="sm" closeButtonLabel="关闭">
        <DialogHeader><DialogTitle>{selected.action}</DialogTitle><DialogDescription>{formatAgentTime(selected.timestamp)}</DialogDescription></DialogHeader>
        <DetailList><DetailListItem><DetailListLabel>操作人</DetailListLabel><DetailListValue>{selected.userName}</DetailListValue></DetailListItem>
          <DetailListItem><DetailListLabel>详情</DetailListLabel><DetailListValue>{selected.detail}</DetailListValue></DetailListItem></DetailList>
      </DialogContent>}
    </Dialog>
  </>;
}

export function AgentTerminalPanel({ terminal }: { terminal: WorksAgentInformation["terminal"] }) {
  if (!terminal.length) return <PageDescription className="mt-0">暂无终端会话记录。</PageDescription>;
  return <CodeBlock file={{ name: "终端会话记录", contents: terminal.join("\n"), lang: "text" }} options={{ overflow: "wrap" }}
    messages={{ copy: "复制记录", copied: "已复制", copyFailed: "复制失败", wrap: "自动换行", scroll: "横向滚动" }} />;
}
