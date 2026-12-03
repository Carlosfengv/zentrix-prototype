"use client";

import { useMemo, useState, type FormEvent } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { Fieldset, FieldsetLegend } from "@/components/ui/field";
import { InlineNotice } from "@/components/ui/inline-notice";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { mockRequest } from "@/lib/api/client";
import { useChannelMutation } from "@/lib/api/enterprise-channel-hooks";
import { connectChannelsPath, enterpriseChannelProviders, type ChannelAgentLink, type ChannelMessageReceipt, type ChannelWorkspace, type ConnectChannelCatalog, type EnterpriseChannelKind } from "@/lib/api/enterprise-channels";
import { useMockRecord, useMockScope } from "@/lib/api/hooks";
import { ChannelIdentityRow, ChannelStateBadge, ChannelTime } from "../enterprise-channels/channel-display";
import type { OpenTrace } from "../eval/workspace-diagnostics";
import type { WorkspaceTrace } from "../eval/workspace-trace-data";
import { WorkspaceLoadState, WorkspaceSurface } from "../workspace/zentrix-workspace-views";

type Channel = ConnectChannelCatalog["types"][number];
type Call = Channel["calls"][number];
type OpenChannelSession = (session: ChannelMessageReceipt["session"], workspaceId: string) => void;

const callStatus = {
  succeeded: { label: "成功", tone: "success" },
  blocked: { label: "已拦截", tone: "warning" },
  failed: { label: "失败", tone: "danger" },
} as const;

function OpenStatus({ enabled }: { enabled: boolean }) {
  return <Badge size="sm" variant="dot" status={enabled ? "success" : "neutral"}>{enabled ? "已开放" : "已关闭"}</Badge>;
}

function ChannelAccessForm({ channel, workspaces, readOnly }: { channel: Channel; workspaces: ChannelWorkspace[]; readOnly: boolean }) {
  const [draftEnabled, setDraftEnabled] = useState<boolean>();
  const [draftTargets, setDraftTargets] = useState<string[]>();
  const mutation = useChannelMutation();
  const label = enterpriseChannelProviders[channel.kind].label;
  const disabled = readOnly || mutation.isPending;
  const enabled = draftEnabled ?? channel.enabled;
  const targets = draftTargets ?? channel.workspaceIds;
  const changedStatus = enabled !== channel.enabled;
  const changedTargets = targets.length !== channel.workspaceIds.length ||
    targets.some((id) => !channel.workspaceIds.includes(id));
  const changed = changedStatus || changedTargets;
  const interrupted = channel.bindings.filter(({ workspaceId, state }) => state === "ready" && (!enabled || !targets.includes(workspaceId))).length;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || !changed) return;
    try {
      await mutation.mutateAsync({
        path: connectChannelsPath + "/types/" + channel.kind,
        method: "PATCH",
        body: { enabled: changedStatus ? enabled : undefined, workspaceIds: changedTargets ? targets : undefined },
      });
      setDraftEnabled(undefined);
      setDraftTargets(undefined);
      toast.success(label + "授权已保存");
    } catch { /* The form displays the service error. */ }
  }

  return <form className="max-w-xl space-y-4" onSubmit={save}>
    <div className="space-y-1">
      <Switch label={"开放" + label} checked={enabled} disabled={disabled} onCheckedChange={setDraftEnabled} className="-mx-3 w-fit font-medium" />
      <p className="text-body text-fg-muted">开放后，获得授权的工作空间可以在 Works 配置{label}机器人。</p>
    </div>
    <Fieldset className="space-y-2">
      <FieldsetLegend>授权工作空间</FieldsetLegend>
      {workspaces.length ? <div className="divide-y divide-border-subtle rounded-lg border-hairline border-border-subtle">
        {workspaces.map(({ id, label }) => <div key={id} className="flex items-center gap-2 px-3 py-2.5">
          <Checkbox aria-label={label} disabled={disabled} checked={targets.includes(id)} onCheckedChange={(checked) => {
            setDraftTargets((previous) => {
              const current = previous ?? channel.workspaceIds;
              return checked ? [...current, id] : current.filter((value) => value !== id);
            });
          }} />
          <span className="text-body text-fg-default">{label}</span>
        </div>)}
      </div> : <p className="text-body text-fg-muted">当前租户没有已开通 Works 的工作空间。</p>}
    </Fieldset>
    {interrupted > 0 && <InlineNotice variant="emphasized" tone="warning">保存后，{interrupted} 条智能体连接将停止收发新消息。</InlineNotice>}
    {mutation.error && <InlineNotice role="alert" variant="emphasized" tone="danger">{mutation.error.message}</InlineNotice>}
    {!readOnly && <Button type="submit" size="sm" disabled={!changed} loading={mutation.isPending}>保存授权</Button>}
  </form>;
}

