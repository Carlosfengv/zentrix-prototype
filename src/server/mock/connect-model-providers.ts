import type {
  ProviderAccount, ProviderBenchmark, ProviderDetail, ProviderProbe, ProviderUpstreamModel, ProviderVerdict,
} from "@/lib/api/connect-model-providers";

type StoredUpstream = Omit<ProviderUpstreamModel, "linkedModel"> & { catalogId?: string };
export type StoredModelProvider = Pick<ProviderDetail,
  "id" | "name" | "description" | "providerType" | "desiredState" | "createdAt" | "updatedAt" |
  "config" | "wireProtocol" | "authMode" | "authScheme" | "accounts" | "balance" | "probes" | "benchmarks" | "audit"
> & {
  upstreamModels: StoredUpstream[];
  probeFixture: { latencyMs: number; failure?: string };
};

const lastCheckedAt = "2026-12-09T08:30:00Z";
const zeroUsage = { attempts: 0, succeeded: 0, tokenUsage: 0, costMicro: 0 };

function upstream(modelName: string, catalogId?: string, usage = zeroUsage, verdict: ProviderVerdict = "pending"): StoredUpstream {
  return {
    modelName, catalogId, enabled: Boolean(catalogId), usage,
    attestation: { verdict, lastRunAt: verdict === "pending" ? undefined : "2026-12-08T07:20:00Z" },
  };
}

function account(id: string, accountLabel: string, suffix: string, overrides?: Partial<ProviderAccount>): ProviderAccount {
  return { id, accountLabel, maskedKey: `•••• ${suffix}`, status: "active", concurrencyLimit: null, ...overrides };
}

type Seed = Pick<StoredModelProvider, "id" | "name" | "description" | "providerType" | "accounts" | "upstreamModels" | "probeFixture"> & {
  baseUrl: string;
  createdAt: string;
  desiredState?: StoredModelProvider["desiredState"];
  authMode?: StoredModelProvider["authMode"];
  wireProtocol?: StoredModelProvider["wireProtocol"];
  balance?: StoredModelProvider["balance"];
  benchmark?: ProviderBenchmark;
};

