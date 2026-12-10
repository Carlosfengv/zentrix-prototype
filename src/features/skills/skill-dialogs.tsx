"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import type { SkillBindingTarget } from "@/lib/api/skills";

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
