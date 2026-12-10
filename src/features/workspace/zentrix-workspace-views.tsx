"use client";

import { displayValue } from "@/lib/display-value";
import { memo, useMemo, useState, type ReactNode } from "react";
import { AiGatewayOverview, createAiGatewayOverviewDemoData, type AiGatewayOverviewRange } from "@/components/blocks/ai-gateway-overview-01";
import { AiGatewaySessionList, aiGatewaySessionListDemoData, aiGatewaySessionListDemoQuery, createAiGatewaySessionListDemoData, type AiGatewaySessionItem, type AiGatewaySessionListQuery } from "@/components/blocks/ai-gateway-session-list-01";
import { Badge } from "@/components/ui/badge";
import { DetailList, DetailListItem, DetailListLabel, DetailListValue } from "@/components/ui/detail-list";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InfoItem, InfoItemContent, InfoItemGroup, InfoItemLeading, InfoItemTitle, InfoItemTrailing } from "@/components/ui/info-item";
import { Button } from "@/components/ui/button";
import { PageBody, PageDescription } from "@/components/ui/page-layout";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { useIcons } from "@/lib/icon-context";
import { cn } from "@/lib/utils";
import { workspaceIcons } from "./workspace-icons";
import { WorkspaceTitleBar, type WorkspaceBreadcrumb } from "./workspace-title-bar";
import { connectRequestLog, accessibleProductPages, evalSessionsPage, workspaceProducts, type WorkspaceArea, type WorkspaceDeployment, type WorkspacePage, type WorkspaceProduct } from "./workspace-products";
import type { WorkspaceAccess, WorkspaceScope } from "./workspace-scope";
import { ZentrixLogo } from "./zentrix-logo";

const locale = "zh-CN";
const timeZone = "Asia/Shanghai";
const dateFormat = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone });
const numberFormat = new Intl.NumberFormat(locale);
const costFormat = new Intl.NumberFormat(locale, { style: "currency", currency: aiGatewaySessionListDemoData.currency, maximumFractionDigits: 4 });
const initialRange = "7d";

type SessionOpen = (session: AiGatewaySessionItem) => void;

export function WorkspaceSurface({ title, actions, children, breadcrumb, bodyClassName }: {
  title: string;
  actions?: ReactNode;
  children?: ReactNode;
  breadcrumb?: WorkspaceBreadcrumb;
  bodyClassName?: string;
}) {
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <WorkspaceTitleBar title={title} actions={actions} breadcrumb={breadcrumb} />
      <PageBody className={cn("max-w-none p-4", bodyClassName)}>
        {breadcrumb && <h1 className="sr-only">{title}</h1>}
        {children}
      </PageBody>
    </div>
  );
}

export function WorkspaceLoadState({ error, onRetry, loadingLabel = "正在加载…" }: {
  error?: Error | null;
  onRetry: () => void;
  loadingLabel?: string;
}) {
  return <div className="flex flex-wrap items-center gap-2 text-body">
    <p className={error ? "text-fg-danger" : "text-fg-muted"} role={error ? "alert" : "status"}>{error?.message ?? loadingLabel}</p>
    {error && <Button size="sm" variant="tertiary" onClick={onRetry}>重试</Button>}
  </div>;
}
export function WorkspaceRecordDetail({ title, description, fields, children, breadcrumb }: {
  title: string;
  description: string;
  fields: readonly (readonly [string, string | undefined])[];
  children?: ReactNode;
  breadcrumb: WorkspaceBreadcrumb;
}) {
  return (
    <WorkspaceSurface title={title} breadcrumb={breadcrumb}>
      <PageDescription className="mt-0">{description}</PageDescription>
      <DetailList aria-label="详情" className="mt-4 max-w-2xl">
        {fields.map(([label, value]) => <DetailListItem key={label}><DetailListLabel>{label}</DetailListLabel><DetailListValue>{displayValue(value)}</DetailListValue></DetailListItem>)}
      </DetailList>
      {children}
    </WorkspaceSurface>
  );
}

function SessionStatus({ outcome }: Pick<AiGatewaySessionItem, "outcome">) {
  return <Badge size="sm" status={outcome === "succeeded" ? "success" : "danger"} variant="plain">{outcome === "succeeded" ? "成功" : "失败"}</Badge>;
}

const installOrder = ["connect", "works", "eval", "shield", "directory"] as const;
const installFilters = [{ id: "all", label: "全部" }, { id: "available", label: "未安装" }, { id: "installed", label: "已安装" }] as const;

