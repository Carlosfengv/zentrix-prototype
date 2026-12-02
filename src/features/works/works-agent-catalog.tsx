"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { AvatarWithDetails } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { useMockCollection, useMockScope } from "@/lib/api/hooks";
import { tenantWorksAgentQueryScope, worksAgentsPath, type WorksAgentStatus, type WorksAgentSummary } from "@/lib/api/works-agents";
import { useIcons } from "@/lib/icon-context";
import { WorkspaceLoadState, WorkspaceSurface } from "../workspace/zentrix-workspace-views";
import { WorksAgentAvatar } from "./works-agent-avatar";
import { WorksAgentCreateWizard } from "./works-agent-create-wizard";
import { formatAgentTime, worksAgentRuntimeStates } from "./works-agent-display";

const visibilityLabels = { private: "私有智能体", workspace: "工作空间共享" };

function RuntimeStatus({ status }: { status: WorksAgentStatus }) {
  const { label, tone } = worksAgentRuntimeStates[status];
  return <Badge size="sm" status={tone} variant="dot">{label}</Badge>;
}

function AgentCard({ agent, selected, showWorkspace, canChat, onOpen, onChat }: {
  agent: WorksAgentSummary;
  selected: boolean;
  showWorkspace: boolean;
  canChat: boolean;
  onOpen: () => void;
  onChat: () => Promise<void>;
}) {
  const { settings: Settings, "message-circle": Message, link: Link } = useIcons();
  const [starting, setStarting] = useState(false);
  const channels = agent.channelTypes ?? [];

  async function startChat() {
    setStarting(true);
    try {
      await onChat();
    } finally {
      setStarting(false);
    }
  }

  return <Card label={agent.name} selected={selected} onClick={onOpen} className="min-h-42 border border-border-subtle pb-0">
    <div className="flex flex-1 items-start gap-3 p-4">
      <WorksAgentAvatar name={agent.name} size="lg" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="min-w-0 truncate text-body font-medium text-fg-default" title={agent.name}>{agent.name}</h3>
          <Badge size="sm" status="neutral" className="shrink-0">{visibilityLabels[agent.visibility]}</Badge>
        </div>
        <p className="mt-1 line-clamp-2 text-label leading-5 text-fg-muted" title={agent.description}>{agent.description || "暂无说明"}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 text-label leading-5 text-fg-muted">
          <time dateTime={agent.createdAt}>创建于 {formatAgentTime(agent.createdAt)}</time>
          {showWorkspace && <span className="truncate" title={agent.workspaceLabel}>{agent.workspaceLabel}</span>}
        </div>
      </div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle px-4 py-3">
      <div className="flex min-w-0 items-center gap-2">
        <RuntimeStatus status={agent.status} />
        {channels.length > 0 ? (
          <span className="flex min-w-0 items-center gap-1 text-label text-fg-muted" title={channels.join("、")}>
            <Link aria-hidden size={14} className="shrink-0" />
            <span className="truncate">{channels[0]}</span>
            {channels.length > 1 && <span className="shrink-0">+{channels.length - 1}</span>}
          </span>
        ) : <span className="text-label text-fg-muted">未接入 IM 工具</span>}
      </div>
      <div className="relative z-action ml-auto flex shrink-0 items-center gap-2">
        <Button type="button" variant="tertiary" size="sm" iconOnly aria-label={`查看${agent.name}配置`} title="查看配置" onClick={onOpen}>
          <Settings aria-hidden />
        </Button>
        {canChat && <Button type="button" variant="tertiary" size="sm" aria-label={`与${agent.name}对话`}
          loading={starting} disabled={agent.status !== "running"} leadingIcon={Message} onClick={() => void startChat()}>
          对话
        </Button>}
      </div>
    </div>
  </Card>;
}

const columns: ColumnDef<WorksAgentSummary>[] = [
  { accessorKey: "name", header: "智能体", cell: ({ row }) => (
    <AvatarWithDetails className="min-w-40 max-w-80" avatar={<WorksAgentAvatar name={row.original.name} />}
      name={row.original.name} description={row.original.description} />
  ) },
  { accessorKey: "status", header: "运行状态", cell: ({ row }) => <RuntimeStatus status={row.original.status} /> },
  { accessorKey: "workspaceLabel", header: "工作空间" },
  { accessorKey: "owner", header: "拥有者" },
  { accessorKey: "visibility", header: "可见范围", cell: ({ row }) => visibilityLabels[row.original.visibility] },
  { accessorKey: "version", header: "版本" },
];

