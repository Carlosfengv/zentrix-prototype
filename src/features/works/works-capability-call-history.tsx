"use client";

import { EMPTY_VALUE } from "@/lib/display-value";
import { useMemo } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge, type BadgeStatus } from "@/components/ui/badge";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import type { WorksCapabilityCallRecord } from "@/lib/api/works-capability-calls";
import { formatAgentTime } from "./works-agent-display";

const statuses = {
  running: { label: "调用中", tone: "info" },
  success: { label: "成功", tone: "success" },
  error: { label: "失败", tone: "danger" },
} satisfies Record<NonNullable<WorksCapabilityCallRecord["status"]>, { label: string; tone: BadgeStatus }>;

const columns: ColumnDef<WorksCapabilityCallRecord>[] = [
  { accessorKey: "calledAt", header: "调用时间", cell: ({ row }) => {
    const time = row.original.calledAt;
    return time ? <time dateTime={time} className="tabular-nums">{formatAgentTime(time)}</time> : EMPTY_VALUE;
  } },
  { accessorKey: "agentName", header: "智能体" },
  { accessorKey: "sessionTitle", header: "会话" },
  { accessorKey: "toolName", header: "工具" },
  { accessorKey: "status", header: "调用状态", cell: ({ row }) => {
    const status = row.original.status && statuses[row.original.status];
    return status ? <Badge size="sm" variant="dot" status={status.tone}>{status.label}</Badge> : EMPTY_VALUE;
  } },
];

export function WorksCapabilityCallHistory({ records, showTool = false }: {
  records?: readonly WorksCapabilityCallRecord[];
  showTool?: boolean;
}) {
  const data = useMemo(() => [...(records ?? [])], [records]);
  const { table } = useDataTable({ columns, data, getRowId: (record) => record.id, initialState: { columnVisibility: { toolName: showTool } } });
  return <DataTable table={table} aria-label="我的智能体调用记录" emptyMessage="暂无本人智能体的调用记录。" showPagination={data.length > 10}
    paginationProps={{ labels: {
      rowsPerPage: "每页行数", firstPage: "第一页", previousPage: "上一页", nextPage: "下一页", lastPage: "最后一页",
      pageSummary: (page, total) => `第 ${page} / ${total} 页`,
    } }} />;
}
