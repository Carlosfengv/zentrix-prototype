"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DetailList, DetailListItem, DetailListLabel, DetailListValue } from "@/components/ui/detail-list";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel, Fieldset, FieldsetLegend } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TabItem, TabPanel } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { ConnectModelChange, ConnectModelManagement, ConnectModelRecord } from "@/lib/api/connect-models";
import { connectModelDescription } from "./connect-model-labels";

const dateTime = new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "short" });

const auditFields: Record<keyof ConnectModelChange, string> = {
  displayName: "显示名",
  vendor: "厂商",
  displayDescription: "说明",
  published: "发布状态",
  directDistribution: "直接授权",
  directWorkspaceIds: "分发工作空间",
};

type SaveModel = (change: ConnectModelChange) => Promise<boolean>;

export function ConnectModelManagementTabItems({ groupCount }: { groupCount: number }) {
  return <>
    <TabItem value="upstreams" label="上游" />
    <TabItem value="visibility" label="可用范围与配额" />
    <TabItem value="usage" label="调用情况" />
    <TabItem value="audit" label="操作审计" />
    <TabItem value="groups" label="所属分组" badge={groupCount || undefined} />
  </>;
}

export function ConnectModelManagementPanels({ model, management, workspaces, onSave, saving, readOnly }: {
  model: ConnectModelRecord;
  management: ConnectModelManagement;
  workspaces: readonly { id: string; label: string }[];
  onSave: SaveModel;
  saving: boolean;
  readOnly: boolean;
}) {
  const locked = saving || readOnly;
  const activeGroups = management.groups.filter(group => group.status === "正常");
  const directTargets = management.directWorkspaceIds ?? null;
  return <>
    <TabPanel value="upstreams">
      <ModelTable label="模型上游" columns={["上游模型", "供应商", "供应商探活"]} rows={[
        { id: model.id, cells: [<code key="name" className="text-label">{model.modelId ?? model.id}</code>, model.provider, "未探测"] },
      ]} />
    </TabPanel>
    <TabPanel value="visibility" className="space-y-4">
      <DetailList aria-label="模型发布与可用范围">
        <DetailListItem>
          <DetailListLabel>发布状态</DetailListLabel>
          <DetailListValue>
            <Switch label="启用模型" labelVisibility="sr-only" checked={management.published} disabled={locked}
              onCheckedChange={published => void onSave({ published })} />
          </DetailListValue>
        </DetailListItem>
        <DetailListItem>
          <DetailListLabel>直接授权</DetailListLabel>
          <DetailListValue>
            <div className="flex flex-wrap items-center gap-2">
              <span>{!management.directDistribution ? "未分发" : directTargets === null ? "全租户"
                : directTargets.map(id => workspaces.find(workspace => workspace.id === id)?.label ?? id).join("、") || "未分发"}</span>
              <ModelDistributionEditor management={management} workspaces={workspaces} saving={saving} readOnly={readOnly} onSave={onSave} />
            </div>
          </DetailListValue>
        </DetailListItem>
        <DetailListItem>
          <DetailListLabel>从分组继承</DetailListLabel>
          <DetailListValue>{activeGroups.map(group => group.name).join("、") || "暂无可用分组授权"}</DetailListValue>
        </DetailListItem>
        <DetailListItem>
          <DetailListLabel>独立配额</DetailListLabel>
          <DetailListValue>未设置</DetailListValue>
        </DetailListItem>
      </DetailList>
      {saving && <p role="status" className="text-label text-fg-muted">正在保存…</p>}
    </TabPanel>
    <TabPanel value="usage">
      <ModelTable label="模型调用情况" columns={["调用时间", "请求 ID", "HTTP 状态", "耗时"]} empty="当前模型暂无调用记录。"
        rows={management.recentCalls.map(call => ({
          id: call.id, cells: [dateTime.format(new Date(call.timestamp)), call.id, call.status, `${call.durationMs} ms`],
        }))} />
    </TabPanel>
    <TabPanel value="audit">
      <ModelTable label="模型操作审计" columns={["时间", "操作人", "变更项"]} empty="当前模型暂无操作记录。"
        rows={management.audit.map(entry => ({
          id: entry.id, cells: [dateTime.format(new Date(entry.timestamp)), entry.actor, entry.fields.map(field => auditFields[field]).join("、")],
        }))} />
    </TabPanel>
    <TabPanel value="groups">
      <ModelTable label="所属模型分组" columns={["分组名称", "状态", "已用量"]} empty="此模型尚未加入模型分组。"
        rows={management.groups.map(group => ({ id: group.id, cells: [group.name, group.status, group.usage ?? "—"] }))} />
    </TabPanel>
  </>;
}

