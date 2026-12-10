import { EMPTY_VALUE } from "@/lib/display-value";
import { Badge, type BadgeStatus } from "@/components/ui/badge";
import { worksScheduledTaskTimeZone, type WorksTaskRun, type WorksTaskRunStatus, type WorksTaskSchedule, type WorksTaskSummary } from "@/lib/api/works-scheduled-tasks";

export const taskWeekdays = [
  { value: 1, label: "周一" }, { value: 2, label: "周二" }, { value: 3, label: "周三" },
  { value: 4, label: "周四" }, { value: 5, label: "周五" }, { value: 6, label: "周六" }, { value: 7, label: "周日" },
] as const;
export const taskFrequencyLabels = { daily: "每天", weekdays: "工作日", weekly: "每周" } as const;
export const taskRunLabels: Record<WorksTaskRunStatus, string> = {
  queued: "待执行", running: "运行中", success: "成功", failed: "失败", skipped: "已跳过",
};
export const taskTriggerLabels = { manual: "手动运行", scheduled: "定时触发" } as const;
export type WorksTaskRunTarget = { id: string; name: string; taskId: string; taskName: string };
const runTones: Record<WorksTaskRunStatus, BadgeStatus> = {
  queued: "neutral", running: "info", success: "success", failed: "danger", skipped: "warning",
};
const shortTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: worksScheduledTaskTimeZone, month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const fullTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: worksScheduledTaskTimeZone, year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function taskRunTime(value?: string, full = false) {
  if (!value) return EMPTY_VALUE;
  return (full ? fullTime : shortTime).format(new Date(value));
}

export function taskRunTarget(task: { id: string; name: string }, run: Pick<WorksTaskRun, "id" | "trigger" | "scheduledAt" | "recordedAt">): WorksTaskRunTarget {
  return {
    id: run.id,
    name: taskTriggerLabels[run.trigger] + " · " + taskRunTime(run.scheduledAt ?? run.recordedAt),
    taskId: task.id,
    taskName: task.name,
  };
}

export function taskScheduleLabel(schedule: WorksTaskSchedule) {
  const days = taskWeekdays.filter(({ value }) => schedule.days.includes(value)).map(({ label }) => label);
  const frequency = schedule.frequency === "weekly" ? "每" + days.join("、") : taskFrequencyLabels[schedule.frequency];
  return frequency + " " + schedule.time;
}

export function taskPlanStatus(task: WorksTaskSummary) {
  return !task.enabled ? "paused" : task.blocker ? "blocked" : "enabled";
}

export function TaskPlanBadge({ task }: { task: WorksTaskSummary }) {
  const status = taskPlanStatus(task);
  return <Badge variant="dot" size="sm" status={status === "enabled" ? "success" : status === "blocked" ? "warning" : "neutral"}>
    {status === "enabled" ? "已启用" : status === "blocked" ? "需处理" : "已暂停"}
  </Badge>;
}

export function TaskRunBadge({ status }: { status: WorksTaskRunStatus }) {
  return <Badge variant="dot" size="sm" status={runTones[status]}>{taskRunLabels[status]}</Badge>;
}
