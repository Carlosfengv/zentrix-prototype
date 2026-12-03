"use client";

import { useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { ResourceListItemIdentity, type ResourceListItem } from "@/components/blocks/resource-list-table-01";
import { Badge } from "@/components/ui/badge";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { DetailList, DetailListItem, DetailListLabel, DetailListValue } from "@/components/ui/detail-list";
import { Input } from "@/components/ui/input";
import { PageAside, PageColumns, PageDescription, PagePrimary } from "@/components/ui/page-layout";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { useMockCollection } from "@/lib/api/hooks";
import { worksAgentModels, worksAgentTemplatesPath, type WorksAgentTemplate } from "@/lib/api/works-agents";
import { useIcon, type SemanticIconName } from "@/lib/icon-context";
import { mcpListIconProps } from "../connect/mcp-resource-view";
import { WorkspaceLoadState, WorkspaceSurface } from "../workspace/zentrix-workspace-views";
import { worksPersonaTemplatesPage } from "../workspace/workspace-products";
import { WorksAgentCreateWizard } from "./works-agent-create-wizard";

const categories = {
  knowledge: { label: "知识", icon: "square-library" },
  office: { label: "办公", icon: "file" },
  creative: { label: "创意", icon: "paintbrush" },
} satisfies Record<WorksAgentTemplate["category"], { label: string; icon: SemanticIconName }>;

function PersonaTemplateIcon({ category }: { category: WorksAgentTemplate["category"] }) {
  const Icon = useIcon(categories[category].icon);
  return <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border bg-hover text-fg-muted">
    <Icon size={16} />
  </span>;
}

const columns: ColumnDef<WorksAgentTemplate>[] = [
  { accessorKey: "name", header: "名称", cell: ({ row }) => (
    <div className="flex min-w-40 items-center gap-2">
      <PersonaTemplateIcon category={row.original.category} />
      <div className="min-w-0">
        <div className="font-medium text-fg-default">{row.original.name}</div>
        <div className="text-label text-fg-muted">{row.original.shortDescription}</div>
      </div>
    </div>
  ) },
  { accessorKey: "category", header: "分类", cell: ({ row }) => categories[row.original.category].label },
  { id: "status", header: "状态", cell: () => <Badge size="sm" status="info">内置</Badge> },
];

type TemplateCapability = ResourceListItem & { type: "Skill" | "MCP" };
const capabilityColumns: ColumnDef<TemplateCapability>[] = [
  { accessorKey: "name", header: "能力名称", cell: ({ row }) => <ResourceListItemIdentity resource={row.original} showDescription={false} /> },
  { accessorKey: "type", header: "类型", cell: ({ row }) => <Badge size="sm" color={row.original.type === "Skill" ? "violet" : "blue"}>
    {row.original.type}
  </Badge> },
];

export function WorksPersonaTemplateCatalog({ onOpen }: { onOpen: (template: WorksAgentTemplate) => void }) {
  const query = useMockCollection<WorksAgentTemplate>(worksAgentTemplatesPath);
  const [search, setSearch] = useState("");
  const keyword = search.trim().toLowerCase();
  const templates = useMemo(() => (query.data ?? []).filter((item) =>
    `${item.name} ${item.shortDescription} ${item.description} ${categories[item.category].label}`.toLowerCase().includes(keyword)),
  [query.data, keyword]);
  const { table } = useDataTable({ data: templates, columns, getRowId: (item) => item.id });

  return <WorkspaceSurface title={worksPersonaTemplatesPage.label}>
    {query.error ? <WorkspaceLoadState error={query.error} onRetry={() => void query.refetch()} /> : <DataTable
      aria-label="Persona 模板列表"
      table={table}
      isLoading={query.isPending}
      loadingMessage="正在加载 Persona 模板…"
      emptyMessage={keyword ? "没有匹配的 Persona 模板。" : "暂无可用的 Persona 模板。"}
      showPagination={templates.length > 10}
      onRowActivate={(row) => onOpen(row.original)}
    >
      <Input aria-label="搜索 Persona 模板" placeholder="搜索 Persona 模板…" className="w-full sm:max-w-xs"
        value={search} onChange={(event) => setSearch(event.target.value)} />
    </DataTable>}
  </WorkspaceSurface>;
}

export function WorksPersonaTemplateDetail({ id, name, tenantWide, createWorkspaceLabel, onBack, onOpenAgents, onStartConversation }: {
  id: string;
  name: string;
  tenantWide: boolean;
  createWorkspaceLabel?: string;
  onBack: () => void;
  onOpenAgents: () => void;
  onStartConversation: (id: string) => Promise<void>;
}) {
  const query = useMockCollection<WorksAgentTemplate>(worksAgentTemplatesPath);
  const template = query.data?.find((item) => item.id === id);
  const breadcrumb = { label: worksPersonaTemplatesPage.label, onBack };
  const capabilities = useMemo(() => [
    ...(template?.skills ?? []).map<TemplateCapability>((name) => ({
      id: `skill:${name}`, name, type: "Skill", status: "enabled", description: "", iconName: "file-text",
    })),
    ...(template?.mcpServers ?? []).map<TemplateCapability>((server) => ({
      id: `mcp:${server.id}`, name: server.name, type: "MCP", status: "enabled", description: "", ...mcpListIconProps(server),
    })),
  ], [template]);
  const { table } = useDataTable({ columns: capabilityColumns, data: capabilities, getRowId: (capability) => capability.id });

  if (!template || query.error) return <WorkspaceSurface title={name} breadcrumb={breadcrumb}>
    {query.isPending || query.error
      ? <WorkspaceLoadState error={query.error} loadingLabel="正在加载 Persona 模板…" onRetry={() => void query.refetch()} />
      : <p role="status" className="text-body text-fg-muted">此 Persona 模板当前不可用。</p>}
  </WorkspaceSurface>;

  const fields = [
    ["来源", "内置"], ["分类", categories[template.category].label],
    ["Persona 名称", template.name], ["默认模型", worksAgentModels[template.modelId]],
  ];

  return <WorkspaceSurface title={template.name} breadcrumb={breadcrumb} actions={createWorkspaceLabel && <WorksAgentCreateWizard
      tenantWide={tenantWide}
      workspaceLabel={createWorkspaceLabel}
      initialTemplate={template}
      onCreated={(startsConversation) => { if (!startsConversation) onOpenAgents(); }}
      onStartConversation={onStartConversation}
    />}>
    <div className="flex flex-wrap items-center gap-2">
      <PersonaTemplateIcon category={template.category} />
      <PageDescription className="mt-0">{template.shortDescription}</PageDescription>
      <Badge size="sm" status="info">内置</Badge>
    </div>
    <Tabs defaultValue="info" variant="underline" color="default" className="mt-4">
      <TabsList aria-label="Persona 模板详情页签" className="w-full justify-start overflow-x-auto">
        <TabItem value="info" label="基本信息" />
        <TabItem value="persona" label="灵魂与职责" />
        <TabItem value="capabilities" label="能力管理" badge={capabilities.length} />
      </TabsList>
      <TabPanel value="info" className="mt-4">
        <PageColumns asideSide="left" asideWidth={320}>
          <PageAside>
            <DetailList aria-label="模板属性">
              {fields.map(([label, value]) => <DetailListItem key={label}>
                <DetailListLabel>{label}</DetailListLabel>
                <DetailListValue>{value}</DetailListValue>
              </DetailListItem>)}
            </DetailList>
          </PageAside>
          <PagePrimary>
            <h2 className="text-body font-semibold text-fg-default">模板说明</h2>
            <PageDescription>{template.description}</PageDescription>
          </PagePrimary>
        </PageColumns>
      </TabPanel>
      <TabPanel value="persona" className="mt-4 max-w-3xl space-y-4">
        {[["角色设定", template.soul], ["工作方式", template.instructions]].map(([label, value]) => <section key={label}>
          <h2 className="text-body font-medium text-fg-default">{label}</h2>
          <p className="mt-1.5 whitespace-pre-wrap rounded-lg border border-border bg-surface-floating p-3 text-body leading-6 text-fg-muted">{value}</p>
        </section>)}
      </TabPanel>
      <TabPanel value="capabilities" className="mt-4">
        <DataTable aria-label="模板默认能力" table={table} emptyMessage="此模板暂无默认能力。" showPagination={capabilities.length > 10} />
      </TabPanel>
    </Tabs>
  </WorkspaceSurface>;
}