function ChannelAgentLinks({ bindings, workspaces }: { bindings: ChannelAgentLink[]; workspaces: ChannelWorkspace[] }) {
  const columns = useMemo<ColumnDef<ChannelAgentLink>[]>(() => [
    { accessorKey: "agentName", header: "智能体" },
    { accessorKey: "workspaceId", header: "工作空间", cell: ({ row }) => workspaces.find(({ id }) => id === row.original.workspaceId)?.label ?? row.original.workspaceId },
    { accessorKey: "connectionName", header: "机器人连接" },
    { accessorKey: "state", header: "接入状态", cell: ({ row }) => <ChannelStateBadge state={row.original.state} /> },
    { accessorKey: "lastMessageAt", header: "最近收发", cell: ({ row }) => <ChannelTime value={row.original.lastMessageAt} /> },
  ], [workspaces]);
  const { table } = useDataTable({ data: bindings, columns, getRowId: ({ workspaceId, connectionId }) => workspaceId + ":" + connectionId });
  return <DataTable table={table} aria-label="对接智能体" showPagination={bindings.length > 10} emptyMessage="该频道还没有对接智能体。" />;
}

function ChannelCallTrace({ traceId, onOpen }: { traceId: string; onOpen: OpenTrace }) {
  const scope = useMockScope();
  const [loading, setLoading] = useState(false);
  return <Button size="xs" variant="ghost" loading={loading} onClick={async (event) => {
    const trigger = event.currentTarget;
    setLoading(true);
    try {
      const trace = await mockRequest<WorkspaceTrace>("connect/traces/" + encodeURIComponent(traceId), { scope });
      onOpen(trace, trigger);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "无法加载 Trace。");
    } finally {
      setLoading(false);
    }
  }}>Trace</Button>;
}

