"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { InfoItem, InfoItemContent, InfoItemDescription, InfoItemTitle } from "@/components/ui/info-item";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { useIcon } from "@/lib/icon-context";
import type { WorksTaskAgent, WorksTaskSummary } from "@/lib/api/works-scheduled-tasks";
import { WorkspaceLoadState, WorkspaceSurface } from "../workspace/zentrix-workspace-views";
import { TaskRunBadge, taskPlanStatus, taskRunLabels, taskRunTime, taskScheduleLabel } from "./works-scheduled-task-display";
import { WorksScheduledTaskForm } from "./works-scheduled-task-form";
import { WorksAgentAvatar } from "./works-agent-avatar";
import { useWorksTaskAction, useWorksTaskList } from "./use-works-scheduled-tasks";

export type WorksTaskTarget = { id: string; name: string; recordIds?: readonly string[] };

function TaskIdentity({ task, onOpen }: { task: WorksTaskSummary; onOpen?: () => void }) {
  return <InfoItem className="min-w-0 max-w-72 p-0">
    <InfoItemContent>
      <InfoItemTitle className="truncate" title={task.name}>
        {onOpen ? <button type="button" onClick={onOpen} className="block max-w-full truncate text-left after:absolute after:inset-0
          after:rounded-md after:content-[''] focus-visible:outline-none focus-visible:after:ring-1 focus-visible:after:ring-inset
          focus-visible:after:ring-focus-ring">{task.name}</button> : task.name}
      </InfoItemTitle>
      {task.description && <InfoItemDescription className="truncate" title={task.description}>{task.description}</InfoItemDescription>}
    </InfoItemContent>
  </InfoItem>;
}

function TaskPlanSwitch({ task }: { task: WorksTaskSummary }) {
  const action = useWorksTaskAction();
  const enabled = action.isPending && action.variables?.kind === "change"
    ? action.variables.data.action === "resume" : task.enabled;

  async function toggle(checked: boolean) {
    if (!task.permissions.toggle || action.isPending || checked === task.enabled) return;
    try {
      await action.mutateAsync({ kind: "change", id: task.id, data: { action: checked ? "resume" : "pause" } });
      toast.success(checked ? "计划已启用" : "计划已暂停");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新计划状态失败，请重试。");
    }
  }

  return <div className="flex items-center gap-1.5" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <Switch label={"启用计划 " + task.name} labelVisibility="sr-only" checked={enabled}
      disabled={!task.permissions.toggle || action.isPending} onCheckedChange={(checked) => void toggle(checked)} />
    {enabled && task.blocker && <Badge size="sm" status="warning" title={task.blocker}>需处理</Badge>}
  </div>;
}

function TaskResult({ task }: { task: WorksTaskSummary }) {
  const latest = task.latestRun;
  if (!latest) return <span className="text-label text-fg-muted">尚未运行</span>;
  return <span className="flex flex-wrap items-center gap-1.5">
    <TaskRunBadge status={latest.status} />
    {latest.delivery?.status === "failed" && <Badge status="warning" size="sm">投递失败</Badge>}
  </span>;
}

const taskColumns: ColumnDef<WorksTaskSummary>[] = [
  { accessorKey: "name", header: "任务", cell: ({ row }) => <div className="min-w-32"><TaskIdentity task={row.original} /></div> },
  { accessorKey: "agentName", header: "执行智能体", cell: ({ row }) => <span className="flex min-w-28 max-w-52 items-center gap-2">
    <WorksAgentAvatar name={row.original.agentName} size="sm" className="size-5 shrink-0 rounded-md text-[10px]" />
    <span className="truncate" title={row.original.agentName}>{row.original.agentName}</span>
  </span> },
  { id: "schedule", header: "运行计划", cell: ({ row }) => <span className="tabular-nums">{taskScheduleLabel(row.original.schedule)}</span> },
  { id: "next", header: "下次运行", cell: ({ row }) => <time dateTime={row.original.nextRunAt} className="whitespace-nowrap tabular-nums">{taskRunTime(row.original.nextRunAt)}</time> },
  { id: "last", header: "最近运行", cell: ({ row }) => <TaskResult task={row.original} /> },
  { id: "planStatus", header: "计划状态", cell: ({ row }) => <TaskPlanSwitch task={row.original} /> },
];

const planFilters = [
  { value: "all", label: "全部状态" }, { value: "enabled", label: "已启用" },
  { value: "paused", label: "已暂停" }, { value: "blocked", label: "需处理" },
];

function TaskTable({ tasks, agents, agentId, toolbarAction, onOpenTask }: {
  tasks: WorksTaskSummary[];
  agents: WorksTaskAgent[];
  agentId?: string;
  toolbarAction?: ReactNode;
  onOpenTask: (target: WorksTaskTarget) => void;
}) {
  const Calendar = useIcon("calendar");
  const Arrow = useIcon("chevron-right");
  const [search, setSearch] = useState("");
  const [agent, setAgent] = useState("all");
  const [status, setStatus] = useState("all");
  const [outcome, setOutcome] = useState("all");
  const scoped = useMemo(() => agentId ? tasks.filter((task) => task.agentId === agentId) : tasks, [tasks, agentId]);
  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return scoped.filter((task) =>
      (agent === "all" || task.agentId === agent) &&
      (status === "all" || taskPlanStatus(task) === status) &&
      (outcome === "all" || (outcome === "delivery_failure" ? task.latestRun?.delivery?.status === "failed" : task.latestRun?.status === outcome)) &&
      (!term || [task.name, task.agentName].some((value) => value.toLocaleLowerCase().includes(term))));
  }, [scoped, search, agent, status, outcome]);
  const next = useMemo(() => filtered.filter((task) => task.nextRunAt)
    .sort((a, b) => a.nextRunAt!.localeCompare(b.nextRunAt!))[0], [filtered]);
  const filterAgents = useMemo(() => Array.from(new Map([
    ...scoped.map(({ agentId, agentName }) => [agentId, agentName] as const),
    ...agents.map(({ id, name }) => [id, name] as const),
  ])), [agents, scoped]);
  const { table } = useDataTable({
    data: filtered,
    columns: taskColumns,
    getRowId: (task) => task.id,
    state: { columnVisibility: { agentName: !agentId } },
    initialState: {
      columnPinning: { right: ["planStatus"] },
      pagination: { pageIndex: 0, pageSize: 12 },
    },
  });
  const filtersActive = Boolean(search || agent !== "all" || status !== "all" || outcome !== "all");
  const recordIds = useMemo(() => filtered.map(({ id }) => id), [filtered]);

  function openTask({ id, name }: WorksTaskSummary) {
    onOpenTask({ id, name, recordIds });
  }

  return <div className="@container min-w-0">
    {!agentId && next && <div className="mb-5 flex min-w-0 items-center gap-3 rounded-lg border border-border-subtle bg-bg-muted/30 px-3.5 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-bg-muted text-fg-secondary"><Calendar size={18} aria-hidden /></span>
      <div className="min-w-0 grow">
        <p className="truncate text-label text-fg-muted">即将运行 · {next.agentName}</p>
        <p className="truncate text-body font-medium" title={next.name}>{next.name}</p>
      </div>
      <time dateTime={next.nextRunAt} className="hidden text-body tabular-nums text-fg-secondary @min-[26rem]:block">{taskRunTime(next.nextRunAt)}</time>
      <Button type="button" size="xs" variant="tertiary" iconOnly aria-label={"查看" + next.name}
        onClick={() => openTask(next)}><Arrow aria-hidden /></Button>
    </div>}
    <div className="mb-3 flex items-start gap-3">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2" role="group" aria-label="筛选定时任务">
        <Input aria-label="搜索定时任务" value={search} onChange={(event) => setSearch(event.target.value)}
          size="sm" placeholder="搜索任务或智能体" className="min-w-0 flex-1 basis-40 @min-[38rem]:max-w-64" />
        {!agentId && <Select value={agent} onValueChange={(value) => setAgent(value ?? "all")} size="sm">
          <SelectTrigger aria-label="按智能体筛选" className="max-w-48 min-w-30" />
          <SelectContent><SelectItem value="all">全部智能体</SelectItem>
            {filterAgents.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
          </SelectContent>
        </Select>}
        <Select value={status} onValueChange={(value) => setStatus(value ?? "all")} size="sm">
          <SelectTrigger aria-label="按计划状态筛选" className="min-w-26" />
          <SelectContent>{planFilters.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={outcome} onValueChange={(value) => setOutcome(value ?? "all")} size="sm">
          <SelectTrigger aria-label="按运行结果筛选" className="min-w-26" />
          <SelectContent><SelectItem value="all">全部结果</SelectItem>
            {Object.entries(taskRunLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
            <SelectItem value="delivery_failure">投递失败</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {toolbarAction}
    </div>
    {filtered.length ? <>
      <DataTable table={table} className="hidden @min-[45rem]:block" aria-label="定时任务列表"
        onRowActivate={(row) => openTask(row.original)} showPagination={filtered.length > 12} />
      <ul className="divide-y divide-border-subtle border-y border-border-subtle @min-[45rem]:hidden" aria-label="定时任务列表">
        {filtered.map((task) => <li key={task.id} className="relative flex min-w-0 items-start gap-2 rounded-md px-2 py-3 hover:bg-bg-muted">
            <div className="grid min-w-0 grow gap-0.5">
              <TaskIdentity task={task} onOpen={() => openTask(task)} />
              {!agentId && <span className="truncate text-label text-fg-muted">执行智能体 · {task.agentName}</span>}
              <span className="text-label tabular-nums text-fg-secondary">{taskScheduleLabel(task.schedule)}</span>
              {task.nextRunAt && <time dateTime={task.nextRunAt} className="text-label text-fg-muted">下次 {taskRunTime(task.nextRunAt)}</time>}
            </div>
            <div className="relative z-content flex shrink-0 flex-col items-end gap-1">
              <TaskPlanSwitch task={task} />
              <TaskResult task={task} />
            </div>
        </li>)}
      </ul>
    </> : <div className="grid min-h-40 place-items-center rounded-lg border border-dashed border-border-subtle px-4 py-7 text-center">
      <div>
        <p className="text-body font-medium">{filtersActive ? "没有匹配的定时任务" : "还没有定时任务"}</p>
        <p className="mt-1 text-label text-fg-muted">{filtersActive ? "调整筛选条件后重试。" : "有创建权限的成员可以为智能体安排一次周期工作。"}</p>
        {filtersActive && <Button size="sm" variant="tertiary" className="mt-3" onClick={() => {
          setSearch(""); setAgent("all"); setStatus("all"); setOutcome("all");
        }}>清除筛选</Button>}
      </div>
    </div>}
  </div>;
}

export function WorksScheduledTasks({ agentId, onOpenTask }: {
  agentId?: string;
  onOpenTask: (target: WorksTaskTarget) => void;
}) {
  const Plus = useIcon("plus");
  const query = useWorksTaskList();
  const [creating, setCreating] = useState(false);
  const data = query.data;
  const create = data?.canCreate && <Button size="sm" leadingIcon={Plus} onClick={() => setCreating(true)}>新建定时任务</Button>;
  const toolbarAction = agentId ? create : undefined;
  const content = data && !query.error
    ? <TaskTable tasks={data.tasks} agents={data.agents} agentId={agentId} toolbarAction={toolbarAction} onOpenTask={onOpenTask} />
    : <div className="flex items-start justify-between gap-3">
      <WorkspaceLoadState error={query.error} loadingLabel="正在加载定时任务…" onRetry={() => void query.refetch()} />
      {toolbarAction}
    </div>;
  const form = creating && data?.canCreate && <WorksScheduledTaskForm agents={data.agents} initialAgentId={agentId}
    onClose={() => setCreating(false)} onSaved={(target) => { setCreating(false); onOpenTask(target); }} />;

  if (agentId) return <section aria-label="智能体定时任务">
    {content}
    {form}
  </section>;

  return <WorkspaceSurface title="定时任务" actions={create}>
    {content}
    {form}
  </WorkspaceSurface>;
}
