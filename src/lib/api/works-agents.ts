import type { AgentMindFilename, AgentResponseStyle } from "./works-agent-information";
import type { McpCatalogEntry } from "./mcp";

export const worksAgentsPath = "works/agents";
export const worksAgentPath = (id: string) => `${worksAgentsPath}/${encodeURIComponent(id)}`;
export const worksAgentTemplatesPath = `${worksAgentsPath}/templates`;
export const tenantWorksAgentQueryScope = { workspaceId: "" };

export const worksAgentModels = {
  "sonnet-5.5": "Sonnet 5.5",
  "opus-5.5": "Opus 5.5",
  "haiku-5.5": "Haiku 5.5",
} as const;
export type WorksAgentModelId = keyof typeof worksAgentModels;

export function getWorksAgentDefaultModelId({ modelId, model }: { modelId?: WorksAgentModelId; model: string }) {
  return modelId ?? (Object.keys(worksAgentModels) as WorksAgentModelId[]).find(id => worksAgentModels[id] === model);
}

export type WorksAgentTemplate = {
  id: string;
  name: string;
  shortDescription: string;
  description: string;
  category: "knowledge" | "office" | "creative";
  soul: string;
  instructions: string;
  modelId: WorksAgentModelId;
  skills: readonly string[];
  mcpServers?: readonly Pick<McpCatalogEntry, "id" | "name" | "iconName" | "brandIcon">[];
};

export type CreateWorksAgentInput = {
  templateId: string;
  name: string;
  description: string;
  modelId: WorksAgentModelId;
  skills: readonly string[];
};

export const worksAgentActions = ["start", "stop", "restart"] as const;
export type WorksAgentAction = (typeof worksAgentActions)[number];
export type WorksAgentStatus = "running" | "stopped" | "failed";

export type WorksAgentEvent = {
  id: string;
  time: string;
  summary: string;
  actor: string;
  type?: "configuration";
};

export type WorksAgentSummary = {
  id: string;
  name: string;
  description: string;
  workspaceId: string;
  workspaceLabel: string;
  owner: string;
  visibility: "private" | "workspace";
  status: WorksAgentStatus;
  version: string;
  createdAt: string;
  channelTypes?: readonly string[];
};

export type WorksAgent = WorksAgentSummary & {
  persona: string;
  model: string;
  modelId?: WorksAgentModelId;
  skills: readonly string[];
  channels: readonly { name: string; status: "connected" | "offline" }[];
  allowedActions: readonly WorksAgentAction[];
  events?: readonly WorksAgentEvent[];
};

export type StoredWorksAgent = Omit<WorksAgent, "workspaceLabel" | "allowedActions" | "events"> & {
  ownerId: string;
  personaId?: string;
  appIds?: readonly string[];
  responseStyle?: AgentResponseStyle;
  mindFiles?: Partial<Record<AgentMindFilename, string>>;
  events: readonly WorksAgentEvent[];
};