function ChannelCalls({ calls, workspaces, onOpenSession, onOpenTrace }: {
  calls: Call[];
  workspaces: ChannelWorkspace[];
  onOpenSession?: OpenChannelSession;
  onOpenTrace?: OpenTrace;
}) {
  const [workspace, setWorkspace] = useState("all");
  const rows = useMemo(() => workspace === "all" ? calls : calls.filter(({ workspaceId }) => workspaceId === workspace), [calls, workspace]);
  const columns = useMemo<ColumnDef<Call>[]>(() => {
    const result: ColumnDef<Call>[] = [
      { accessorKey: "at", header: "时间", cell: ({ row }) => <ChannelTime value={row.original.at} /> },
      { accessorKey: "workspaceId", header: "工作空间", cell: ({ row }) => workspaces.find(({ id }) => id === row.original.workspaceId)?.label ?? row.original.workspaceId },
      { accessorKey: "agentName", header: "智能体", cell: ({ row: { original } }) => <div className="min-w-24 space-y-0.5">
        <p>{original.agentName}</p>
        <p className="text-label text-fg-muted">{original.connectionName}</p>
      </div> },
      { accessorKey: "direction", header: "方向", cell: ({ row }) => row.original.direction === "inbound" ? "接收" : "回复" },
      { accessorKey: "status", header: "状态", cell: ({ row }) => {
        const { label, tone } = callStatus[row.original.status];
        return <Badge size="sm" variant="dot" status={tone}>{label}</Badge>;
      } },
      { id: "result", header: "收发结果", cell: ({ row: { original } }) => original.error
        ? <span className="block min-w-32 max-w-64 whitespace-normal text-label text-fg-muted" title={original.error.code}>{original.error.message}</span>
        : original.durationMs !== undefined ? <span className="tabular-nums">{original.durationMs} ms</span> : "已收到私聊" },
    ];
    if (onOpenSession || onOpenTrace) result.push({
      id: "actions",
      size: 104,
      header: () => <div className="text-right">查看</div>,
      cell: ({ row: { original } }) => <div className="flex items-center justify-end gap-1">
        {onOpenSession && original.session && <Button size="xs" variant="ghost" onClick={() => {
          if (original.session) onOpenSession(original.session, original.workspaceId);
        }}>会话</Button>}
        {onOpenTrace && original.traceId && <ChannelCallTrace traceId={original.traceId} onOpen={onOpenTrace} />}
      </div>,
    });
    return result;
  }, [workspaces, onOpenSession, onOpenTrace]);
  const { table } = useDataTable({
    data: rows, columns, getRowId: ({ id }) => id,
    initialState: { columnPinning: { right: ["actions"] } },
  });

  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Select size="sm" value={workspace} onValueChange={setWorkspace}>
        <SelectTrigger aria-label="按工作空间筛选收发记录" />
        <SelectContent>
          <SelectItem value="all">全部工作空间</SelectItem>
          {workspaces.map(({ id, label }) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
        </SelectContent>
      </Select>
      {calls.length === 50 && <span className="text-label text-fg-muted">最近 50 条记录</span>}
    </div>
    <DataTable table={table} aria-label="频道收发记录" emptyMessage="此范围内暂无收发记录。" showPagination={rows.length > 10} />
  </div>;
}

export function ConnectEnterpriseChannels({ onOpenSession, onOpenTrace }: {
  onOpenSession?: OpenChannelSession;
  onOpenTrace?: OpenTrace;
}) {
  const scope = useMockScope();
  const query = useMockRecord<ConnectChannelCatalog>(connectChannelsPath);
  const [selection, setSelection] = useState<{ tenantId: string; kind: EnterpriseChannelKind }>();
  const data = query.data;
  const selected = selection?.tenantId === scope.tenantId ? data?.types.find(({ kind }) => kind === selection.kind) : undefined;
  const columns = useMemo<ColumnDef<Channel>[]>(() => [
    { accessorKey: "kind", header: "IM 工具", cell: ({ row }) => <ChannelIdentityRow kind={row.original.kind} variant="table" /> },
    { accessorKey: "enabled", header: "租户开放状态", cell: ({ row }) => <OpenStatus enabled={row.original.enabled} /> },
    { accessorKey: "workspaceIds", header: "已授权工作空间", cell: ({ row }) => {
      const workspaces = data?.workspaces.filter(({ id }) => row.original.workspaceIds.includes(id)) ?? [];
      return workspaces.length ? <div className="flex flex-wrap gap-1">
        {workspaces.map(({ id, label }) => <Badge key={id} size="sm">{label}</Badge>)}
      </div> : <span className="text-fg-muted">未授权</span>;
    } },
    { id: "agents", header: "对接智能体", cell: ({ row }) => {
      const count = new Set(row.original.bindings.map(({ workspaceId, agentId }) => workspaceId + ":" + agentId)).size;
      return <span className="tabular-nums">{count}</span>;
    } },
    { id: "recent", header: "最近收发", cell: ({ row }) => <ChannelTime value={row.original.calls[0]?.at} /> },
  ], [data?.workspaces]);
  const { table } = useDataTable({ data: data?.types ?? [], columns, getRowId: ({ kind }) => kind });

  if (data && selected && !query.error) {
    return <WorkspaceSurface title={enterpriseChannelProviders[selected.kind].label} breadcrumb={{ label: "企业频道", onBack: () => setSelection(undefined) }} actions={<OpenStatus enabled={selected.enabled} />}>
      <Tabs key={scope.tenantId + ":" + selected.kind} defaultValue="access" variant="pill" className="gap-4">
        <TabsList aria-label="频道详情" className="w-fit">
          <TabItem value="access" label="可用范围" />
          <TabItem value="agents" label="对接智能体" />
          <TabItem value="calls" label="收发记录" />
        </TabsList>
        <TabPanel value="access"><ChannelAccessForm channel={selected} workspaces={data.workspaces} readOnly={scope.scenario === "readonly"} /></TabPanel>
        <TabPanel value="agents"><ChannelAgentLinks bindings={selected.bindings} workspaces={data.workspaces} /></TabPanel>
        <TabPanel value="calls"><ChannelCalls calls={selected.calls} workspaces={data.workspaces} onOpenSession={onOpenSession} onOpenTrace={onOpenTrace} /></TabPanel>
      </Tabs>
    </WorkspaceSurface>;
  }

  return <WorkspaceSurface title="企业频道" bodyClassName="space-y-3">
    <p className="text-body text-fg-muted">选择租户可用的 IM 频道，并按频道授权工作空间。</p>
    {!data || query.error
      ? <WorkspaceLoadState error={query.error} loadingLabel="正在加载企业频道…" onRetry={() => void query.refetch()} />
      : <DataTable table={table} aria-label="企业频道列表" showPagination={false}
          onRowActivate={({ original }) => setSelection({ tenantId: scope.tenantId, kind: original.kind })} />}
  </WorkspaceSurface>;
}
