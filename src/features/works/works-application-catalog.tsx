"use client";

import { useMemo, useState } from "react";
import { ResourceListTable, type ResourceListTableLabels } from "@/components/blocks/resource-list-table-01";
import { Tabs, TabsList, TabItem, TabPanel } from "@/components/ui/tabs";
import { useMockCollection } from "@/lib/api/hooks";
import { worksApplicationsPath, type WorksApplication } from "@/lib/api/works-applications";
import { PortalContainerProvider } from "@/lib/portal-container-context";
import { toMcpListItem } from "../connect/mcp-resource-view";
import { SkillCatalog, type SkillRecordTarget } from "../skills/skill-catalog";
import { WorkspaceLoadState, WorkspaceSurface } from "../workspace/zentrix-workspace-views";
import type { WorksApplicationTarget } from "./works-application-detail";

const listLabels = {
  ariaLabel: "应用列表",
  toolbarAriaLabel: "应用列表操作",
  name: "应用名称",
  searchPlaceholder: "搜索应用",
  statusFilter: "状态",
  enabled: "已发布",
  draft: "未发布",
  empty: "暂无匹配的应用。",
} satisfies Partial<ResourceListTableLabels>;

export function WorksApplicationCatalog({ onOpen, onSkillOpen }: {
  onOpen: (target: WorksApplicationTarget) => void;
  onSkillOpen: (target: SkillRecordTarget) => void;
}) {
  const query = useMockCollection<WorksApplication>(worksApplicationsPath);
  const resources = useMemo(() => query.data?.map(toMcpListItem) ?? [], [query.data]);
  const [listPortal, setListPortal] = useState<HTMLDivElement | null>(null);

  return <WorkspaceSurface title="应用与技能">
    <Tabs defaultValue="apps" color="default">
      <TabsList aria-label="应用与技能视图">
        <TabItem value="apps" label="应用" />
        <TabItem value="skills" label="技能" />
      </TabsList>
      <TabPanel value="apps" className="mt-4">
        <div ref={setListPortal} />
        <PortalContainerProvider value={listPortal}>
          {query.isError ? <WorkspaceLoadState error={query.error} onRetry={() => void query.refetch()} /> : <ResourceListTable
            preset="mcp"
            surface="plain"
            labels={listLabels}
            resources={resources}
            loadingMessage="正在加载应用…"
            isLoading={query.isPending}
            showCreateAction={false}
            onRefresh={() => void query.refetch()}
            onRowActivate={({ id, name }, records) => onOpen({ id, name, recordIds: records.map((record) => record.id) })}
          />}
        </PortalContainerProvider>
      </TabPanel>
      <TabPanel value="skills" className="mt-4">
        <SkillCatalog area="works" onOpen={onSkillOpen} />
      </TabPanel>
    </Tabs>
  </WorkspaceSurface>;
}
