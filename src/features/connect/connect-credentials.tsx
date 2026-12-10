"use client";

import { EMPTY_VALUE } from "@/lib/display-value";
import { useState, type FormEvent } from "react";
import { Badge, type BadgeStatus } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InlineNotice } from "@/components/ui/inline-notice";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import {
  connectCredentialReviewPath, connectMyCredentialsPath,
  type ConnectCredential, type ConnectCredentialResult, type ConnectMyResources, type ConnectResourceAccess,
} from "@/lib/api/connect-resources";
import { useMockCollection, useMockMutation, useMockScope } from "@/lib/api/hooks";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";
import { ConnectWorkspacePicker, useConnectGrantedResources } from "./connect-resource-access";

const dateTime = new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "short" });
const credentialLabels = { "model-key": "模型 API 密钥", "mcp-token": "MCP 令牌", "mcp-oauth": "个人 OAuth" };
const states: Record<ConnectCredential["status"], { label: string; tone: BadgeStatus }> = {
  active: { label: "可用", tone: "success" },
  pending: { label: "待审批", tone: "warning" },
  rejected: { label: "已驳回", tone: "danger" },
  revoked: { label: "已撤销", tone: "neutral" },
  expired: { label: "已到期", tone: "neutral" },
};

type ModelOption = { id: string; name: string; access: ConnectResourceAccess };

