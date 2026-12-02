"use client";

import { useMemo } from "react";
import { ResourceListTable } from "@/components/blocks/resource-list-table-01";
import { Button } from "@/components/ui/button";
import { InlineNotice } from "@/components/ui/inline-notice";
import { toMcpListItem } from "./mcp-resource-view";
import { useMcpCatalog, type McpRecordTarget } from "./use-mcp-resource";

export function McpCatalog({ onOpen }: { onOpen: (target: McpRecordTarget) => void }) {
  const { scope, list } = useMcpCatalog();
  const resources = useMemo(() => list.data?.map(toMcpListItem) ?? [], [list.data]);

  return <ResourceListTable
    className="mt-4"
    preset="mcp"
    labels={{ ariaLabel: "MCP 服务列表", searchPlaceholder: "搜索 MCP 服务", enabled: "已发布", draft: "未发布", statusFilter: "发布状态" }}
    resources={list.isError ? [] : resources}
    isLoading={list.isPending}
    loadingMessage="正在加载 MCP…"
    emptyState={list.isError ? (
      <div className="flex flex-wrap items-center justify-center gap-2 py-4">
        <InlineNotice role="alert" variant="emphasized" tone="danger">无法加载 MCP 列表。</InlineNotice>
        <Button size="sm" variant="tertiary" onClick={() => void list.refetch()}>重试</Button>
      </div>
    ) : undefined}
    onRowActivate={({ id, name }, records) => onOpen({ id, name, scope, recordIds: records.map((record) => record.id) })}
    showCreateAction={false}
    showRefreshAction={false}
    surface="plain"
  />;
}
