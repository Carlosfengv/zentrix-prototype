import { z } from "zod";
import type { ResourceCatalogItem } from "@/components/blocks/resource-catalog-01";

export const connectModelsEndpoint = "connect/models";
export const connectModelGatewayUrl = "https://api.zentrix.dev/v1";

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
};

export const connectModelChangeSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(100).optional(),
  vendor: z.string().trim().max(100).optional(),
  displayDescription: z.string().max(2000).optional(),
  published: z.boolean().optional(),
  directDistribution: z.boolean().optional(),
  directWorkspaceIds: z.array(z.string().trim().min(1).max(160)).max(100).nullable().optional(),
});

export type ConnectModelChange = z.infer<typeof connectModelChangeSchema>;

export type ConnectModelAvailability = "available" | "unpublished" | "not_distributed" | "forbidden";

export type ConnectModelGroup = {
  id: string;
  name: string;
  status: string;
  usage?: string;
};

export type ConnectModelManagement = {
  published: boolean;
  directDistribution: boolean;
  directWorkspaceIds: string[] | null;
  groups: ConnectModelGroup[];
  recentCalls: { id: string; timestamp: string; status: number; durationMs: number }[];
  audit: { id: string; timestamp: string; actor: string; fields: (keyof ConnectModelChange)[] }[];
};

export type ConnectModelRecord = ConnectModelCatalogItem & {
  availability: ConnectModelAvailability;
  management?: ConnectModelManagement;
};
