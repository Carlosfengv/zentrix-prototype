import { z } from "zod";
import type { DistributionTarget, DistributionTargetSelection } from "./capability-distribution";
import type { ConnectModelCatalogItem } from "./connect-models";
import type { McpCatalogEntry } from "./mcp";

export const connectMyResourcesPath = "connect/my-resources";
export const connectDistributionOptionsPath = "connect/distribution-options";
export const connectMyCredentialsPath = "connect/my-credentials";
export const connectCredentialReviewPath = "connect/credential-review";
export const connectDemoCallsPath = "connect/demo-calls";

export type ConnectResourceKind = "model" | "mcp";
export type ConnectWorkspaceOption = { id: string; label: string };
export type ConnectDistributionOption = Pick<DistributionTargetSelection, "targetType" | "targetId"> & { displayName: string };
export type ConnectResourceAccess = {
  workspaces: ConnectWorkspaceOption[];
  sources: { name: string; target: DistributionTarget }[];
};
export type ConnectMyResources = {
  workspaces: ConnectWorkspaceOption[];
  models: (ConnectModelCatalogItem & { access: ConnectResourceAccess })[];
  mcp: (McpCatalogEntry & { access: ConnectResourceAccess })[];
};

export function connectPersonalResourcePath(kind: ConnectResourceKind, id: string) {
  return `${connectMyResourcesPath}/${kind}/${encodeURIComponent(id)}`;
}

export type ConnectCredentialKind = "model-key" | "mcp-token" | "mcp-oauth";
export type ConnectCredentialStatus = "active" | "pending" | "rejected" | "revoked" | "expired";
export type ConnectCredential = {
  id: string;
  kind: ConnectCredentialKind;
  name: string;
  ownerId: string;
  ownerName: string;
  workspaceId: string;
  workspaceLabel: string;
  status: ConnectCredentialStatus;
  prefix?: string;
  resourceIds: string[];
  resourceNames: string[];
  expiresAt?: string;
  createdAt: string;
  purpose?: string;
  reviewNote?: string;
  limited?: boolean;
};

const id = z.string().trim().min(1).max(160);
export const connectCredentialActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("apply"), name: z.string().trim().min(1).max(80), purpose: z.string().trim().min(1).max(240),
    workspaceId: id, modelIds: z.array(id).min(1).max(20),
  }),
  z.object({ action: z.literal("authorize"), resourceId: id, workspaceId: id }),
  z.object({ action: z.literal("issue"), resourceId: id, workspaceId: id, hours: z.union([z.literal(1), z.literal(8), z.literal(24)]) }),
  z.object({ action: z.literal("revoke"), id }),
]);

export type ConnectCredentialAction = z.infer<typeof connectCredentialActionSchema>;
export type ConnectCredentialResult = { credential: ConnectCredential; configuration?: string };

export const connectModelParameterLimits = {
  temperature: { min: 0, max: 2, step: 0.01 },
  top_p: { min: 0, max: 1, step: 0.01 },
  max_tokens: { min: 1, max: 128_000, step: 1 },
} as const;

export const connectModelParametersSchema = z.strictObject({
  temperature: z.number().min(connectModelParameterLimits.temperature.min).max(connectModelParameterLimits.temperature.max),
  top_p: z.number().min(connectModelParameterLimits.top_p.min).max(connectModelParameterLimits.top_p.max),
  max_tokens: z.number().int().min(connectModelParameterLimits.max_tokens.min).max(connectModelParameterLimits.max_tokens.max),
});
export type ConnectModelParameters = z.infer<typeof connectModelParametersSchema>;
export const defaultConnectModelParameters: ConnectModelParameters = { temperature: 0.7, top_p: 1, max_tokens: 1024 };

export const connectDemoCallSchema = z.object({
  kind: z.enum(["model", "mcp"]),
  resourceId: id,
  workspaceId: id,
  credentialId: id.optional(),
  prompt: z.string().trim().min(1).max(2000).optional(),
  parameters: connectModelParametersSchema.optional(),
  toolName: id.optional(),
});
export type ConnectDemoCallInput = z.infer<typeof connectDemoCallSchema>;
export type ConnectDemoCallResult = {
  requestId: string;
  status: "success" | "failed";
  target: string;
  durationMs: number;
  text?: string;
  errorCode?: string;
  errorMessage?: string;
  tokens?: number;
  parameters?: ConnectModelParameters;
};
