"use client";

import { useMemo } from "react";
import { ResourceListTable, type ResourceListItem, type ResourceListTableLabels } from "@/components/blocks/resource-list-table-01";
import { useMockCollection } from "@/lib/api/hooks";
import { skillCatalogPaths, type SkillCatalogArea, type SkillCatalogEntry } from "@/lib/api/skills";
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
  if (!skill.distribution) return "—";
  const { enabledForDistribution, reachesNobody, targets } = skill.distribution;
  if (!enabledForDistribution || reachesNobody) return "未分发";
  return targets.filter((target) => target.status === "effective").map((target) => target.displayName).join("、") || "未分发";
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

export function SkillCatalog({ area, onOpen }: { area: SkillCatalogArea; onOpen: (target: SkillRecordTarget) => void }) {
  const query = useMockCollection<SkillCatalogEntry>(skillCatalogPaths[area]);
  const resources = useMemo(() => query.data?.map((skill) => ({
    ...toSkillListItem(skill), callCount: skill.callCount ?? 0, lastCalledAt: skill.lastCalledAt,
  })) ?? [], [query.data]);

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
    onRefresh={() => void query.refetch()}
    onRowActivate={({ id, name }, records) => onOpen({ id, name, recordIds: records.map((record) => record.id) })}
  />;
}
