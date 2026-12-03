import { randomUUID } from "node:crypto";
import { z } from "zod";
import { traceForReply } from "@/features/eval/workspace-trace-data";
import { canReadDiagnostics, hasWorkspacePermission, type WorkspaceAccess, type WorkspaceScope } from "@/features/workspace/workspace-scope";
import type { WorkspaceProduct } from "@/features/workspace/workspace-products";
import type { StoredSession } from "@/features/works/use-works-session";
import {
  nextWorksTaskRuns, worksTaskFrequencies, worksTaskRunScenarios,
  type StoredWorksTask, type WorksTaskCollection, type WorksTaskDetail, type WorksTaskRun,
  type WorksTaskRunInput, type WorksTaskRunScenario, type WorksTaskSummary,
} from "@/lib/api/works-scheduled-tasks";
import type { StoredWorksAgent } from "@/lib/api/works-agents";
import type { WorksMessage as Message } from "@/lib/api/works";
import { accountAccess, mockAccountById } from "../mock/accounts";
import { getRecord, inTransaction, listRecords, saveRecord, tenantRecordScope } from "../repositories/database";
import { ApiError } from "./api-error";
import { matchShieldInputPolicy, saveMessageTrace } from "./mock-run";
import { requireActiveAccount } from "./mock-session";
import { listReadableWorksAgents } from "./works-agent-service";
import { generatedWorksFileId } from "./works-file-service";

const scheduleInput = z.strictObject({
  frequency: z.enum(worksTaskFrequencies),
  time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  days: z.array(z.number().int().min(1).max(7)).max(7),
}).refine(({ frequency, days }) => frequency !== "weekly" || days.length > 0)
  .transform((schedule) => ({
    ...schedule, days: schedule.frequency === "weekly" ? [...new Set(schedule.days)].sort((a, b) => a - b) : [],
  }));
const taskFields = {
  name: z.string().trim().min(1).max(80),
  instructions: z.string().trim().min(1).max(8000),
  schedule: scheduleInput,
};
const createInput = z.strictObject({ ...taskFields, agentId: z.string().min(1).max(160) });
const changeInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("update"), values: z.strictObject(taskFields) }),
  z.strictObject({ action: z.literal("pause") }),
  z.strictObject({ action: z.literal("resume") }),
]);
const runInput = z.discriminatedUnion("trigger", [
  z.strictObject({ trigger: z.literal("manual"), requestId: z.uuid() }),
  z.strictObject({ trigger: z.literal("scheduled"), scheduledAt: z.iso.datetime(), scenario: z.enum(worksTaskRunScenarios) }),
]);

const plans = "worksScheduledTasks";
const runs = "worksTaskRuns";
const startDelay = 350;
const finishDelay = 1450;
const artifactPath = "reports/定时任务简报.md";
type StoredRun = WorksTaskRun & { scenario?: WorksTaskRunScenario };
type TaskContext = {
  storageScope: string;
  scope: WorkspaceScope;
  access: WorkspaceAccess;
  products: readonly WorkspaceProduct[];
  canWrite: boolean;
  canManage: boolean;
};

function taskAgent(ctx: TaskContext, task: StoredWorksTask): { agent: StoredWorksAgent } | { reason: string } {
  const owner = mockAccountById(task.ownerId);
  if (!owner) return { reason: "计划所有者已不可用，请检查成员资格。" };
  try {
    requireActiveAccount(owner);
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "ACCOUNT_SUSPENDED") throw error;
    return { reason: "计划所有者已被停用，请恢复成员资格。" };
  }
  const access = accountAccess(owner);
  if (!hasWorkspacePermission(access, "works", ctx.scope, "write")) return { reason: "计划所有者需要当前工作空间的写权限。" };
  const agent = listReadableWorksAgents(access, ctx.scope).find(({ id }) => id === task.agentId);
  if (!agent) return { reason: "计划所有者需要执行智能体的访问权限。" };
  if (agent.status !== "running") {
    return { reason: agent.status === "stopped" ? "等待启动智能体。" : "智能体运行异常，请查看智能体详情。" };
  }
  return { agent };
}

function nextTaskTime(task: StoredWorksTask, now: number) {
  const anchor = Math.max(now, task.lastScheduledAt ? Date.parse(task.lastScheduledAt) : now);
  return nextWorksTaskRuns(task.schedule, new Date(anchor), 1)[0];
}

function readTask(ctx: TaskContext, id: string) {
  const task = getRecord(ctx.storageScope, plans, id) as StoredWorksTask | undefined;
  if (!task || (task.ownerId !== ctx.access.account.id && !ctx.canManage)) {
    throw new ApiError(404, "TASK_NOT_FOUND", "定时任务不存在或当前账号无权查看。");
  }
  return task;
}

