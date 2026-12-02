import type { StoredWorksTask, WorksTaskRun } from "@/lib/api/works-scheduled-tasks";
import { agentInformationFixtures } from "./agent-information";
import { demoWorksAgents, seededWorksAgents } from "./works-agents";

type TaskSeed = { scope: string; task: StoredWorksTask; run?: WorksTaskRun };

export const worksScheduledTaskSeeds: TaskSeed[] = [...seededWorksAgents, ...demoWorksAgents].flatMap((agent) => (
  (agentInformationFixtures[agent.id]?.automations ?? []).map((fixture) => {
    const [minute, hour, , , weekday] = fixture.schedule.expr.split(" ");
    const scope = `${agent.tenantId}/${agent.workspaceId}`;
    const task: StoredWorksTask = {
      id: fixture.id,
      name: fixture.name,
      instructions: fixture.description,
      agentId: agent.id,
      agentName: agent.name,
      ownerId: agent.ownerId,
      ownerName: agent.owner,
      enabled: fixture.enabled,
      schedule: {
        frequency: weekday === "*" ? "daily" : "weekly",
        time: `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`,
        days: weekday === "*" ? [] : [Number(weekday) || 7],
      },
      createdAt: agent.createdAt,
      updatedAt: agent.createdAt,
    };
    const run: WorksTaskRun | undefined = fixture.lastRunAt ? {
      id: `seed-${task.id}`,
      taskId: task.id,
      trigger: "scheduled",
      status: fixture.lastStatus === "success" ? "success" : "failed",
      recordedAt: fixture.lastRunAt,
      scheduledAt: fixture.lastRunAt,
      startedAt: fixture.lastRunAt,
      completedAt: fixture.lastRunAt,
      ...(fixture.lastStatus === "success"
        ? { summary: "演示记录已完成。", delivery: { status: "delivered" } }
        : { reason: "演示数据源请求超时。" }),
      snapshot: { name: task.name, instructions: task.instructions, schedule: task.schedule, agentName: task.agentName },
    } : undefined;
    return { scope, task, run };
  })
));

worksScheduledTaskSeeds.push({
  scope: "stellar/platform",
  task: {
    id: "workday-ticket-briefing",
    name: "工作日工单简报",
    instructions: "汇总上一个工作日的新增和积压工单，复核数字并列出待处理事项，生成一份 Markdown 简报。",
    agentId: "stellar-ticket-digest",
    agentName: "周度工单复盘助手",
    ownerId: "carlos",
    ownerName: "Carlos",
    enabled: true,
    schedule: { frequency: "weekdays", time: "09:00", days: [] },
    createdAt: "2026-11-30T08:00:00.000Z",
    updatedAt: "2026-11-30T08:00:00.000Z",
  },
});
