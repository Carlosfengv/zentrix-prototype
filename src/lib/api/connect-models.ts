import { z } from "zod";
import type { ResourceCatalogItem } from "@/components/blocks/resource-catalog-01";
import { distributionTargetsSchema, type CapabilityDistribution } from "./capability-distribution";
import type { ModelProviderUpstream } from "./connect-model-providers";
import type { ConnectResourceAccess } from "./connect-resources";

export const connectModelsEndpoint = "connect/models";
export const connectModelGatewayUrl = "https://gateway.zentrix.example/v1";

export function connectModelInvocationPath(id: string, typeLabel: unknown) {
  switch (typeLabel) {
    case "Embedding": return "/embeddings";
    case "Rerank": return "/rerank";
    case "Image": return "/images/generations";
    case "Video": return "/videos";
    case "Speech":
      if (id === "qwen-audio") return "/audio/transcriptions";
      if (id === "gpt-4o-mini-tts") return "/audio/speech";
      return "/chat/completions";
    default: return "/chat/completions";
  }
}

export type OpenRouterModelReference = {
  modelId: string;
  capturedOn: string;
  listedOn: string;
  archived?: boolean;
  contextTokens: number;
  maxOutputTokens?: number;
  embeddingDimensions?: number;
  inputModalities: readonly string[];
  outputModalities: readonly string[];
  capabilities: readonly string[];
  textPricePerMillion?: {
    input: number;
    output?: number;
    tiers?: readonly { minInputTokens: number; input: number; output: number }[];
  };
  markdown: string;
};

export type ConnectModelCatalogItem = ResourceCatalogItem & {
  vendor?: string;
  displayDescription?: string;
  openRouter?: OpenRouterModelReference;
  access?: ConnectResourceAccess;
};

export type ConnectModelTarget = Pick<ConnectModelCatalogItem, "id" | "name">;

export const connectModelChangeSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(100).optional(),
  vendor: z.string().trim().max(100).optional(),
  displayDescription: z.string().max(2000).optional(),
  published: z.boolean().optional(),
  directDistribution: z.boolean().optional(),
  directWorkspaceIds: z.array(z.string().trim().min(1).max(160)).max(100).nullable().optional(),
  distributionTargets: distributionTargetsSchema.optional(),
});

export type ConnectModelChange = z.infer<typeof connectModelChangeSchema>;

export type ConnectModelAvailability = "available" | "unpublished" | "not_distributed" | "forbidden";

export type ConnectModelGroup = {
  id: string;
  name: string;
  status: string;
  usage?: string;
  distribution: CapabilityDistribution;
};

export type ConnectGroupModel = {
  name: string;
  modelId: string;
  provider?: string;
  /** Numeric windows are measured in tokens. Other catalog limits retain their original units. */
  context?: number | string;
  maxOutputTokens?: number;
  inputModalities?: readonly string[];
  outputModalities?: readonly string[];
};

export type ConnectManagedModelGroup = ConnectModelGroup & {
  models: string[];
  members: ConnectGroupModel[];
};

export type ConnectModelManagement = {
  published: boolean;
  directDistribution: boolean;
  directWorkspaceIds: string[] | null;
  distribution: CapabilityDistribution;
  groups: ConnectModelGroup[];
  upstreams?: ModelProviderUpstream[];
  recentCalls: { id: string; timestamp: string; status: number; durationMs: number }[];
  audit: { id: string; timestamp: string; actor: string; fields: (keyof ConnectModelChange)[] }[];
};

export type ConnectModelRecord = ConnectModelCatalogItem & {
  availability: ConnectModelAvailability;
  management?: ConnectModelManagement;
};
