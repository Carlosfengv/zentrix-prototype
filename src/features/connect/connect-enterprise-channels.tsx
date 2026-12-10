"use client";

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { DetailList, DetailListItem, DetailListLabel, DetailListValue } from "@/components/ui/detail-list";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Fieldset, FieldsetLegend } from "@/components/ui/field";
import { InlineNotice } from "@/components/ui/inline-notice";
import { PageDescription } from "@/components/ui/page-layout";
import { ResourceDetailLayout } from "@/components/ui/resource-detail-layout";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { mockRequest } from "@/lib/api/client";
import { useChannelMutation } from "@/lib/api/enterprise-channel-hooks";
import { connectChannelsPath, enterpriseChannelProviders, type ChannelAgentLink, type ChannelMessageReceipt, type ChannelWorkspace, type ConnectChannelCatalog, type EnterpriseChannelKind } from "@/lib/api/enterprise-channels";
import { useMockRecord, useMockScope } from "@/lib/api/hooks";
import { ChannelIdentityRow, ChannelLogo, ChannelStateBadge, ChannelTime } from "../enterprise-channels/channel-display";
import type { OpenTrace } from "../eval/workspace-diagnostics";
import type { WorkspaceTrace } from "../eval/workspace-trace-data";
import { connectChannelsPage } from "../workspace/workspace-products";
import { WorkspaceRecordHeader } from "../workspace/workspace-record-header";
import { WorkspaceLoadState, WorkspaceSurface } from "../workspace/zentrix-workspace-views";

type Channel = ConnectChannelCatalog["types"][number];
type ChannelRecord = Channel & { id: EnterpriseChannelKind; name: string };
type Call = Channel["calls"][number];
type OpenChannelSession = (session: ChannelMessageReceipt["session"], workspaceId: string) => void;

const callStatus = {
  succeeded: { label: "成功", tone: "success" },
  blocked: { label: "已拦截", tone: "warning" },
  failed: { label: "失败", tone: "danger" },
} as const;

function ChannelAccessStatus({ channel, canManage, detail }: { channel: Channel; canManage: boolean; detail?: boolean }) {
  const label = canManage ? (channel.enabled ? "已开放" : "已关闭") : "已授权";
  return <Badge size="sm" variant={detail ? "strong" : "dot"} status={channel.enabled ? "success" : "neutral"}>{label}</Badge>;
}

function channelAgentCount({ bindings }: Channel) {
  return new Set(bindings.map(({ workspaceId, agentId }) => workspaceId + ":" + agentId)).size;
}

function ChannelAvailability({ channel, readOnly }: { channel: ChannelRecord; readOnly: boolean }) {
  const [draftEnabled, setDraftEnabled] = useState<boolean>();
  const mutation = useChannelMutation();
  const enabled = draftEnabled ?? channel.enabled;
  const changed = enabled !== channel.enabled;
  const disabled = readOnly || mutation.isPending;
  const interrupted = changed && !enabled ? channel.bindings.filter(({ state }) => state === "ready").length : 0;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || !changed) return;
    try {
      await mutation.mutateAsync({
        path: connectChannelsPath + "/types/" + channel.kind,
        method: "PATCH",
        body: { enabled },
      });
      setDraftEnabled(undefined);
      toast.success(channel.name + (enabled ? "已开放" : "已关闭"));
    } catch { /* The form displays the service error. */ }
  }

  return <form className="space-y-1" onSubmit={save}>
    <DetailListItem>
      <DetailListLabel>开放状态</DetailListLabel>
      <DetailListValue><Switch label={"开放" + channel.name} checked={enabled} disabled={disabled} onCheckedChange={setDraftEnabled} /></DetailListValue>
    </DetailListItem>
    {interrupted > 0 && <InlineNotice variant="emphasized" tone="warning">关闭后，{interrupted} 条智能体连接将停止收发新消息。</InlineNotice>}
    {mutation.error && <InlineNotice role="alert" variant="emphasized" tone="danger">{mutation.error.message}</InlineNotice>}
    {!readOnly && (changed || mutation.isPending) && <div className="flex justify-end">
      <Button type="submit" size="sm" loading={mutation.isPending}>保存状态</Button>
    </div>}
  </form>;
}

