import type { WorksAgentStatus } from "./works-agents";

export const worksScheduledTasksPath = "works/scheduled-tasks";
export const worksScheduledTaskPath = (id: string) => `${worksScheduledTasksPath}/${encodeURIComponent(id)}`;
export const worksScheduledTaskTimeZone = "Asia/Shanghai";
export const worksTaskFrequencies = ["daily", "weekdays", "weekly"] as const;
export const worksTaskRunScenarios = ["normal", "collaboration", "shield", "timeout", "delivery_failure"] as const;

export type WorksTaskSchedule = {
  frequency: (typeof worksTaskFrequencies)[number];
  time: string;
  days: number[];
};

export type WorksTaskInput = {
  name: string;
  agentId: string;
  instructions: string;
  schedule: WorksTaskSchedule;
};

export type StoredWorksTask = WorksTaskInput & {
  id: string;
  ownerId: string;
  ownerName: string;
  agentName: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  lastScheduledAt?: string;
};

export type WorksTaskRunStatus = "queued" | "running" | "success" | "failed" | "skipped";
export type WorksTaskRunScenario = (typeof worksTaskRunScenarios)[number];
export type WorksTaskRunStep = {
  name: string;
  agent: string;
  status: "success" | "failed";
  summary: string;
};

export type WorksTaskRun = {
  id: string;
  taskId: string;
  trigger: "manual" | "scheduled";
  status: WorksTaskRunStatus;
  recordedAt: string;
  scheduledAt?: string;
  startedAt?: string;
  completedAt?: string;
  reason?: string;
  summary?: string;
  delivery?: { status: "delivered" | "failed"; reason?: string };
  session?: { id: string; title: string; agentId: string };
  artifact?: { id: string; name: string };
  traceId?: string;
  steps?: WorksTaskRunStep[];
  snapshot: { name: string; instructions: string; schedule: WorksTaskSchedule; agentName?: string };
};

export type WorksTaskSummary = Pick<StoredWorksTask, "id" | "name" | "ownerName" | "agentId" | "agentName" | "schedule" | "enabled"> & {
  owned: boolean;
  description?: string;
  blocker?: string;
  nextRunAt?: string;
  latestRun?: Pick<WorksTaskRun, "id" | "status" | "recordedAt" | "trigger" | "delivery">;
  permissions: { edit: boolean; toggle: boolean; run: boolean; simulate: boolean };
};

export type WorksTaskAgent = { id: string; name: string; status: WorksAgentStatus };
export type WorksTaskCollection = { tasks: WorksTaskSummary[]; agents: WorksTaskAgent[]; canCreate: boolean };
export type WorksTaskDetail = WorksTaskSummary & {
  instructions?: string;
  createdAt: string;
  updatedAt: string;
  simulationTime?: string;
  lastScheduledAt?: string;
  canSimulateShield: boolean;
  runs: WorksTaskRun[];
};

export type WorksTaskChange = { action: "update"; values: Omit<WorksTaskInput, "agentId"> } | { action: "pause" | "resume" };
export type WorksTaskRunInput = { trigger: "manual"; requestId: string } | {
  trigger: "scheduled";
  scheduledAt: string;
  scenario: WorksTaskRunScenario;
};

const shanghaiOffsetMs = 8 * 60 * 60 * 1000;

// The prototype uses a single scheduling zone. Compute its wall time on both
// the server and the form without relying on the browser or host's time zone.
export function nextWorksTaskRuns(schedule: WorksTaskSchedule, after: Date | string, count = 3): string[] {
  const start = new Date(after).getTime();
  const [hour, minute] = schedule.time.split(":").map(Number);
  if (!Number.isFinite(start) || !Number.isInteger(hour) || hour < 0 || hour > 23
    || !Number.isInteger(minute) || minute < 0 || minute > 59) return [];
  const local = new Date(start + shanghaiOffsetMs);
  const runs: string[] = [];
  for (let offset = 0; offset < count * 7 + 7 && runs.length < count; offset++) {
    const wallTime = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + offset, hour, minute));
    const weekday = wallTime.getUTCDay() || 7;
    if (schedule.frequency === "weekdays" && weekday > 5) continue;
    if (schedule.frequency === "weekly" && !schedule.days.includes(weekday)) continue;
    const instant = wallTime.getTime() - shanghaiOffsetMs;
    if (instant > start) runs.push(new Date(instant).toISOString());
  }
  return runs;
}
