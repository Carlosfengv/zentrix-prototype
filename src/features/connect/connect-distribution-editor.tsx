"use client";

import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InlineNotice } from "@/components/ui/inline-notice";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { distributionTargetStatus, type CapabilityDistribution, type DistributionTarget, type DistributionTargetSelection } from "@/lib/api/capability-distribution";
import { connectDistributionOptionsPath, type ConnectDistributionOption } from "@/lib/api/connect-resources";
import { useMockCollection } from "@/lib/api/hooks";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";

const audienceLabels = { tenant: "全租户", workspace: "工作空间", user: "成员" };
const dateTime = new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "short" });
const statuses = {
  disabled: { label: "未生效", tone: "neutral" },
  scheduled: { label: "待生效", tone: "warning" },
  expired: { label: "已到期", tone: "neutral" },
  effective: { label: "生效中", tone: "success" },
} as const;
type Draft = { option: ConnectDistributionOption; from: string; until: string };

function optionKey(option: Pick<DistributionTarget, "targetType" | "targetId">) {
  return `${option.targetType}:${option.targetId}`;
}

function timeInput(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return "";
  return new Date(date.valueOf() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function ConnectDistributionPanel({ distribution, title = "直接分发", workspaceIds, saving, readOnly, onSave }: {
  distribution: CapabilityDistribution;
  title?: string;
  workspaceIds?: readonly string[];
  saving: boolean;
  readOnly: boolean;
  onSave: (targets: DistributionTargetSelection[]) => Promise<boolean>;
}) {
  const options = useMockCollection<ConnectDistributionOption>(connectDistributionOptionsPath);
  const targetsOptions = workspaceIds ? options.data?.filter(({ targetType, targetId }) =>
    targetType !== "workspace" || workspaceIds.includes(targetId)) : options.data;
  const displayName = (target: DistributionTarget) =>
    options.data?.find((option) => optionKey(option) === optionKey(target))?.displayName ?? target.displayName;
  const targets = distribution.enabledForDistribution && !distribution.reachesNobody ? distribution.targets : [];
  return <section className="min-w-0 space-y-3" aria-label={title}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-title font-semibold text-fg-default">{title}</h2>
      <DistributionDialog distribution={distribution} options={targetsOptions} error={options.error} retry={() => void options.refetch()}
        saving={saving} readOnly={readOnly} onSave={onSave} />
    </div>
    {options.error && <WorkspaceLoadState error={options.error} onRetry={() => void options.refetch()} />}
    {targets.length ? <div className="overflow-x-auto">
      <Table aria-label={`${title}对象`}>
        <TableHeader><TableRow>
          <TableHead>分发对象</TableHead><TableHead>类型</TableHead><TableHead>有效期</TableHead><TableHead>状态</TableHead>
        </TableRow></TableHeader>
        <TableBody>{targets.map((target) => {
          const state = statuses[distributionTargetStatus(target)];
          const from = target.effectiveFrom && dateTime.format(new Date(target.effectiveFrom));
          const until = target.effectiveUntil && dateTime.format(new Date(target.effectiveUntil));
          return <TableRow key={optionKey(target)}>
            <TableCell className="font-medium">{displayName(target)}</TableCell>
            <TableCell>{target.targetType === "department" ? "部门" : target.targetType === "functionalGroup" ? "职能组" : audienceLabels[target.targetType]}</TableCell>
            <TableCell>{from && <div>{from} 起</div>}{until && <div>至 {until}</div>}{!from && !until && "长期有效"}</TableCell>
            <TableCell><Badge size="sm" status={state.tone}>{state.label}</Badge></TableCell>
          </TableRow>;
        })}</TableBody>
      </Table>
    </div> : <p className="rounded-md border border-dashed border-border-subtle px-4 py-5 text-body text-fg-muted">暂无分发对象</p>}
  </section>;
}

function DistributionDialog({ distribution, options, error, retry, saving, readOnly, onSave }: {
  distribution: CapabilityDistribution;
  options?: ConnectDistributionOption[];
  error: Error | null;
  retry: () => void;
  saving: boolean;
  readOnly: boolean;
  onSave: (targets: DistributionTargetSelection[]) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, Draft>>({});
  const [formError, setFormError] = useState("");
  const [hasOtherTargets, setHasOtherTargets] = useState(false);

  function changeOpen(next: boolean) {
    if (saving) return;
    if (next) {
      const optionMap = new Map(options?.map((option) => [optionKey(option), option]));
      const existing = distribution.enabledForDistribution && !distribution.reachesNobody ? distribution.targets : [];
      setHasOtherTargets(existing.some((target) => !optionMap.has(optionKey(target))));
      setDraft(Object.fromEntries(existing.flatMap((target) => {
        const key = optionKey(target), option = optionMap.get(key);
        return option ? [[key, { option, from: timeInput(target.effectiveFrom), until: timeInput(target.effectiveUntil) }]] : [];
      })));
      setFormError("");
    }
    setOpen(next);
  }

  function toggle(option: ConnectDistributionOption, checked: boolean) {
    const key = optionKey(option);
    setDraft((current) => {
      if (checked) return { ...current, [key]: { option, from: "", until: "" } };
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || readOnly || !options) return;
    setFormError("");
    const selections: DistributionTargetSelection[] = [];
    for (const { option, from, until } of Object.values(draft)) {
      if (from && until && Date.parse(from) >= Date.parse(until)) {
        setFormError(`${option.displayName}的结束时间必须晚于开始时间。`);
        return;
      }
      selections.push({
        targetId: option.targetId, targetType: option.targetType,
        ...(from ? { effectiveFrom: new Date(from).toISOString() } : {}),
        ...(until ? { effectiveUntil: new Date(until).toISOString() } : {}),
      });
    }
    if (await onSave(selections)) setOpen(false);
    else setFormError("分发范围未保存，请重试。");
  }

  const selected = Object.entries(draft);
  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger render={<Button type="button" size="sm" variant="tertiary" disabled={readOnly || saving || !options} />}>编辑分发范围</DialogTrigger>
    <DialogContent size="lg" closeButtonLabel="关闭分发范围" closeButtonDisabled={saving}>
      <DialogHeader>
        <DialogTitle>编辑分发范围</DialogTitle>
        <DialogDescription>选择获授权的成员或工作空间。清空并保存可撤回直接分发。</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="space-y-4">
        {error || !options ? <WorkspaceLoadState error={error} onRetry={retry} loadingLabel="正在加载分发对象…" />
          : <div className="grid min-w-0 gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
            <div className="space-y-3 rounded-lg border border-border-subtle p-3">
              {(Object.entries(audienceLabels) as [ConnectDistributionOption["targetType"], string][]).map(([type, label]) =>
                <fieldset key={type} disabled={saving}>
                  <legend className="mb-1 text-label font-medium text-fg-muted">{type === "tenant" ? "租户" : label}</legend>
                  {options.filter((option) => option.targetType === type).map((option) =>
                    <label key={optionKey(option)} className="flex min-h-8 cursor-pointer items-center gap-2 text-body">
                      <Checkbox checked={Boolean(draft[optionKey(option)])} onCheckedChange={(checked) => toggle(option, checked)} />
                      <span className="min-w-0 break-words">{option.displayName}</span>
                    </label>)}
                </fieldset>)}
            </div>
            <div className="min-w-0 space-y-2">
              <h3 className="text-body font-semibold">已选对象 ({selected.length})</h3>
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {selected.length ? selected.map(([key, row]) => <div key={key} className="rounded-md bg-surface-raised p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="min-w-0 break-words text-body font-medium">{row.option.displayName}</span>
                    <Button type="button" size="xs" variant="ghost" disabled={saving}
                      aria-label={`移除${row.option.displayName}`} onClick={() => toggle(row.option, false)}>移除</Button>
                  </div>
                  <div className="space-y-2">
                    <Field><FieldLabel>生效时间</FieldLabel><Input type="datetime-local" size="sm" value={row.from} disabled={saving}
                      onChange={(event) => setDraft((current) => ({ ...current, [key]: { ...row, from: event.target.value } }))} /></Field>
                    <Field><FieldLabel>到期时间</FieldLabel><Input type="datetime-local" size="sm" value={row.until} disabled={saving}
                      onChange={(event) => setDraft((current) => ({ ...current, [key]: { ...row, until: event.target.value } }))} /></Field>
                  </div>
                </div>) : <p className="rounded-md border border-dashed border-border-subtle p-3 text-label text-fg-muted">尚未选择分发对象。</p>}
              </div>
              {selected.length > 0 && <p className="text-label text-fg-muted">时间留空为立即生效、长期可用。</p>}
            </div>
          </div>}
        {hasOtherTargets && <InlineNotice variant="emphasized" tone="warning">保存时会替换当前范围，包括列表中已不可选的对象。</InlineNotice>}
        {formError && <InlineNotice role="alert" variant="emphasized" tone="danger">{formError}</InlineNotice>}
        <DialogFooter>
          <Button type="button" variant="tertiary" disabled={saving} onClick={() => setOpen(false)}>取消</Button>
          <Button type="submit" loading={saving} disabled={saving || readOnly || !options}>保存分发范围</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
