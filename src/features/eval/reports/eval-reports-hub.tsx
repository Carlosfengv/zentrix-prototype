"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { PageDescription } from "@/components/ui/page-layout";
import { TabItem, Tabs, TabsList } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import {
  useCreateEvalReport,
  useDeleteEvalReport,
  useDuplicateEvalReport,
  useEvalReports,
  type EvalReportSummary,
} from "@/lib/api/eval-reports";
import { useIcons } from "@/lib/icon-context";
import { WorkspaceLoadState, WorkspaceSurface } from "../../workspace/zentrix-workspace-views";

const updatedFormatter = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Shanghai",
});

type HubFilter = "all" | "mine" | "shared";

function shareBadge(report: EvalReportSummary) {
  if (!report.share.enabled || report.share.audience === "private") {
    return <Badge size="sm" variant="solid">仅自己</Badge>;
  }
  const audienceText = report.share.audience === "tenant" ? "全租户" : "工作空间";
  const modeText = report.share.mode === "snapshot" ? "静态快照" : "动态权限";
  return <Badge size="sm" status="info">{audienceText} · {modeText}</Badge>;
}

export function EvalReportsHub({
  title,
  onOpenReport,
}: {
  title: string;
  onOpenReport: (report: { id: string; name: string }) => void;
}) {
  const icons = useIcons();
  const SearchIcon = icons.search;
  const reportsQuery = useEvalReports();
  const createMutation = useCreateEvalReport();
  const duplicateMutation = useDuplicateEvalReport();
  const deleteMutation = useDeleteEvalReport();

  const [filter, setFilter] = useState<HubFilter>("all");
  const [search, setSearch] = useState("");
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 10 });

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (reportsQuery.data ?? []).filter((item) => {
      if (filter === "mine" && !item.isOwner) return false;
      if (filter === "shared" && item.isOwner) return false;
      if (term && !`${item.title} ${item.ownerName} ${item.latestSummary} ${item.scopeLabel}`.toLowerCase().includes(term)) {
        return false;
      }
      return true;
    });
  }, [reportsQuery.data, filter, search]);

  const handleCreate = async () => {
    try {
      const created = await createMutation.mutateAsync({});
      onOpenReport({ id: created.id, name: created.title });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "新建数据分析报表失败。");
    }
  };

  const columns = useMemo<ColumnDef<EvalReportSummary>[]>(() => [
    {
      accessorKey: "title",
      header: "报表名称",
      cell: ({ row }) => (
        <div className="min-w-0">
          <button
            type="button"
            className="text-left font-medium text-fg-default hover:underline"
            onClick={() => onOpenReport({ id: row.original.id, name: row.original.title })}
          >
            {row.original.title}
          </button>
          <div className="mt-0.5 truncate text-label text-fg-muted">{row.original.latestSummary}</div>
        </div>
      ),
    },
    {
      accessorKey: "latestVersion",
      header: "版本",
      cell: ({ row }) => (
        <Badge size="sm" variant="solid">
          {row.original.latestVersion > 0 ? `v${row.original.latestVersion}` : "草稿"}
        </Badge>
      ),
    },
    {
      accessorKey: "ownerName",
      header: "创建人",
      cell: ({ row }) => (
        <div className="whitespace-nowrap">
          <span>{row.original.ownerName}</span>
          {!row.original.isOwner && <span className="ml-1.5 text-label text-fg-subtle">共享</span>}
        </div>
      ),
    },
    {
      id: "share",
      header: "分享状态",
      cell: ({ row }) => shareBadge(row.original),
    },
    {
      accessorKey: "updatedAt",
      header: "最近更新",
      cell: ({ row }) => (
        <span className="whitespace-nowrap tabular-nums text-fg-muted">
          {updatedFormatter.format(new Date(row.original.updatedAt))}
        </span>
      ),
    },
    {
      id: "actions",
      header: "操作",
      cell: ({ row }) => (
        <div className="flex items-center gap-1">
          <Button
            size="xs"
            variant="tertiary"
            type="button"
            onClick={() => onOpenReport({ id: row.original.id, name: row.original.title })}
          >
            打开
          </Button>
          <Button
            size="xs"
            variant="ghost"
            type="button"
            disabled={duplicateMutation.isPending}
            onClick={async () => {
              try {
                const copy = await duplicateMutation.mutateAsync(row.original.id);
                toast.success("已复制报表副本。");
                onOpenReport({ id: copy.id, name: copy.title });
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "复制失败。");
              }
            }}
          >
            复制
          </Button>
          {row.original.canEdit && (
            <Button
              size="xs"
              variant="ghost"
              type="button"
              disabled={deleteMutation.isPending}
              onClick={async () => {
                try {
                  await deleteMutation.mutateAsync(row.original.id);
                  toast.success("已删除报表。");
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "删除失败。");
                }
              }}
            >
              删除
            </Button>
          )}
        </div>
      ),
    },
  ], [onOpenReport, duplicateMutation, deleteMutation]);

  const { table } = useDataTable({
    columns,
    data: filtered,
    getRowId: (record) => record.id,
    state: { pagination },
    onPaginationChange: setPagination,
  });

  return (
    <WorkspaceSurface
      title={title}
      actions={
        <Button
          size="sm"
          variant="primary"
          type="button"
          disabled={createMutation.isPending}
          onClick={() => void handleCreate()}
        >
          {createMutation.isPending ? "创建中…" : "新建数据分析"}
        </Button>
      }
    >
      <PageDescription className="mt-0">
        基于当前账号有权限查看的 AI 网关观测数据发起对话式分析，生成可迭代修订与安全分享的 Chart + Markdown 报表。
      </PageDescription>

      {reportsQuery.error ? (
        <WorkspaceLoadState error={reportsQuery.error} onRetry={() => void reportsQuery.refetch()} />
      ) : (
        <DataTable
          aria-label="数据分析与报表列表"
          className="mt-4"
          emptyMessage="暂无符合条件的报表，点击右上角「新建数据分析」开始。"
          isLoading={reportsQuery.isPending}
          table={table}
          paginationProps={{
            pageSizeOptions: [10, 25],
            labels: {
              rowsPerPage: "每页",
              firstPage: "首页",
              previousPage: "上一页",
              nextPage: "下一页",
              lastPage: "末页",
              pageSummary: (page, total) => `第 ${page} / ${total} 页`,
            },
          }}
        >
          <div role="toolbar" aria-label="报表筛选" className="flex flex-wrap items-center justify-between gap-2">
            <Tabs value={filter} onValueChange={(value) => setFilter(value as HubFilter)} variant="segment" color="neutral">
              <TabsList aria-label="报表范围">
                <TabItem value="all" label="全部报表" />
                <TabItem value="mine" label="我的报表" />
                <TabItem value="shared" label="共享给我" />
              </TabsList>
            </Tabs>

            <InputGroup className="w-56">
              <InputGroupAddon align="inline-start">
                <SearchIcon aria-hidden className="size-3.5 text-fg-subtle" />
              </InputGroupAddon>
              <InputGroupInput
                aria-label="搜索报表"
                placeholder="搜索标题、创建人或摘要…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </InputGroup>
          </div>
        </DataTable>
      )}
    </WorkspaceSurface>
  );
}
