"use client";

import { useEffect, useRef, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { Empty, EmptyActions, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InfoItem, InfoItemContent, InfoItemDescription, InfoItemGroup, InfoItemLeading, InfoItemTitle } from "@/components/ui/info-item";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { MobileDrawer } from "@/components/ui/mobile-drawer";
import { PageAside, PageColumns, PageContent, PageContentHeader, PagePrimary } from "@/components/ui/page-layout";
import { Separator } from "@/components/ui/separator";
import { useSidebar } from "@/components/ui/sidebar";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import type { DistributionTargetSelection } from "@/lib/api/capability-distribution";
import type { ConnectGroupModel, ConnectManagedModelGroup } from "@/lib/api/connect-models";
import { useMockCollection, useMockMutation, useMockScope } from "@/lib/api/hooks";
import { displayValue } from "@/lib/display-value";
import { useIcon } from "@/lib/icon-context";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";
import { ConnectDistributionPanel } from "./connect-distribution-editor";
import { getModelLogo } from "./connect-model-icons";
import { formatConnectModelModality } from "./connect-model-labels";
import { formatTokens, number, paginationLabels } from "./connect-request-log-data";

const groupsPath = "connect/model-services";
const emptyGroups: ConnectManagedModelGroup[] = [];
type GroupChange = { status: string } | { distributionTargets: DistributionTargetSelection[] };

function GroupIcon({ className }: { className?: string }) {
  const Folder = useIcon("folder");
  return <InfoItemLeading className={className}><Folder aria-hidden /></InfoItemLeading>;
}

function GroupStatus({ status }: { status: string }) {
  return <Badge size="sm" status={status === "正常" ? "success" : "neutral"}>{status}</Badge>;
}

const columns: ColumnDef<ConnectManagedModelGroup>[] = [
  {
    accessorKey: "name", header: "分组名称", size: 260,
    cell: ({ row, table }) => <div className="flex min-w-0 items-center gap-2.5">
      <GroupIcon className="hidden sm:flex" />
      <div className="min-w-0 whitespace-normal">
        <div className="font-medium text-fg-default [overflow-wrap:anywhere]">{row.original.name}</div>
        {!table.getColumn("status")?.getIsVisible() && <div className="text-label text-fg-muted">{row.original.status}</div>}
      </div>
    </div>,
    filterFn: ({ original }, _columnId, value: string) =>
      `${original.name} ${original.id}`.toLowerCase().includes(value.trim().toLowerCase()),
  },
  { id: "modelCount", header: "模型数量", size: 90, accessorFn: group => group.models?.length ?? 0 },
  { accessorKey: "status", header: "状态", size: 120, cell: ({ row }) => <GroupStatus status={row.original.status} /> },
];

function GroupSearch({ label, value, onChange, size = "md" }: {
  label: string; value: string; onChange: (value: string) => void; size?: "sm" | "md";
}) {
  const Search = useIcon("search");
  return <InputGroup size={size} className="max-w-md">
    <InputGroupAddon><Search aria-hidden size={16} /></InputGroupAddon>
    <InputGroupInput type="search" aria-label={label} placeholder={label} value={value}
      onChange={event => onChange(event.target.value)} />
  </InputGroup>;
}

const tokenScales: Record<string, number> = { "": 1, k: 1e3, m: 1e6, b: 1e9 };

function ModelTokenLimit({ label, value }: { label: string; value: number | string }) {
  const match = String(value).trim().match(/^(\d+(?:,\d{3})*(?:\.\d+)?)\s*([kmb]?)(?:\s*tokens?)?$/i);
  if (!match) return <span>{label} {value}</span>;
  const count = Number(match[1].replaceAll(",", "")) * tokenScales[match[2].toLowerCase()];
  return <span title={`${number.format(count)} Token`}>{label} {formatTokens(count).toLowerCase()} Token</span>;
}

function GroupModelItem({ model }: { model: ConnectGroupModel }) {
  const Logo = getModelLogo(model.modelId, model.provider);
  const { context, maxOutputTokens } = model;
  const hasContext = context !== undefined && context !== "";
  const hasLimits = hasContext || maxOutputTokens !== undefined;
  const modalityGroups = [
    { label: "输入", modalities: model.inputModalities ?? [] },
    { label: "输出", modalities: model.outputModalities ?? [] },
  ].filter(({ modalities }) => modalities.length > 0);
  return <InfoItem role="listitem">
    <InfoItemLeading aria-hidden className={Logo ? "text-fg-default [&_svg]:size-5" : "invisible"}>
      {Logo && <Logo size={20} />}
    </InfoItemLeading>
    <InfoItemContent>
      <InfoItemTitle className="[overflow-wrap:anywhere]">{model.name}</InfoItemTitle>
      <InfoItemDescription className="space-y-1 [overflow-wrap:anywhere]">
        {hasLimits && <div className="flex flex-wrap gap-x-3 tabular-nums">
          {hasContext && <ModelTokenLimit label="上下文" value={context} />}
          {maxOutputTokens !== undefined && <ModelTokenLimit label="最大输出" value={maxOutputTokens} />}
        </div>}
        {modalityGroups.length > 0 && <dl className="flex flex-wrap gap-x-3 gap-y-1">
          {modalityGroups.map(({ label, modalities }) => <div key={label} className="flex min-w-0 items-center gap-1">
            <dt className="shrink-0">{label}</dt>
            <dd className="flex min-w-0 flex-wrap gap-1">
              {modalities.map(modality => <Badge key={modality} size="sm" color="gray">{formatConnectModelModality(modality)}</Badge>)}
            </dd>
          </div>)}
        </dl>}
        {!hasLimits && !modalityGroups.length && "暂无规格信息"}
      </InfoItemDescription>
    </InfoItemContent>
  </InfoItem>;
}

function ModelGroupDetails({ group, saving, onSave, onClose }: {
  group: ConnectManagedModelGroup; saving: boolean; onSave: (change: GroupChange) => Promise<boolean>; onClose?: () => void;
}) {
  const Close = useIcon("x");
  const readOnly = useMockScope().scenario === "readonly";
  const [query, setQuery] = useState("");
  const models = group.members ?? (group.models ?? []).map(name => ({ name, modelId: name }));
  const term = query.trim().toLowerCase();
  const matches = models.filter(model => model.name.toLowerCase().includes(term) || model.modelId.toLowerCase().includes(term));

  return <>
    <PageContentHeader>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <GroupIcon />
        <div className="min-w-0">
          <h2 className="text-title font-semibold [overflow-wrap:anywhere]">{group.name}</h2>
          <p className="text-label text-fg-muted">已用量 <span className="tabular-nums">{displayValue(group.usage)}</span></p>
        </div>
      </div>
      {onClose && <Button aria-label="关闭分组详情" iconOnly size="sm" variant="tertiary" onClick={onClose}><Close /></Button>}
    </PageContentHeader>
    <div className="space-y-4 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-body">分组状态 <GroupStatus status={group.status} /></div>
        <Switch label="启用模型分组" labelVisibility="sr-only" checked={group.status === "正常"}
          disabled={readOnly || saving} onCheckedChange={enabled => void onSave({ status: enabled ? "正常" : "已停用" })} />
      </div>
      <section className="space-y-2" aria-label="组内模型">
        <h3 className="text-body font-semibold">组内模型 <span className="font-normal text-fg-muted tabular-nums">{models.length}</span></h3>
        <GroupSearch label="搜索组内模型" size="sm" value={query} onChange={setQuery} />
        {matches.length > 0 ? <InfoItemGroup role="list" aria-label="组内模型列表">
          {matches.map(model => <GroupModelItem key={model.name} model={model} />)}
        </InfoItemGroup> : <p role="status" className="py-3 text-label text-fg-muted">{models.length ? "没有匹配的模型" : "此分组暂无模型"}</p>}
      </section>
      <Separator tone="subtle" />
      <ConnectDistributionPanel title="分组可用范围" distribution={group.distribution}
        saving={saving} readOnly={readOnly} onSave={distributionTargets => onSave({ distributionTargets })} />
    </div>
  </>;
}

export function ConnectModelGroups() {
  const groups = useMockCollection<ConnectManagedModelGroup>(groupsPath);
  const mutation = useMockMutation<ConnectManagedModelGroup>(groupsPath);
  const { isMobile } = useSidebar();
  const [selectedId, setSelectedId] = useState<string>();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerTrigger = useRef<HTMLElement | null>(null);
  const { table } = useDataTable({
    columns, data: groups.data ?? emptyGroups, getRowId: group => group.id, autoResetPageIndex: false,
    state: { columnVisibility: { status: !isMobile } },
  });
  const nameColumn = table.getColumn("name");
  const search = (nameColumn?.getFilterValue() as string) ?? "";
  const rows = table.getRowModel().rows;
  const group = (rows.find(row => row.id === selectedId) ?? rows[0])?.original;
  const lastPage = Math.max(0, table.getPageCount() - 1);
  const pageIndex = table.getState().pagination.pageIndex;

  useEffect(() => {
    if (!isMobile) setDrawerOpen(false);
  }, [isMobile]);

  useEffect(() => {
    if (pageIndex > lastPage) table.setPageIndex(lastPage);
  }, [lastPage, pageIndex, table]);

  if (groups.isPending || groups.isError) {
    return <WorkspaceLoadState error={groups.error} loadingLabel="正在加载模型分组…" onRetry={() => void groups.refetch()} />;
  }
  function selectGroup(id: string) {
    setSelectedId(id);
    if (isMobile) {
      drawerTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setDrawerOpen(true);
    }
  }

  function searchGroups(value: string) {
    nameColumn?.setFilterValue(value);
    table.setPageIndex(0);
  }

  async function saveGroup(id: string, data: GroupChange) {
    try {
      await mutation.mutateAsync({ method: "PATCH", id, data });
      toast.success("模型分组已更新");
      return true;
    } catch {
      return false;
    }
  }

  const details = group && <ModelGroupDetails key={group.id} group={group} saving={mutation.isPending}
    onSave={change => saveGroup(group.id, change)} onClose={isMobile ? () => setDrawerOpen(false) : undefined} />;
  return <>
    <PageColumns columnsAt="xl" asideWidth="25rem" className="gap-4">
      <PagePrimary>
        <DataTable table={table} role="region" aria-label="模型分组列表" activeRowId={group?.id}
          onRowActivate={({ original }) => selectGroup(original.id)} paginationProps={{ labels: paginationLabels }}
          emptyMessage="暂无模型分组" emptyState={search.trim() ? <Empty reason="no-results" density="compact" announce>
            <EmptyHeader><EmptyTitle>没有匹配的模型分组</EmptyTitle></EmptyHeader>
            <EmptyActions><Button size="sm" variant="secondary" onClick={() => searchGroups("")}>清除搜索</Button></EmptyActions>
          </Empty> : undefined}>
          <GroupSearch label="搜索模型分组" value={search} onChange={searchGroups} />
        </DataTable>
      </PagePrimary>
      {!isMobile && details && <PageAside aria-label="模型分组详情">
        <PageContent>{details}</PageContent>
      </PageAside>}
    </PageColumns>
    {isMobile && details && <MobileDrawer ariaLabel="模型分组详情" side="end" panelClassName="w-[calc(100%-1rem)] max-w-[25rem] p-0"
      open={drawerOpen} onClose={() => setDrawerOpen(false)} triggerRef={drawerTrigger}>
      {details}
    </MobileDrawer>}
  </>;
}