function ModelDistributionEditor({ management, workspaces, saving, readOnly, onSave }: {
  management: ConnectModelManagement;
  workspaces: readonly { id: string; label: string }[];
  saving: boolean;
  readOnly: boolean;
  onSave: SaveModel;
}) {
  const [open, setOpen] = useState(false);
  const [tenantWide, setTenantWide] = useState(false);
  const [workspaceIds, setWorkspaceIds] = useState<string[]>([]);

  function changeOpen(next: boolean) {
    if (saving) return;
    if (next) {
      setTenantWide(management.directDistribution && (management.directWorkspaceIds ?? null) === null);
      setWorkspaceIds(management.directDistribution ? management.directWorkspaceIds ?? [] : []);
    }
    setOpen(next);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || readOnly) return;
    const directWorkspaceIds = tenantWide ? null : workspaceIds;
    if (await onSave({ directDistribution: tenantWide || workspaceIds.length > 0, directWorkspaceIds })) setOpen(false);
  }

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger render={<Button type="button" size="sm" variant="tertiary" disabled={saving || readOnly} />}>编辑分发范围</DialogTrigger>
    <DialogContent closeButtonLabel="关闭分发范围" closeButtonDisabled={saving} size="sm">
      <DialogHeader>
        <DialogTitle>模型分发范围</DialogTitle>
        <DialogDescription>选择直接授权的工作空间。清空选择后保存可撤回直接授权。</DialogDescription>
      </DialogHeader>
      <form onSubmit={save}>
        <label className="flex items-center gap-2 py-2 text-body font-medium">
          <Checkbox checked={tenantWide} disabled={saving} onCheckedChange={setTenantWide} />全租户
        </label>
        <Fieldset className="mt-3 max-h-48 overflow-y-auto" disabled={tenantWide || saving}>
          <FieldsetLegend>指定工作空间</FieldsetLegend>
          {workspaces.map(({ id, label }) => <label key={id} className="flex items-center gap-2 py-2 text-body">
            <Checkbox checked={workspaceIds.includes(id)} disabled={tenantWide || saving} onCheckedChange={checked => setWorkspaceIds(current =>
              checked ? [...new Set([...current, id])] : current.filter(value => value !== id))} />
            {label}
          </label>)}
        </Fieldset>
        <DialogFooter className="mt-4">
          <Button type="button" variant="tertiary" disabled={saving} onClick={() => setOpen(false)}>取消</Button>
          <Button type="submit" loading={saving} disabled={saving}>保存</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

type DisplayField = "displayName" | "vendor" | "displayDescription";

export function ConnectModelEditAction({ model, saving, readOnly, onSave }: {
  model: ConnectModelRecord;
  saving: boolean;
  readOnly: boolean;
  onSave: SaveModel;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Partial<Record<DisplayField, string>>>({});
  const displayNameInput = useRef<HTMLInputElement>(null);
  const locked = saving || readOnly;
  const original = {
    displayName: model.name,
    vendor: model.vendor ?? model.provider,
    displayDescription: connectModelDescription(model),
  };
  const values = { ...original, ...draft };
  const change: ConnectModelChange = {};
  for (const field of Object.keys(original) as DisplayField[]) {
    const value = field === "displayDescription" ? values[field] : values[field].trim();
    if (value !== original[field]) change[field] = value;
  }
  const dirty = Object.keys(change).length > 0;

  function edit(field: DisplayField, value: string) {
    setDraft(previous => ({ ...previous, [field]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || !dirty || !values.displayName.trim()) return;
    if (await onSave(change)) setOpen(false);
  }

  return <Dialog open={open} onOpenChange={(next, event) => {
    if (saving) {
      event.cancel();
      return;
    }
    if (next) setDraft({});
    setOpen(next);
  }}>
    <DialogTrigger disabled={locked} render={<Button type="button" variant="tertiary" size="sm" />}>编辑模型</DialogTrigger>
    <DialogContent size="lg" initialFocus={displayNameInput} closeButtonLabel="关闭编辑模型" closeButtonDisabled={saving}
      className="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain">
      <DialogHeader className="pr-8">
        <DialogTitle>编辑模型</DialogTitle>
        <DialogDescription className="wrap-anywhere">{model.name}</DialogDescription>
      </DialogHeader>
      <form className="min-w-0 space-y-4" onSubmit={submit}>
        <FieldGroup>
          <Field disabled={locked}>
            <FieldLabel>显示名</FieldLabel>
            <Input ref={displayNameInput} value={values.displayName} maxLength={100} required
              onChange={event => edit("displayName", event.target.value)} />
          </Field>
          <Field disabled={locked}>
            <FieldLabel>厂商</FieldLabel>
            <Input value={values.vendor} maxLength={100}
              onChange={event => edit("vendor", event.target.value)} />
          </Field>
          <Field disabled={locked}>
            <FieldLabel>说明</FieldLabel>
            <Textarea value={values.displayDescription} maxLength={2000} rows={4}
              onChange={event => edit("displayDescription", event.target.value)} />
            <FieldDescription>支持 Markdown。</FieldDescription>
          </Field>
        </FieldGroup>
        <DialogFooter className="mt-4">
          <DialogClose disabled={saving} render={<Button type="button" variant="tertiary" />}>取消</DialogClose>
          <Button type="submit" disabled={locked || !dirty || !values.displayName.trim()}>{saving ? "正在保存…" : "保存更改"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

function ModelTable({ label, columns, rows, empty }: {
  label: string;
  columns: readonly string[];
  rows: readonly { id: string; cells: readonly ReactNode[] }[];
  empty?: string;
}) {
  if (!rows.length) return <Card className="min-h-64 items-center justify-center border-hairline border-border bg-surface-floating p-4 text-center">
    <p className="text-body text-fg-muted">{empty}</p>
  </Card>;
  return <Table aria-label={label} size="sm" variant="bordered">
    <TableHeader><TableRow>{columns.map(column => <TableHead key={column} scope="col">{column}</TableHead>)}</TableRow></TableHeader>
    <TableBody>{rows.map(({ id, cells }) => <TableRow key={id}>
      {cells.map((cell, index) => <TableCell key={columns[index]}>{cell}</TableCell>)}
    </TableRow>)}</TableBody>
  </Table>;
}
