"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DetailList, DetailListItem, DetailListLabel, DetailListValue } from "@/components/ui/detail-list";
import { InlineNotice, InlineNoticeContent } from "@/components/ui/inline-notice";
import { PageDescription } from "@/components/ui/page-layout";
import { Switch } from "@/components/ui/switch";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { useMockCollection, useMockMutation, useMockRecord } from "@/lib/api/hooks";
import { WorkspaceLoadState, WorkspaceSurface } from "../workspace/zentrix-workspace-views";

export type OpsTenantItem = {
  id: string;
  label: string;
  monogram: string;
  status: string;
  workspaceCount: number;
  memberCount: number;
  requestCount: number;
  canImpersonate: boolean;
};

type OpsGatewayNode = {
  id: string;
  name: string;
  site: string;
  role: string;
  status: "healthy" | "degraded";
  latencyMs: number;
  qps: number;
  version: string;
  certExpiresInDays: number;
};

type SsrfGuardSetting = {
  id: string;
  enabled: boolean;
  operatorAllowlistEnabled: boolean;
  operatorAllowlist: string[];
  builtinAllowlist: string[];
  httpEgressProtectionEnabled: boolean;
  updatedAt?: string;
  updatedBy?: string;
};

export function OpsOverview({ canViewTenants, canManageConfig, onNavigate }: {
  canViewTenants: boolean;
  canManageConfig: boolean;
  onNavigate: (pageId: string) => void;
}) {
  const nodes = useMockCollection<OpsGatewayNode>("ops/nodes");
  const tenants = useMockCollection<OpsTenantItem>("ops/tenants", { enabled: canViewTenants });
  const healthyNodes = (nodes.data ?? []).filter((node) => node.status === "healthy").length;

  return (
    <WorkspaceSurface title="平台运行总览">
      <PageDescription className="mt-0">
        平台基础设施与多租户运维中心（Platform Scope）。各功能模块按平台权限域动态授权，与租户级产品严格隔离。
      </PageDescription>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl border-hairline border-border p-4">
          <p className="text-label text-fg-muted">网关节点健康</p>
          <p className="mt-1 text-heading font-semibold tabular-nums">{healthyNodes} / {(nodes.data ?? []).length || 3}</p>
          <Button className="mt-3" size="sm" variant="tertiary" onClick={() => onNavigate("ops-gateway")}>管理网关集群</Button>
        </div>
        {canViewTenants && (
          <div className="rounded-xl border-hairline border-border p-4">
            <p className="text-label text-fg-muted">纳管租户</p>
            <p className="mt-1 text-heading font-semibold tabular-nums">{(tenants.data ?? []).length || 2}</p>
            <Button className="mt-3" size="sm" variant="tertiary" onClick={() => onNavigate("ops-tenants")}>多租户与代登</Button>
          </div>
        )}
        {canManageConfig && (
          <div className="rounded-xl border-hairline border-border p-4">
            <p className="text-label text-fg-muted">平台安全策略</p>
            <p className="mt-1 text-heading font-semibold">SSRF 防护与审计</p>
            <Button className="mt-3" size="sm" variant="tertiary" onClick={() => onNavigate("ops-security")}>查看平台安全</Button>
          </div>
        )}
      </div>
    </WorkspaceSurface>
  );
}