// Provider types, protocol overrides and upstream names follow the Zenova catalog at 38fb4c3f
// (lp-models/src/provider_catalog and config/provider-catalog/snapshot.json.gz).
// A catalogId refers to a model in this prototype; a provider can serve another vendor's model.
const seeds: Seed[] = [
  {
    id: "openai-primary", name: "OpenAI", providerType: "openai", description: "研发工作负载的对话与向量模型。",
    baseUrl: "https://api.openai.com/v1", createdAt: "2026-12-05T02:15:00Z",
    accounts: [account("primary", "研发主账号", "0421", { concurrencyLimit: 32 }), account("reserve", "备用账号", "0753")],
    upstreamModels: [
      upstream("gpt-4.1", "gpt-4-1", { attempts: 2840, succeeded: 2832, tokenUsage: 4217600, costMicro: 18420000 }, "verified"),
      upstream("gpt-4o", "gpt-4o", { attempts: 1860, succeeded: 1857, tokenUsage: 1832400, costMicro: 10870000 }, "verified"),
      upstream("text-embedding-3-small", "text-embedding-3-small", { attempts: 804, succeeded: 804, tokenUsage: 192000, costMicro: 3840 }),
    ],
    probeFixture: { latencyMs: 248 },
    benchmark: { id: "bench-openai", modelName: "gpt-4.1", concurrencyLevels: [1, 4, 8], status: "succeeded",
      completedRequests: 90, totalRequests: 90, createdAt: "2026-12-07T03:20:00Z" },
  },
  {
    id: "qwen-bailian", name: "通义千问 (Qwen)", providerType: "qwen", description: "通过阿里云百炼接入通义与 DeepSeek 系列模型。",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", createdAt: "2026-12-04T06:40:00Z",
    accounts: [account("primary", "百炼生产账号", "2918", { concurrencyLimit: 24 })],
    upstreamModels: [
      upstream("qwen-max", "qwen-max", { attempts: 612, succeeded: 610, tokenUsage: 921600, costMicro: 2940000 }, "no_fraud_found"),
      upstream("qwen-plus", "qwen-plus", { attempts: 384, succeeded: 384, tokenUsage: 385920, costMicro: 338000 }),
      upstream("deepseek-r1", "deepseek-r1", { attempts: 97, succeeded: 96, tokenUsage: 207360, costMicro: 603000 }),
    ],
    probeFixture: { latencyMs: 86 },
  },
  {
    id: "anthropic-direct", name: "Anthropic", providerType: "anthropic", description: "Claude 模型直连，供编程与长文档分析使用。",
    baseUrl: "https://api.anthropic.com", createdAt: "2026-12-03T03:10:00Z", wireProtocol: "anthropicMessages",
    accounts: [account("primary", "工程账号", "8640", { concurrencyLimit: 12 })],
    upstreamModels: [
      upstream("claude-sonnet-5-5", "sonnet-5.5", { attempts: 785, succeeded: 751, tokenUsage: 1318900, costMicro: 8970000 }, "verified"),
      upstream("claude-opus-5-5", "opus-5.5", { attempts: 108, succeeded: 105, tokenUsage: 278400, costMicro: 3150000 }),
    ],
    probeFixture: { latencyMs: 5000, failure: "对话接口在 5 秒内未返回响应。" },
  },
  {
    id: "zhipu-primary", name: "智谱 AI (GLM)", providerType: "zhipu", description: "中文助手与智能体使用的 GLM 模型。",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4", createdAt: "2026-12-02T09:05:00Z",
    accounts: [account("primary", "主账号", "3274"), account("burst", "弹性容量账号", "9236", { cooldownReasonLabel: "触发上游限流" })],
    upstreamModels: [
      upstream("glm-5.2", "glm-5.2", { attempts: 1650, succeeded: 1648, tokenUsage: 2348100, costMicro: 3680000 }, "verified"),
      upstream("glm-4.6", "glm-4.6", { attempts: 322, succeeded: 322, tokenUsage: 341000, costMicro: 490000 }),
    ],
    probeFixture: { latencyMs: 112 },
  },
  {
    id: "gemini-shared", name: "Google Gemini", providerType: "google", description: "通过 OpenAI 兼容端点接入多模态模型。",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", createdAt: "2026-12-02T02:00:00Z",
    accounts: [account("primary", "多模态研发账号", "7591", { status: "error", errorReasonLabel: "上游拒绝该 API 密钥" })],
    upstreamModels: [upstream("gemini-2.5-pro", "gemini-2.5-pro"), upstream("gemini-2.5-flash", "gemini-2-5-flash")],
    probeFixture: { latencyMs: 176 },
  },
  {
    id: "deepseek-direct", name: "DeepSeek（深度求索）", providerType: "deepseek", description: "已同步 V4 系列上游模型，等待选择接入模型。",
    baseUrl: "https://api.deepseek.com", createdAt: "2026-12-01T08:00:00Z",
    accounts: [account("primary", "推理服务账号", "6183")],
    upstreamModels: [upstream("deepseek-v4-flash"), upstream("deepseek-v4-pro")],
    balance: { state: "low", remainingMicro: 18600000, currency: "CNY" }, probeFixture: { latencyMs: 96 },
  },
  {
    id: "local-vllm", name: "本地部署 · vLLM", providerType: "local-openai-compatible", description: "内网推理服务，按 OpenAI 兼容协议接入。",
    baseUrl: "https://inference.stellar.example/v1", createdAt: "2026-11-28T06:35:00Z",
    desiredState: "inactive", authMode: "none", accounts: [], upstreamModels: [], probeFixture: { latencyMs: 18 },
  },
];

function materialize(seed: Seed): StoredModelProvider {
  const { baseUrl, benchmark, ...config } = seed;
  const probeReady = seed.upstreamModels.some(model => model.enabled) && seed.accounts.some(isAvailableAccount);
  const probes: ProviderProbe[] = probeReady ? [lastCheckedAt, "2026-12-09T08:25:00Z"].map((checkedAt, i) => ({
    id: `probe-${i}`, checkedAt, nodeName: "office-primary", interfaceLabel: "对话接口",
    result: seed.probeFixture.failure ? "failed" : "success", latencyMs: seed.probeFixture.latencyMs,
    conclusion: seed.probeFixture.failure,
  })) : [];
  return {
    ...config, config: { base_url: baseUrl }, desiredState: seed.desiredState ?? "active", updatedAt: seed.createdAt,
    authMode: seed.authMode ?? "account_pool", wireProtocol: seed.wireProtocol ?? "openAiChat",
    authScheme: seed.wireProtocol === "anthropicMessages" ? "xApiKey" : "bearer",
    balance: seed.balance ?? null, probes, benchmarks: benchmark ? [benchmark] : [],
    audit: [{ id: "created", timestamp: seed.createdAt, actor: "租户管理员", action: "创建供应商配置" }],
  };
}

export function isAvailableAccount(account: ProviderAccount) {
  return account.status === "active" && !account.cooldownReasonLabel;
}

export function seededModelProviders(tenantId: string): StoredModelProvider[] {
  const selected = tenantId === "stellar" ? seeds : seeds.filter(seed => ["openai-primary", "zhipu-primary"].includes(seed.id));
  return selected.map(materialize);
}
