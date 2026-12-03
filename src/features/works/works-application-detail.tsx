"use client";

import { useMemo } from "react";
import { PageBody } from "@/components/ui/page-layout";
import { useMockCollection, useMockRecord } from "@/lib/api/hooks";
import { worksApplicationPath, worksApplicationsPath, type WorksApplication, type WorksApplicationDetails } from "@/lib/api/works-applications";
import { McpDetailContent } from "../connect/mcp-detail-content";
import { WorkspaceRecordHeader } from "../workspace/workspace-record-header";
import { worksCapabilitiesPage } from "../workspace/workspace-products";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";
import { WorksCapabilityCallHistory } from "./works-capability-call-history";

export type WorksApplicationTarget = { id: string; name: string; recordIds: readonly string[] };

export function WorksApplicationDetail({ target, onBack, onClose, onNavigate }: {
  target: WorksApplicationTarget;
  onBack: () => void;
  onClose?: () => void;
  onNavigate: (target: WorksApplicationTarget) => void;
}) {
  const list = useMockCollection<WorksApplication>(worksApplicationsPath);
  const query = useMockRecord<WorksApplicationDetails>(worksApplicationPath(target.id));
  const application = query.isError ? undefined : query.data;
  const records = useMemo(() => {
    const byId = new Map(list.data?.map((item) => [item.id, item]));
    return target.recordIds.flatMap((id) => {
      const record = byId.get(id);
      return record ? [record] : [];
    });
  }, [list.data, target.recordIds]);
  const titleBar = <WorkspaceRecordHeader<{ id: string; name: string }>
    record={{ id: target.id, name: application?.name ?? target.name }}
    records={query.isError || list.isError ? [] : records}
    listLabel={worksCapabilitiesPage.label}
    recordLabel="应用"
    onBack={onBack}
    onClose={onClose}
    onNavigate={({ id, name }) => onNavigate({ ...target, id, name })}
  />;

  if (!application) return <div className="flex h-full min-h-0 flex-col">
    {titleBar}
    <PageBody className="max-w-none p-4">
      <WorkspaceLoadState error={query.error} loadingLabel="正在加载应用详情…" onRetry={() => void query.refetch()} />
    </PageBody>
  </div>;

  return <McpDetailContent key={application.id} resource={application} header={titleBar} area="works"
    usageContent={<WorksCapabilityCallHistory records={application.callRecords} showTool />} />;
}
