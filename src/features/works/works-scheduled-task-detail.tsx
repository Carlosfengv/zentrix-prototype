"use client";

import { EMPTY_VALUE } from "@/lib/display-value";
import { useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { DetailList, DetailListItem, DetailListLabel, DetailListSection, DetailListSectionLabel, DetailListSeparator, DetailListValue } from "@/components/ui/detail-list";
import { InlineNotice } from "@/components/ui/inline-notice";
import { PageBody, PageDescription } from "@/components/ui/page-layout";
import { ResourceDetailLayout } from "@/components/ui/resource-detail-layout";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { mockRequest } from "@/lib/api/client";
import { mockKey, useMockScope } from "@/lib/api/hooks";
import { worksFilesPath } from "@/lib/api/works-files";
import { worksAgentPath, type WorksAgentSummary } from "@/lib/api/works-agents";
import { worksScheduledTaskTimeZone, type WorksTaskRun } from "@/lib/api/works-scheduled-tasks";
import { useIcon } from "@/lib/icon-context";
import { WorkspaceRecordHeader } from "../workspace/workspace-record-header";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";
import { TaskPlanBadge, TaskRunBadge, taskRunTarget, taskRunTime, taskScheduleLabel, taskTriggerLabels, type WorksTaskRunTarget } from "./works-scheduled-task-display";
import { WorksScheduledTaskForm } from "./works-scheduled-task-form";
import type { WorksTaskTarget } from "./works-scheduled-tasks";
import { isActiveTaskRun, useWorksTaskAction, useWorksTaskDetail, useWorksTaskList } from "./use-works-scheduled-tasks";

type RunRow = WorksTaskRun & { agentName: string };

const runColumns: ColumnDef<RunRow>[] = [
  { accessorKey: "trigger", header: "运行方式", cell: ({ row }) => <div className="min-w-28 max-w-72">
    <p className="font-medium">{taskTriggerLabels[row.original.trigger]}</p>
    {(row.original.reason || row.original.summary) && <p className="truncate text-label text-fg-muted">{row.original.reason ?? row.original.summary}</p>}
  </div> },
  { accessorKey: "agentName", header: "执行智能体", cell: ({ row }) => <span className="block max-w-48 truncate"
    title={row.original.agentName}>{row.original.agentName}</span> },
  { id: "triggerTime", header: "触发时间", cell: ({ row }) => <time className="whitespace-nowrap tabular-nums"
    dateTime={row.original.scheduledAt ?? row.original.recordedAt}>{taskRunTime(row.original.scheduledAt ?? row.original.recordedAt)}</time> },
  { accessorKey: "status", header: "运行状态", cell: ({ row }) => <TaskRunBadge status={row.original.status} /> },
  { id: "delivery", header: "投递状态", cell: ({ row }) => {
    const state = row.original.delivery?.status;
    if (!state) return <span className="text-fg-muted">{EMPTY_VALUE}</span>;
    return <Badge size="sm" status={state === "failed" ? "warning" : "success"}>{state === "failed" ? "投递失败" : "已投递"}</Badge>;
  } },
];

function RunHistory({ runs, agentName, onSelect }: {
  runs: readonly WorksTaskRun[];
  agentName: string;
  onSelect: (run: WorksTaskRun) => void;
}) {
  const Arrow = useIcon("chevron-right");
  const rows = useMemo(() => runs.map((run) => ({ ...run, agentName: run.snapshot.agentName ?? agentName })), [runs, agentName]);
  const { table } = useDataTable({ data: rows, columns: runColumns, getRowId: ({ id }) => id });

  if (!rows.length) return <PageDescription className="mt-0">暂无运行记录。</PageDescription>;

  return <div className="@container min-w-0">
    <DataTable table={table} className="hidden @min-[43rem]:block" aria-label="定时任务运行记录"
      showPagination={rows.length > 10} onRowActivate={(row) => onSelect(row.original)} />
    <ul aria-label="定时任务运行记录" className="divide-y divide-border-subtle border-y border-border-subtle @min-[43rem]:hidden">
      {rows.map((run) => <li key={run.id}>
        <button type="button" onClick={() => onSelect(run)}
          className="flex w-full min-w-0 items-center gap-3 rounded-md px-2 py-3 text-left hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring">
          <span className="grid min-w-0 grow gap-0.5">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-body">
              <span className="font-medium">{taskTriggerLabels[run.trigger]}</span>
              <time className="text-label tabular-nums text-fg-muted" dateTime={run.scheduledAt ?? run.recordedAt}>{taskRunTime(run.scheduledAt ?? run.recordedAt)}</time>
            </span>
            <span className="truncate text-label text-fg-muted">执行智能体 · {run.agentName}</span>
            {(run.reason || run.summary) && <span className="truncate text-label text-fg-muted">{run.reason ?? run.summary}</span>}
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1">
            <TaskRunBadge status={run.status} />
            {run.delivery?.status === "failed" && <Badge size="sm" status="warning">投递失败</Badge>}
          </span>
          <Arrow size={15} className="shrink-0 text-fg-muted" aria-hidden />
        </button>
      </li>)}
    </ul>
  </div>;
}

export function WorksScheduledTaskDetail({ target, backLabel, onBack, onClose, onNavigate, onOpenRun, onOpenMock, onOpenAgent }: {
  target: WorksTaskTarget;
  backLabel: string;
  onBack: () => void;
  onClose?: () => void;
  onNavigate: (task: WorksTaskTarget) => void;
  onOpenRun: (run: WorksTaskRunTarget) => void;
  onOpenMock?: () => void;
  onOpenAgent: (agent: WorksAgentSummary) => void;
}) {
  const { id, name, recordIds } = target;
  const Calendar = useIcon("calendar");
  const Play = useIcon("play");
  const scope = useMockScope();
  const client = useQueryClient();
  const detail = useWorksTaskDetail(id);
  const list = useWorksTaskList();
  const action = useWorksTaskAction();
  const [tab, setTab] = useState("overview");
  const [editing, setEditing] = useState(false);
  const [openingAgent, setOpeningAgent] = useState(false);
  const plan = detail.data;
  const lastResult = plan?.runs.find((run) => run.session)?.session?.id;
  useEffect(() => {
    if (!lastResult) return;
    void client.invalidateQueries({
      queryKey: mockKey(scope, worksFilesPath).slice(0, 7),
      predicate: ({ queryKey }) => queryKey.at(-1) === worksFilesPath || queryKey.at(-1) === "works/sessions",
    });
  }, [client, lastResult, scope]);

  const records = useMemo(() => {
    if (!recordIds) return [{ id, name }];
    const byId = new Map(list.data?.tasks.map(({ id, name }) => [id, { id, name }]));
    return recordIds.flatMap((recordId) => byId.get(recordId) ?? []);
  }, [id, name, recordIds, list.data]);
  const header = <WorkspaceRecordHeader record={{ id, name: plan?.name ?? name }} records={records}
    listLabel={backLabel} recordLabel="定时任务" onBack={onBack} onClose={onClose}
    onNavigate={(value) => onNavigate({ ...value, recordIds })} />;

  if (!plan || detail.error) return <div className="flex h-full min-h-0 flex-col">
    {header}
    <PageBody className="max-w-none p-3"><WorkspaceLoadState error={detail.error} loadingLabel="正在加载定时任务…" onRetry={() => void detail.refetch()} /></PageBody>
  </div>;

  const active = plan.runs.some(({ status }) => isActiveTaskRun(status));
  const overview = tab === "overview";
  const agentId = plan.agentId;

  async function openAgent() {
    setOpeningAgent(true);
    try {
      onOpenAgent(await mockRequest<WorksAgentSummary>(worksAgentPath(agentId), { scope }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "智能体详情加载失败，请重试。");
    } finally {
      setOpeningAgent(false);
    }
  }

  async function command(kind: "run" | "pause" | "resume") {
    if (action.isPending) return;
    try {
      if (kind === "run") {
        await action.mutateAsync({ kind: "run", id, data: { trigger: "manual", requestId: crypto.randomUUID() } });
        setTab("runs");
        toast.success("运行已提交");
      } else {
        await action.mutateAsync({ kind: "change", id, data: { action: kind } });
        toast.success(kind === "pause" ? "计划已暂停" : "计划已恢复");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "操作失败，请重试。");
      void detail.refetch();
    }
  }

  const metadata = <DetailList aria-label="定时任务属性">
    <DetailListSection>
      <DetailListSectionLabel>基本信息</DetailListSectionLabel>
      <DetailListItem>
        <DetailListLabel>执行智能体</DetailListLabel>
        <DetailListValue>
          <Button type="button" size="xs" variant="ghost" aria-label={"查看执行智能体 " + plan.agentName} loading={openingAgent}
            className="max-w-full" labelClassName="truncate" onClick={() => void openAgent()}>{plan.agentName}</Button>
        </DetailListValue>
      </DetailListItem>
      <DetailListItem><DetailListLabel>创建者</DetailListLabel><DetailListValue>{plan.ownerName}</DetailListValue></DetailListItem>
      <DetailListItem><DetailListLabel>最近更新</DetailListLabel><DetailListValue>{taskRunTime(plan.updatedAt)}</DetailListValue></DetailListItem>
    </DetailListSection>
    <DetailListSeparator />
    <DetailListSection>
      <DetailListSectionLabel>调度与交付</DetailListSectionLabel>
      {[
        ["运行计划", taskScheduleLabel(plan.schedule)],
        ["下次运行", taskRunTime(plan.nextRunAt, true)],
        ["调度时区", worksScheduledTaskTimeZone + " · UTC+8"],
        ["交付位置", "创建者的 Works 会话"],
      ].map(([label, value]) => <DetailListItem key={label}>
        <DetailListLabel>{label}</DetailListLabel><DetailListValue className="tabular-nums">{value}</DetailListValue>
      </DetailListItem>)}
    </DetailListSection>
  </DetailList>;

  const notices = (scope.scenario === "readonly" || (plan.enabled && plan.blocker)) && <div className="mb-3 grid gap-2">
    {scope.scenario === "readonly" && <InlineNotice variant="emphasized" tone="info">当前为只读场景，可以查看计划与运行记录。</InlineNotice>}
    {plan.enabled && plan.blocker && <InlineNotice variant="emphasized" tone="warning">{plan.blocker}</InlineNotice>}
  </div>;

  return <Tabs value={tab} onValueChange={setTab} variant="pill" className="h-full min-h-0 min-w-0 flex-1">
    <ResourceDetailLayout embedded contentHeader={header} leading={<Calendar size={20} aria-hidden />}
      title={plan.name} description={plan.agentName + " · " + taskScheduleLabel(plan.schedule)}
      status={<TaskPlanBadge task={plan} />}
      aside={overview ? metadata : undefined} asideLabel="定时任务属性" asideSide="left" asideWidth="22rem"
      scrollMode={overview ? "columns" : "body"}
      actions={(plan.permissions.edit || plan.permissions.toggle) && <>
        {plan.permissions.edit && <Button type="button" size="sm" variant="ghost" disabled={action.isPending} onClick={() => setEditing(true)}>编辑计划</Button>}
        {plan.permissions.toggle && <Button type="button" size="sm" variant="tertiary"
          loading={action.isPending && action.variables?.kind === "change"} onClick={() => void command(plan.enabled ? "pause" : "resume")}>
          {plan.enabled ? "暂停计划" : "恢复计划"}
        </Button>}
        {plan.permissions.edit && <Button type="button" size="sm" leadingIcon={Play}
          disabled={!plan.permissions.run || active || action.isPending} loading={action.isPending && action.variables?.kind === "run"}
          onClick={() => void command("run")}>立即运行</Button>}
      </>}
      tabs={<TabsList aria-label="定时任务详情页签" className="my-0 w-max">
        <TabItem value="overview" label="基本信息" />
        <TabItem value="runs" label="运行记录" badge={plan.owned ? plan.runs.length : undefined} />
      </TabsList>}
    >
      {notices}
      <TabPanel value="overview">
        <h2 className="text-title font-semibold text-fg-default">任务指令</h2>
        <PageDescription className="whitespace-pre-wrap break-words">{plan.instructions ?? "任务指令面向计划创建者开放。"}</PageDescription>
      </TabPanel>
      <TabPanel value="runs">
        {plan.permissions.simulate && onOpenMock && <div className="mb-3 flex justify-end">
          <Button type="button" size="sm" variant="tertiary" onClick={onOpenMock}>打开运行模拟</Button>
        </div>}
        {plan.owned ? <RunHistory runs={plan.runs} agentName={plan.agentName} onSelect={(run) => onOpenRun(taskRunTarget(plan, run))} />
          : <InlineNotice>运行详情与产物面向计划创建者开放。</InlineNotice>}
      </TabPanel>
    </ResourceDetailLayout>
    {editing && plan.permissions.edit && <WorksScheduledTaskForm task={plan} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
  </Tabs>;
}
