import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  providerBlockerLabels, type ModelProviderUpstream, type ProviderBlocker, type ProviderDetail, type ProviderListRow, type ProviderProbe,
} from "@/lib/api/connect-model-providers";
import { isAvailableAccount, type StoredModelProvider } from "../mock/connect-model-providers";
import { getRecord, inTransaction, listRecords, saveRecord } from "../repositories/database";
import { ApiError } from "./api-error";

const stateChange = z.strictObject({ desiredState: z.enum(["active", "inactive"]) });

function blocker(provider: StoredModelProvider): ProviderBlocker | null {
  if (provider.desiredState === "inactive") return "providerDisabled";
  if (!provider.upstreamModels.some(model => model.enabled)) return "noEnabledModels";
  if (provider.authMode === "account_pool" && !provider.accounts.some(isAvailableAccount)) return "noUsableAccount";
  return null;
}

function summary(provider: StoredModelProvider): ProviderListRow {
  const { id, name, description, providerType, desiredState, createdAt, updatedAt, upstreamModels, accounts } = provider;
  const lastProbe = provider.probes.find(probe => probe.result !== "skipped");
  const enabled = upstreamModels.filter(model => model.enabled);
  return {
    id, name, description, providerType, desiredState, createdAt, updatedAt,
    models: {
      previewNames: upstreamModels.map(model => model.modelName).sort().slice(0, 3),
      totalCount: upstreamModels.length, anySynced: upstreamModels.length > 0,
    },
    accountSummary: provider.authMode === "account_pool" ? { available: accounts.filter(isAvailableAccount).length, total: accounts.length } : null,
    blocker: blocker(provider),
    health: {
      status: lastProbe ? (lastProbe.result === "success" ? "healthy" : "unhealthy") : "unknown",
      lastCheckedAt: lastProbe?.checkedAt ?? null, latencyMs: lastProbe?.latencyMs ?? null,
      latestFailure: lastProbe?.result === "failed" ? lastProbe.conclusion : undefined,
    },
    balanceState: provider.balance?.state ?? null,
    attestation: {
      total: enabled.length,
      verified: enabled.filter(model => model.attestation.verdict === "verified").length,
      noFraudFound: enabled.filter(model => model.attestation.verdict === "no_fraud_found").length,
      unverified: enabled.filter(model => model.attestation.verdict === "pending").length,
    },
    tokenUsage: upstreamModels.reduce((sum, model) => sum + model.usage.tokenUsage, 0),
    monthToDateCostMicro: upstreamModels.reduce((sum, model) => sum + model.usage.costMicro, 0),
  };
}

export function listModelProviderUpstreams(scope: string, catalogId: string): ModelProviderUpstream[] {
  const providers = listRecords(scope, "modelProviders") as StoredModelProvider[];
  return providers.flatMap(provider => {
    const linked = provider.upstreamModels.filter(model => model.catalogId === catalogId);
    if (!linked.length) return [];
    const { id, name, blocker, health } = summary(provider);
    return linked.map(({ modelName, enabled }) => ({ modelName, enabled, provider: { id, name, blocker, health } }));
  }).sort((a, b) => a.provider.name.localeCompare(b.provider.name) || a.modelName.localeCompare(b.modelName));
}

function readProvider(scope: string, id: string): StoredModelProvider {
  const stored = getRecord(scope, "modelProviders", id) as StoredModelProvider | undefined;
  if (!stored) throw new ApiError(404, "NOT_FOUND", "当前租户中没有这个模型供应商。");
  return stored;
}

function detail(scope: string, provider: StoredModelProvider): ProviderDetail {
  const { config, wireProtocol, authMode, authScheme, accounts, probes, benchmarks, balance, audit } = provider;
  return {
    ...summary(provider), config, wireProtocol, authMode, authScheme, accounts, probes, benchmarks, balance, audit,
    upstreamModels: provider.upstreamModels.map(({ catalogId, ...model }) => {
      const entry = catalogId ? getRecord(scope, "models", catalogId) : undefined;
      const linkedModel = entry && { id: entry.id, name: String(entry.displayName ?? entry.name ?? entry.id) };
      return { ...model, linkedModel };
    }).sort((a, b) => a.modelName.localeCompare(b.modelName)),
  };
}

function simulatedProbe(provider: StoredModelProvider, checkedAt: string): ProviderProbe {
  const reason = blocker(provider);
  const { latencyMs, failure } = provider.probeFixture;
  return {
    id: randomUUID(), checkedAt, nodeName: "office-primary", interfaceLabel: "对话接口",
    result: reason ? "skipped" : failure ? "failed" : "success",
    latencyMs: reason ? null : latencyMs, conclusion: reason ? providerBlockerLabels[reason] : failure,
  };
}

export async function handleModelProviders(request: Request, scope: string, actor: string, path: string[]) {
  const [id, action] = path;
  const empty = new URL(request.url).searchParams.get("scenario") === "empty";
  if (path.length === 0 && request.method === "GET") {
    const rows = empty ? [] : listRecords(scope, "modelProviders") as StoredModelProvider[];
    return rows.map(summary).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  if (!id || path.length > 2 || (action && action !== "probe")) {
    throw new ApiError(404, "ENDPOINT_NOT_FOUND", "供应商接口不存在。");
  }
  if (empty) throw new ApiError(404, "NOT_FOUND", "当前租户中没有这个模型供应商。");
  if (!action && request.method === "GET") return detail(scope, readProvider(scope, id));

  const change = !action && request.method === "PATCH" ? stateChange.parse(await request.json()) : undefined;
  if (!change && !(action === "probe" && request.method === "POST")) {
    throw new ApiError(405, "METHOD_NOT_ALLOWED", "不支持此供应商操作。");
  }
  return inTransaction(() => {
    const provider = readProvider(scope, id);
    const now = new Date().toISOString();
    let event: string;
    if (change) {
      if (provider.desiredState === change.desiredState) return detail(scope, provider);
      provider.desiredState = change.desiredState;
      provider.updatedAt = now;
      event = change.desiredState === "active" ? "启用供应商" : "停用供应商";
    } else {
      const probe = simulatedProbe(provider, now);
      provider.probes = [probe, ...provider.probes].slice(0, 30);
      event = { success: "模拟连接测试通过", failed: "模拟连接测试失败", skipped: "跳过模拟连接测试" }[probe.result];
    }
    provider.audit = [{ id: randomUUID(), timestamp: now, actor, action: event }, ...provider.audit].slice(0, 30);
    saveRecord(scope, "modelProviders", provider);
    return detail(scope, provider);
  });
}
