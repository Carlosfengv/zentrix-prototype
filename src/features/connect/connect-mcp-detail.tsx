"use client";

import { Button } from "@/components/ui/button";
import { InlineNotice } from "@/components/ui/inline-notice";
import { PageBody } from "@/components/ui/page-layout";
import { MockApiError } from "@/lib/api/client";
import { connectPersonalResourcePath, type ConnectResourceAccess } from "@/lib/api/connect-resources";
import { useMockRecord, useMockScope } from "@/lib/api/hooks";
import type { McpResource } from "@/lib/api/mcp";
import { WorkspaceRecordHeader } from "../workspace/workspace-record-header";
import { connectMcpPage } from "../workspace/workspace-products";
import { ConnectDistributionPanel } from "./connect-distribution-editor";
import { ConnectMcpConnection } from "./connect-mcp-connection";
import { ConnectResourceScope, useConnectGrantedResources } from "./connect-resource-access";
import { McpDetailContent } from "./mcp-detail-content";
import { useMcpResource, type McpRecordTarget } from "./use-mcp-resource";

type DetailProps = {
  target: McpRecordTarget;
  canManage: boolean;
  onBack: () => void;
  onClose?: () => void;
  onNavigate: (target: McpRecordTarget) => void;
  onOpenUsage?: () => void;
};

export function ConnectMcpDetail(props: DetailProps) {
  return props.canManage ? <ManagedMcpDetail {...props} /> : <GrantedMcpDetail {...props} />;
}

function ManagedMcpDetail({ target, onBack, onClose, onNavigate, onOpenUsage }: DetailProps) {
  const { scope, detail, resource, records, categoryOptions, isSaving, save, saveAsync } = useMcpResource(target);
  const grants = useConnectGrantedResources();
  const access = grants.data?.mcp.find(({ id }) => id === target.id)?.access;
  const checkingScope = detail.isFetching && !detail.isFetchedAfterMount;
  const titleBar = <WorkspaceRecordHeader<{ id: string; name: string }>
    record={{ id: target.id, name: !detail.isError && !checkingScope && resource ? resource.name : target.name }}
    records={detail.isError || checkingScope ? [] : records}
    listLabel={connectMcpPage.label}
    recordLabel="MCP"
    onBack={onBack}
    onClose={onClose}
    onNavigate={({ id, name }) => onNavigate({ id, name, scope, recordIds: records.map((record) => record.id) })}
  />;

  if (!resource || detail.isError || checkingScope) {
    const message = detail.error instanceof MockApiError && detail.error.status === 404
      ? "当前租户中没有此 MCP 服务。"
      : "无法加载 MCP 详情。";
    return <div className="flex h-full min-h-0 flex-col">
      {titleBar}
      <PageBody className="max-w-none p-4">
        {detail.isError ? (
          <div className="flex flex-wrap items-center gap-2">
            <InlineNotice role="alert" variant="emphasized" tone="danger">{message}</InlineNotice>
            <Button size="sm" variant="tertiary" onClick={() => void detail.refetch()}>重试</Button>
          </div>
        ) : <p role="status" className="text-body text-fg-muted">正在加载 MCP 详情…</p>}
      </PageBody>
    </div>;
  }

  return <McpDetailContent key={resource.id} resource={resource} header={titleBar}
    categoryOptions={categoryOptions} isSaving={isSaving} onChange={scope.scenario !== "readonly" ? save : undefined}
    accessContent={access && <ConnectResourceScope access={access} />}
    connectionContent={access && <ConnectMcpConnection resource={resource} access={access} onOpenUsage={onOpenUsage} />}
    distributionContent={<ConnectDistributionPanel title="已分发范围" saving={isSaving} readOnly={scope.scenario === "readonly"}
      distribution={resource.distribution ?? {
        enabledForDistribution: resource.visibility === "所有用户" || resource.visibility === "组织成员",
        reachesNobody: resource.visibility !== "所有用户" && resource.visibility !== "组织成员",
        targets: [{ targetType: "tenant", targetId: scope.tenantId, displayName: "全租户", status: "effective" }],
      }} onSave={(distributionTargets) => saveAsync({ distributionTargets })} />} />;
}

function GrantedMcpDetail({ target, onBack, onClose, onNavigate, onOpenUsage }: DetailProps) {
  const scope = useMockScope();
  const detail = useMockRecord<McpResource & { access: ConnectResourceAccess }>(connectPersonalResourcePath("mcp", target.id));
  const myResources = useConnectGrantedResources();
  const grantedRecords = new Map(myResources.data?.mcp.map((resource) => [resource.id, resource]));
  const records = target.recordIds.flatMap((id) => grantedRecords.get(id) ?? []);
  const titleBar = <WorkspaceRecordHeader<{ id: string; name: string }>
    record={{ id: target.id, name: detail.data?.name ?? target.name }}
    records={detail.isError ? [] : records} listLabel={connectMcpPage.label} recordLabel="MCP" onBack={onBack} onClose={onClose}
    onNavigate={({ id, name }) => onNavigate({ id, name, scope, recordIds: target.recordIds })} />;
  if (!detail.data || detail.isError) {
    return <div className="flex h-full min-h-0 flex-col">
      {titleBar}
      <PageBody className="max-w-none p-4">
        {detail.isError ? <div className="flex flex-wrap gap-2">
          <InlineNotice role="alert" variant="emphasized" tone="danger">{detail.error.message}</InlineNotice>
          <Button size="sm" variant="tertiary" onClick={() => void detail.refetch()}>重试</Button>
        </div> : <p role="status" className="text-body text-fg-muted">正在加载 MCP 详情…</p>}
      </PageBody>
    </div>;
  }
  return <McpDetailContent key={detail.data.id} resource={detail.data} header={titleBar}
    accessContent={<ConnectResourceScope access={detail.data.access} />}
    connectionContent={<ConnectMcpConnection resource={detail.data} access={detail.data.access} onOpenUsage={onOpenUsage} />} />;
}
