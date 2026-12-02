"use client";

import { Button } from "@/components/ui/button";
import { InlineNotice } from "@/components/ui/inline-notice";
import { PageBody } from "@/components/ui/page-layout";
import { MockApiError } from "@/lib/api/client";
import { WorkspaceRecordHeader } from "../workspace/workspace-record-header";
import { connectMcpPage } from "../workspace/workspace-products";
import { McpDetailContent } from "./mcp-detail-content";
import { useMcpResource, type McpRecordTarget } from "./use-mcp-resource";

export function ConnectMcpDetail({ target, canManage, onBack, onClose, onNavigate }: {
  target: McpRecordTarget;
  canManage: boolean;
  onBack: () => void;
  onClose?: () => void;
  onNavigate: (target: McpRecordTarget) => void;
}) {
  const { scope, detail, resource, records, categoryOptions, isSaving, save } = useMcpResource(target);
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
      ? "当前 Workspace 中没有此 MCP 资源。"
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
    categoryOptions={categoryOptions} isSaving={isSaving} onChange={canManage ? save : undefined} />;
}