function readRuns(ctx: TaskContext, taskIds: Set<string>) {
  return (listRecords(ctx.storageScope, runs) as StoredRun[]).filter((run) => taskIds.has(run.taskId))
    .sort((left, right) => right.recordedAt.localeCompare(left.recordedAt));
}

function runnableBlockPolicy(ctx: TaskContext, task: StoredWorksTask, prompt: string) {
  return matchShieldInputPolicy(tenantRecordScope(ctx.scope.tenantId), prompt, {
    enabled: ctx.products.includes("shield"),
    actor: task.ownerName,
  });
}

function finishRun(ctx: TaskContext, task: StoredWorksTask, run: StoredRun): StoredRun {
  const logicalStart = Date.parse(run.scheduledAt ?? run.recordedAt);
  const startedAt = new Date(logicalStart + startDelay).toISOString();
  const completedAt = new Date(logicalStart + finishDelay).toISOString();
  const finished = { ...run, startedAt, completedAt };
  const readiness = taskAgent(ctx, task);
  if ("reason" in readiness) return { ...finished, status: "failed", reason: readiness.reason };
  const { agent } = readiness;
  const tenant = tenantRecordScope(ctx.scope.tenantId);
  const requestContext = { workspaceId: ctx.scope.workspaceId, ownerId: task.ownerId, agentName: agent.name };
  const blocked = runnableBlockPolicy(ctx, task, run.scenario === "shield" ? "内部源码" : run.snapshot.instructions);
  if (blocked) {
    const reason = "输入命中「" + blocked.name + "」，已拦截。调整指令后可重新运行。";
    const reply: Message = { id: run.id + "-reply", role: "assistant", startedAt, text: reason, model: agent.model, stopped: true };
    const trace = traceForReply(reply);
    saveMessageTrace(tenant, reply, requestContext, { policy: blocked.name });
    saveRecord(tenant, "audits", {
      id: run.id + "-audit",
      time: completedAt, kind: "request", outcome: "blocked", actor: task.ownerName, policy: blocked.name,
      summary: "Works 定时任务命中「" + blocked.name + "」并已拦截",
      requestId: trace.requestId, workspaceId: ctx.scope.workspaceId,
    });
    return { ...finished, status: "failed", reason, traceId: trace.data.id };
  }
  if (run.scenario === "timeout") {
    return { ...finished, status: "failed", reason: "演示数据源超时。可检查数据源后重新运行。" };
  }
  const steps: WorksTaskRun["steps"] = run.scenario === "collaboration" ? [
    { name: "整理数据", agent: "工单收集助手", status: "success", summary: "归纳了 12 条新增工单和 4 条未结工单。" },
    { name: "复核数据", agent: "数据复核助手", status: "success", summary: "已复核数据范围、去重结果和待处理项。" },
    { name: "汇总与交付", agent: agent.name, status: "success", summary: "已汇总为一份 Markdown 简报。" },
  ] : undefined;
  const summary = steps ? "已汇总 12 条新增工单和 4 条未结工单，待处理事项已整理进简报。"
    : "已生成「" + run.snapshot.name + "」的演示简报，可查看结果或下载产物。";
  const content = [
    "# " + run.snapshot.name, "", "演示结果", "", summary, "",
    "## 本次指令", "", run.snapshot.instructions,
    ...(steps ? ["", "## 模拟协作", "", ...steps.map((step) => "- " + step.agent + " · " + step.summary)] : []),
  ].join("\n");
  const session = { id: run.id + "-result", title: run.snapshot.name + " · 运行结果", agentId: task.agentId };
  const promptId = run.id + "-prompt";
  const reply: Message = {
    id: run.id + "-reply", role: "assistant", parentId: promptId, text: content, startedAt,
    model: agent.model, modelId: agent.modelId,
    metrics: {
      inputTokens: Math.ceil(run.snapshot.instructions.length / 3),
      outputTokens: Math.ceil(content.length / 3),
      durationMs: finishDelay - startDelay,
    },
  };
  const resultSession: StoredSession & { createdAt: string; agentSessionOwnerId: string } = {
    ...session, agent: agent.name, agentModelId: agent.modelId, agentSessionOwnerId: task.ownerId,
    updatedAt: completedAt, createdAt: startedAt, description: summary, badge: "定时任务", badgeStatus: "info",
    tools: [], traces: {},
    messages: [{ id: promptId, role: "user", text: run.snapshot.instructions, startedAt }, reply],
    files: [{ path: artifactPath, content }],
  };
  saveRecord(ctx.storageScope, "sessions", resultSession);
  saveMessageTrace(tenant, reply, requestContext);
  return {
    ...finished, status: "success", summary, session, steps, traceId: traceForReply(reply).data.id,
    artifact: { id: generatedWorksFileId("artifact", session.id, artifactPath), name: "定时任务简报.md" },
    delivery: run.scenario === "delivery_failure"
      ? { status: "failed", reason: "Works 站内投递未确认，结果与文件已保存。" }
      : { status: "delivered" },
  };
}

