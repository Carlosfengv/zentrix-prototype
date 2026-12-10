"use client";

import { useId, useMemo, useState, type FormEvent } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownContent, DropdownMenu, DropdownTrigger } from "@/components/ui/dropdown";
import { Field, FieldLabel } from "@/components/ui/field";
import { InfoItemContent, InfoItemDescription, InfoItemTitle } from "@/components/ui/info-item";
import { InlineNotice } from "@/components/ui/inline-notice";
import { Input } from "@/components/ui/input";
import { MenuItem } from "@/components/ui/menu-item";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { useChannelMutation } from "@/lib/api/enterprise-channel-hooks";
import { enterpriseChannelProviders, worksChannelConnectionsPath, worksChannelIdentitiesPath, worksChannelsPath, type ChannelIdentity, type ChannelIdentityChallenge, type ChannelProbe, type WorksChannelCatalog, type WorksChannelConnection } from "@/lib/api/enterprise-channels";
import { useMockCollection, useMockRecord, useMockScope } from "@/lib/api/hooks";
import { useIcons } from "@/lib/icon-context";
import { ChannelIdentityRow, ChannelStateBadge, ChannelStateDescription, ChannelTime } from "../enterprise-channels/channel-display";
import { worksImToolsPage } from "../workspace/workspace-products";
import { WorkspaceLoadState, WorkspaceSurface } from "../workspace/zentrix-workspace-views";
import { ChannelConnectionEditor, ChannelConnectionToggle, type ChannelConnectionForm, type WorkspaceConnection } from "./works-channel-configuration";

const connectionColumns: ColumnDef<WorkspaceConnection>[] = [
  { accessorKey: "kind", header: "IM 工具", cell: ({ row }) => <div className="min-w-36"><ChannelIdentityRow kind={row.original.kind} variant="table" /></div> },
  { accessorKey: "name", header: "机器人连接", cell: ({ row: { original } }) => <InfoItemContent className="max-w-56">
    <InfoItemTitle className="truncate" title={original.name}>{original.name}</InfoItemTitle>
    {original.description && <InfoItemDescription className="truncate" title={original.description}>{original.description}</InfoItemDescription>}
  </InfoItemContent> },
  { accessorKey: "state", header: "可用状态", cell: ({ row: { original } }) => <InfoItemContent className="items-start">
    <ChannelStateBadge state={original.state} />
    <ChannelStateDescription state={original.state} tableCell />
  </InfoItemContent> },
  { accessorKey: "boundAgentName", header: "绑定智能体", cell: ({ row }) => row.original.boundAgentName ?? <span className="text-fg-muted">待绑定</span> },
  { accessorKey: "lastMessageAt", header: "最近收发", cell: ({ row }) => <ChannelTime value={row.original.lastMessageAt} /> },
];

