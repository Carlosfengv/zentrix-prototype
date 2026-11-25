"use client";

import { useMemo, useState } from "react";
import { useMockCollection, useMockMutation } from "@/lib/api/hooks";
import type { WorkspaceScope } from "../workspace/workspace-scope";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge, type BadgeStatus } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PageDescription } from "@/components/ui/page-layout";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { WorkspaceRecordDetail, WorkspaceSurface } from "../workspace/zentrix-workspace-views";
import { shieldAuditEvents, shieldPolicies, type ShieldAuditEvent, type ShieldPolicy } from "./shield-data";

export type ShieldPolicyStates = Readonly<Partial<Record<string, boolean>>>;

const auditTime = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Asia/Shanghai",
});

export function useShieldDemo(shieldEnabled: boolean, scope?: WorkspaceScope) {
  const policies = useMockCollection<ShieldPolicy>("shield/policies", { enabled: shieldEnabled, scope });
  const audits = useMockCollection<ShieldAuditEvent>("shield/audits", { enabled: shieldEnabled, scope });
  const mutation = useMockMutation<ShieldPolicy>("shield/policies", { scope });
  const states = useMemo(() => Object.fromEntries((policies.data ?? []).map(policy => [policy.id, policy.enabled])), [policies.data]);
  const initialIds = new Set(shieldAuditEvents.map(event => event.id));
  const auditChanges = (audits.data ?? []).filter(event => !initialIds.has(event.id)).map(event => ({ ...event, time: Number.isNaN(Date.parse(event.time)) ? event.time : auditTime.format(new Date(event.time)) }));
  return { states, auditChanges,
    onPolicyChange: (policy: ShieldPolicy, nextEnabled: boolean) => {
      if (shieldEnabled) mutation.mutate({ method: "PATCH", id: policy.id, data: { enabled: nextEnabled } });
    },
  };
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

export function ShieldPolicyList({ title, phase, states, onOpen }: { title: string; phase?: string; states: ShieldPolicyStates; onOpen: (policy: ShieldPolicy) => void }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const records = useMemo(() => shieldPolicies.filter((policy) => {
    const enabled = states[policy.id] ?? policy.enabled;
    return (!phase || policy.phase === phase) && (status === "all" || enabled === (status === "enabled")) &&
      `${policy.name} ${policy.phase} ${policy.action}`.includes(query.trim());
  }), [phase, query, states, status]);
  const columns = useMemo<ColumnDef<ShieldPolicy>[]>(() => [
    { accessorKey: "name", header: "策略名称" },
    { accessorKey: "phase", header: "检查环节" },
    { accessorKey: "action", header: "命中动作" },
    { id: "status", header: "状态", cell: ({ row }) => <PolicyStatus enabled={states[row.original.id] ?? row.original.enabled} /> },
    { id: "details", header: "详情", cell: ({ row }) => <Button aria-label={`查看策略 ${row.original.name}`} onClick={() => onOpen(row.original)} size="sm" variant="ghost">查看详情</Button> },
  ], [onOpen, states]);
  const { table } = useDataTable({ columns, data: records, getRowId: (policy) => policy.id });

  return (
    <WorkspaceSurface title={title}>
      <PageDescription className="mt-0">管理输入、输出和工具调用的示例护栏策略。</PageDescription>
      <DataTable aria-label="护栏策略" className="mt-4" emptyMessage="没有匹配的策略。" showPagination={false} table={table}>
        <div className="flex flex-wrap gap-2" role="toolbar" aria-label="策略筛选">
          <Input aria-label="搜索策略" className="w-full sm:max-w-xs" placeholder="搜索策略、环节或动作" value={query} onChange={(event) => setQuery(event.target.value)} />
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger aria-label="策略状态" />
            <SelectContent><SelectItem value="all">全部状态</SelectItem><SelectItem value="enabled">已启用</SelectItem><SelectItem value="disabled">已停用</SelectItem></SelectContent>
          </Select>
        </div>
      </DataTable>
    </WorkspaceSurface>
  );
}

export function ShieldAuditList({ changes, onOpen }: { changes: readonly ShieldAuditEvent[]; onOpen: (event: ShieldAuditEvent) => void }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const records = useMemo(() => {
    const term = query.trim().toLowerCase();
    return [...changes, ...shieldAuditEvents].filter((event) => (kind === "all" || event.kind === kind) &&
      `${event.summary} ${event.policy} ${event.actor} ${event.requestId ?? ""}`.toLowerCase().includes(term));
  }, [changes, kind, query]);
  const columns = useMemo<ColumnDef<ShieldAuditEvent>[]>(() => [
    { accessorKey: "time", header: "时间" },
    { accessorKey: "summary", header: "事件" },
    { accessorKey: "policy", header: "策略" },
    { accessorKey: "actor", header: "执行者" },
    { accessorKey: "outcome", header: "结果", cell: ({ row }) => <Badge size="sm" status={outcomes[row.original.outcome].status} variant="dot">{outcomes[row.original.outcome].label}</Badge> },
    { id: "details", header: "详情", cell: ({ row }) => <Button aria-label={`查看审计事件 ${row.original.summary}`} onClick={() => onOpen(row.original)} size="sm" variant="ghost">查看详情</Button> },
  ], [onOpen]);
  const { table } = useDataTable({ columns, data: records, getRowId: (event) => event.id, initialState: { pagination: { pageSize: 25 } } });

  return (
    <WorkspaceSurface title="全链路日志与审计">
      <PageDescription className="mt-0">查看风险请求的处置结果和策略变更记录。</PageDescription>
      <DataTable aria-label="合规审计事件" className="mt-4" emptyMessage="没有匹配的审计事件。" table={table}>
        <div className="flex flex-wrap gap-2" role="toolbar" aria-label="审计筛选">
          <Input aria-label="搜索审计记录" className="w-full sm:max-w-xs" placeholder="搜索事件、策略、执行者或 Request ID" value={query} onChange={(event) => setQuery(event.target.value)} />
          <Select value={kind} onValueChange={setKind}>
            <SelectTrigger aria-label="事件类型" />
            <SelectContent><SelectItem value="all">全部事件</SelectItem><SelectItem value="request">风险请求</SelectItem><SelectItem value="configuration">策略变更</SelectItem></SelectContent>
          </Select>
        </div>
      </DataTable>
    </WorkspaceSurface>
  );
}

export function ShieldPolicyDetail({ policy, enabled, onChange, onReturn }: { policy: ShieldPolicy; enabled: boolean; onChange: (policy: ShieldPolicy, enabled: boolean) => void; onReturn?: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const action = enabled ? "停用" : "启用";
  return (
    <WorkspaceRecordDetail title={policy.name} description="护栏策略 · 示例" sourceLabel="策略中心" onReturn={onReturn} fields={[["检查环节", policy.phase], ["命中动作", policy.action], ["状态", enabled ? "已启用" : "已停用"]]}>
      <Button className="mt-4" onClick={() => setConfirm(true)} variant="tertiary">{action}策略</Button>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent closeButtonLabel="关闭" size="sm">
          <DialogHeader><DialogTitle>{action}{policy.name}</DialogTitle><DialogDescription>变更会写入本次预览的审计记录。</DialogDescription></DialogHeader>
          <DialogFooter>
            <Button variant="tertiary" onClick={() => setConfirm(false)}>取消</Button>
            <Button onClick={() => { onChange(policy, !enabled); setConfirm(false); }}>确认{action}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </WorkspaceRecordDetail>
  );
}

export function ShieldAuditDetail({ event, onReturn }: { event: ShieldAuditEvent; onReturn?: () => void }) {
  return <WorkspaceRecordDetail title={event.summary} description="合规审计 · 示例" sourceLabel="合规审计" onReturn={onReturn} fields={[
    ["事件 ID", event.id], ["时间", event.time], ["策略", event.policy], ["执行者", event.actor], ["结果", outcomes[event.outcome].label],
    ...(event.requestId ? [["Request ID", event.requestId] as const] : []),
  ]} />;
}