function projectRun(ctx: TaskContext, task: StoredWorksTask, run: StoredRun, now: number): StoredRun {
  if (run.status !== "queued") return run;
  const elapsed = now - Date.parse(run.recordedAt);
  if (elapsed >= finishDelay) {
    const settled = finishRun(ctx, task, run);
    saveRecord(ctx.storageScope, runs, settled);
    return settled;
  }
  return elapsed >= startDelay ? {
    ...run, status: "running",
    startedAt: new Date(Date.parse(run.scheduledAt ?? run.recordedAt) + startDelay).toISOString(),
  } : run;
}

function summarizeTask(ctx: TaskContext, task: StoredWorksTask, last: StoredRun | undefined, now: number): WorksTaskSummary {
  const readiness = taskAgent(ctx, task);
  const blocker = "reason" in readiness ? readiness.reason : undefined;
  const owned = task.ownerId === ctx.access.account.id;
  const edit = owned && ctx.canWrite;
  const description = owned ? task.instructions.split(/\r?\n/, 1)[0]?.trim() : undefined;
  const { id, name, agentId, ownerName, schedule, enabled } = task;
  const latestRun = last && {
    id: last.id, status: last.status, trigger: last.trigger, recordedAt: last.recordedAt,
    delivery: last.delivery && { status: last.delivery.status },
  };
  return {
    id, name, agentId, ownerName, schedule, enabled, owned, blocker, latestRun,
    description: description && description.length > 160 ? description.slice(0, 159) + "…" : description,
    agentName: "agent" in readiness ? readiness.agent.name : task.agentName,
    nextRunAt: enabled && !blocker ? nextTaskTime(task, now) : undefined,
    permissions: {
      edit, toggle: edit || (ctx.canWrite && ctx.canManage && enabled),
      run: edit && enabled && !blocker,
      simulate: edit && enabled,
    },
  };
}

function readTasks(ctx: TaskContext, empty: boolean, now: number): WorksTaskCollection {
  const agents = listReadableWorksAgents(ctx.access, ctx.scope).map(({ id, name, status }) => ({ id, name, status }));
  if (empty) return { tasks: [], agents, canCreate: ctx.canWrite };
  return inTransaction(() => {
    const tasks = (listRecords(ctx.storageScope, plans) as StoredWorksTask[])
      .filter(({ ownerId }) => ctx.canManage || ownerId === ctx.access.account.id);
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const latest = new Map<string, StoredRun>();
    for (const run of readRuns(ctx, new Set(byId.keys()))) {
      const current = projectRun(ctx, byId.get(run.taskId)!, run, now);
      if (!latest.has(run.taskId)) latest.set(run.taskId, current);
    }
    return {
      agents, canCreate: ctx.canWrite,
      tasks: tasks.map((task) => {
        return summarizeTask(ctx, task, latest.get(task.id), now);
      }).sort((left, right) => Number(right.owned) - Number(left.owned)
        || (left.nextRunAt ?? "z").localeCompare(right.nextRunAt ?? "z")
        || left.name.localeCompare(right.name, "zh-CN")),
    };
  });
}

function readDetail(ctx: TaskContext, id: string, now: number): WorksTaskDetail {
  return inTransaction(() => {
    const task = readTask(ctx, id);
    const history = readRuns(ctx, new Set([task.id])).map((run) => projectRun(ctx, task, run, now));
    const summary = summarizeTask(ctx, task, history[0], now);
    const showTrace = canReadDiagnostics(ctx.access, ctx.scope, ctx.products);
    const owned = summary.owned;
    return {
      ...summary, createdAt: task.createdAt, updatedAt: task.updatedAt,
      instructions: owned ? task.instructions : undefined,
      simulationTime: summary.permissions.simulate ? nextTaskTime(task, now) : undefined,
      lastScheduledAt: owned ? task.lastScheduledAt : undefined,
      canSimulateShield: owned && Boolean(runnableBlockPolicy(ctx, task, "内部源码")),
      runs: owned ? history.map((stored) => {
        const run = { ...stored };
        delete run.scenario;
        if (!showTrace) delete run.traceId;
        return run;
      }) : [],
    };
  });
}

