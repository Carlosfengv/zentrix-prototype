"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, DataTableViewOptions, useDataTable } from "@/components/ui/data-table";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { connectModelProvidersPath, type ProviderListRow, type ProviderRef } from "@/lib/api/connect-model-providers";
import { useMockCollection } from "@/lib/api/hooks";
import { EMPTY_VALUE } from "@/lib/display-value";
import { useIcon } from "@/lib/icon-context";
import { WorkspaceLoadState, WorkspaceSurface } from "../../workspace/zentrix-workspace-views";
import { connectModelProvidersPage } from "../../workspace/workspace-products";
import { formatTokens, paginationLabels } from "../connect-request-log-data";
import { balanceLabels, providerDate, ProviderHealth, ProviderLogo, providerMoney, ProviderStateSwitch } from "./provider-display";

const columnLabels = {
  customizeColumns: "自定义列", dragToReorder: "拖动调整顺序，勾选显示列", reorderAndToggle: "自定义供应商列表列",
  reorderColumn: (title: string) => `调整${title}列顺序`, showColumn: (title: string) => `显示${title}列`,
};

const columns: ColumnDef<ProviderListRow>[] = [
  { accessorKey: "name", header: "供应商", enableHiding: false, cell: ({ row: { original: p } }) =>
    <div className="flex min-w-0 items-center gap-2.5">
      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted"><ProviderLogo type={p.providerType} size={24} /></span>
      <div className="min-w-0">
        <div className="font-medium text-fg-default">{p.name}</div>
        <div className="max-w-48 truncate text-label text-fg-muted" title={p.description}>{p.description}</div>
      </div>
    </div> },
  { accessorKey: "accountSummary", header: "账号", meta: { label: "账号" }, cell: ({ row: { original: p } }) =>
    p.accountSummary ? <span className="tabular-nums">{p.accountSummary.available} / {p.accountSummary.total} 可用</span> : EMPTY_VALUE },
  { accessorKey: "models", header: "已同步模型", meta: { label: "已同步模型" }, cell: ({ row: { original: { models } } }) =>
    models.anySynced ? <div className="flex items-center gap-1.5" title={models.previewNames.join("、")}>
      <span className="max-w-36 truncate font-mono text-label">{models.previewNames[0]}</span>
      {models.totalCount > 1 && <Badge size="sm" status="neutral">+{models.totalCount - 1}</Badge>}
    </div> : "尚未同步" },
  { accessorKey: "health", header: "健康状态", meta: { label: "健康状态" }, cell: ({ row }) => <ProviderHealth provider={row.original} /> },
  { accessorKey: "balanceState", header: "上游余额", meta: { label: "上游余额" }, cell: ({ row: { original: p } }) =>
    p.balanceState ? balanceLabels[p.balanceState] : EMPTY_VALUE },
  { accessorKey: "attestation", header: "模型真伪", meta: { label: "模型真伪" }, cell: ({ row: { original: { attestation: a } } }) =>
    a.total ? `${a.verified + a.noFraudFound} / ${a.total} 已核验` : EMPTY_VALUE },
  { id: "latency", accessorFn: p => p.blocker ? null : p.health.latencyMs, header: "探活延迟", meta: { label: "探活延迟" },
    cell: ({ getValue }) => getValue() == null ? EMPTY_VALUE : `${getValue()} ms` },
  { accessorKey: "tokenUsage", header: "本月 Token", meta: { label: "本月 Token" }, cell: ({ row }) => formatTokens(row.original.tokenUsage) },
  { accessorKey: "monthToDateCostMicro", header: "本月费用", meta: { label: "本月费用" }, cell: ({ row }) => providerMoney(row.original.monthToDateCostMicro) },
  { accessorKey: "createdAt", header: "创建时间", meta: { label: "创建时间" }, cell: ({ row }) => providerDate(row.original.createdAt) },
  { accessorKey: "desiredState", header: "启用", meta: { label: "启用" }, cell: ({ row }) => <ProviderStateSwitch provider={row.original} /> },
];

const initialState = { columnVisibility: { attestation: false, balanceState: false, monthToDateCostMicro: false, createdAt: false } };

export function ConnectModelProviders({ onOpen }: { onOpen: (provider: ProviderRef, records: ProviderRef[]) => void }) {
  const Search = useIcon("search");
  const list = useMockCollection<ProviderListRow>(connectModelProvidersPath);
  const [search, setSearch] = useState("");
  const [state, setState] = useState("all");
  const [health, setHealth] = useState("all");
  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (list.data ?? []).filter(p =>
      (state === "all" || p.desiredState === state) &&
      (health === "all" || (health === "blocked" ? Boolean(p.blocker) : !p.blocker && p.health.status === health)) &&
      [p.name, p.id, p.providerType, p.description].some(value => value.toLowerCase().includes(needle)),
    );
  }, [list.data, search, state, health]);
  const { table } = useDataTable({ data: visible, columns, getRowId: p => p.id, initialState });
  const filtered = Boolean(search || state !== "all" || health !== "all");
  function reset() { setSearch(""); setState("all"); setHealth("all"); }

  return <WorkspaceSurface title={connectModelProvidersPage.label}>
    {list.isError ? <WorkspaceLoadState error={list.error} onRetry={() => void list.refetch()} /> :
      <DataTable table={table} role="region" aria-label="模型供应商列表" isLoading={list.isPending} loadingMessage="正在加载模型供应商…"
        emptyMessage={filtered ? "没有匹配的模型供应商" : "当前租户暂无模型供应商"}
        showPagination={visible.length > 10} paginationProps={{ labels: paginationLabels }}
        onRowActivate={({ original: { id, name } }) => onOpen({ id, name }, visible.map(p => ({ id: p.id, name: p.name })))}>
        <div role="search" aria-label="筛选模型供应商" className="flex flex-wrap items-center gap-2">
          <InputGroup className="w-full sm:w-64">
            <InputGroupAddon><Search size={16} aria-hidden /></InputGroupAddon>
            <InputGroupInput type="search" aria-label="搜索供应商" placeholder="搜索供应商名称或类型…" value={search} onChange={e => setSearch(e.target.value)} />
          </InputGroup>
          <Select value={state} onValueChange={setState}>
            <SelectTrigger aria-label="启用状态" className="w-30" />
            <SelectContent><SelectItem value="all">全部启用状态</SelectItem><SelectItem value="active">已启用</SelectItem><SelectItem value="inactive">已停用</SelectItem></SelectContent>
          </Select>
          <Select value={health} onValueChange={setHealth}>
            <SelectTrigger aria-label="健康状态" className="w-30" />
            <SelectContent><SelectItem value="all">全部健康状态</SelectItem><SelectItem value="healthy">健康</SelectItem><SelectItem value="unhealthy">探活失败</SelectItem><SelectItem value="blocked">配置阻断</SelectItem><SelectItem value="unknown">待探查</SelectItem></SelectContent>
          </Select>
          {filtered && <Button variant="ghost" size="sm" onClick={reset}>重置</Button>}
          <span className="ml-auto text-label text-fg-muted">{!list.isPending && `共 ${visible.length} 个`}</span>
          <DataTableViewOptions table={table} labels={columnLabels} />
        </div>
      </DataTable>}
  </WorkspaceSurface>;
}
