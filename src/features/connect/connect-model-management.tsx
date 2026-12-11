"use client";

import { displayValue } from "@/lib/display-value";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DetailList, DetailListItem, DetailListLabel, DetailListSection, DetailListSectionLabel, DetailListValue } from "@/components/ui/detail-list";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TabItem, TabPanel } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { distributionTargetStatus } from "@/lib/api/capability-distribution";
import type { ProviderRef } from "@/lib/api/connect-model-providers";
import type { ConnectModelChange, ConnectModelManagement, ConnectModelRecord } from "@/lib/api/connect-models";
import { connectModelDescription } from "./connect-model-labels";
import { ConnectDistributionPanel } from "./connect-distribution-editor";
import { ConnectModelCallLog } from "./connect-model-call-log";
import { ProviderHealth } from "./model-providers/provider-display";

const dateTime = new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "short" });

const auditFields: Record<keyof ConnectModelChange, string> = {
  displayName: "显示名",
  vendor: "厂商",
  displayDescription: "说明",
  published: "发布状态",
  directDistribution: "直接授权",
  directWorkspaceIds: "分发工作空间",
  distributionTargets: "分发范围",
};

type SaveModel = (change: ConnectModelChange) => Promise<boolean>;

type ModelManagementProps = {
  management: ConnectModelManagement;
  onSave: SaveModel;
  saving: boolean;
  readOnly: boolean;
};

export function ConnectModelManagementTabItems({ groupCount }: { groupCount: number }) {
  return <>
    <TabItem value="upstreams" label="上游" />
    <TabItem value="visibility" label="可用范围" />
    <TabItem value="usage" label="调用情况" />
    <TabItem value="audit" label="操作审计" />
    <TabItem value="groups" label="所属分组" badge={groupCount || undefined} />
  </>;
}

export function ConnectModelAvailabilityDetails({ management, onSave, saving, readOnly }: ModelManagementProps) {
  const activeGroups = management.groups.filter(({ status, distribution }) => status === "正常"
    && distribution.enabledForDistribution && !distribution.reachesNobody
    && distribution.targets.some((target) => distributionTargetStatus(target) === "effective"));
  return <DetailList aria-label="模型发布与可用范围">
    <DetailListSection>
      <DetailListSectionLabel>可用范围</DetailListSectionLabel>
      <DetailListItem>
        <DetailListLabel>发布状态</DetailListLabel>
        <DetailListValue>
          <Switch label="发布模型" labelVisibility="sr-only" checked={management.published} disabled={saving || readOnly}
            onCheckedChange={published => void onSave({ published })} />
        </DetailListValue>
      </DetailListItem>
      <DetailListItem>
        <DetailListLabel>从分组继承</DetailListLabel>
        <DetailListValue>{activeGroups.map(group => group.name).join("、") || "暂无生效的分组授权"}</DetailListValue>
      </DetailListItem>
    </DetailListSection>
  </DetailList>;
}

export function ConnectModelManagementPanels({ model, management, onSave, saving, readOnly, onOpenProvider }: ModelManagementProps & {
  model: ConnectModelRecord;
  onOpenProvider?: (provider: ProviderRef) => void;
}) {
  return <>
    <TabPanel value="upstreams">
      <ModelTable label="模型上游" columns={["模型供应商", "上游模型", "上游模型状态", "供应商状态"]}
        empty={management.upstreams ? "当前租户暂无供应商关联此模型。" : "当前账号没有查看模型供应商的权限。"}
        rows={(management.upstreams ?? []).map(({ provider, modelName, enabled }) => ({
          id: JSON.stringify([provider.id, modelName]), cells: [
            onOpenProvider
              ? <Button key="provider" variant="link" size="sm" onClick={() => onOpenProvider({ id: provider.id, name: provider.name })}>{provider.name}</Button>
              : provider.name,
            <code key="model" className="break-all text-label">{modelName}</code>,
            <Badge key="state" size="sm" status={enabled ? "success" : "neutral"}>{enabled ? "已启用" : "未启用"}</Badge>,
            <ProviderHealth key="health" provider={provider} />,
          ],
        }))} />
    </TabPanel>
    <TabPanel value="visibility">
      <ConnectDistributionPanel distribution={management.distribution} saving={saving} readOnly={readOnly}
        onSave={(distributionTargets) => onSave({ distributionTargets })} />
    </TabPanel>
    <TabPanel value="usage">
      <ConnectModelCallLog model={model} />
    </TabPanel>
    <TabPanel value="audit">
      <ModelTable label="模型操作审计" columns={["时间", "操作人", "变更项"]} empty="当前模型暂无操作记录。"
        rows={management.audit.map(entry => ({
          id: entry.id, cells: [dateTime.format(new Date(entry.timestamp)), entry.actor, entry.fields.map(field => auditFields[field]).join("、")],
        }))} />
    </TabPanel>
    <TabPanel value="groups">
      <ModelTable label="所属模型分组" columns={["分组名称", "状态", "已用量"]} empty="此模型尚未加入模型分组。"
        rows={management.groups.map(group => ({ id: group.id, cells: [group.name, group.status, group.usage] }))} />
    </TabPanel>
  </>;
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
      {cells.map((cell, index) => <TableCell key={columns[index]}>{displayValue(cell)}</TableCell>)}
    </TableRow>)}</TableBody>
  </Table>;
}
