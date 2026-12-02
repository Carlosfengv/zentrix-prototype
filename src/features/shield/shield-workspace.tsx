"use client";

import { useMemo, useState } from "react";
import { useMockCollection, useMockMutation, useMockRecord } from "@/lib/api/hooks";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge, type BadgeStatus } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PageDescription } from "@/components/ui/page-layout";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { WorkspaceLoadState, WorkspaceRecordDetail, WorkspaceSurface } from "../workspace/zentrix-workspace-views";
import { shieldAuditPage, shieldPoliciesPage } from "../workspace/workspace-products";
import type { ShieldAuditEvent, ShieldPolicy } from "./shield-data";

export type ShieldPolicyStates = Readonly<Partial<Record<string, boolean>>>;

const auditTime = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Asia/Shanghai",
});

function formatAuditTime(time: string) {
  return Number.isNaN(Date.parse(time)) ? time : auditTime.format(new Date(time));
}

const outcomes = {
  blocked: { label: "已拦截", status: "danger" },
  redacted: { label: "已脱敏", status: "warning" },
  allowed: { label: "已放行", status: "success" },
  updated: { label: "已记录", status: "info" },
} satisfies Record<ShieldAuditEvent["outcome"], { label: string; status: BadgeStatus }>;

function PolicyStatus({ enabled }: { enabled: boolean }) {
  return <Badge size="sm" status={enabled ? "success" : "neutral"} variant="dot">{enabled ? "已启用" : "已停用"}</Badge>;
}

export function ShieldPolicyList({ title, phase, onOpen }: { title: string; phase?: string; onOpen: (policy: ShieldPolicy) => void }) {
  const policies = useMockCollection<ShieldPolicy>("shield/policies");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const records = useMemo(() => (policies.data ?? []).filter((policy) => {
    return (!phase || policy.phase === phase) && (status === "all" || policy.enabled === (status === "enabled")) &&
      `${policy.name} ${policy.phase} ${policy.action}`.includes(query.trim());
  }), [phase, query, policies.data, status]);
  const columns = useMemo<ColumnDef<ShieldPolicy>[]>(() => [
    { accessorKey: "name", header: "策略名称" },
    { accessorKey: "phase", header: "检查环节" },
    { accessorKey: "action", header: "命中动作" },
    { id: "status", header: "状态", cell: ({ row }) => <PolicyStatus enabled={row.original.enabled} /> },
    { id: "details", header: "详情", cell: ({ row }) => <Button aria-label={`查看策略 ${row.original.name}`} onClick={() => onOpen(row.original)} size="sm" variant="ghost">查看详情</Button> },
  ], [onOpen]);
  const { table } = useDataTable({ columns, data: records, getRowId: (policy) => policy.id });

  return (
    <WorkspaceSurface title={title}>
      <PageDescription className="mt-0">管理输入、输出和工具调用的示例护栏策略。</PageDescription>
      {policies.error ? <WorkspaceLoadState error={policies.error} onRetry={() => void policies.refetch()} /> :
      <DataTable aria-label="护栏策略" className="mt-4" emptyMessage="没有匹配的策略。" isLoading={policies.isPending} showPagination={false} table={table}>
        <div className="flex flex-wrap gap-2" role="toolbar" aria-label="策略筛选">
          <Input aria-label="搜索策略" className="w-full sm:max-w-xs" placeholder="搜索策略、环节或动作" value={query} onChange={(event) => setQuery(event.target.value)} />
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger aria-label="策略状态" />
            <SelectContent><SelectItem value="all">全部状态</SelectItem><SelectItem value="enabled">已启用</SelectItem><SelectItem value="disabled">已停用</SelectItem></SelectContent>
          </Select>
        </div>
      </DataTable>}
    </WorkspaceSurface>
  );
}

export function ShieldAuditList({ onOpen }: { onOpen: (event: ShieldAuditEvent) => void }) {
  const audits = useMockCollection<ShieldAuditEvent>("shield/audits");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const records = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (audits.data ?? []).filter((event) => (kind === "all" || event.kind === kind) &&
      `${event.summary} ${event.policy} ${event.actor} ${event.requestId ?? ""}`.toLowerCase().includes(term)).toReversed();
  }, [audits.data, kind, query]);
  const columns = useMemo<ColumnDef<ShieldAuditEvent>[]>(() => [
    { accessorKey: "time", header: "时间", cell: ({ row }) => formatAuditTime(row.original.time) },
    { accessorKey: "summary", header: "事件" },
    { accessorKey: "policy", header: "策略" },
    { accessorKey: "actor", header: "执行者" },
    { accessorKey: "outcome", header: "结果", cell: ({ row }) => <Badge size="sm" status={outcomes[row.original.outcome].status} variant="dot">{outcomes[row.original.outcome].label}</Badge> },
    { id: "details", header: "详情", cell: ({ row }) => <Button aria-label={`查看审计事件 ${row.original.summary}`} onClick={() => onOpen(row.original)} size="sm" variant="ghost">查看详情</Button> },
  ], [onOpen]);
  const { table } = useDataTable({ columns, data: records, getRowId: (event) => event.id, initialState: { pagination: { pageSize: 25 } } });

  return (
    <WorkspaceSurface title="防篡改操作审计">
      <PageDescription className="mt-0">查看风险请求的处置结果、护栏拦截与策略变更审计记录（Append-only + Hash Chain 演示）。</PageDescription>
      {audits.error ? <WorkspaceLoadState error={audits.error} onRetry={() => void audits.refetch()} /> :
      <DataTable aria-label="合规审计事件" className="mt-4" emptyMessage="没有匹配的审计事件。" isLoading={audits.isPending} table={table}>
        <div className="flex flex-wrap gap-2" role="toolbar" aria-label="审计筛选">
          <Input aria-label="搜索审计记录" className="w-full sm:max-w-xs" placeholder="搜索事件、策略、执行者或 Request ID" value={query} onChange={(event) => setQuery(event.target.value)} />
          <Select value={kind} onValueChange={setKind}>
            <SelectTrigger aria-label="事件类型" />
            <SelectContent><SelectItem value="all">全部事件</SelectItem><SelectItem value="request">风险请求</SelectItem><SelectItem value="configuration">策略变更</SelectItem></SelectContent>
          </Select>
        </div>
      </DataTable>}
    </WorkspaceSurface>
  );
}