function ChannelScopeEditAction({ channel, workspaces, readOnly }: {
  channel: ChannelRecord;
  workspaces: ChannelWorkspace[];
  readOnly: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>();
  const mutation = useChannelMutation();
  const targets = draft ?? channel.workspaceIds;
  const changed = targets.length !== channel.workspaceIds.length || targets.some((id) => !channel.workspaceIds.includes(id));
  const interrupted = channel.bindings.filter(({ workspaceId, state }) => state === "ready" && !targets.includes(workspaceId)).length;
  const disabled = readOnly || mutation.isPending;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || !changed) return;
    try {
      await mutation.mutateAsync({
        path: connectChannelsPath + "/types/" + channel.kind,
        method: "PATCH",
        body: { workspaceIds: targets },
      });
      setOpen(false);
      toast.success(channel.name + "授权已保存");
    } catch { /* The dialog displays the service error. */ }
  }

  return <Dialog open={open} onOpenChange={(next, event) => {
    if (mutation.isPending) {
      event.cancel();
      return;
    }
    if (next) {
      setDraft(undefined);
      mutation.reset();
    }
    setOpen(next);
  }}>
    <DialogTrigger render={<Button type="button" size="sm" variant="tertiary" disabled={disabled} />}>编辑范围</DialogTrigger>
    <DialogContent size="md" closeButtonLabel="关闭范围编辑" closeButtonDisabled={mutation.isPending}
      className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain">
      <DialogHeader>
        <DialogTitle>编辑可用范围</DialogTitle>
        <DialogDescription>选择可使用{channel.name}的工作空间。</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={save}>
        <Fieldset className="space-y-2">
          <FieldsetLegend>授权工作空间</FieldsetLegend>
          {workspaces.length > 0 ? <div className="divide-y divide-border-subtle rounded-lg border-hairline border-border-subtle">
            {workspaces.map(({ id, label }) => <label key={id} className="flex items-center gap-2 px-3 py-2.5 text-body">
              <Checkbox disabled={disabled} checked={targets.includes(id)} onCheckedChange={(checked) => {
                setDraft((previous) => {
                  const current = previous ?? channel.workspaceIds;
                  return checked ? [...current, id] : current.filter((value) => value !== id);
                });
              }} />
              {label}
            </label>)}
          </div> : <PageDescription className="mt-0">当前租户没有已开通 Works 的工作空间。</PageDescription>}
        </Fieldset>
        {interrupted > 0 && <InlineNotice variant="emphasized" tone="warning">保存后，{interrupted} 条智能体连接将停止收发新消息。</InlineNotice>}
        {mutation.error && <InlineNotice role="alert" variant="emphasized" tone="danger">{mutation.error.message}</InlineNotice>}
        <DialogFooter>
          <DialogClose disabled={mutation.isPending} render={<Button type="button" variant="tertiary" />}>取消</DialogClose>
          <Button type="submit" disabled={!changed || readOnly} loading={mutation.isPending}>保存授权</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

