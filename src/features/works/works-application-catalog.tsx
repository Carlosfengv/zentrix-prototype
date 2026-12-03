"use client";

import { useMemo, useState } from "react";
import { Tabs, TabsList, TabItem, TabPanel } from "@/components/ui/tabs";
import { useMockCollection } from "@/lib/api/hooks";
import { worksApplicationsPath, type WorksApplication } from "@/lib/api/works-applications";
import { PortalContainerProvider } from "@/lib/portal-container-context";
import { toMcpListItem } from "../connect/mcp-resource-view";
import { SkillCatalog, type SkillRecordTarget } from "../skills/skill-catalog";
import { WorkspaceLoadState, WorkspaceSurface } from "../workspace/zentrix-workspace-views";
import type { WorksApplicationTarget } from "./works-application-detail";
import { WorksCapabilityTable } from "./works-capability-table";

export function WorksApplicationCatalog({ onOpen, onSkillOpen }: {
  onOpen: (target: WorksApplicationTarget) => void;
  onSkillOpen: (target: SkillRecordTarget) => void;
}) {
  const query = useMockCollection<WorksApplication>(worksApplicationsPath);
  const resources = useMemo(() => query.data?.map((application) => ({
    ...toMcpListItem(application), callCount: application.callCount ?? 0, lastCalledAt: application.lastCalledAt,
  })) ?? [], [query.data]);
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
          {query.isError ? <WorkspaceLoadState error={query.error} onRetry={() => void query.refetch()} /> : <WorksCapabilityTable
            kind="应用"
            resources={resources}
            isLoading={query.isPending}
            onRefresh={() => void query.refetch()}
            onOpen={onOpen}
          />}
        </PortalContainerProvider>
      </TabPanel>
      <TabPanel value="skills" className="mt-4">
        <SkillCatalog area="works" onOpen={onSkillOpen} />
      </TabPanel>
    </Tabs>
  </WorkspaceSurface>;
}