function IdentityDialog({ connections, onClose }: { connections: WorksChannelConnection[]; onClose: () => void }) {
  const formId = useId();
  const [connection, setConnection] = useState(connections[0]?.id ?? "");
  const [code, setCode] = useState("");
  const challenge = useChannelMutation<ChannelIdentityChallenge>();
  const claim = useChannelMutation<ChannelIdentity>();
  const pending = challenge.isPending || claim.isPending;
  const validCode = /^[A-F0-9]{4}-[A-F0-9]{4}$/i.test(code.trim());

  async function bind(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const identity = await claim.mutateAsync({ path: worksChannelIdentitiesPath, body: { code } });
      toast.success(`已绑定${enterpriseChannelProviders[identity.id].label}身份`);
      onClose();
    } catch { /* The dialog shows the service error. */ }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
    <DialogContent size="md" closeButtonLabel="关闭渠道身份绑定" closeButtonDisabled={pending}>
      <DialogHeader><DialogTitle>绑定渠道身份</DialogTitle><DialogDescription>向机器人获取绑定短码后，输入短码关联自己的 IM 账号。</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={bind}>
        <Field>
          <FieldLabel htmlFor={`${formId}-connection`}>机器人连接</FieldLabel>
          <div className="flex flex-wrap items-center gap-2">
            <Select size="md" value={connection} onValueChange={(value) => { setConnection(value); setCode(""); challenge.reset(); claim.reset(); }}>
              <SelectTrigger id={`${formId}-connection`} wrapperClassName="min-w-36 flex-1" className="w-full min-w-0" /><SelectContent>
                {connections.map(({ id, kind, name }) => <SelectItem key={id} value={id}>{enterpriseChannelProviders[kind].label} · {name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button type="button" size="md" variant="tertiary" disabled={!connection || claim.isPending} loading={challenge.isPending} onClick={() => {
              setCode(""); claim.reset(); challenge.mutate({ path: `${worksChannelIdentitiesPath}/${connection}/code` });
            }}>模拟获取短码</Button>
          </div>
        </Field>
        {challenge.data && <div className="space-y-1 rounded-lg bg-surface-subtle p-3" role="status">
          <p className="text-label text-fg-muted">模拟机器人回复</p>
          <p className="font-mono text-title text-fg-default">{challenge.data.code}</p>
          <p className="text-label text-fg-muted">{challenge.data.identityHint} · <ChannelTime value={challenge.data.expiresAt} /> 前有效</p>
        </div>}
        <Field>
          <FieldLabel htmlFor={`${formId}-code`}>绑定短码</FieldLabel>
          <Input id={`${formId}-code`} required value={code} maxLength={9} autoComplete="off" placeholder="XXXX-XXXX" onChange={(event) => setCode(event.target.value.toUpperCase())} />
        </Field>
        {(claim.error || challenge.error) && <InlineNotice role="alert" variant="emphasized" tone="danger">{(claim.error ?? challenge.error)?.message}</InlineNotice>}
        <DialogFooter><Button type="button" variant="tertiary" disabled={pending} onClick={onClose}>取消</Button><Button type="submit" disabled={!validCode || challenge.isPending} loading={claim.isPending}>确认绑定</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

function ChannelIdentities({ connections, canWrite }: { connections: WorksChannelConnection[]; canWrite: boolean }) {
  const identities = useMockCollection<ChannelIdentity>(worksChannelIdentitiesPath);
  const unlink = useChannelMutation();
  const [binding, setBinding] = useState(false);
  const [selected, setSelected] = useState<ChannelIdentity>();
  const ready = connections.filter(({ state }) => state === "ready");

  async function remove(identity: ChannelIdentity) {
    try {
      await unlink.mutateAsync({ path: `${worksChannelIdentitiesPath}/${identity.id}`, method: "DELETE" });
      toast.success(`已解除${enterpriseChannelProviders[identity.id].label}身份绑定`);
      setSelected(undefined);
    } catch { /* The dialog shows the service error. */ }
  }

  return <div className="max-w-3xl space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-body text-fg-muted">绑定后，智能体可以在私聊中识别你的工作账号。</p>
      {canWrite && <Button size="sm" disabled={!ready.length} onClick={() => setBinding(true)}>绑定身份</Button>}
    </div>
    {!ready.length && canWrite && <InlineNotice>当前工作空间需要一个已就绪的企业连接才能获取短码。</InlineNotice>}
    {identities.isPending || identities.error ? <WorkspaceLoadState error={identities.error} loadingLabel="正在加载渠道身份…" onRetry={() => void identities.refetch()} />
      : identities.data.length ? <ul className="divide-y divide-border-subtle rounded-lg border-hairline border-border-subtle">
        {identities.data.map((identity) => <li key={identity.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
          <div className="min-w-40"><ChannelIdentityRow kind={identity.id} description={`${identity.displayName} · ${identity.identityHint}`} /></div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-label text-fg-muted">绑定于 <ChannelTime value={identity.linkedAt} /></span>
            {canWrite && <Button variant="tertiary" size="sm" onClick={() => { unlink.reset(); setSelected(identity); }}>解绑</Button>}
          </div>
        </li>)}
      </ul> : <p className="py-4 text-body text-fg-muted">尚未绑定 IM 身份。</p>}
    {binding && <IdentityDialog connections={ready} onClose={() => setBinding(false)} />}
    {selected && <Dialog open onOpenChange={(open) => { if (!open && !unlink.isPending) setSelected(undefined); }}>
      <DialogContent closeButtonLabel="关闭解绑确认" closeButtonDisabled={unlink.isPending}>
        <DialogHeader><DialogTitle>解除{enterpriseChannelProviders[selected.id].label}身份绑定</DialogTitle><DialogDescription>解绑后，该 IM 身份需要重新关联工作账号，才能使用仅对已绑定成员开放的私聊。</DialogDescription></DialogHeader>
        {unlink.error && <InlineNotice role="alert" variant="emphasized" tone="danger">{unlink.error.message}</InlineNotice>}
        <DialogFooter><Button variant="tertiary" disabled={unlink.isPending} onClick={() => setSelected(undefined)}>取消</Button><Button variant="destructive" loading={unlink.isPending} onClick={() => void remove(selected)}>解绑</Button></DialogFooter>
      </DialogContent>
    </Dialog>}
  </div>;
}

export function WorksEnterpriseChannels({ workspaceLabel, canWrite, onOpenAgents, onManage }: {
  workspaceLabel?: string;
  canWrite: boolean;
  onOpenAgents: () => void;
  onManage?: () => void;
}) {
  const scope = useMockScope();
  const query = useMockRecord<WorksChannelCatalog>(worksChannelsPath);
  const { ellipsis: More, plus: Plus } = useIcons();
  const { mutateAsync: testConnection, isPending: testing } = useChannelMutation<ChannelProbe>();
  const [tab, setTab] = useState("connections");
  const [editor, setEditor] = useState<ChannelConnectionForm>();
  const [toggle, setToggle] = useState<WorkspaceConnection>();
  const canManage = Boolean(query.data?.canManage && scope.scenario !== "readonly");
  const authorizedKinds = query.data?.authorizedKinds ?? [];
  const rows = query.data?.connections ?? [];
  const columns = useMemo<ColumnDef<WorkspaceConnection>[]>(() => canManage ? [...connectionColumns, {
    id: "actions", size: 64, header: () => <div className="text-right">操作</div>, cell: ({ row: { original } }) => {
      const configuration = original.configuration;
      if (!configuration || original.state === "revoked" || original.state === "type_closed") return null;
      return <div className="flex justify-end">
        <DropdownMenu>
          <DropdownTrigger render={<Button variant="tertiary" size="sm" iconOnly aria-label={"管理" + original.name} disabled={testing}><More aria-hidden /></Button>} />
          <DropdownContent align="end">
            <MenuItem index={0} label="编辑连接" onSelect={() => setEditor({ mode: "edit", connection: original })} />
            <MenuItem index={1} label="测试连通性" onSelect={() => {
              void testConnection({ path: worksChannelConnectionsPath + "/" + encodeURIComponent(original.id) + "/probe" }).then(
                (probe) => probe.status === "healthy" ? toast.success("模拟连通正常 · " + probe.latencyMs + " ms") : toast.error("凭据已过期，请轮换凭据后重试。"),
                (error: Error) => toast.error(error.message),
              );
            }} />
            <MenuItem index={2} label="轮换凭据" onSelect={() => setEditor({ mode: "rotate", connection: original })} />
            <MenuItem index={3} label={configuration.enabled ? "停用连接" : "启用连接"} onSelect={() => setToggle(original)} />
          </DropdownContent>
        </DropdownMenu>
      </div>;
    },
  }] : connectionColumns, [canManage, More, testConnection, testing]);
  const { table } = useDataTable({
    data: rows, columns, getRowId: ({ id }) => id,
    initialState: { columnPinning: { right: ["actions"] } },
  });
  const create = tab === "connections" && canManage && authorizedKinds.length > 0;

  return <WorkspaceSurface title={worksImToolsPage.label} actions={<>
    {onManage && <Button size="sm" variant="tertiary" onClick={onManage}>频道授权</Button>}
    {create && <Button size="sm" leadingIcon={Plus} onClick={() => setEditor({ mode: "create" })}>新建机器人连接</Button>}
  </>}>
    <Tabs value={tab} onValueChange={setTab} variant="pill" className="gap-3">
      <TabsList aria-label="IM 工具页面" className="w-fit"><TabItem value="connections" label="机器人连接" /><TabItem value="identities" label="渠道绑定" /></TabsList>
      <TabPanel value="connections" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {query.data && !query.error && <p className="text-body text-fg-muted">
            {authorizedKinds.length ? "当前工作空间已获授权使用" + authorizedKinds.map((kind) => enterpriseChannelProviders[kind].label).join("、") + "。"
              : "当前工作空间暂无已授权频道。"}
          </p>}
          <Button size="sm" variant="tertiary" onClick={onOpenAgents}>查看智能体</Button>
        </div>
        {query.error ? <WorkspaceLoadState error={query.error} onRetry={() => void query.refetch()} /> : <DataTable table={table} aria-label="工作空间企业连接" isLoading={query.isPending}
          loadingMessage="正在加载机器人连接…" emptyMessage={authorizedKinds.length ? "当前工作空间尚未配置机器人连接。" : "请联系 Connect 管理员为当前工作空间授权频道。"} showPagination={rows.length > 10} />}
      </TabPanel>
      <TabPanel value="identities">
        {!query.data || query.error ? <WorkspaceLoadState error={query.error} loadingLabel="正在加载机器人连接…" onRetry={() => void query.refetch()} />
          : <ChannelIdentities connections={rows} canWrite={canWrite && scope.scenario !== "readonly"} />}
      </TabPanel>
    </Tabs>
    {editor && <ChannelConnectionEditor form={editor} authorizedKinds={authorizedKinds} workspaceLabel={workspaceLabel} onClose={() => setEditor(undefined)} />}
    {toggle && <ChannelConnectionToggle connection={toggle} onClose={() => setToggle(undefined)} />}
  </WorkspaceSurface>;
}