function ChannelWorkspaceList({ workspaces, title }: { workspaces: ChannelWorkspace[]; title: string }) {
  return <section className="max-w-xl space-y-3">
    <h2 className="text-title font-semibold text-fg-default">{title}</h2>
    {workspaces.length > 0 ? <ul className="divide-y divide-border-subtle rounded-lg border-hairline border-border-subtle">
      {workspaces.map(({ id, label }) => <li key={id} className="px-3 py-2.5 text-body">{label}</li>)}
    </ul> : <PageDescription className="mt-0">尚未授权工作空间。</PageDescription>}
  </section>;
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

function ChannelDetail({ channel, workspaces, canManage, readOnly, header, onOpenSession, onOpenTrace }: {
  channel: ChannelRecord;
  workspaces: ChannelWorkspace[];
  canManage: boolean;
  readOnly: boolean;
  header: ReactNode;
  onOpenSession?: OpenChannelSession;
  onOpenTrace?: OpenTrace;
}) {
  const [tab, setTab] = useState("overview");
  const activeTab = canManage ? tab : "overview";
  const overview = activeTab === "overview";
  const grantedWorkspaces = workspaces.filter(({ id }) => channel.workspaceIds.includes(id));
  const { transport } = enterpriseChannelProviders[channel.kind];

  return <Tabs value={activeTab} onValueChange={setTab} variant="pill" className="h-full min-h-0 min-w-0 flex-1">
    <ResourceDetailLayout
      embedded
      contentHeader={header}
      leading={<ChannelLogo kind={channel.kind} size={28} />}
      title={channel.name}
      description={`通过${channel.name}私聊访问工作空间中接入的智能体。`}
      status={<ChannelAccessStatus channel={channel} canManage={canManage} detail />}
      actions={canManage && <ChannelScopeEditAction channel={channel} workspaces={workspaces} readOnly={readOnly} />}
      aside={overview && <DetailList aria-label="频道属性">
        <DetailListItem><DetailListLabel>连接方式</DetailListLabel><DetailListValue>{transport}</DetailListValue></DetailListItem>
        {canManage && <ChannelAvailability channel={channel} readOnly={readOnly} />}
        <DetailListItem><DetailListLabel>已授权工作空间</DetailListLabel><DetailListValue>{grantedWorkspaces.length}</DetailListValue></DetailListItem>
        {canManage && <DetailListItem><DetailListLabel>对接智能体</DetailListLabel><DetailListValue>{channelAgentCount(channel)}</DetailListValue></DetailListItem>}
      </DetailList>}
      asideLabel="频道属性"
      asideSide="left"
      asideWidth="25rem"
      scrollMode={overview ? "columns" : "body"}
      tabs={<TabsList aria-label="频道详情" className="my-0 w-max">
        <TabItem value="overview" label="基本信息" />
        {canManage && <>
          <TabItem value="access" label="可用范围" />
          <TabItem value="agents" label="对接智能体" />
          <TabItem value="calls" label="收发记录" />
        </>}
      </TabsList>}
    >
      <TabPanel value="overview" className="space-y-3">
        {canManage ? <section className="max-w-xl space-y-3">
          <h2 className="text-title font-semibold text-fg-default">接入说明</h2>
          <PageDescription className="mt-0">开放后，获授权的工作空间可以在 Works 的「IM 工具」配置{channel.name}机器人。</PageDescription>
        </section> : <>
          <ChannelWorkspaceList workspaces={grantedWorkspaces} title="可用工作空间" />
          <PageDescription className="mt-0 max-w-xl">在 Works 选择对应的工作空间，再到「IM 工具」查看机器人连接状态或绑定个人 IM 身份。</PageDescription>
        </>}
      </TabPanel>
      {canManage && <>
        <TabPanel value="access"><ChannelWorkspaceList workspaces={grantedWorkspaces} title="已授权工作空间" /></TabPanel>
        <TabPanel value="agents"><ChannelAgentLinks bindings={channel.bindings} workspaces={workspaces} /></TabPanel>
        <TabPanel value="calls"><ChannelCalls calls={channel.calls} workspaces={workspaces} onOpenSession={onOpenSession} onOpenTrace={onOpenTrace} /></TabPanel>
      </>}
    </ResourceDetailLayout>
  </Tabs>;
}

export function ConnectEnterpriseChannels({ onOpenSession, onOpenTrace }: {
  onOpenSession?: OpenChannelSession;
  onOpenTrace?: OpenTrace;
}) {
  const scope = useMockScope();
  const query = useMockRecord<ConnectChannelCatalog>(connectChannelsPath);
  const [selection, setSelection] = useState<{ tenantId: string; accountId?: string; kind: EnterpriseChannelKind }>();
  const data = query.data;
  const canManage = data?.canManage ?? false;
  const records = useMemo<ChannelRecord[]>(() => (data?.types ?? []).map((channel) => ({
    ...channel, id: channel.kind, name: enterpriseChannelProviders[channel.kind].label,
  })), [data?.types]);
  const selected = selection?.tenantId === scope.tenantId && selection.accountId === scope.accountId
    ? records.find(({ kind }) => kind === selection.kind) : undefined;
  const columns = useMemo<ColumnDef<ChannelRecord>[]>(() => {
    const result: ColumnDef<ChannelRecord>[] = [
      { accessorKey: "kind", header: "IM 工具", cell: ({ row }) => <ChannelIdentityRow kind={row.original.kind} variant="table" /> },
      { accessorKey: "enabled", header: canManage ? "租户开放状态" : "授权状态", cell: ({ row }) => <ChannelAccessStatus channel={row.original} canManage={canManage} /> },
      { accessorKey: "workspaceIds", header: canManage ? "已授权工作空间" : "可用工作空间", cell: ({ row }) => {
        const workspaces = data?.workspaces.filter(({ id }) => row.original.workspaceIds.includes(id)) ?? [];
        return workspaces.length ? <div className="flex flex-wrap gap-1">
          {workspaces.map(({ id, label }) => <Badge key={id} size="sm">{label}</Badge>)}
        </div> : <span className="text-fg-muted">未授权</span>;
      } },
    ];
    if (canManage) result.push(
      { id: "agents", header: "对接智能体", cell: ({ row }) => <span className="tabular-nums">{channelAgentCount(row.original)}</span> },
      { id: "recent", header: "最近收发", cell: ({ row }) => <ChannelTime value={row.original.calls[0]?.at} /> },
    );
    return result;
  }, [canManage, data?.workspaces]);
  const { table } = useDataTable({ data: records, columns, getRowId: ({ id }) => id });

  function openRecord({ kind }: ChannelRecord) {
    setSelection({ tenantId: scope.tenantId, accountId: scope.accountId, kind });
  }

  if (data && selected && !query.error) {
    const header = <WorkspaceRecordHeader record={selected} records={records} listLabel={connectChannelsPage.label} recordLabel="频道"
      onBack={() => setSelection(undefined)} onNavigate={openRecord} />;
    return <ChannelDetail key={selected.id} channel={selected} workspaces={data.workspaces} canManage={canManage}
      readOnly={scope.scenario === "readonly"} header={header} onOpenSession={onOpenSession} onOpenTrace={onOpenTrace} />;
  }

  return <WorkspaceSurface title={connectChannelsPage.label} bodyClassName="space-y-3">
    {data && <PageDescription className="mt-0">{canManage ? "在详情中开放 IM 工具并授权给工作空间。" : "查看已授权给你所在工作空间的 IM 工具。"}</PageDescription>}
    {!data || query.error
      ? <WorkspaceLoadState error={query.error} loadingLabel="正在加载 IM 工具…" onRetry={() => void query.refetch()} />
      : <DataTable table={table} aria-label="IM 工具列表" showPagination={false} emptyMessage="当前没有已授权的 IM 工具。"
          onRowActivate={({ original }) => openRecord(original)} />}
  </WorkspaceSurface>;
}