export const WorkspaceProductManagement = memo(function WorkspaceProductManagement({ deployment, enabled, available, trials, onProductOpen, onTrialStart }: {
  deployment: WorkspaceDeployment;
  enabled: readonly WorkspaceProduct[];
  available: readonly WorkspaceProduct[];
  trials: readonly WorkspaceProduct[];
  onProductOpen: (product: WorkspaceProduct) => void;
  onTrialStart?: (product: WorkspaceProduct) => void;
}) {
  const [details, setDetails] = useState<WorkspaceProduct | null>(null);
  const all = installOrder.filter((id) => enabled.includes(id) || available.includes(id));
  const products = { all, available: all.filter((id) => available.includes(id)), installed: all.filter((id) => enabled.includes(id)) };

  function renderCard(id: WorkspaceProduct) {
    const { label, description, logo } = workspaceProducts[id];
    const installed = enabled.includes(id);
    return (
      <button key={id} type="button" aria-label={label} onClick={() => installed ? onProductOpen(id) : setDetails(id)}
        className="flex min-w-0 flex-col rounded-xl border-hairline border-border text-left hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus-ring">
        <div className="flex min-h-20 w-full items-center gap-3 p-4">
          <ZentrixLogo name={logo} size={48} className="shrink-0" />
          <div className="min-w-0 flex-1">
            <h2 className="text-body font-semibold">{label}</h2>
            <p className="mt-1 text-label text-fg-muted">{description}</p>
          </div>
          {id === "connect" && <Badge className="self-start" size="sm" status="info">底座</Badge>}
          {trials.includes(id) && <Badge className="self-start" size="sm" status="info">试用中</Badge>}
        </div>
        <div className="flex w-full flex-wrap justify-between gap-2 border-t-hairline border-border px-4 py-3 text-label text-fg-muted">
          <span>开发者：Local Agent</span>
          <span>版本：0.1.8</span>
        </div>
      </button>
    );
  }

  return (
    <WorkspaceSurface title="产品与应用管理">
      <div className="mx-auto max-w-5xl space-y-6">
        <Tabs defaultValue="all" color="default">
          <TabsList aria-label="按安装状态筛选产品">
            {installFilters.map(({ id, label }) => <TabItem key={id} value={id} label={label} badge={products[id].length} />)}
          </TabsList>
          {installFilters.map(({ id }) => <TabPanel key={id} value={id} className="mt-3">
            {products[id].length > 0
              ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{products[id].map(renderCard)}</div>
              : <p className="text-body text-fg-muted">{deployment === "private" && id === "available" ? "当前许可下没有其他可安装产品。" : "暂无符合条件的产品。"}</p>}
          </TabPanel>)}
        </Tabs>
        <section className="border-t-hairline border-border pt-4">
          <h2 className="text-title font-semibold text-fg-default">底座内建系统应用</h2>
          <p className="mt-1 text-label text-fg-muted">随 L0 底座交付，不作为单独商业付费模块售卖，按平台权限域自动授权。</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(["market", "ops"] as const).map((id) => {
              const item = workspaceProducts[id];
              return (
                <div key={id} className="flex items-center gap-3 rounded-xl border-hairline border-border p-4">
                  <ZentrixLogo name={item.logo} size={40} className="shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-body font-semibold">{item.label}</span>
                      <Badge size="sm" status="neutral">底座内置</Badge>
                    </div>
                    <p className="mt-1 text-label text-fg-muted">{item.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
      <Dialog open={details !== null} onOpenChange={(open) => { if (!open) setDetails(null); }}>
        {details && (
          <DialogContent closeButtonLabel="关闭产品详情" size="sm">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ZentrixLogo name={workspaceProducts[details].logo} size={24} className="shrink-0" />
                {workspaceProducts[details].label}
              </DialogTitle>
              <DialogDescription>{workspaceProducts[details].description}</DialogDescription>
            </DialogHeader>
            <p className="px-4 text-body text-fg-muted">{onTrialStart ? "开启试用后，此产品会显示在已开通产品和左侧导航中。" : "当前演示尚未开通此产品。"}</p>
            <DialogFooter>
              <Button onClick={() => setDetails(null)} variant="tertiary">取消</Button>
              {onTrialStart && <Button onClick={() => { onTrialStart(details); setDetails(null); }}>开启试用</Button>}
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </WorkspaceSurface>
  );
});

export const WorkspaceHome = memo(function WorkspaceHome({ enabled, availableCount, showOps, onProductOpen, onOpsOpen, onMarketOpen }: {
  enabled: readonly WorkspaceProduct[];
  availableCount: number;
  showOps?: boolean;
  onProductOpen: (product: WorkspaceProduct) => void;
  onOpsOpen?: () => void;
  onMarketOpen: () => void;
}) {
  const ordered = installOrder.filter((id) => enabled.includes(id));

  return (
    <WorkspaceSurface
      title="工作台首页"
      actions={<Button size="sm" variant="tertiary" onClick={onMarketOpen}>应用中心{availableCount > 0 ? `（${availableCount} 款可试用）` : ""}</Button>}
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <PageDescription className="mt-0">从全局启动台进入已开通产品，所有打开的页面与会话将在顶部全局标签栏中保持活跃。</PageDescription>
        {ordered.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-label font-medium text-fg-muted">业务产品矩阵</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {ordered.map((id) => {
                const { label, description, logo } = workspaceProducts[id];
                return (
                  <button
                    key={id}
                    type="button"
                    aria-label={`进入 ${label}`}
                    onClick={() => onProductOpen(id)}
                    className="flex min-h-24 min-w-0 items-start gap-3 rounded-xl border-hairline border-border p-4 text-left hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus-ring"
                  >
                    <ZentrixLogo name={logo} active size={28} className="mt-0.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="truncate text-body font-semibold">{label}</h3>
                        {id === "connect" && <Badge size="sm" status="info">底座</Badge>}
                      </div>
                      <p className="mt-1 text-label text-fg-muted">{description}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
        <section className="space-y-3">
          <h2 className="text-label font-medium text-fg-muted">系统应用</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <button
              type="button"
              aria-label="进入 应用中心"
              onClick={onMarketOpen}
              className="flex min-h-24 min-w-0 items-start gap-3 rounded-xl border-hairline border-border p-4 text-left hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus-ring"
            >
              <ZentrixLogo name="appstore" active size={28} className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="truncate text-body font-semibold">{workspaceProducts.market.label}</h3>
                  <Badge size="sm" status="neutral">系统</Badge>
                </div>
                <p className="mt-1 text-label text-fg-muted">{workspaceProducts.market.description}</p>
              </div>
            </button>
            {showOps && onOpsOpen && (
              <button
                type="button"
                aria-label="进入 Zentrix Ops"
                onClick={onOpsOpen}
                className="flex min-h-24 min-w-0 items-start gap-3 rounded-xl border-hairline border-border p-4 text-left hover:bg-hover focus-visible:outline-2 focus-visible:outline-focus-ring"
              >
                <ZentrixLogo name="ops" active size={28} className="mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate text-body font-semibold">{workspaceProducts.ops.label}</h3>
                    <Badge size="sm" status="info">平台运维</Badge>
                  </div>
                  <p className="mt-1 text-label text-fg-muted">{workspaceProducts.ops.description}</p>
                </div>
              </button>
            )}
          </div>
        </section>
      </div>
    </WorkspaceSurface>
  );
});

export function ProductOverview({ access, product, scope, onPageOpen, extensions }: {
  access: WorkspaceAccess;
  product: WorkspaceArea;
  scope?: WorkspaceScope;
  onPageOpen: (page: WorkspacePage) => void;
  extensions?: ReactNode;
}) {
  const icons = useIcons();
  const ChevronIcon = icons["chevron-right"];
  const { label, description, overview } = workspaceProducts[product];

  return (
    <WorkspaceSurface title={label} actions={extensions}>
      <PageDescription className="mt-0">{description}</PageDescription>
      <InfoItemGroup className="mt-5 max-w-3xl">
        {accessibleProductPages(access, product, scope).filter((page) => page.id !== overview.id).map((page) => {
          const Icon = workspaceIcons[page.icon];
          return (
            <InfoItem key={page.id} render={<button type="button" onClick={() => onPageOpen(page)} />}>
              <InfoItemLeading><Icon aria-hidden /></InfoItemLeading>
              <InfoItemContent><InfoItemTitle>{page.label}</InfoItemTitle></InfoItemContent>
              <InfoItemTrailing><ChevronIcon aria-hidden size={16} /></InfoItemTrailing>
            </InfoItem>
          );
        })}
      </InfoItemGroup>
    </WorkspaceSurface>
  );
}

export function GatewayOverview({ onRequestLogOpen }: { onRequestLogOpen?: () => void }) {
  const [range, setRange] = useState<AiGatewayOverviewRange>(initialRange);
  const data = useMemo(() => createAiGatewayOverviewDemoData(range), [range]);

  return (
    <AiGatewayOverview
      className="min-h-0 flex-1 bg-transparent"
      data={data}
      headerPlacement="content"
      renderContentHeader={({ title, actions }) => <WorkspaceTitleBar title={title} actions={actions} />}
      contentActions={onRequestLogOpen && <Button variant="tertiary" size="sm" onClick={onRequestLogOpen}>{connectRequestLog.label}</Button>}
      range={range}
      sidebar={false}
      actions={{ onRangeChange: setRange }}
      locale={locale}
      timeZone={timeZone}
      labels={{
        title: "网关概览",
        description: "查看示例网关的流量、费用、Token 用量和延迟。",
        rangeLabel: "时间范围",
        requests: "请求总数",
        totalCost: "总费用",
        p95Latency: "P95 延迟",
        errorRate: "错误率",
        inputTokens: "输入",
        outputTokens: "输出",
        requestsOverTime: "请求趋势",
        costOverTime: "费用趋势",
        tokensOverTime: "Token 用量趋势",
        requestsByProvider: "各服务商请求量",
        latencyOverTime: "延迟趋势",
        errorsOverTime: "错误率趋势",
        metricSeries: "网关指标",
        metricSeriesDescription: "网关报告的运行指标。",
        latencyDistribution: "延迟分布",
        costByProvider: "各服务商费用",
        slowestOperations: "耗时最长的操作",
        topUsers: "用量最高的用户",
        requestsUnit: "次请求",
        lastWindow: "所选时段",
        peakPerDay: "单时段峰值",
        unavailable: "暂无数据",
      }}
    />
  );
}

export function GatewaySessions({ onSessionOpen }: { onSessionOpen: SessionOpen }) {
  const [query, setQuery] = useState<AiGatewaySessionListQuery>(aiGatewaySessionListDemoQuery);
  const data = useMemo(() => createAiGatewaySessionListDemoData(query), [query]);

  return (
    <AiGatewaySessionList
      className="min-h-0 bg-transparent"
      data={data}
      headerPlacement="content"
      renderContentHeader={({ title }) => <WorkspaceTitleBar title={title} />}
      query={query}
      sidebar={false}
      actions={{ onQueryChange: setQuery, onSessionOpen }}
      locale={locale}
      timeZone={timeZone}
      now={data.generatedAt}
      labels={{
        title: "会话观测",
        description: "查看会话状态、Token 用量和费用。",
        ariaLabel: "观测会话",
        currentLocationAriaLabel: "当前位置",
        toolbarAriaLabel: "会话筛选",
        searchPlaceholder: "搜索会话 ID 或名称…",
        allAgents: "全部 Agent",
        allUsers: "全部用户",
        allModels: "全部模型",
        errorsOnly: "仅失败",
        session: "会话",
        model: "模型",
        customer: "客户",
        turns: "轮次",
        cost: "费用",
        createdAt: "创建时间",
        succeeded: "成功",
        failed: "失败",
        noModelCall: "无模型调用",
        filteredEmptyTitle: "没有匹配的会话",
        filteredEmptyDescription: "调整搜索词或清除筛选条件。",
        clearFilters: "清除筛选",
        rowsPerPage: "每页行数",
        pageSummary: (page, count) => `第 ${page} / ${count} 页`,
        firstPage: "第一页",
        previousPage: "上一页",
        nextPage: "下一页",
        lastPage: "最后一页",
      }}
    />
  );
}

export function SessionDetail({ session, onBack }: { session: AiGatewaySessionItem; onBack: () => void }) {
  const fields = [
    ["会话 ID", session.id],
    ["Agent", session.agent?.label],
    ["模型", session.model?.label],
    ["轮次", numberFormat.format(session.turnCount)],
    ["输入 Tokens", numberFormat.format(session.inputTokens)],
    ["输出 Tokens", numberFormat.format(session.outputTokens)],
    ["费用", costFormat.format(session.costMicros / 1_000_000)],
    ["最后活动", dateFormat.format(new Date(session.lastActiveAt))],
  ];

  return (
    <WorkspaceSurface title={session.traceName ?? session.id} breadcrumb={{ label: evalSessionsPage.label, onBack }} actions={<SessionStatus outcome={session.outcome} />}>
      <DetailList aria-label="会话信息">
        {fields.map(([label, value]) => (
          <DetailListItem key={label} className="px-2">
            <DetailListLabel>{label}</DetailListLabel>
            <DetailListValue>{displayValue(value)}</DetailListValue>
          </DetailListItem>
        ))}
      </DetailList>
    </WorkspaceSurface>
  );
}
