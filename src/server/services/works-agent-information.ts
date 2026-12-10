import { hasWorkspacePermission, type WorkspaceAccess, type WorkspaceScope } from "@/features/workspace/workspace-scope";
import { agentMindFilenames, type AgentActivity, type AgentAutomation, type AgentMindFile, type AgentRuntimeAction, type AgentUsageRow, type WorksAgentInformation } from "@/lib/api/works-agent-information";
import { getWorksAgentDefaultModelId, worksAgentModels, type StoredWorksAgent, type WorksAgent } from "@/lib/api/works-agents";
import { nextWorksTaskRuns, worksScheduledTaskTimeZone, type StoredWorksTask, type WorksTaskRun } from "@/lib/api/works-scheduled-tasks";
import type { WorksMessage } from "@/lib/api/works";
import { agentInformationFixtures } from "../mock/agent-information";
import { worksAgentTemplates } from "../mock/works-agents";
import { getRecord, listRecords, tenantRecordScope, type MockRecord } from "../repositories/database";
import { isWorksApplicationAvailable, readMcpCatalogEntry } from "./mcp-catalog-view";
import { readCapabilityCalls } from "./works-capability-calls";
import { readWorksSkillCatalog } from "./works-skill-catalog";

const mindDescriptions = {
  "SOUL.md": "智能体遵守的底线、核心价值与行为准则。",
  "AGENTS.md": "智能体的工作流程、协作规则和任务处理方式。",
  "IDENTITY.md": "智能体的名称、角色和职责。",
  "USER.md": "用户的基本信息与沟通偏好。",
};
const runtimeActions = { start: "enable", stop: "disable", restart: "restart" } as const satisfies Record<string, AgentRuntimeAction>;
const runtimePhases = {
  running: { phase: "ready", phaseReason: "serving", reasonCategory: "none" },
  stopped: { phase: "disabled", phaseReason: "disabled", reasonCategory: "disabled" },
  failed: { phase: "needs_attention", phaseReason: "runtime_start_failing", reasonCategory: "platform" },
} as const;
const noCapabilityCalls = { callCount: 0 };

function readUsage(agent: StoredWorksAgent, sessions: readonly MockRecord[]): AgentUsageRow[] {
  return sessions.flatMap((session) => {
    const replies = (Array.isArray(session.messages) ? session.messages as WorksMessage[] : [])
      .filter((message) => message?.role === "assistant" && message.metrics);
    const lastReply = replies.at(-1);
    if (!lastReply) return [];
    const lastMessageAt = [lastReply.startedAt, session.updatedAt].find((value): value is string => typeof value === "string" && Number.isFinite(Date.parse(value))) ?? agent.createdAt;
    return [{
      id: session.id, sessionId: session.id, title: String(session.title ?? "新会话"),
      modelName: lastReply.model ?? agent.model, llmCalls: replies.length,
      tokenInput: replies.reduce((total, item) => total + (item.metrics?.inputTokens ?? 0), 0),
      tokenOutput: replies.reduce((total, item) => total + (item.metrics?.outputTokens ?? 0), 0),
      lastMessageAt,
    }];
  });
}

