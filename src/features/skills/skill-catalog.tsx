"use client";

import { EMPTY_VALUE } from "@/lib/display-value";
import { useMemo, useState } from "react";
import { ResourceListTable, type ResourceListItem, type ResourceListTableLabels } from "@/components/blocks/resource-list-table-01";
import { distributionTargetStatus } from "@/lib/api/capability-distribution";
import type { ConnectWorkspaceOption } from "@/lib/api/connect-resources";
import { useMockCollection } from "@/lib/api/hooks";
import { skillCatalogPaths, type SkillCatalogArea, type SkillCatalogEntry } from "@/lib/api/skills";
import { ConnectWorkspacePicker } from "../connect/connect-resource-access";
import { WorksCapabilityTable } from "../works/works-capability-table";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";

export type SkillRecordTarget = { id: string; name: string; recordIds: readonly string[] };

const listLabels = {
  ariaLabel: "技能列表",
  toolbarAriaLabel: "技能列表操作",
  name: "技能名称",
  searchPlaceholder: "搜索技能",
  statusFilter: "发布状态",
  enabled: "已发布",
  draft: "未发布",
  visibility: "可用范围",
  empty: "暂无匹配的技能。",
} satisfies Partial<ResourceListTableLabels>;

export function skillScopeLabel(skill: SkillCatalogEntry) {
  if (skill.forkWorkspaceId) return "工作空间专有";
  if (skill.access && !skill.distribution) return skill.access.workspaces.map(({ label }) => label).join("、");
  if (!skill.installed) return "未开放";
  if (!skill.distribution) return EMPTY_VALUE;
  const { enabledForDistribution, reachesNobody, targets } = skill.distribution;
  if (!enabledForDistribution || reachesNobody) return "未分发";
  const effective = targets.filter((target) => distributionTargetStatus(target) === "effective");
  if (effective.length) return effective.map(({ displayName }) => displayName).join("、");
  if (targets.some((target) => distributionTargetStatus(target) === "scheduled")) return "待生效";
  if (targets.some((target) => distributionTargetStatus(target) === "expired")) return "已到期";
  return "未分发";
}

export function toSkillListItem(skill: SkillCatalogEntry): ResourceListItem {
  return {
    id: skill.id,
    name: skill.name,
    description: skill.description,
    category: skill.categoryMeta.raw,
    categoryId: skill.categoryMeta.key,
    status: skill.effectiveEnabled || skill.installed ? "enabled" : "draft",
    visibility: skillScopeLabel(skill),
    iconName: "file-text",
  };
}

export function SkillCatalog({ area, workspaces, onOpen }: {
  area: SkillCatalogArea;
  workspaces?: readonly ConnectWorkspaceOption[];
  onOpen: (target: SkillRecordTarget) => void;
}) {
  const query = useMockCollection<SkillCatalogEntry>(skillCatalogPaths[area]);
  const [workspace, setWorkspace] = useState("all");
  const workspaceId = workspaces?.some(({ id }) => id === workspace) ? workspace : "all";
  const resources = useMemo(() => query.data?.filter((skill) => workspaceId === "all"
    || skill.access?.workspaces.some(({ id }) => id === workspaceId))
    .map((skill) => ({ ...toSkillListItem(skill), callCount: skill.callCount ?? 0, lastCalledAt: skill.lastCalledAt })) ?? [], [query.data, workspaceId]);

  if (query.isError) return <WorkspaceLoadState error={query.error} onRetry={() => void query.refetch()} />;
  if (area === "works") return <WorksCapabilityTable kind="技能" resources={resources} isLoading={query.isPending}
    onRefresh={() => void query.refetch()} onOpen={onOpen} />;

  return <ResourceListTable
    preset="mcp"
    surface="plain"
    labels={listLabels}
    resources={resources}
    loadingMessage="正在加载技能…"
    isLoading={query.isPending}
    showCreateAction={false}
    emptyState={workspaces && query.data?.length === 0 ? <div className="space-y-1 py-4 text-center">
      <p className="text-body font-medium">暂无已分发技能</p>
      <p className="text-label text-fg-muted">请联系租户管理员为你分发技能。</p>
    </div> : undefined}
    toolbarTrailing={workspaces && workspaces.length > 1 &&
      <ConnectWorkspacePicker value={workspaceId} options={workspaces} onChange={setWorkspace} all />}
    onRefresh={() => void query.refetch()}
    onRowActivate={({ id, name }, records) => onOpen({ id, name, recordIds: records.map((record) => record.id) })}
  />;
}
