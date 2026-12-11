import type { ConnectModelTarget } from "./connect-models";

export const connectModelProvidersPath = "connect/model-providers";

export type ProviderRef = { id: string; name: string };
export type ProviderDesiredState = "active" | "inactive";
export type ProviderBlocker = "providerDisabled" | "noEnabledModels" | "noUsableAccount";
export type ProviderVerdict = "verified" | "no_fraud_found" | "pending";

export const providerBlockerLabels: Record<ProviderBlocker, string> = {
  providerDisabled: "供应商已停用",
  noEnabledModels: "没有已启用模型",
  noUsableAccount: "没有可用账号",
};

export type ProviderAccount = {
  id: string;
  accountLabel: string;
  maskedKey: string;
  status: "active" | "disabled" | "error";
  cooldownReasonLabel?: string;
  errorReasonLabel?: string;
  concurrencyLimit: number | null;
};

export type ProviderUpstreamModel = {
  modelName: string;
  enabled: boolean;
  linkedModel?: ConnectModelTarget;
  attestation: { verdict: ProviderVerdict; lastRunAt?: string };
  usage: { attempts: number; succeeded: number; tokenUsage: number; costMicro: number };
};

export type ProviderProbe = {
  id: string;
  checkedAt: string;
  nodeName: string;
  interfaceLabel: string;
  result: "success" | "failed" | "skipped";
  latencyMs: number | null;
  conclusion?: string;
};

export type ProviderBenchmark = {
  id: string;
  modelName: string;
  concurrencyLevels: number[];
  status: "succeeded" | "failed";
  completedRequests: number;
  totalRequests: number;
  createdAt: string;
};

export type ProviderListRow = ProviderRef & {
  description: string;
  providerType: string;
  desiredState: ProviderDesiredState;
  createdAt: string;
  updatedAt: string;
  models: { previewNames: string[]; totalCount: number; anySynced: boolean };
  accountSummary: { available: number; total: number } | null;
  blocker: ProviderBlocker | null;
  health: { status: "healthy" | "unhealthy" | "unknown"; lastCheckedAt: string | null; latencyMs: number | null; latestFailure?: string };
  balanceState: "normal" | "low" | "exhausted" | null;
  attestation: { verified: number; noFraudFound: number; unverified: number; total: number };
  tokenUsage: number;
  monthToDateCostMicro: number;
};

export type ModelProviderUpstream = Pick<ProviderUpstreamModel, "modelName" | "enabled"> & {
  provider: Pick<ProviderListRow, "id" | "name" | "blocker" | "health">;
};

export type ProviderDetail = ProviderListRow & {
  config: { base_url: string };
  wireProtocol: "openAiChat" | "anthropicMessages";
  authMode: "account_pool" | "none";
  authScheme: "bearer" | "xApiKey";
  accounts: ProviderAccount[];
  upstreamModels: ProviderUpstreamModel[];
  balance: { state: NonNullable<ProviderListRow["balanceState"]>; remainingMicro: number; currency: string } | null;
  probes: ProviderProbe[];
  benchmarks: ProviderBenchmark[];
  audit: { id: string; timestamp: string; actor: string; action: string }[];
};
