"use client";

import { displayValue } from "@/lib/display-value";
import { useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DetailList, DetailListItem, DetailListLabel, DetailListSection, DetailListSectionLabel, DetailListSeparator, DetailListValue } from "@/components/ui/detail-list";
import { InlineNotice } from "@/components/ui/inline-notice";
import { PageBody } from "@/components/ui/page-layout";
import { ResourceDetailLayout } from "@/components/ui/resource-detail-layout";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { MockApiError } from "@/lib/api/client";
import type { ProviderRef } from "@/lib/api/connect-model-providers";
import { connectModelsEndpoint, type ConnectModelChange, type ConnectModelRecord, type ConnectModelTarget } from "@/lib/api/connect-models";
import { connectPersonalResourcePath, type ConnectResourceAccess } from "@/lib/api/connect-resources";
import { useMockMutation, useMockRecord, useMockScope } from "@/lib/api/hooks";
import { WorkspaceRecordHeader } from "../workspace/workspace-record-header";
import { connectModelsPage } from "../workspace/workspace-products";
import { ConnectModelApi } from "./connect-model-api";
import { ConnectModelTrialDialog } from "./connect-demo-call";
import { formatConnectResourceAccess, useConnectGrantedResources } from "./connect-resource-access";
import { getModelLogo } from "./connect-model-icons";
import { connectModelCapabilities, connectModelDescription, connectModelSummary, formatConnectModelModalities, formatConnectModelPrice } from "./connect-model-labels";
import { ConnectModelAvailabilityDetails, ConnectModelEditAction, ConnectModelManagementPanels, ConnectModelManagementTabItems } from "./connect-model-management";
import { ConnectModelOverview } from "./connect-model-overview";

const availabilityLabels = {
  available: "可调用",
  unpublished: "已停用",
  not_distributed: "未授权",
  forbidden: "需调用权限",
};

export function ConnectModelDetail({ model, records = [model], canManage, onBack, onClose, onNavigate, onApiKeyOpen, onOpenUsage, onOpenProvider }: {
  model: ConnectModelTarget;
  records?: readonly ConnectModelTarget[];
  canManage: boolean;
  onBack: () => void;
  onClose?: () => void;
  onNavigate: (model: ConnectModelTarget) => void;
  onApiKeyOpen?: () => void;
  onOpenUsage?: () => void;
  onOpenProvider?: (provider: ProviderRef) => void;
}) {
  const [tab, setTab] = useState("basic");
  const scope = useMockScope();
  const detail = useMockRecord<ConnectModelRecord>(canManage
    ? `${connectModelsEndpoint}/${encodeURIComponent(model.id)}` : connectPersonalResourcePath("model", model.id));
  const grants = useConnectGrantedResources(canManage);
  const update = useMockMutation<ConnectModelRecord>(connectModelsEndpoint);
  const record = detail.data;
  const management = canManage ? record?.management : undefined;
  const header = <WorkspaceRecordHeader record={record ?? model} records={detail.isError ? [] : records}
    listLabel={connectModelsPage.label} recordLabel="模型" onBack={onBack} onClose={onClose} onNavigate={onNavigate} />;

  async function save(change: ConnectModelChange) {
    if (!management || scope.scenario === "readonly" || update.isPending) return false;
    try {
      await update.mutateAsync({ method: "PATCH", id: model.id, data: change });
      toast.success("模型设置已保存");
      return true;
    } catch {
      return false;
    }
  }

  if (!record || detail.isError) {
    const message = detail.error instanceof MockApiError && detail.error.status === 404
      ? canManage ? "当前租户中没有这个模型。" : "该模型当前已不可用，请返回「模型中心」。"
      : detail.error?.message ?? "无法加载模型详情。";
    return <div className="flex h-full min-h-0 flex-col">
      {header}
      <PageBody className="max-w-none p-4">
        {detail.isError ? <div className="flex flex-wrap items-center gap-2">
          <InlineNotice role="alert" variant="emphasized" tone="danger">{message}</InlineNotice>
          <Button size="sm" variant="tertiary" onClick={() => void detail.refetch()}>重试</Button>
        </div> : <p role="status" className="text-body text-fg-muted">正在加载模型详情…</p>}
      </PageBody>
    </div>;
  }

  const Logo = getModelLogo(record.modelId ?? record.id, record.provider);
  const description = connectModelDescription(record);
  const summary = connectModelSummary(description);
  const status = management ? (management.published ? "已启用" : "已停用") : availabilityLabels[record.availability];
  const statusTone = (management?.published ?? (record.availability === "available")) ? "success" : "neutral";
  const readOnly = scope.scenario === "readonly";
  const activeTab = management || tab === "api" ? tab : "basic";
  const overview = activeTab === "basic";
  const access = record.availability === "unpublished" || record.availability === "forbidden"
    ? undefined : record.access ?? grants.data?.models.find(({ id }) => id === record.id)?.access;
  const callable = access ? { ...record, availability: "available" as const, access } : record;
  const trialWorkspaces = activeTab !== "api" && record.category === "chat" ? access?.workspaces : undefined;
  const availabilityManagement = activeTab === "visibility" ? management : undefined;
  const aside = overview
    ? <ModelProperties model={record} summary={summary} published={management?.published} access={access} />
    : availabilityManagement && <ConnectModelAvailabilityDetails management={availabilityManagement}
      onSave={save} saving={update.isPending} readOnly={readOnly} />;

  return <Tabs value={activeTab} onValueChange={setTab} variant="pill" className="h-full min-h-0 min-w-0 flex-1">
    <ResourceDetailLayout
      embedded
      data-model-view={management ? "management" : "catalog"}
      contentHeader={header}
      title={record.name}
      description={summary && <span title={summary}>{summary}</span>}
      leading={Logo && <Logo size={28} aria-hidden />}
      status={<Badge size="sm" variant="strong" status={statusTone}>{status}</Badge>}
      actions={(management || trialWorkspaces) && <>
        {trialWorkspaces && <ConnectModelTrialDialog model={record} workspaces={trialWorkspaces} onOpenUsage={onOpenUsage} />}
        {management && <ConnectModelEditAction key={scope.tenantId} model={record} saving={update.isPending}
          readOnly={readOnly} onSave={save} />}
      </>}
      tabs={<TabsList aria-label={management ? "模型管理详情" : "模型详情"} className="my-0 w-max max-w-none">
        <TabItem value="basic" label="基本信息" />
        {management && <ConnectModelManagementTabItems groupCount={management.groups.length} />}
        <TabItem value="api" label="API 调用" />
      </TabsList>}
      aside={aside}
      asideLabel={overview ? "模型属性" : "模型可用范围"}
      asideSide="left"
      asideWidth="25rem"
      scrollMode={aside ? "columns" : "body"}
    >
      <TabPanel value="basic">
        <ConnectModelOverview key={record.id} model={record} description={description} />
      </TabPanel>
      {management && <ConnectModelManagementPanels model={record} management={management}
        onSave={save} saving={update.isPending} readOnly={readOnly} onOpenProvider={onOpenProvider} />}
      <TabPanel value="api"><ConnectModelApi model={callable} onApiKeyOpen={onApiKeyOpen} onOpenUsage={onOpenUsage} /></TabPanel>
    </ResourceDetailLayout>
  </Tabs>;
}