function enqueueRun(ctx: TaskContext, task: StoredWorksTask, input: WorksTaskRunInput, now: number) {
  if (task.ownerId !== ctx.access.account.id) throw new ApiError(403, "TASK_FORBIDDEN", "只有计划创建者可以发起运行。");
  const id = input.trigger === "scheduled" ? "scheduled-" + task.id + "-" + input.scheduledAt
    : "manual-" + task.id + "-" + input.requestId;
  const existing = getRecord(ctx.storageScope, runs, id) as StoredRun | undefined;
  if (existing) return { id: existing.id, reused: true };
  if (!task.enabled) throw new ApiError(409, "TASK_PAUSED", "请先恢复计划。");
  const scheduledAt = input.trigger === "scheduled" ? input.scheduledAt : undefined;
  if (scheduledAt && scheduledAt !== nextTaskTime(task, now)) {
    throw new ApiError(409, "SCHEDULE_CHANGED", "下次运行时间已更新，请刷新后重试。");
  }
  if (input.trigger === "scheduled" && input.scenario === "shield" && !runnableBlockPolicy(ctx, task, "内部源码")) {
    throw new ApiError(409, "SHIELD_UNAVAILABLE", "需要启用 Shield 输入护栏才能模拟拦截。");
  }
  const readiness = taskAgent(ctx, task);
  const active = readRuns(ctx, new Set([task.id])).some((run) => {
    return run.status === "queued" && now - Date.parse(run.recordedAt) < finishDelay;
  });
  const reason = "reason" in readiness ? readiness.reason : active ? "上一轮仍在运行。" : undefined;
  if (reason && !scheduledAt) throw new ApiError(409, "TASK_UNAVAILABLE", reason);
  const recordedAt = new Date(now).toISOString();
  const run: StoredRun = {
    id, taskId: task.id, trigger: input.trigger, recordedAt, scheduledAt, status: reason ? "skipped" : "queued",
    ...(reason && { reason, completedAt: scheduledAt }),
    scenario: input.trigger === "scheduled" ? input.scenario : "normal",
    snapshot: {
      name: task.name, instructions: task.instructions, schedule: task.schedule,
      agentName: "agent" in readiness ? readiness.agent.name : task.agentName,
    },
  };
  saveRecord(ctx.storageScope, runs, run);
  if (scheduledAt) saveRecord(ctx.storageScope, plans, { ...task, lastScheduledAt: scheduledAt });
  return { id: run.id, reused: false };
}

export async function handleWorksScheduledTasks(
  request: Request, storageScope: string, access: WorkspaceAccess, scope: WorkspaceScope,
  products: readonly WorkspaceProduct[], parts: string[],
) {
  const scenario = new URL(request.url).searchParams.get("scenario");
  const ctx = {
    storageScope, scope, access, products,
    canWrite: scenario !== "readonly" && hasWorkspacePermission(access, "works", scope, "write"),
    canManage: hasWorkspacePermission(access, "works", scope, "manage_agents"),
  };
  const [id, action] = parts;
  if (request.method === "GET" && parts.length === 0) return readTasks(ctx, scenario === "empty", Date.now());
  if (request.method === "GET" && parts.length === 1) return readDetail(ctx, id, Date.now());
  if (request.method === "POST" && parts.length === 0) {
    const input = createInput.parse(await request.json());
    return inTransaction(() => {
      requireActiveAccount(access.account);
      const agent = listReadableWorksAgents(access, scope).find((item) => item.id === input.agentId);
      if (agent?.status !== "running") throw new ApiError(409, "AGENT_UNAVAILABLE", "请选择已就绪且有权使用的智能体。");
      const now = new Date().toISOString();
      const task: StoredWorksTask = {
        ...input, id: randomUUID(), agentName: agent.name, ownerId: access.account.id,
        ownerName: access.account.displayName, enabled: true, createdAt: now, updatedAt: now,
      };
      saveRecord(storageScope, plans, task);
      return { id: task.id, name: task.name };
    });
  }
  if (request.method === "PATCH" && parts.length === 1) {
    const change = changeInput.parse(await request.json());
    return inTransaction(() => {
      requireActiveAccount(access.account);
      const task = readTask(ctx, id);
      if (task.ownerId !== access.account.id && !(ctx.canManage && change.action === "pause")) {
        throw new ApiError(403, "TASK_FORBIDDEN", "当前账号无权修改此计划。");
      }
      const next = change.action === "update" ? { ...task, ...change.values }
        : { ...task, enabled: change.action === "resume" };
      saveRecord(storageScope, plans, { ...next, updatedAt: new Date().toISOString() });
      return { id: next.id, name: next.name };
    });
  }
  if (request.method === "POST" && parts.length === 2 && action === "runs") {
    const input = runInput.parse(await request.json());
    return inTransaction(() => {
      requireActiveAccount(access.account);
      return enqueueRun(ctx, readTask(ctx, id), input, Date.now());
    });
  }
  throw new ApiError(405, "METHOD_NOT_ALLOWED", "定时任务接口不支持此操作。");
}