export function ShieldPolicyDetail({ id, name, onBack }: { id: string; name: string; onBack: () => void }) {
  const record = useMockRecord<ShieldPolicy>(`shield/policies/${encodeURIComponent(id)}`);
  const mutation = useMockMutation<ShieldPolicy>("shield/policies");
  const [confirm, setConfirm] = useState(false);
  const policy = record.data;
  const breadcrumb = { label: shieldPoliciesPage.label, onBack };
  if (!policy || record.error) return <WorkspaceSurface title={name} breadcrumb={breadcrumb}><WorkspaceLoadState error={record.error} onRetry={() => void record.refetch()} /></WorkspaceSurface>;
  const enabled = policy.enabled;
  const action = enabled ? "停用" : "启用";
  return (
    <WorkspaceRecordDetail title={policy.name} description="护栏策略 · 示例" breadcrumb={breadcrumb} fields={[["检查环节", policy.phase], ["命中动作", policy.action], ["状态", enabled ? "已启用" : "已停用"]]}>
      <Button className="mt-4" onClick={() => setConfirm(true)} variant="tertiary">{action}策略</Button>
      <Dialog open={confirm} onOpenChange={(open) => { if (!mutation.isPending) setConfirm(open); }}>
        <DialogContent closeButtonLabel="关闭" size="sm">
          <DialogHeader><DialogTitle>{action}{policy.name}</DialogTitle><DialogDescription>变更会写入本次预览的审计记录。</DialogDescription></DialogHeader>
          <DialogFooter>
            <Button variant="tertiary" onClick={() => setConfirm(false)}>取消</Button>
            <Button loading={mutation.isPending} onClick={() => mutation.mutate({ method: "PATCH", id, data: { enabled: !enabled } }, { onSuccess: () => setConfirm(false) })}>确认{action}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </WorkspaceRecordDetail>
  );
}

export function ShieldAuditDetail({ id, summary, onBack }: { id: string; summary: string; onBack: () => void }) {
  const record = useMockRecord<ShieldAuditEvent>(`shield/audits/${encodeURIComponent(id)}`);
  const event = record.data;
  const breadcrumb = { label: shieldAuditPage.label, onBack };
  if (!event || record.error) return <WorkspaceSurface title={summary} breadcrumb={breadcrumb}><WorkspaceLoadState error={record.error} onRetry={() => void record.refetch()} /></WorkspaceSurface>;
  return <WorkspaceRecordDetail title={event.summary} description="合规审计 · 示例" breadcrumb={breadcrumb} fields={[
    ["事件 ID", event.id], ["时间", formatAuditTime(event.time)], ["策略", event.policy], ["执行者", event.actor], ["结果", outcomes[event.outcome].label],
    ...(event.requestId ? [["Request ID", event.requestId] as const] : []),
  ]} />;
}

const arsenalTabs = [
  { id: "pii", label: "PII 脱敏", description: "识别并脱敏手机号、身份证号、密钥（sk- / AKIA）等敏感实体。在 Works 会话输入含手机号或“内部源码”的文本可实时触发拦截演示。" },
  { id: "lexicon", label: "敏感词库", description: "维护行业违规词与企业内部保密词表，供输入与输出护栏策略引用。" },
  { id: "qa", label: "红线问答库", description: "配置合规红线问题的标准代答话术，命中后直接返回固定答复。" },
  { id: "internal", label: "内部系统防护", description: "防止未公开源码、内部域名及生产凭据经外部模型泄露。" },
  { id: "threat-intel", label: "威胁情报", description: "订阅提示词注入与恶意载荷特征库（平台级 SSRF 开关与白名单已归入 Zentrix Ops）。" },
] as const;

export function ShieldArsenal() {
  return (
    <WorkspaceSurface title="护栏弹药库">
      <PageDescription className="mt-0">统一维护租户级识别特征与知识库，具体执行动作由护栏策略中心或 Connect 路由画布护栏节点触发。</PageDescription>
      <Tabs defaultValue="pii" className="mt-4" color="default">
        <TabsList aria-label="护栏弹药库分类">
          {arsenalTabs.map(({ id, label }) => <TabItem key={id} value={id} label={label} />)}
        </TabsList>
        {arsenalTabs.map(({ id, label, description }) => (
          <TabPanel key={id} value={id} className="mt-4">
            <div className="max-w-2xl rounded-xl border-hairline border-border p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-body font-semibold">{label}</h2>
                <Badge size="sm" status="success" variant="dot">规则已同步至网关</Badge>
              </div>
              <p className="mt-2 text-body text-fg-muted">{description}</p>
            </div>
          </TabPanel>
        ))}
      </Tabs>
    </WorkspaceSurface>
  );
}