function ModelProperties({ model, summary, published, access }: {
  model: ConnectModelRecord;
  summary: string;
  published?: boolean;
  access?: ConnectResourceAccess;
}) {
  const capabilities = connectModelCapabilities(model);
  const reference = model.openRouter;
  const price = formatConnectModelPrice(reference?.textPricePerMillion);
  const embedding = model.typeLabel === "Embedding";
  const managed = published !== undefined;
  const grants = access && formatConnectResourceAccess(access);
  return <DetailList aria-label="模型规格与属性">
    <DetailListSection aria-label="基本属性">
      <DetailListSectionLabel>基本属性</DetailListSectionLabel>
      <ModelProperty label="模型 ID"><code className="break-all text-label">{model.modelId ?? model.id}</code></ModelProperty>
      {!managed && <ModelProperty label="厂商">{model.vendor || model.provider}</ModelProperty>}
      <ModelProperty label={reference ? "OpenRouter 收录" : "上架日期"}>{reference?.listedOn ?? model.createdAt}</ModelProperty>
      {managed && <ModelProperty label="发布状态">
        <Badge size="sm" status={published ? "success" : "neutral"}>{published ? "已启用" : "已停用"}</Badge>
      </ModelProperty>}
      {grants && <>
        <ModelProperty label="可用工作空间" className="items-start">{grants.workspaces}</ModelProperty>
        <ModelProperty label="授权来源" className="items-start">{grants.sources}</ModelProperty>
      </>}
    </DetailListSection>
    {managed && <>
      <DetailListSeparator />
      <DetailListSection aria-label="对外展示">
        <DetailListSectionLabel>对外展示</DetailListSectionLabel>
        <ModelProperty label="显示名">{model.name}</ModelProperty>
        <ModelProperty label="厂商">{model.vendor ?? model.provider}</ModelProperty>
        <ModelProperty label="说明" className="items-start">
          <p className="line-clamp-3 wrap-anywhere">{displayValue(summary)}</p>
        </ModelProperty>
      </DetailListSection>
    </>}
    <DetailListSeparator />
    <DetailListSection aria-label="模型能力">
      <DetailListSectionLabel>模型能力</DetailListSectionLabel>
      <ul className="flex flex-wrap gap-1.5 py-1" aria-label="能力标签">
        {capabilities.map(capability => <li key={capability}><Badge size="sm" color="blue">{capability}</Badge></li>)}
      </ul>
    </DetailListSection>
    <DetailListSeparator />
    <DetailListSection aria-label="模型规格">
      <DetailListSectionLabel>模型规格</DetailListSectionLabel>
      <ModelProperty label="上下文窗口">{model.context}</ModelProperty>
      <ModelProperty label={embedding ? "向量维度" : "最大输出"}>{model.maxOutput}</ModelProperty>
      {reference && <ModelProperty label="输入 / 输出">
        {formatConnectModelModalities(reference.inputModalities)} → {formatConnectModelModalities(reference.outputModalities)}
      </ModelProperty>}
      <ModelProperty label="参考价（USD）" className="items-start">
        {price ? <>
          <div className="tabular-nums">{price}</div>
          <div className="text-label text-fg-subtle">每百万文本 Token</div>
        </> : "暂无参考报价"}
      </ModelProperty>
    </DetailListSection>
  </DetailList>;
}

function ModelProperty({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <DetailListItem className={className}>
    <DetailListLabel>{label}</DetailListLabel>
    <DetailListValue>{displayValue(children)}</DetailListValue>
  </DetailListItem>;
}