export function ConnectApplyKeyDialog({ models, label = "申请 API 密钥", preselectedId }: {
  models: readonly ModelOption[];
  label?: string;
  preselectedId?: string;
}) {
  const scope = useMockScope();
  const mutation = useMockMutation<ConnectCredentialResult>(connectMyCredentialsPath);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [workspaceId, setWorkspaceId] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const workspaces = [...new Map(models.flatMap((model) => model.access.workspaces.map((space) => [space.id, space] as const))).values()];
  const available = models.filter((model) => model.access.workspaces.some(({ id }) => id === workspaceId));
  const modelIds = selected.filter((id) => available.some((model) => model.id === id));
  const disabled = scope.scenario === "readonly" || mutation.isPending;

  function changeOpen(next: boolean) {
    if (mutation.isPending) return;
    if (next) {
      const model = models.find(({ id }) => id === preselectedId);
      const candidates = model?.access.workspaces ?? workspaces;
      setWorkspaceId(candidates.find(({ id }) => id === scope.workspaceId)?.id ?? candidates[0]?.id ?? "");
      setSelected(model ? [model.id] : []);
      setName("");
      setPurpose("");
      mutation.reset();
    }
    setOpen(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || !name.trim() || !purpose.trim() || !workspaceId || modelIds.length === 0) return;
    try {
      await mutation.mutateAsync({ data: { action: "apply", name: name.trim(), purpose: purpose.trim(), workspaceId, modelIds } });
      setOpen(false);
      toast.success("密钥申请已提交");
    } catch {
      // Keep the values for retry.
    }
  }

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger render={<Button type="button" size="sm" disabled={!models.length || disabled} />}>{label}</DialogTrigger>
    <DialogContent size="md" closeButtonLabel="关闭密钥申请" closeButtonDisabled={mutation.isPending}>
      <DialogHeader>
        <DialogTitle>申请模型 API 密钥</DialogTitle>
        <DialogDescription>填写调用用途并选择模型，提交后可在「密钥与凭据」查看进度。</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="space-y-4">
        <FieldGroup>
          <Field><FieldLabel>密钥名称</FieldLabel><Input value={name} onChange={(event) => setName(event.target.value)}
            placeholder="例如平台联调" required maxLength={80} disabled={disabled} /></Field>
          <Field><FieldLabel>调用用途</FieldLabel><Textarea value={purpose} onChange={(event) => setPurpose(event.target.value)}
            placeholder="说明将在哪个应用中使用这些模型" required maxLength={240} disabled={disabled} /></Field>
          <Field><FieldLabel>工作空间</FieldLabel><ConnectWorkspacePicker value={workspaceId} options={workspaces}
            onChange={setWorkspaceId} disabled={disabled} /></Field>
        </FieldGroup>
        <fieldset disabled={disabled}>
          <legend className="mb-2 text-body font-medium">可调用模型</legend>
          <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border border-border-subtle p-2">
            {available.length === 0 && <p className="px-2 py-3 text-label text-fg-muted">该工作空间暂无获授模型。</p>}
            {available.map((model) => <label key={model.id} className="flex min-h-8 items-center gap-2 rounded-sm px-2 text-body hover:bg-surface-raised">
              <Checkbox checked={modelIds.includes(model.id)} onCheckedChange={(checked) => setSelected((current) =>
                checked ? [...new Set([...current, model.id])] : current.filter((id) => id !== model.id))} />{model.name}
            </label>)}
          </div>
        </fieldset>
        {mutation.error && <InlineNotice role="alert" variant="emphasized" tone="danger">{mutation.error.message}</InlineNotice>}
        <DialogFooter>
          <Button type="button" variant="tertiary" disabled={mutation.isPending} onClick={() => setOpen(false)}>取消</Button>
          <Button type="submit" loading={mutation.isPending} disabled={disabled || !name.trim() || !purpose.trim() || modelIds.length === 0}>提交申请</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

function CredentialTable({ rows, admin, modelAvailability, actions }: {
  rows: ConnectCredential[];
  admin?: boolean;
  modelAvailability?: ConnectMyResources["models"];
  actions: (row: ConnectCredential) => React.ReactNode;
}) {
  if (!rows.length) return <div className="rounded-lg border border-dashed border-border-subtle px-5 py-10 text-center">
    <p className="text-body font-medium">{admin ? "暂无凭据记录" : "暂无凭据"}</p>
    <p className="mt-1 text-label text-fg-muted">{admin ? "成员提交申请或获取连接配置后，记录会出现在这里。" : "从获分发的资源详情申请密钥或获取连接配置。"}</p>
  </div>;
  return <div className="overflow-x-auto">
    <Table aria-label={admin ? "租户示例凭据" : "我的凭据"}>
      <TableHeader><TableRow>
        <TableHead>名称</TableHead>{admin && <TableHead>所属成员</TableHead>}<TableHead>工作空间</TableHead>
        <TableHead>适用资源</TableHead><TableHead>状态</TableHead><TableHead>有效期</TableHead><TableHead>操作</TableHead>
      </TableRow></TableHeader>
      <TableBody>{rows.map((row) => <TableRow key={row.id}>
        <TableCell className="min-w-40 whitespace-normal">
          <div className="font-medium">{row.name}</div>
          <div className="text-label text-fg-muted">{row.prefix ? `${row.prefix}••••` : credentialLabels[row.kind]}</div>
          {row.purpose && <div className="mt-1 max-w-64 text-label text-fg-muted">{row.purpose}</div>}
        </TableCell>
        {admin && <TableCell>{row.ownerName}</TableCell>}
        <TableCell>{row.workspaceLabel}</TableCell>
        <TableCell className="min-w-44 whitespace-normal">
          {row.resourceNames.map((name, index) => {
            const unavailable = row.kind === "model-key" && row.status === "active" && modelAvailability
              && !modelAvailability.some((model) => model.id === row.resourceIds[index]
                && model.access.workspaces.some(({ id }) => id === row.workspaceId));
            return <span key={row.resourceIds[index]} className="mr-2 inline-flex flex-wrap items-center gap-1">
              {name}{unavailable && <Badge size="sm" status="warning">授权失效</Badge>}
            </span>;
          })}
        </TableCell>
        <TableCell>
          <Badge size="sm" status={states[row.status].tone}>{states[row.status].label}</Badge>
          {row.reviewNote && <p className="mt-1 max-w-48 whitespace-normal text-label text-fg-muted">{row.reviewNote}</p>}
        </TableCell>
        <TableCell>{row.expiresAt ? dateTime.format(new Date(row.expiresAt)) : EMPTY_VALUE}</TableCell>
        <TableCell>{actions(row)}</TableCell>
      </TableRow>)}</TableBody>
    </Table>
  </div>;
}

export function ConnectPersonalCredentials({ kind }: { kind: "models" | "mcp" }) {
  const scope = useMockScope();
  const collection = useMockCollection<ConnectCredential>(connectMyCredentialsPath);
  const models = kind === "models";
  const resources = useConnectGrantedResources(models);
  const mutation = useMockMutation<ConnectCredentialResult>(connectMyCredentialsPath);
  const disabled = scope.scenario === "readonly" || mutation.isPending;
  if (collection.isPending || collection.isError) {
    return <WorkspaceLoadState error={collection.error} loadingLabel="正在加载我的凭据…" onRetry={() => void collection.refetch()} />;
  }
  function actions(row: ConnectCredential) {
    if (row.status !== "active" && row.status !== "pending") return EMPTY_VALUE;
    return <Button size="sm" variant="tertiary" disabled={disabled}
      onClick={() => mutation.mutate({ data: { action: "revoke", id: row.id } }, { onSuccess: () => toast.success("已撤销") })}>
      {row.status === "pending" ? "撤回申请" : "撤销"}
    </Button>;
  }
  const rows = collection.data.filter((row) => (row.kind === "model-key") === models);
  return <div className="space-y-3">
    {models && <div className="flex justify-end"><ConnectApplyKeyDialog models={resources.data?.models ?? []} /></div>}
    <CredentialTable rows={rows} modelAvailability={resources.data?.models} actions={actions} />
  </div>;
}

export function ConnectCredentialReviewPanel() {
  const scope = useMockScope();
  const collection = useMockCollection<ConnectCredential>(connectCredentialReviewPath);
  const mutation = useMockMutation<ConnectCredential>(connectCredentialReviewPath);
  if (collection.isPending || collection.isError) {
    return <WorkspaceLoadState error={collection.error} loadingLabel="正在加载租户凭据…" onRetry={() => void collection.refetch()} />;
  }
  const disabled = scope.scenario === "readonly" || mutation.isPending;
  function perform(id: string, action: "approve" | "reject" | "revoke") {
    mutation.mutate({ method: "PATCH", id, data: { action } }, { onSuccess: () => toast.success("凭据状态已更新") });
  }
  return <CredentialTable admin rows={collection.data} actions={(row) => {
    if (row.kind === "model-key" && row.status === "pending") {
      return <div className="flex gap-1.5">
        <Button size="sm" disabled={disabled} onClick={() => perform(row.id, "approve")}>通过</Button>
        <Button size="sm" variant="tertiary" disabled={disabled} onClick={() => perform(row.id, "reject")}>驳回</Button>
      </div>;
    }
    return row.kind === "mcp-token" && row.status === "active"
      ? <Button size="sm" variant="tertiary" disabled={disabled} onClick={() => perform(row.id, "revoke")}>回收令牌</Button> : EMPTY_VALUE;
  }} />;
}
