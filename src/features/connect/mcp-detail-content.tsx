"use client";

import { displayValue } from "@/lib/display-value";
import { useState, type ReactNode } from "react";
import { ResourceListItemIcon } from "@/components/blocks/resource-list-table-01";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DetailList, DetailListItem, DetailListLabel, DetailListSection, DetailListSectionLabel, DetailListSeparator, DetailListValue } from "@/components/ui/detail-list";
import { DropdownContent, DropdownMenu, DropdownTrigger } from "@/components/ui/dropdown";
import { InfoItem, InfoItemContent, InfoItemDescription, InfoItemGroup, InfoItemTitle, InfoItemTrailing } from "@/components/ui/info-item";
import { Markdown } from "@/components/ui/markdown";
import { MenuItem } from "@/components/ui/menu-item";
import { PageDescription } from "@/components/ui/page-layout";
import { ResourceDetailLayout } from "@/components/ui/resource-detail-layout";
import { Switch } from "@/components/ui/switch";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { WebPreviewUnavailable } from "../workspace/web-preview-unavailable";
import type { McpChange, McpResource, McpTool } from "@/lib/api/mcp";
import { toMcpListItem } from "./mcp-resource-view";

const transportLabels: Record<string, string> = { streamable_http: "Streamable HTTP", http_sse: "HTTP + SSE", stdio: "stdio" };
const authLabels: Record<string, string> = { none: "无鉴权", oauth: "OAuth", bearer: "Bearer Token", apiKey: "API Key", basic: "Basic", customHeaders: "自定义请求头" };
const sourceLabels: Record<string, string> = { builtin: "内置", marketplace: "市场", external_intake: "外部接入", plugin: "插件" };
const trustLabels: Record<string, string> = { builtin: "内置信任", verified: "已验证", unverified: "未验证" };
const toolStatus = { active: "可用", stale: "待刷新", removed: "已移除", excluded: "已排除" };
const toolEffects = { read: "只读", write: "写入", destructive: "破坏性" };

type CategoryOption = { id: string; label: string };

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return <DetailListItem>
    <DetailListLabel>{label}</DetailListLabel>
    <DetailListValue>{displayValue(value)}</DetailListValue>
  </DetailListItem>;
}

function McpMetadata({ resource, categories, isSaving, showPublication, onChange }: {
  resource: McpResource;
  categories: readonly CategoryOption[];
  isSaving: boolean;
  showPublication: boolean;
  onChange?: (change: McpChange) => void;
}) {
  const selectedCategories = resource.categories?.length ? resource.categories : resource.category ? [resource.category] : [];
  const source = resource.source ?? resource.enterpriseCapability?.source;
  const trust = resource.trustTier;
  const transport = resource.protocolFacts?.transport ?? resource.transport;
  const endpoint = resource.endpointDisplay;
  const credentialState = resource.authMethod === "none" ? "无需凭证" : resource.credentialsConfigured === undefined ? undefined
    : resource.credentialsConfigured ? "已配置" : "未配置";

  function toggleCategory(label: string) {
    const selected = selectedCategories.includes(label) ? selectedCategories.filter((item) => item !== label) : [...selectedCategories, label];
    const first = categories.find((option) => option.label === selected[0]);
    onChange?.({ categories: selected, category: selected[0] ?? "", categoryId: first?.id ?? "", categoryMeta: first ? { key: first.id, raw: first.label } : null });
  }

  return <DetailList aria-label="MCP 服务属性">
    <DetailListSection>
      <DetailListSectionLabel>基本属性</DetailListSectionLabel>
      <Fact label="来源" value={source && (sourceLabels[source] ?? source)} />
      <Fact label="版本" value={resource.capabilityPublication?.version ?? resource.enterpriseCapability?.version ?? resource.version} />
      <Fact label="MCP 提供方" value={resource.providerName} />
      <Fact label="服务标识" value={resource.identity ?? resource.id} />
      <Fact label="分类" value={onChange && categories.length ? <DropdownMenu>
        <DropdownTrigger render={<Button aria-label="编辑 MCP 分类" size="sm" variant="tertiary" disabled={isSaving} />}>
          {selectedCategories.join("、") || "未分类"}
        </DropdownTrigger>
        <DropdownContent align="end">
          {categories.map(({ id, label }, index) => <MenuItem key={id} index={index} label={label} checked={selectedCategories.includes(label)} onSelect={() => toggleCategory(label)} />)}
        </DropdownContent>
      </DropdownMenu> : selectedCategories.join("、") || "未分类"} />
      {showPublication && <Fact label="发布状态" value={onChange ? <Switch label="发布 MCP 服务" checked={resource.published} disabled={isSaving} onCheckedChange={(published) => onChange({ published })} />
        : resource.published ? "已发布" : "未发布"} />}
    </DetailListSection>
    <DetailListSeparator />
    <DetailListSection>
      <DetailListSectionLabel>认证配置</DetailListSectionLabel>
      <Fact label="服务地址" value={endpoint?.visible ? endpoint.value : endpoint ? "隐藏" : undefined} />
      <Fact label="传输协议" value={transport && (transportLabels[transport] ?? transport)} />
      <Fact label="协议版本" value={resource.protocolFacts?.protocolVersion} />
      <Fact label="鉴权方式" value={resource.authMethod && (authLabels[resource.authMethod] ?? resource.authMethod)} />
      <Fact label="凭证状态" value={credentialState} />
    </DetailListSection>
    <DetailListSeparator />
    <DetailListSection>
      <DetailListSectionLabel>防护与超时</DetailListSectionLabel>
      <Fact label="信任级别" value={trust && (trustLabels[trust] ?? trust)} />
      {resource.enterpriseCapability?.riskTier && <Fact label="风险级别" value={resource.enterpriseCapability.riskTier} />}
      <Fact label="调用超时" value={resource.callTimeoutMs == null ? undefined : `${resource.callTimeoutMs / 1000} 秒`} />
      <Fact label="探活超时" value={resource.probeTimeoutMs == null ? undefined : `${resource.probeTimeoutMs / 1000} 秒`} />
    </DetailListSection>
  </DetailList>;
}

