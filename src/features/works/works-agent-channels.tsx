"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { InlineNotice } from "@/components/ui/inline-notice";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useChannelMutation } from "@/lib/api/enterprise-channel-hooks";
import { directMessagePolicies, directMessagePolicyLabels, enterpriseChannelProviders, worksAgentChannelsPath, type ChannelMessageReceipt, type DirectMessagePolicy, type WorksAgentChannels, type WorksChannelConnection } from "@/lib/api/enterprise-channels";
import { useMockRecord, useMockScope } from "@/lib/api/hooks";
import { ChannelIdentityRow, ChannelStateBadge, ChannelStateDescription, ChannelTime } from "../enterprise-channels/channel-display";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";

type Binding = WorksAgentChannels["bound"][number];
type Panel = { kind: "bind" } | { kind: "policy" | "unlink" | "simulate"; binding: Binding };
type AgentChannelTarget = { agentId: string; workspaceId: string };

function BindingDialog({ target, available, existing, onClose }: {
  target: AgentChannelTarget;
  available: WorksChannelConnection[];
  existing?: Binding;
  onClose: () => void;
}) {
  const field = useId();
  const [connectionId, setConnectionId] = useState(existing?.id ?? available[0]?.id ?? "");
  const [policy, setPolicy] = useState<DirectMessagePolicy>(existing?.directMessages ?? "workspace");
  const mutation = useChannelMutation(target.workspaceId);
  const selected = existing ?? available.find(({ id }) => id === connectionId);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    try {
      await mutation.mutateAsync({ path: `${worksAgentChannelsPath(target.agentId)}/${selected.id}`, method: existing ? "PATCH" : "POST", body: { directMessages: policy } });
      toast.success(existing ? "私聊策略已保存" : `已绑定${selected.name}`);
      onClose();
    } catch { /* The dialog shows the service error. */ }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !mutation.isPending) onClose(); }}>
    <DialogContent size="md" closeButtonLabel="关闭渠道配置" closeButtonDisabled={mutation.isPending}>
      <DialogHeader><DialogTitle>{existing ? "私聊设置" : "添加 IM 工具"}</DialogTitle><DialogDescription>{existing?.name ?? "选择当前工作空间中已就绪的机器人连接。"}</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={save}>
        {!existing && (available.length ? <Field>
          <FieldLabel htmlFor={`${field}-connection`}>企业连接</FieldLabel>
          <Select value={connectionId} onValueChange={setConnectionId}>
            <SelectTrigger id={`${field}-connection`} className="w-full" /><SelectContent>
              {available.map(({ id, name, kind }) => <SelectItem key={id} value={id}>{enterpriseChannelProviders[kind].label} · {name}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field> : <InlineNotice>暂无可绑定的机器人。工作空间管理员可在 IM 工具中配置并验证连接。</InlineNotice>)}
        {selected && <Field>
          <FieldLabel htmlFor={`${field}-policy`}>私聊策略</FieldLabel>
          <Select value={policy} onValueChange={(value) => setPolicy(value as DirectMessagePolicy)}>
            <SelectTrigger id={`${field}-policy`} className="w-full" /><SelectContent>
              {directMessagePolicies.map((value) => <SelectItem key={value} value={value}>{directMessagePolicyLabels[value]}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>}
        {mutation.error && <InlineNotice role="alert" variant="emphasized" tone="danger">{mutation.error.message}</InlineNotice>}
        <DialogFooter><Button type="button" variant="tertiary" disabled={mutation.isPending} onClick={onClose}>取消</Button><Button type="submit" disabled={!selected} loading={mutation.isPending}>{existing ? "保存设置" : "确认绑定"}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

function PrivateMessageDialog({ target, binding, onOpenSession, onClose }: {
  target: AgentChannelTarget;
  binding: Binding;
  onOpenSession?: (session: ChannelMessageReceipt["session"]) => void;
  onClose: () => void;
}) {
  const field = useId();
  const [message, setMessage] = useState(target.agentId === "stellar-ticket-digest"
    ? "请确认 SUP-481 的当前状态和下一步。" : "你好，请确认这条私聊能否送达智能体。");
  const mutation = useChannelMutation<ChannelMessageReceipt>(target.workspaceId);
  const receipt = mutation.data;

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    mutation.mutate({ path: `${worksAgentChannelsPath(target.agentId)}/${binding.id}/simulate`, body: { text: message } });
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !mutation.isPending) onClose(); }}>
    <DialogContent size="lg" closeButtonLabel="关闭私聊验证" closeButtonDisabled={mutation.isPending}>
      <DialogHeader><DialogTitle>验证{enterpriseChannelProviders[binding.kind].label}私聊</DialogTitle><DialogDescription>模拟成员给「{binding.name}」发消息，检查智能体回复和会话记录。</DialogDescription></DialogHeader>
      <form className="space-y-3" onSubmit={send}>
        {receipt ? <section className="space-y-2 rounded-lg border-hairline border-border-subtle p-3" role="status" aria-label="模拟收发回执">
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-body font-medium">模拟回复已送达</span><span className="font-mono text-label text-fg-muted">{receipt.id}</span></div>
          <p className="whitespace-pre-wrap text-body text-fg-default">{receipt.reply.replaceAll("**", "")}</p>
          <p className="text-label text-fg-muted">接收 <ChannelTime value={receipt.receivedAt} /> · 回复 <ChannelTime value={receipt.repliedAt} /></p>
        </section> : <Field>
          <FieldLabel htmlFor={`${field}-text`}>私聊消息</FieldLabel>
          <Textarea id={`${field}-text`} value={message} onChange={(event) => setMessage(event.target.value)} maxLength={600} required rows={3} />
        </Field>}
        {mutation.error && <InlineNotice role="alert" variant="emphasized" tone="danger">{mutation.error.message}</InlineNotice>}
        <DialogFooter>
          <Button type="button" variant="tertiary" disabled={mutation.isPending} onClick={onClose}>{receipt ? "完成" : "取消"}</Button>
          {receipt ? onOpenSession && <Button type="button" onClick={() => { onClose(); onOpenSession(receipt.session); }}>查看会话</Button>
            : <Button type="submit" disabled={!message.trim()} loading={mutation.isPending}>验证收发</Button>}
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

function UnbindDialog({ target, binding, onClose }: { target: AgentChannelTarget; binding: Binding; onClose: () => void }) {
  const mutation = useChannelMutation(target.workspaceId);
  async function confirm() {
    try {
      await mutation.mutateAsync({ method: "DELETE", path: `${worksAgentChannelsPath(target.agentId)}/${binding.id}` });
      toast.success("已解除智能体渠道绑定");
      onClose();
    } catch { /* The dialog shows the service error. */ }
  }
  return <Dialog open onOpenChange={(open) => { if (!open && !mutation.isPending) onClose(); }}>
    <DialogContent closeButtonLabel="关闭解绑确认" closeButtonDisabled={mutation.isPending}>
      <DialogHeader><DialogTitle>解绑「{binding.name}」</DialogTitle><DialogDescription>解绑后，此智能体将停止通过该连接收发新消息。</DialogDescription></DialogHeader>
      {mutation.error && <InlineNotice role="alert" variant="emphasized" tone="danger">{mutation.error.message}</InlineNotice>}
      <DialogFooter><Button variant="tertiary" disabled={mutation.isPending} onClick={onClose}>取消</Button><Button variant="destructive" loading={mutation.isPending} onClick={() => void confirm()}>解绑</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function WorksAgentChannelsSection({ agentId, workspaceId, canUse, onOpenSession }: AgentChannelTarget & {
  canUse: boolean;
  onOpenSession?: (session: ChannelMessageReceipt["session"]) => void;
}) {
  const target = { agentId, workspaceId };
  const scope = useMockScope({ workspaceId });
  const query = useMockRecord<WorksAgentChannels>(worksAgentChannelsPath(agentId), { workspaceId });
  const [panel, setPanel] = useState<Panel>();
  const canEdit = Boolean(query.data?.canEdit && scope.scenario !== "readonly");
  const bound = query.data?.bound ?? [];
  const available = query.data?.available ?? [];
  const close = () => setPanel(undefined);

  return <section className="space-y-2 border-b border-border pb-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-body font-medium text-fg-default">IM 工具</h2>
      {canEdit && <Button variant="tertiary" size="xs" onClick={() => setPanel({ kind: "bind" })}>添加 IM 工具</Button>}
    </div>
    {!query.data || query.error ? <WorkspaceLoadState error={query.error} loadingLabel="正在加载 IM 工具…" onRetry={() => void query.refetch()} />
      : bound.length ? <ul className="divide-y divide-border-subtle">
        {bound.map((binding) => <li key={binding.id} className="space-y-1 pb-2 pt-1">
          <div className="flex items-center gap-1.5"><div className="min-w-0 flex-1"><ChannelIdentityRow kind={binding.kind} description={binding.name} /></div><ChannelStateBadge state={binding.state} /></div>
          <p className="text-label text-fg-muted">{directMessagePolicyLabels[binding.directMessages]}{binding.lastMessageAt && <> · 最近收发 <ChannelTime value={binding.lastMessageAt} /></>}</p>
          <ChannelStateDescription state={binding.state} />
          <div className="flex flex-wrap gap-1">
            {canUse && scope.scenario !== "readonly" && binding.state === "ready" && <Button size="xs" variant="tertiary" onClick={() => setPanel({ kind: "simulate", binding })}>验证私聊</Button>}
            {canEdit && (binding.state === "ready" || binding.state === "agent_unavailable") && <Button size="xs" variant="ghost" onClick={() => setPanel({ kind: "policy", binding })}>设置</Button>}
            {canEdit && <Button size="xs" variant="ghost" onClick={() => setPanel({ kind: "unlink", binding })}>解绑</Button>}
          </div>
        </li>)}
      </ul> : <p className="text-label text-fg-muted">暂无 IM 工具绑定。</p>}
    {panel?.kind === "bind" && <BindingDialog target={target} available={available} onClose={close} />}
    {panel?.kind === "policy" && <BindingDialog target={target} available={available} existing={panel.binding} onClose={close} />}
    {panel?.kind === "simulate" && <PrivateMessageDialog target={target} binding={panel.binding} onOpenSession={onOpenSession} onClose={close} />}
    {panel?.kind === "unlink" && <UnbindDialog target={target} binding={panel.binding} onClose={close} />}
  </section>;
}