export function readAgentInformation(agent: StoredWorksAgent, summary: WorksAgent, scope: WorkspaceScope, access: WorkspaceAccess, permissions: WorksAgentInformation["access"], showAudit: boolean, readOnly: boolean): WorksAgentInformation {
  const agentScope = { tenantId: scope.tenantId, workspaceId: agent.workspaceId };
  const storageScope = `${scope.tenantId}/${agent.workspaceId}`;
  const fixture = agentInformationFixtures[agent.id];
  const template = worksAgentTemplates.find((item) => agent.personaId ? item.id === agent.personaId : item.name === agent.persona);
  const mindContent = {
    "SOUL.md": `# 行为准则\n\n${template?.soul ?? "根据已有记录和可核实的信息完成任务。对不确定的问题明确标注。"}`,
    "AGENTS.md": `# 工作流程\n\n${template?.instructions ?? "1. 确认任务目标和交付物。\n2. 检查当前工作空间中可用的资料。\n3. 汇总结果和待确认项。"}`,
    "IDENTITY.md": `# ${agent.name}\n\n${agent.description || agent.persona}`,
    "USER.md": "# 用户档案\n\n优先使用中文。先提供结论，再补充依据和后续行动。",
  };
  const mindFiles = agentMindFilenames.map((filename): AgentMindFile => {
    const customized = agent.mindFiles?.[filename];
    const content = customized ?? mindContent[filename];
    return {
      filename, content, description: mindDescriptions[filename], available: true,
      editable: permissions.canEdit, readOnly: !permissions.canEdit, source: customized === undefined ? "template" : "workspace",
      size: Buffer.byteLength(content),
    };
  });

  const sessions = listRecords(storageScope, "sessions").filter((session) => session.agentId === agent.id &&
    (typeof session.agentSessionOwnerId !== "string" || session.agentSessionOwnerId === access.account.id));
  const capabilityCalls = readCapabilityCalls(sessions);
  const usage = [...(fixture?.usage ?? []), ...readUsage(agent, sessions)]
    .sort((left, right) => right.lastMessageAt.localeCompare(left.lastMessageAt));
  const events: AgentActivity[] = [
    ...(fixture?.events ?? []).map((event) => ({ ...event, agentId: agent.id })),
    ...agent.events.map(({ id, time, summary: message, type }) => ({
      id, createdAt: time, message, agentId: agent.id, eventType: type ?? "startup" as const,
      severity: message.includes("失败") ? "error" as const : "info" as const, source: "workspace", details: "",
    })),
    ...usage.filter(({ sessionId }) => !!sessionId).map((session) => ({
      id: session.id, agentId: agent.id, createdAt: session.lastMessageAt, eventType: "user_message" as const,
      message: session.title, details: `已记录 ${session.llmCalls} 次模型调用。`, severity: "info" as const, source: "chat",
    })),
  ].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  const asOf = new Date();
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit" });
  const activeMonth = month.format(asOf);
  const monthly = usage.filter(({ lastMessageAt }) => month.format(new Date(lastMessageAt)) === activeMonth);
  const monthlyTokenInput = monthly.reduce((sum, row) => sum + row.tokenInput, 0);
  const monthlyTokenOutput = monthly.reduce((sum, row) => sum + row.tokenOutput, 0);
  const taskRecords = (listRecords(storageScope, "worksScheduledTasks") as StoredWorksTask[])
    .filter((task) => task.agentId === agent.id && task.ownerId === access.account.id);
  const taskIds = new Set(taskRecords.map(({ id }) => id));
  const finishedRuns = (listRecords(storageScope, "worksTaskRuns") as WorksTaskRun[])
    .filter((run) => taskIds.has(run.taskId) && (run.status === "success" || run.status === "failed"))
    .sort((left, right) => right.recordedAt.localeCompare(left.recordedAt));
  const automations = taskRecords.map((task): AgentAutomation => {
    const { id, name, enabled, schedule, instructions } = task;
    const [hour, minute] = schedule.time.split(":");
    const weekdays = schedule.frequency === "daily" ? "*" : schedule.frequency === "weekdays" ? "1-5" : schedule.days.join(",");
    const anchor = new Date(Math.max(asOf.getTime(), task.lastScheduledAt ? Date.parse(task.lastScheduledAt) : 0));
    const latest = finishedRuns.find((run) => run.taskId === task.id);
    return {
      id, name, enabled, description: instructions,
      schedule: { kind: "cron", expr: `${Number(minute)} ${Number(hour)} * * ${weekdays}`, tz: worksScheduledTaskTimeZone },
      nextRunAt: enabled && agent.status === "running" ? nextWorksTaskRuns(schedule, anchor, 1)[0] : undefined,
      lastRunAt: latest?.startedAt ?? latest?.recordedAt,
      lastStatus: latest ? latest.status === "success" ? "success" : "error" : undefined,
    };
  });
  const currentModelId = getWorksAgentDefaultModelId(agent);
  const visibleSkills = new Map(readWorksSkillCatalog({ ...agentScope, accountId: access.account.id }).map((skill) => [skill.name, skill]));
  const phase = runtimePhases[agent.status];

  return {
    agent: {
      ...summary, ownerId: agent.ownerId, personaId: template?.id, templateVersion: template ? "v1" : undefined,
      runtimeKind: "waner", responseStyle: agent.responseStyle ?? fixture?.responseStyle,
      runtime: {
        ...phase, phaseReason: permissions.canManage ? phase.phaseReason : undefined,
        version: agent.status === "running" ? { current: { version: agent.version } } : { nextStart: { version: agent.version } },
        chat: { canSend: !readOnly && agent.status === "running" && hasWorkspacePermission(access, "works", agentScope, "write"), turnInProgress: false, willWake: false },
        allowedActions: permissions.canManage ? summary.allowedActions.map((action) => ({ action: runtimeActions[action] })) : [],
        nextStep: agent.status === "failed" ? "view_events" : "none",
      },
    },
    access: permissions,
    mind: { files: mindFiles, defaultFile: mindFiles[0] },
    model: {
      current: { modelId: currentModelId, modelName: agent.model, displayName: agent.model },
      recommended: template ? { modelId: template.modelId, modelName: worksAgentModels[template.modelId], displayName: worksAgentModels[template.modelId] } : undefined,
    },
    channels: { bound: summary.channels.map((channel, index) => ({
      id: `${agent.id}-channel-${index}`, name: channel.name, channelType: channel.name === "钉钉" ? "dingtalk" : channel.name === "飞书" ? "feishu" : "wecom",
      effectiveEnabled: channel.status === "connected", channelReadiness: { status: channel.status === "connected" ? "ready" : "unavailable" },
    })) },
    activity: { recentEvents: { items: events, total: events.length }, timestamps: events.map(({ createdAt }) => createdAt) },
    statistics: {
      companionDays: Math.max(1, Math.floor((asOf.getTime() - new Date(agent.createdAt).getTime()) / 86_400_000) + 1),
      completedTasks: finishedRuns.filter(({ status }) => status === "success").length,
      monthlyLlmCalls: monthly.reduce((sum, row) => sum + row.llmCalls, 0),
      monthlyTokenInput, monthlyTokenOutput, monthlyTokenTotal: monthlyTokenInput + monthlyTokenOutput,
    },
    capabilities: {
      apps: (agent.appIds ?? fixture?.appIds ?? []).flatMap((id) => {
        const record = getRecord(tenantRecordScope(scope.tenantId), "mcp", id);
        if (!record) return [];
        const app = readMcpCatalogEntry(record);
        const effectiveEnabled = isWorksApplicationAvailable(app, agentScope, access);
        const { name, description, iconName, brandIcon } = app;
        return [{ id, name, description, iconName, brandIcon, effectiveEnabled, source: "MCP", catalogId: effectiveEnabled ? id : undefined,
          ...(capabilityCalls.get(id) ?? noCapabilityCalls) }];
      }),
      skills: agent.skills.map((name) => {
        const skill = visibleSkills.get(name);
        const calls = skill && capabilityCalls.get(`skill.${skill.id}`);
        return { id: skill?.id ?? name, name, description: skill?.description ?? "", source: skill?.forkWorkspaceId ? "工作空间" : "技能目录",
          effectiveEnabled: Boolean(skill), version: skill ? `v${skill.skillVersion}` : undefined, catalogId: skill?.id,
          ...(calls ?? noCapabilityCalls) };
      }),
    },
    automations,
    files: fixture?.files ?? [],
    terminal: fixture?.terminal ?? [],
    memory: fixture?.memory ?? [],
    usage,
    ...(showAudit && { audit: [
      ...agent.events.map(({ id, time, summary: action, actor: userName }) => ({
        id, timestamp: time, action, userName, outcome: action.includes("失败") ? "failure" as const : "success" as const, detail: action,
      })),
      ...(!agent.events.some(({ summary: message }) => message === "创建智能体") ? [{
        id: `${agent.id}-created`, timestamp: agent.createdAt, action: "创建智能体", userName: agent.owner, outcome: "success" as const, detail: agent.persona,
      }] : []),
    ] }),
  };
}