function McpTools({ tools }: { tools?: readonly McpTool[] }) {
  if (!tools?.length) return <PageDescription className="mt-0">暂无工具信息。</PageDescription>;
  return <InfoItemGroup role="list" aria-label="MCP 工具列表">
    {tools.map((tool) => <InfoItem role="listitem" key={tool.toolName}>
      <InfoItemContent>
        <InfoItemTitle>{tool.toolName}</InfoItemTitle>
        {tool.description && <InfoItemDescription>{tool.description}</InfoItemDescription>}
      </InfoItemContent>
      <InfoItemTrailing>
        <Badge size="sm" status="neutral">{toolEffects[tool.sideEffects]}</Badge>
        <Badge size="sm" status={tool.status === "active" ? "success" : "neutral"}>{toolStatus[tool.status]}</Badge>
      </InfoItemTrailing>
    </InfoItem>)}
  </InfoItemGroup>;
}

export function McpDetailContent({ resource, header, area = "connect", categoryOptions = [], isSaving = false, onChange, usageContent, distributionContent, connectionContent, accessContent }: {
  resource: McpResource;
  header: ReactNode;
  area?: "connect" | "works";
  categoryOptions?: readonly CategoryOption[];
  isSaving?: boolean;
  onChange?: (change: McpChange) => void;
  usageContent?: ReactNode;
  distributionContent?: ReactNode;
  connectionContent?: ReactNode;
  accessContent?: ReactNode;
}) {
  const [tab, setTab] = useState("overview");
  const hasConnection = Boolean(connectionContent);
  const managing = area === "connect" && Boolean(distributionContent);
  const showUsage = managing || area === "works";
  const activeTab = !hasConnection && tab === "connection" ? "overview" : tab;
  const overview = activeTab === "overview";
  const callCount = resource.usage?.callCount;
  const userCount = resource.usage?.userCount;
  return <Tabs value={activeTab} onValueChange={setTab} variant="pill" className="h-full min-h-0 min-w-0 flex-1">
    <ResourceDetailLayout
      embedded
      contentHeader={header}
      className="h-full"
      leading={<ResourceListItemIcon resource={toMcpListItem(resource)} size="lg" />}
      title={resource.name}
      description={resource.overview?.summary ?? resource.description}
      status={managing ? <Badge size="sm" variant="strong" status={resource.published ? "info" : "neutral"}>{resource.published ? "已发布" : "未发布"}</Badge>
        : hasConnection && <Badge size="sm" variant="strong" status="success">已分发</Badge>}
      actions={(isSaving || hasConnection) && <>
        {isSaving && <span role="status" className="text-label text-fg-muted">正在保存…</span>}
        {hasConnection && <Button size="sm" onClick={() => setTab("connection")}>连接配置</Button>}
      </>}
      aside={overview && <McpMetadata resource={resource} categories={categoryOptions} isSaving={isSaving} showPublication={managing} onChange={onChange} />}
      asideLabel="MCP 服务属性"
      asideSide="left"
      asideWidth="25rem"
      scrollMode={overview ? "columns" : "body"}
      tabs={<TabsList aria-label="MCP 服务详情" className="my-0 w-max">
        <TabItem value="overview" label="基本信息" />
        <TabItem value="tools" label="工具" badge={resource.tools?.length} />
        {hasConnection && <TabItem value="connection" label="连接与测试" />}
        {managing && <TabItem value="scope" label="可用范围" />}
        {showUsage && <>
          <TabItem value="usage" label="调用情况" badge={callCount ?? undefined} />
          <TabItem value="audit" label="操作审计" />
        </>}
      </TabsList>}
    >
      <TabPanel value="overview" className="space-y-4">
        {accessContent}
        <h2 className="text-title font-semibold text-fg-default">服务介绍</h2>
        <Markdown className="mt-3 max-w-3xl" text={resource.overview?.markdown.trim() || resource.description.trim() || "暂无服务介绍。"}
          codeVariant="plain" footnoteLabel="脚注" />
      </TabPanel>
      <TabPanel value="tools"><McpTools tools={resource.tools} /></TabPanel>
      {hasConnection && <TabPanel value="connection">{connectionContent}</TabPanel>}
      {managing && <TabPanel value="scope">{distributionContent}</TabPanel>}
      {showUsage && <TabPanel value="usage">{usageContent ?? (callCount == null && userCount == null ? <PageDescription className="mt-0">暂无调用统计。</PageDescription>
        : <DetailList aria-label="MCP 调用情况" className="max-w-xl">
          <Fact label="调用次数" value={callCount} />
          {managing && <Fact label="使用人数" value={userCount} />}
        </DetailList>)}
      </TabPanel>}
      {showUsage && <TabPanel value="audit"><WebPreviewUnavailable /></TabPanel>}
    </ResourceDetailLayout>
  </Tabs>;
}
