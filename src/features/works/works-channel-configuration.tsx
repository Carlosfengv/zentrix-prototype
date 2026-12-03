"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { DetailList, DetailListItem, DetailListLabel, DetailListValue } from "@/components/ui/detail-list";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { InlineNotice } from "@/components/ui/inline-notice";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useChannelMutation } from "@/lib/api/enterprise-channel-hooks";
import { enterpriseChannelProviders, worksChannelConnectionsPath, type EnterpriseChannelKind, type WorksChannelCatalog } from "@/lib/api/enterprise-channels";
import { ChannelTime } from "../enterprise-channels/channel-display";

export type WorkspaceConnection = WorksChannelCatalog["connections"][number];
export type ChannelConnectionForm = { mode: "create" } | { mode: "edit" | "rotate"; connection: WorkspaceConnection };

export function ChannelConnectionEditor({ form, authorizedKinds, workspaceLabel, onClose }: {
  form: ChannelConnectionForm;
  authorizedKinds: EnterpriseChannelKind[];
  workspaceLabel?: string;
  onClose: () => void;
}) {
  const field = useId();
  const connection = form.mode === "create" ? undefined : form.connection;
  const configuration = connection?.configuration;
  const rotation = form.mode === "rotate";
  const [selectedKind, setSelectedKind] = useState(connection?.kind ?? authorizedKinds[0]);
  const mutation = useChannelMutation();
  const provider = selectedKind && enterpriseChannelProviders[selectedKind];
  const title = rotation ? "轮换机器人凭据" : connection ? "编辑机器人连接" : "新建机器人连接";
  const endpoint = connection ? worksChannelConnectionsPath + "/" + encodeURIComponent(connection.id) : worksChannelConnectionsPath;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedKind || !authorizedKinds.includes(selectedKind)) return;
    const fields = new FormData(event.currentTarget);
    const credentials = { clientId: String(fields.get("clientId") ?? "").trim(), secret: String(fields.get("secret") ?? "").trim() };
    const basics = { name: String(fields.get("name") ?? "").trim(), description: String(fields.get("description") ?? "").trim() };
    const body = rotation ? { credentials } : connection ? basics : { ...basics, kind: selectedKind, credentials };
    try {
      await mutation.mutateAsync({ path: endpoint, method: connection ? "PATCH" : "POST", body });
      toast.success(rotation ? "凭据已轮换，请测试连通性" : connection ? "已保存机器人连接" : "连接已创建，请测试连通性");
      onClose();
    } catch { /* The form displays the service error. */ }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !mutation.isPending) onClose(); }}>
    <DialogContent size="lg" closeButtonLabel="关闭机器人连接配置" closeButtonDisabled={mutation.isPending}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{rotation ? "新凭据保存后，此连接需要重新通过连通性验证。" : connection?.name
          ?? (workspaceLabel ? "为「" + workspaceLabel + "」配置可绑定到智能体的机器人。" : "为当前工作空间配置可绑定到智能体的机器人。")}</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={save}>
        {!rotation && <>
          {connection && provider ? <DetailList aria-label="机器人连接信息">
            <DetailListItem><DetailListLabel>IM 工具</DetailListLabel><DetailListValue>{provider.label} · {provider.transport}</DetailListValue></DetailListItem>
            <DetailListItem><DetailListLabel>{provider.idLabel}</DetailListLabel><DetailListValue><span className="font-mono text-label">{configuration?.clientIdHint}</span></DetailListValue></DetailListItem>
            <DetailListItem>
              <DetailListLabel>最近验证</DetailListLabel>
              <DetailListValue>
                {configuration?.lastProbe ? <>
                  <ChannelTime value={configuration.lastProbe.at} /> · {configuration.lastProbe.status === "healthy" ? "连通正常 · " + configuration.lastProbe.latencyMs + " ms" : "凭据已过期"}
                </> : "待验证"}
              </DetailListValue>
            </DetailListItem>
          </DetailList> : <Field>
            <FieldLabel htmlFor={field + "-kind"}>IM 工具</FieldLabel>
            <Select value={selectedKind ?? ""} onValueChange={(next) => setSelectedKind(next as EnterpriseChannelKind)}>
              <SelectTrigger id={field + "-kind"} className="w-full" />
              <SelectContent>
                {authorizedKinds.map((kind) => <SelectItem key={kind} value={kind}>{enterpriseChannelProviders[kind].label}</SelectItem>)}
              </SelectContent>
            </Select>
            {provider && <FieldDescription>{provider.transport}</FieldDescription>}
          </Field>}
          <Field>
            <FieldLabel htmlFor={field + "-name"}>连接名称</FieldLabel>
            <Input id={field + "-name"} name="name" maxLength={80} required defaultValue={connection?.name} placeholder="例如 客服工单助手" />
          </Field>
          <Field>
            <FieldLabel htmlFor={field + "-description"}>用途说明</FieldLabel>
            <Textarea id={field + "-description"} name="description" maxLength={240} rows={2} defaultValue={connection?.description} placeholder="成员可以用这个机器人完成什么任务？" />
          </Field>
        </>}
        {(rotation || !connection) && provider && <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={field + "-client"}>{provider.idLabel}</FieldLabel>
            <Input id={field + "-client"} name="clientId" required minLength={6} maxLength={120} autoComplete="off" />
          </Field>
          <Field>
            <FieldLabel htmlFor={field + "-secret"}>{provider.secretLabel}</FieldLabel>
            <Input id={field + "-secret"} name="secret" type="password" required minLength={8} maxLength={240} autoComplete="new-password" />
          </Field>
          <p className="text-label text-fg-muted sm:col-span-2">演示环境请填写模拟凭据。</p>
        </div>}
        {mutation.error && <InlineNotice role="alert" variant="emphasized" tone="danger">{mutation.error.message}</InlineNotice>}
        <DialogFooter>
          <Button type="button" variant="tertiary" disabled={mutation.isPending} onClick={onClose}>取消</Button>
          <Button type="submit" loading={mutation.isPending} disabled={!selectedKind || !authorizedKinds.includes(selectedKind)}>{rotation ? "轮换凭据" : "保存连接"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

export function ChannelConnectionToggle({ connection, onClose }: { connection: WorkspaceConnection; onClose: () => void }) {
  const mutation = useChannelMutation();
  const enabled = !connection.configuration?.enabled;
  const action = enabled ? "启用" : "停用";

  async function confirm() {
    try {
      await mutation.mutateAsync({ path: worksChannelConnectionsPath + "/" + encodeURIComponent(connection.id), method: "PATCH", body: { enabled } });
      toast.success("已" + action + "连接");
      onClose();
    } catch { /* The dialog displays the service error. */ }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !mutation.isPending) onClose(); }}>
    <DialogContent size="md" closeButtonLabel="关闭连接状态确认" closeButtonDisabled={mutation.isPending}>
      <DialogHeader>
        <DialogTitle>{action}「{connection.name}」</DialogTitle>
        <DialogDescription>{enabled ? "通过连通性验证后，已绑定的智能体可以通过该连接收发消息。" : "停用后，该连接会停止接收和回复新消息。"}</DialogDescription>
      </DialogHeader>
      {mutation.error && <InlineNotice role="alert" variant="emphasized" tone="danger">{mutation.error.message}</InlineNotice>}
      <DialogFooter>
        <Button type="button" variant="tertiary" disabled={mutation.isPending} onClick={onClose}>取消</Button>
        <Button type="button" variant={enabled ? "primary" : "destructive"} loading={mutation.isPending} onClick={() => void confirm()}>{action}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