export function WorksAgentCatalog({ tenantWide, createWorkspaceLabel, selectedAgentId, writableWorkspaceIds, onOpen, onStartConversation }: {
  tenantWide: boolean;
  createWorkspaceLabel?: string;
  selectedAgentId?: string;
  writableWorkspaceIds: readonly string[];
  onOpen: (agent: WorksAgentSummary) => void;
  onStartConversation: (agentId: string, workspaceId?: string) => Promise<void>;
}) {
  const { grid: Grid, table: Table } = useIcons();
  const { scenario } = useMockScope();
  const list = useMockCollection<WorksAgentSummary>(worksAgentsPath, { scope: tenantWide ? tenantWorksAgentQueryScope : undefined });
  const [layout, setLayout] = useState<"cards" | "table">("cards");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [workspaceFilter, setWorkspaceFilter] = useState("all");
  const workspaces = useMemo(() => new Map(list.data?.map((agent) => [agent.workspaceId, agent.workspaceLabel])), [list.data]);
  const workspace = workspaces.has(workspaceFilter) ? workspaceFilter : "all";
  const agents = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (list.data ?? []).filter((agent) =>
      (status === "all" || agent.status === status) && (workspace === "all" || agent.workspaceId === workspace) &&
      `${agent.name} ${agent.description} ${agent.owner}`.toLowerCase().includes(term));
  }, [list.data, search, status, workspace]);
  const { table } = useDataTable({ columns, data: agents, getRowId: (agent) => agent.id });

  return (
    <WorkspaceSurface title="智能体" actions={createWorkspaceLabel && <WorksAgentCreateWizard
      tenantWide={tenantWide}
      workspaceLabel={createWorkspaceLabel}
      onCreated={() => {
        setSearch("");
        setStatus("all");
        setWorkspaceFilter("all");
        table.setPageIndex(0);
      }}
      onStartConversation={onStartConversation}
    />}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-1 flex-wrap gap-2" role="group" aria-label="筛选智能体">
            <Input aria-label="搜索智能体" className="w-full sm:max-w-64" placeholder="搜索名称、说明或拥有者" value={search} onChange={(event) => setSearch(event.target.value)} />
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger aria-label="运行状态" />
              <SelectContent>
                <SelectItem value="all">全部状态</SelectItem>
                {Object.entries(worksAgentRuntimeStates).map(([id, item]) => <SelectItem key={id} value={id}>{item.label}</SelectItem>)}
              </SelectContent>
            </Select>
            {tenantWide && <Select value={workspace} onValueChange={setWorkspaceFilter}>
              <SelectTrigger aria-label="工作空间筛选" />
              <SelectContent>
                <SelectItem value="all">全部工作空间</SelectItem>
                {[...workspaces].map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
              </SelectContent>
            </Select>}
          </div>
          <div className="ml-auto flex gap-1" role="group" aria-label="智能体视图">
            <Button type="button" size="sm" variant={layout === "cards" ? "secondary" : "ghost"} leadingIcon={Grid}
              aria-pressed={layout === "cards"} onClick={() => setLayout("cards")}>卡片</Button>
            <Button type="button" size="sm" variant={layout === "table" ? "secondary" : "ghost"} leadingIcon={Table}
              aria-pressed={layout === "table"} onClick={() => setLayout("table")}>表格</Button>
          </div>
        </div>
        {list.error ? <WorkspaceLoadState error={list.error} onRetry={() => void list.refetch()} />
          : layout === "table" ? <DataTable aria-label="智能体列表" table={table} isLoading={list.isPending}
            loadingMessage="正在加载智能体…" emptyMessage="没有匹配的智能体。" showPagination={agents.length > 10}
            activeRowId={selectedAgentId} onRowActivate={(row) => onOpen(row.original)} />
          : list.isPending ? <WorkspaceLoadState loadingLabel="正在加载智能体…" onRetry={() => void list.refetch()} />
          : agents.length === 0 ? <p className="rounded-lg border border-border-subtle p-5 text-body text-fg-muted" role="status">没有匹配的智能体。</p>
          : <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3" role="group" aria-label="智能体卡片">
            {agents.map((agent) => <AgentCard key={agent.id} agent={agent} selected={agent.id === selectedAgentId}
              showWorkspace={tenantWide} canChat={scenario !== "readonly" && writableWorkspaceIds.includes(agent.workspaceId)}
              onOpen={() => onOpen(agent)} onChat={() => onStartConversation(agent.id, agent.workspaceId)} />)}
          </div>}
      </div>
    </WorkspaceSurface>
  );
}