export function OpsTenants({ canImpersonate, impersonatingTenantId, onImpersonate }: {
  canImpersonate: boolean;
  impersonatingTenantId?: string;
  onImpersonate: (tenantId: string) => Promise<void>;
}) {
  const tenants = useMockCollection<OpsTenantItem>("ops/tenants");
  const [pendingTenantId, setPendingTenantId] = useState<string | null>(null);

  async function handleEnter(tenantId: string) {
    setPendingTenantId(tenantId);
    try {
      await onImpersonate(tenantId);
    } finally {
      setPendingTenantId(null);
    }
  }

  return (
    <WorkspaceSurface title="多租户与公告">
      <PageDescription className="mt-0">
        管理平台级多租户配额与隔离状态。点击「进入租户（代登）」将建立受审计的临时租户会话，并在退出时原样恢复当前 Ops 页签。
      </PageDescription>
      {!canImpersonate && (
        <InlineNotice className="mt-3" tone="info" variant="emphasized">
          <InlineNoticeContent>当前账号仅具备平台运维域视图权限，发起租户代登需要平台治理域（governance）管理权限。</InlineNoticeContent>
        </InlineNotice>
      )}
      {tenants.error ? (
        <div className="mt-4"><WorkspaceLoadState error={tenants.error} onRetry={() => void tenants.refetch()} /></div>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {(tenants.data ?? []).map((tenant) => (
            <div key={tenant.id} className="flex flex-col justify-between gap-4 rounded-xl border-hairline border-border p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-body font-semibold text-fg-default">{tenant.label}</h2>
                  <p className="mt-1 text-label text-fg-muted">
                    {tenant.workspaceCount} 个工作空间 · {tenant.memberCount} 名成员 · {tenant.requestCount} 条网关请求
                  </p>
                </div>
                <Badge size="sm" status="success" variant="dot">正常</Badge>
              </div>
              <div className="flex items-center justify-between border-t-hairline border-border pt-3">
                <span className="font-mono text-label text-fg-muted">tenant:{tenant.id}</span>
                <Button
                  size="sm"
                  variant="tertiary"
                  disabled={!canImpersonate || impersonatingTenantId === tenant.id}
                  loading={pendingTenantId === tenant.id}
                  onClick={() => void handleEnter(tenant.id)}
                >
                  {impersonatingTenantId === tenant.id ? "当前代登中" : "进入租户（代登）"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </WorkspaceSurface>
  );
}

export function OpsGatewayNodes() {
  const nodes = useMockCollection<OpsGatewayNode>("ops/nodes");

  return (
    <WorkspaceSurface title="网关集群与节点">
      <PageDescription className="mt-0">管理中心节点与远端边缘网关节点（zenova role edge）的健康态、流量与证书有效期。</PageDescription>
      {nodes.error ? (
        <div className="mt-4"><WorkspaceLoadState error={nodes.error} onRetry={() => void nodes.refetch()} /></div>
      ) : (
        <div className="mt-4 grid gap-3 lg:grid-cols-3">
          {(nodes.data ?? []).map((node) => (
            <div key={node.id} className="rounded-xl border-hairline border-border p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-body font-semibold">{node.name}</span>
                <Badge size="sm" status={node.status === "healthy" ? "success" : "warning"} variant="dot">
                  {node.status === "healthy" ? "健康" : "降级"}
                </Badge>
              </div>
              <p className="mt-1 text-label text-fg-muted">{node.site} · {node.role}</p>
              <DetailList className="mt-3" aria-label={`${node.name} 指标`}>
                <DetailListItem><DetailListLabel>版本</DetailListLabel><DetailListValue>{node.version}</DetailListValue></DetailListItem>
                <DetailListItem><DetailListLabel>实时 QPS</DetailListLabel><DetailListValue>{node.qps}</DetailListValue></DetailListItem>
                <DetailListItem><DetailListLabel>P95 延迟</DetailListLabel><DetailListValue>{node.latencyMs} ms</DetailListValue></DetailListItem>
                <DetailListItem><DetailListLabel>证书剩余</DetailListLabel><DetailListValue>{node.certExpiresInDays} 天</DetailListValue></DetailListItem>
              </DetailList>
            </div>
          ))}
        </div>
      )}
    </WorkspaceSurface>
  );
}

export function OpsPlatformSecurity() {
  const ssrf = useMockRecord<SsrfGuardSetting>("ops/settings/ssrf-guard");
  const mutation = useMockMutation<SsrfGuardSetting>("ops/settings");
  const setting = ssrf.data;

  function toggle(field: "enabled" | "operatorAllowlistEnabled" | "httpEgressProtectionEnabled", next: boolean) {
    if (!setting) return;
    mutation.mutate({ method: "PATCH", id: "ssrf-guard", data: { [field]: next } });
  }

  return (
    <WorkspaceSurface title="平台安全与审计">
      <PageDescription className="mt-0">
        平台级 SSRF 出网防护与白名单归属平台配置/凭据域管理，不向租户 Shield 暴露。
      </PageDescription>
      <Tabs defaultValue="ssrf" className="mt-4" color="default">
        <TabsList aria-label="平台安全分组">
          <TabItem value="ssrf" label="平台 SSRF 防护与白名单" />
          <TabItem value="audit" label="平台防篡改审计" />
          <TabItem value="logs" label="平台运维日志" />
        </TabsList>
        <TabPanel value="ssrf" className="mt-4">
          {ssrf.error || !setting ? (
            <WorkspaceLoadState error={ssrf.error} onRetry={() => void ssrf.refetch()} />
          ) : (
            <div className="max-w-2xl space-y-4 rounded-xl border-hairline border-border p-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-body font-medium">启用平台级 SSRF 防护</p>
                  <p className="text-label text-fg-muted">拦截未授权内网地址访问，保护上游模型与业务系统出网安全。</p>
                </div>
                <Switch label={<span className="sr-only">启用平台级 SSRF 防护</span>} checked={setting.enabled} onCheckedChange={(checked) => toggle("enabled", checked)} />
              </div>
              <div className="flex items-center justify-between gap-4 border-t-hairline border-border pt-3">
                <div>
                  <p className="text-body font-medium">强制匹配运维白名单</p>
                  <p className="text-label text-fg-muted">开启后所有私网端点必须命中平台内置或运维白名单。</p>
                </div>
                <Switch label={<span className="sr-only">强制匹配运维白名单</span>} checked={setting.operatorAllowlistEnabled} onCheckedChange={(checked) => toggle("operatorAllowlistEnabled", checked)} />
              </div>
              <div className="flex items-center justify-between gap-4 border-t-hairline border-border pt-3">
                <div>
                  <p className="text-body font-medium">禁止明文 HTTP 外部注册源 / A2A</p>
                  <p className="text-label text-fg-muted">拒绝非 TLS 的外部接入端点。</p>
                </div>
                <Switch label={<span className="sr-only">禁止明文 HTTP 外部注册源</span>} checked={setting.httpEgressProtectionEnabled} onCheckedChange={(checked) => toggle("httpEgressProtectionEnabled", checked)} />
              </div>
              <DetailList className="border-t-hairline border-border pt-3" aria-label="SSRF 白名单">
                <DetailListItem><DetailListLabel>运维白名单</DetailListLabel><DetailListValue>{setting.operatorAllowlist.join("、")}</DetailListValue></DetailListItem>
                <DetailListItem><DetailListLabel>内置只读白名单</DetailListLabel><DetailListValue>{setting.builtinAllowlist.join("、")}</DetailListValue></DetailListItem>
                {setting.updatedBy && <DetailListItem><DetailListLabel>最近更新</DetailListLabel><DetailListValue>{setting.updatedBy}</DetailListValue></DetailListItem>}
              </DetailList>
            </div>
          )}
        </TabPanel>
        <TabPanel value="audit" className="mt-4">
          <p className="text-body text-fg-muted">平台级操作审计与哈希链验真（演示占位，代登事件会同步写入目标租户审计与平台审计）。</p>
        </TabPanel>
        <TabPanel value="logs" className="mt-4">
          <p className="text-body text-fg-muted">平台运维日志检索（演示占位）。</p>
        </TabPanel>
      </Tabs>
    </WorkspaceSurface>
  );
}
