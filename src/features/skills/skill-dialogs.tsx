"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Fieldset, FieldsetLegend } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import type { CapabilityDistribution } from "@/lib/api/capability-distribution";
import type { SkillBindingTarget, SkillDistributionSelection } from "@/lib/api/skills";

export function SkillScopeEditor({ distribution, workspaces, saving, onSave }: {
  distribution?: CapabilityDistribution;
  workspaces: readonly { id: string; label: string }[];
  saving: boolean;
  onSave: (selection: SkillDistributionSelection) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [tenantWide, setTenantWide] = useState(false);
  const [workspaceIds, setWorkspaceIds] = useState<string[]>([]);

  function changeOpen(next: boolean) {
    if (saving) return;
    if (next) {
      const effective = distribution?.targets.filter((item) => item.status === "effective") ?? [];
      setTenantWide(effective.some((item) => item.targetType === "tenant"));
      setWorkspaceIds(effective.filter((item) => item.targetType === "workspace").map((item) => item.targetId));
    }
    setOpen(next);
  }

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger render={<Button variant="tertiary" size="sm" disabled={saving} />}>编辑可用范围</DialogTrigger>
    <DialogContent closeButtonLabel="关闭" closeButtonDisabled={saving} size="sm">
      <DialogHeader>
        <DialogTitle>编辑技能可用范围</DialogTitle>
        <DialogDescription>选择可在 Works 使用此技能的工作空间。清空选择后保存可撤回分发。</DialogDescription>
      </DialogHeader>
      <form onSubmit={async (event) => {
        event.preventDefault();
        if (await onSave(tenantWide ? { type: "tenant" } : { type: "workspaces", workspaceIds })) setOpen(false);
      }}>
        <label className="flex items-center gap-2 py-2 text-body font-medium">
          <Checkbox checked={tenantWide} disabled={saving} onCheckedChange={setTenantWide} />
          全租户
        </label>
        <Fieldset className="mt-3 max-h-48 overflow-y-auto" disabled={tenantWide || saving}>
          <FieldsetLegend>指定工作空间</FieldsetLegend>
          {workspaces.map(({ id, label }) => <label key={id} className="flex items-center gap-2 py-2 text-body">
            <Checkbox checked={workspaceIds.includes(id)} onCheckedChange={(checked) => setWorkspaceIds((current) => (
              checked ? [...current, id] : current.filter((workspaceId) => workspaceId !== id)
            ))} />
            {label}
          </label>)}
        </Fieldset>
        <DialogFooter className="mt-4">
          <Button type="button" variant="tertiary" disabled={saving} onClick={() => setOpen(false)}>取消</Button>
          <Button type="submit" disabled={saving}>{saving ? "正在保存…" : "保存"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

export function SkillAgentPicker({ targets, saving, onBind }: {
  targets: readonly SkillBindingTarget[];
  saving: boolean;
  onBind: (agentId: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [agentId, setAgentId] = useState<string | null>(null);
  const unbound = targets.filter((target) => !target.bound);

  return <Dialog open={open} onOpenChange={(next) => {
    if (saving) return;
    if (next) setAgentId(null);
    setOpen(next);
  }}>
    <DialogTrigger render={<Button size="sm" disabled={saving || !unbound.length} />}>添加到智能体</DialogTrigger>
    <DialogContent closeButtonLabel="关闭" closeButtonDisabled={saving} size="sm">
      <DialogHeader>
        <DialogTitle>添加技能到智能体</DialogTitle>
        <DialogDescription>选择当前工作空间中你可编辑的智能体。</DialogDescription>
      </DialogHeader>
      <form onSubmit={async (event) => {
        event.preventDefault();
        if (agentId && await onBind(agentId)) setOpen(false);
      }}>
        <Select value={agentId ?? ""} onValueChange={setAgentId} disabled={saving}>
          <SelectTrigger aria-label="选择智能体" placeholder="选择智能体" className="w-full" />
          <SelectContent>
            {unbound.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
          </SelectContent>
        </Select>
        <DialogFooter className="mt-4">
          <Button type="button" variant="tertiary" disabled={saving} onClick={() => setOpen(false)}>取消</Button>
          <Button type="submit" disabled={!agentId || saving}>{saving ? "正在添加…" : "添加"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
