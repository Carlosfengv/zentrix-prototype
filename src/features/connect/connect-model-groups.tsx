"use client";

import { displayValue } from "@/lib/display-value";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { DetailList, DetailListItem, DetailListLabel, DetailListValue } from "@/components/ui/detail-list";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import type { ConnectManagedModelGroup } from "@/lib/api/connect-models";
import { useMockCollection, useMockMutation, useMockScope } from "@/lib/api/hooks";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";
import { ConnectDistributionPanel } from "./connect-distribution-editor";

export function ConnectModelGroups() {
  const scope = useMockScope();
  const groups = useMockCollection<ConnectManagedModelGroup>("connect/model-services");
  const mutation = useMockMutation<ConnectManagedModelGroup>("connect/model-services");
  const [groupId, setGroupId] = useState("");
  if (groups.isPending || groups.isError) {
    return <WorkspaceLoadState error={groups.error} loadingLabel="正在加载模型分组…" onRetry={() => void groups.refetch()} />;
  }
  const group = groups.data.find(({ id }) => id === groupId) ?? groups.data[0];
  if (!group) return <p className="text-body text-fg-muted">暂无模型分组。</p>;
  const readOnly = scope.scenario === "readonly";
  async function save(data: unknown) {
    try {
      await mutation.mutateAsync({ method: "PATCH", id: group.id, data });
      toast.success("模型分组已更新");
      return true;
    } catch {
      return false;
    }
  }
  return <div className="max-w-4xl space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <Select size="sm" value={group.id} onValueChange={setGroupId} disabled={mutation.isPending}>
        <SelectTrigger aria-label="选择模型分组" className="w-auto min-w-40" />
        <SelectContent>{groups.data.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
      </Select>
      <Badge size="sm" status={group.status === "正常" ? "success" : "neutral"}>{group.status}</Badge>
    </div>
    <DetailList aria-label="模型分组属性">
      <DetailListItem><DetailListLabel>分组状态</DetailListLabel>
        <DetailListValue><Switch label="启用模型分组" labelVisibility="sr-only" checked={group.status === "正常"}
          disabled={readOnly || mutation.isPending} onCheckedChange={(enabled) => void save({ status: enabled ? "正常" : "已停用" })} /></DetailListValue>
      </DetailListItem>
      <DetailListItem><DetailListLabel>包含模型</DetailListLabel><DetailListValue>{group.models?.join("、") || "暂无模型"}</DetailListValue></DetailListItem>
      <DetailListItem><DetailListLabel>已用量</DetailListLabel><DetailListValue>{displayValue(group.usage)}</DetailListValue></DetailListItem>
    </DetailList>
    <ConnectDistributionPanel key={group.id} title="分组可用范围" distribution={group.distribution}
      saving={mutation.isPending} readOnly={readOnly} onSave={(distributionTargets) => save({ distributionTargets })} />
  </div>;
}
