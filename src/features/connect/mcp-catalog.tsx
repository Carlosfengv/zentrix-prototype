"use client";

import { useMemo, useState } from "react";
import { ResourceListTable } from "@/components/blocks/resource-list-table-01";
import { Button } from "@/components/ui/button";
import { InlineNotice } from "@/components/ui/inline-notice";
import { ConnectWorkspacePicker, useConnectGrantedResources } from "./connect-resource-access";
import { toMcpListItem } from "./mcp-resource-view";
import { useMcpCatalog, type McpRecordTarget } from "./use-mcp-resource";

export function McpCatalog({ canManage, onOpen }: { canManage: boolean; onOpen: (target: McpRecordTarget) => void }) {
  const { scope, list } = useMcpCatalog(canManage);
  const grants = useConnectGrantedResources(!canManage);
  const query = canManage ? list : grants;
  const workspaces = canManage ? undefined : grants.data?.workspaces;
  const [workspace, setWorkspace] = useState("all");
  const workspaceId = workspaces?.some(({ id }) => id === workspace) ? workspace : "all";
  const resources = useMemo(() => {
    if (canManage) return list.data?.map(toMcpListItem) ?? [];
    return grants.data?.mcp.filter(({ access }) => workspaceId === "all" || access.workspaces.some(({ id }) => id === workspaceId))
      .map((resource) => ({ ...toMcpListItem(resource), visibility: resource.access.workspaces.map(({ label }) => label).join("、") })) ?? [];
  }, [canManage, list.data, grants.data, workspaceId]);
  const noGrants = !canManage && grants.data?.mcp.length === 0;

  return <ResourceListTable
    preset="mcp"
    labels={{ ariaLabel: "MCP 服务列表", searchPlaceholder: "搜索 MCP 服务", enabled: "已发布", draft: "未发布", statusFilter: "发布状态", visibility: "可用范围" }}
    resources={query.isError ? [] : resources}
    isLoading={query.isPending}
    loadingMessage="正在加载 MCP…"
    emptyState={query.isError ? (
      <div className="flex flex-wrap items-center justify-center gap-2 py-4">
        <InlineNotice role="alert" variant="emphasized" tone="danger">无法加载 MCP 列表。</InlineNotice>
        <Button size="sm" variant="tertiary" onClick={() => void query.refetch()}>重试</Button>
      </div>
    ) : noGrants ? <div className="space-y-1 py-4 text-center">
      <p className="text-body font-medium">暂无已分发 MCP 服务</p>
      <p className="text-label text-fg-muted">请联系租户管理员为你分发应用连接。</p>
    </div> : undefined}
    toolbarTrailing={workspaces && workspaces.length > 1 &&
      <ConnectWorkspacePicker value={workspaceId} options={workspaces} onChange={setWorkspace} all />}
    onRowActivate={({ id, name }, records) => onOpen({ id, name, scope, recordIds: records.map((record) => record.id) })}
    showCreateAction={false}
    showRefreshAction={false}
    surface="plain"
  />;
}
