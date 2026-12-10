"use client";

import { displayValue } from "@/lib/display-value";
import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { ResourceListItemIdentity, type ResourceListItem } from "@/components/blocks/resource-list-table-01";
import { Button } from "@/components/ui/button";
import { DataTable, DataTableFacetedFilter, useDataTable } from "@/components/ui/data-table";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import type { WorksCapabilityCallSummary } from "@/lib/api/works-capability-calls";
import { useIcons } from "@/lib/icon-context";
import { WorksLastCallTime } from "./works-last-call-time";

type CapabilityRow = ResourceListItem & WorksCapabilityCallSummary;
const formatCount = new Intl.NumberFormat("zh-CN");

export function WorksCapabilityTable({ kind, resources, isLoading, onOpen, onRefresh }: {
  kind: "应用" | "技能";
  resources: CapabilityRow[];
  isLoading: boolean;
  onOpen: (target: { id: string; name: string; recordIds: readonly string[] }) => void;
  onRefresh: () => void;
}) {
  const { search: Search, folder: Folder, "rotate-ccw": Refresh } = useIcons();
  const columns = useMemo<ColumnDef<CapabilityRow>[]>(() => [
    {
      accessorKey: "name", header: `${kind}名称`, cell: ({ row }) => <ResourceListItemIdentity resource={row.original} />,
      filterFn: ({ original: { name, description, id } }, _column, value: string) =>
        `${name} ${description} ${id}`.toLocaleLowerCase().includes(value.trim().toLocaleLowerCase()),
    },
    {
      id: "category", header: "分类", accessorFn: (resource) => resource.categoryId ?? resource.category,
      cell: ({ row }) => displayValue(row.original.category ?? row.original.categoryId),
      filterFn: (row, column, values: string[]) => !values.length || values.includes(row.getValue(column)),
    },
    { accessorKey: "callCount", header: "调用次数", cell: ({ row }) => <span className="tabular-nums">{formatCount.format(row.original.callCount)}</span> },
    { accessorKey: "lastCalledAt", header: "最近调用时间", cell: ({ row }) => <WorksLastCallTime value={row.original.lastCalledAt} /> },
  ], [kind]);
  const categoryOptions = useMemo(() => [...new Map(resources.flatMap(({ categoryId, category }) => {
    const value = categoryId ?? category;
    return value ? [[value, { value, label: category ?? value }] as const] : [];
  })).values()], [resources]);
  const { table } = useDataTable({
    columns, data: resources, getRowId: (resource) => resource.id,
    initialState: { columnPinning: { left: ["name"] } },
  });
  const name = table.getColumn("name");
  const category = table.getColumn("category");
  const searchLabel = `搜索${kind}`;

  return <section aria-label={`${kind}列表`} className="min-w-0 w-full">
    <DataTable table={table} className="gap-2.5" isLoading={isLoading} loadingMessage={`正在加载${kind}…`} emptyMessage={`暂无匹配的${kind}。`}
      onRowActivate={({ original: { id, name } }) => onOpen({ id, name, recordIds: table.getSortedRowModel().rows.map((row) => row.original.id) })}>
      <div className="flex min-h-control-md min-w-0 flex-wrap items-center justify-between gap-2" role="toolbar" aria-label={`${kind}列表操作`}>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
          <InputGroup className="w-full max-w-md border-border hover:border-border" size="md">
            <InputGroupAddon className="pr-2"><Search aria-hidden size={16} strokeWidth={1.5} /></InputGroupAddon>
            <InputGroupInput aria-label={searchLabel} placeholder={searchLabel} className="h-full min-h-0"
              value={String(name?.getFilterValue() ?? "")} onChange={(event) => name?.setFilterValue(event.target.value)} />
          </InputGroup>
          {category && <DataTableFacetedFilter column={category} icon={Folder} multiple options={categoryOptions} title="分类" />}
        </div>
        <Button type="button" aria-label="刷新" size="md" variant="tertiary" iconOnly onClick={onRefresh}><Refresh aria-hidden /></Button>
      </div>
    </DataTable>
  </section>;
}
