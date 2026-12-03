import { worksAgentPath, worksAgentsPath, type WorksAgent, type WorksAgentModelId } from "./works-agents";

export const worksAgentInformationPath = (id: string) => `${worksAgentPath(id)}/information`;
export const isWorksAgentInformationPath = (path: unknown) => typeof path === "string" && path.startsWith(`${worksAgentsPath}/`) && path.endsWith("/information");
export const agentMindFilenames = ["SOUL.md", "AGENTS.md", "IDENTITY.md", "USER.md"] as const;
export const agentResponseStyles = ["professional", "friendly", "creative", "concise", "casual", "expert"] as const;

export type AgentMindFilename = (typeof agentMindFilenames)[number];
export type AgentResponseStyle = (typeof agentResponseStyles)[number];
export type AgentRuntimeAction = "enable" | "disable" | "restart";
export type AgentRuntimePhase = "ready" | "disabled" | "needs_attention";

export type AgentMindFile = {
  filename: AgentMindFilename;
  description: string;
  content: string;
  available: boolean;
  editable: boolean;
  readOnly: boolean;
  source: "template" | "workspace";
  size: number;
};

export type AgentModel = { modelId?: WorksAgentModelId; modelName: string; displayName: string };
export type AgentActivityType = "startup" | "user_message" | "automations" | "tool_call" | "configuration";
export type AgentActivity = {
  id: string;
  agentId: string;
  createdAt: string;
  eventType: AgentActivityType;
  message: string;
  details: string;
  severity: "info" | "warn" | "error";
  source: string;
};

export type AgentCapability = {
  id: string;
  name: string;
  description: string;
  source: string;
  version?: string;
  iconName?: string;
  brandIcon?: string;
  effectiveEnabled: boolean;
  catalogId?: string;
  callCount: number;
  lastCalledAt?: string;
};

export type AgentAutomation = {
  id: string;
  name: string;
  enabled: boolean;
  schedule: { kind: "cron"; expr: string; tz: string };
  nextRunAt?: string;
  lastRunAt?: string;
  lastStatus?: "success" | "error";
  description: string;
};

export type AgentWorkspaceFile = { path: string; content: string };
export type AgentMemory = {
  id: string;
  path: string;
  title: string;
  excerpt: string;
  updatedAt: string;
  category: "long_term" | "daily";
};

export type AgentUsageRow = {
  id: string;
  title: string;
  modelName: string;
  llmCalls: number;
  tokenInput: number;
  tokenOutput: number;
  lastMessageAt: string;
  sessionId?: string;
};

export type AgentAuditEntry = {
  id: string;
  timestamp: string;
  action: string;
  userName: string;
  outcome: "success" | "failure";
  detail: string;
};

export type WorksAgentInformation = {
  agent: WorksAgent & {
    ownerId: string;
    personaId?: string;
    templateVersion?: string;
    runtimeKind: "waner";
    responseStyle?: AgentResponseStyle;
    runtime: {
      phase: AgentRuntimePhase;
      phaseReason?: "serving" | "disabled" | "runtime_start_failing";
      reasonCategory: "none" | "disabled" | "platform";
      version: { current?: { version: string }; nextStart?: { version: string } };
      chat: { canSend: boolean; turnInProgress: boolean; willWake: boolean };
      allowedActions: readonly { action: AgentRuntimeAction }[];
      nextStep: "none" | "view_events";
    };
  };
  access: { canEdit: boolean; canManage: boolean };
  channels: { bound: readonly {
    id: string;
    name: string;
    channelType: string;
    effectiveEnabled: boolean;
    channelReadiness: { status: "ready" | "unavailable" };
  }[] };
  mind: { files: readonly AgentMindFile[]; defaultFile?: AgentMindFile };
  model: { current?: AgentModel; recommended?: AgentModel };
  statistics: { companionDays: number; completedTasks: number; monthlyLlmCalls: number; monthlyTokenInput: number; monthlyTokenOutput: number; monthlyTokenTotal: number };
  activity: { recentEvents: { items: readonly AgentActivity[]; total: number }; timestamps: readonly string[] };
  capabilities: { apps: readonly AgentCapability[]; skills: readonly AgentCapability[] };
  automations: readonly AgentAutomation[];
  files: readonly AgentWorkspaceFile[];
  terminal: readonly string[];
  memory: readonly AgentMemory[];
  usage: readonly AgentUsageRow[];
  audit?: readonly AgentAuditEntry[];
};

export type WorksAgentInformationChange = {
  name?: string;
  description?: string;
  modelId?: WorksAgentModelId;
  responseStyle?: AgentResponseStyle;
  mindFile?: { filename: AgentMindFilename; content: string };
};
