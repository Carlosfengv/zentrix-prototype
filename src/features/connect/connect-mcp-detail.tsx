"use client";

import { useMemo } from "react";
import { ResourceDetailPage, defaultResourceDetailPageData, type ResourceDetailPageData } from "@/components/blocks/resource-detail-page-01";
import { ResourceListItemIcon } from "@/components/blocks/resource-list-table-01";
import { Button } from "@/components/ui/button";
import { DetailList, DetailListItem, DetailListLabel, DetailListValue } from "@/components/ui/detail-list";
import { InfoItem, InfoItemContent, InfoItemDescription, InfoItemGroup, InfoItemLeading, InfoItemTitle } from "@/components/ui/info-item";
import { InlineNotice } from "@/components/ui/inline-notice";
import { PageBody, PageDescription } from "@/components/ui/page-layout";
import { MockApiError } from "@/lib/api/client";
import type { McpResource } from "@/lib/api/mcp";
import { useIcon } from "@/lib/icon-context";
import { toast } from "@/components/ui/toast";
import { WorkspaceRecordHeader } from "../workspace/workspace-record-header";
import { toMcpListItem } from "./mcp-resource-view";
import { useMcpResource, type McpRecordTarget } from "./use-mcp-resource";

const tools = [
  { name: "search", label: "检索资源", description: "根据关键词检索已授权的内容。" },
  { name: "get_resource", label: "读取资源", description: "通过资源 ID 读取详情，遵循当前 Workspace 的访问权限。" },
  { name: "list_resources", label: "浏览资源", description: "分页列出已授权的资源。" },
  { name: "get_metadata", label: "读取元信息", description: "获取资源的属性、版本与权限信息。" },
  { name: "list_categories", label: "浏览分类", description: "列出当前可访问的资源分类。" },
];

function resourceDetailData(resource: McpResource, index: number, total: number): ResourceDetailPageData {
  const base = defaultResourceDetailPageData;
  const categories = resource.categories ?? (resource.id === base.id ? base.categories : [resource.category ?? "通用工具"]);
  return {
    ...base,
    id: resource.id,
    name: resource.name,
    description: resource.description,
    recordIndex: index + 1,
    recordTotal: total,
    toolCount: tools.length,
    published: resource.status === "enabled",
    version: resource.version ?? base.version,
    categories,
    categoryOptions: [...new Set([...categories, ...base.categoryOptions])],
    security: { ...base.security, level: resource.securityLevel ?? base.security.level },
    protection: resource.protection ?? base.protection,
    authentication: { ...base.authentication, endpoint: resource.id === base.id ? base.authentication.endpoint : `https://mcp.example.com/${resource.id}` },
    markdown: resource.id === base.id ? base.markdown : `## ${resource.name} MCP 服务\n\n${resource.description}\n\n### 主要能力\n\n- 检索与读取已授权的资源\n- 浏览资源、分类及元信息\n- 在统一安全策略下完成鉴权、限流与审计\n\n### 接入说明\n\n调用方需要先配置应用凭证。服务通过 \`streamable_http\` 传输协议提供能力，并为每一次工具调用保留审计记录。\n\n> 发布状态、可用范围和防护策略可在左侧属性区域直接调整。`,
  };
}

export function ConnectMcpDetail({ target, onBack, onClose, onNavigate }: {
  target: McpRecordTarget;
  onBack: () => void;
  onClose?: () => void;
  onNavigate: (target: McpRecordTarget) => void;
}) {
  const ToolIcon = useIcon("settings");
  const { scope, detail, resource, records, isSaving, save } = useMcpResource(target);
  const index = records.findIndex(({ id }) => id === target.id);
  const data = useMemo(() => resource && resourceDetailData(resource, index, records.length), [resource, index, records.length]);
  const checkingScope = detail.isFetching && !detail.isFetchedAfterMount;
  const titleBar = <WorkspaceRecordHeader<{ id: string; name: string }>
    record={{ id: target.id, name: !detail.isError && !checkingScope && resource ? resource.name : "MCP 详情" }}
    records={detail.isError || checkingScope ? [] : records}
    listLabel="MCP"
    onBack={onBack}
    onClose={onClose}
    onNavigate={({ id }) => onNavigate({ id, scope, recordIds: records.map(record => record.id) })}
  />;

  if (!resource || !data || detail.isError || checkingScope) {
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

  return <ResourceDetailPage key={JSON.stringify(scope)} embedded data={data}
    contentHeader={titleBar}
    resourceIcon={<ResourceListItemIcon resource={toMcpListItem(resource)} size="lg" />}
    detailStatus={isSaving ? <InlineNotice role="status">正在保存…</InlineNotice> : undefined}
    onEdit={() => toast.info("MCP 编辑功能尚未接入 Web 预览。")}
    onResourceChange={(change) => save(
      change.type === "published" ? { status: change.value ? "enabled" : "draft" }
      : change.type === "categories" ? { categories: [...change.value], category: change.value[0] ?? "通用工具" }
      : change.type === "security-level" ? { securityLevel: change.value }
      : { protection: change.value },
    )}
    labels={{ emptySectionDescription: "此功能尚未接入 Web 预览。" }}
    sectionContent={{
      tools: <InfoItemGroup role="list" aria-label="MCP 工具列表">{tools.map((tool) => <InfoItem role="listitem" key={tool.name}><InfoItemLeading><ToolIcon aria-hidden /></InfoItemLeading><InfoItemContent><InfoItemTitle>{tool.label} <code className="font-mono text-label text-fg-subtle">{tool.name}</code></InfoItemTitle><InfoItemDescription>{tool.description}</InfoItemDescription></InfoItemContent></InfoItem>)}</InfoItemGroup>,
      scope: <DetailList aria-label="MCP 可用范围"><DetailListItem><DetailListLabel>可见范围</DetailListLabel><DetailListValue>{resource.visibility ?? "组织成员"}</DetailListValue></DetailListItem><DetailListItem><DetailListLabel>授权范围</DetailListLabel><DetailListValue>当前租户与 Workspace</DetailListValue></DetailListItem><DetailListItem><DetailListLabel>访问方式</DetailListLabel><DetailListValue>通过客户端凭证校验</DetailListValue></DetailListItem></DetailList>,
      usage: <PageDescription className="mt-0">调用统计功能尚未接入 Web 预览。</PageDescription>,
      audit: <PageDescription className="mt-0">操作审计功能尚未接入 Web 预览。</PageDescription>,
    }} />;
}
