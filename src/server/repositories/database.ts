import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { traceForReply } from "@/features/eval/workspace-trace-data";
import { enterpriseChannelKinds, type ChannelBinding, type ChannelCall, type EnterpriseChannelKind } from "@/lib/api/enterprise-channels";
import type { WorksMessage } from "@/lib/api/works";
import { getWorksAgentDefaultModelId, worksAgentModels, type StoredWorksAgent } from "@/lib/api/works-agents";
import seed from "../mock/seed.json";
import { accountAccess, demoTenants, memberIdForAccount, mockAccounts } from "../mock/accounts";
import { seededModelProviders } from "../mock/connect-model-providers";
import { connectRequestHistorySeed } from "../mock/connect-request-history";
import { seedRoutingLimits, seedRoutingRules } from "../mock/connect-routing";
import { designerRequestHistorySeed, polarisRequestHistorySeed, seededEvalReports } from "../mock/eval-report-seeds";
import { channelExchangeCalls, seededChannelAudit, seededChannelBindings, seededChannelExchanges, seededChannelIdentities, seededEnterpriseConnections, type LegacyEnterpriseConnection } from "../mock/enterprise-channels";
import { mockDatabasePath } from "../mock/local-config";
import { demoWorksSkills, seededSkills } from "../mock/skills";
import { demoWorksAgents, seededWorksAgents } from "../mock/works-agents";
import { seededWorksDemoApps } from "../mock/works-demo-apps";
import { worksDemoSessionHistory, worksDemoSessionRecords } from "../mock/works-demo-sessions";
import { worksFileSeed } from "../mock/works-files";
import { worksScheduledTaskSeeds } from "../mock/works-scheduled-tasks";

export type MockRecord = { id: string; [key: string]: unknown };
export const collectionNames = [
  "models",
  "mcp",
  "skills",
  "modelServices",
  "modelProviders",
  "apiKeys",
  "credentials",
  "connectDemoCredentials",
  "routingRules",
  "routingLimits",
  "members",
  "departments",
  "policies",
  "audits",
  "requests",
  "traces",
  "evalReports",
  "sessions",
  "agents",
  "enterpriseChannels",
  "enterpriseChannelTypes",
  "enterpriseChannelAudit",
  "enterpriseChannelCalls",
  "worksChannelBindings",
  "worksChannelIdentities",
  "worksChannelChallenges",
  "worksFiles",
  "worksFileContents",
  "worksFileStars",
  "worksScheduledTasks",
  "worksTaskRuns",
  "profile",
  "preferences",
  "platformNodes",
  "platformSettings",
] as const;
export type CollectionName = (typeof collectionNames)[number];

const tenantSeedCollections = ["models", "mcp", "modelServices", "apiKeys", "credentials", "policies", "audits", "requests", "traces"] as const;
const currentSeedVersion = "21";
const sessionSeedAgents = new Map<string, StoredWorksAgent>();
for (const { tenantId, ...agent } of seededWorksAgents) {
  const scope = `${tenantId}/${agent.workspaceId}`;
  if (agent.visibility === "workspace" && !sessionSeedAgents.has(scope)) sessionSeedAgents.set(scope, agent);
}
const state = globalThis as typeof globalThis & { zentrixMockDatabase?: DatabaseSync };
// Next.js can reload this module while keeping its global SQLite connection.
const migratedDatabases = new WeakSet<DatabaseSync>();

export function platformRecordScope() { return "platform"; }
export function tenantRecordScope(tenantId: string) { return `tenant:${tenantId}`; }
export function accountRecordScope(accountId: string) { return `account:${accountId}`; }

const seededPlatformNodes: MockRecord[] = [
  { id: "office-primary", name: "office-primary", site: "上海中心节点", role: "中心网关", status: "healthy", latencyMs: 12, qps: 428, version: "2.0.0-rc1", certExpiresInDays: 84 },
  { id: "shanghai-edge-01", name: "shanghai-edge-01", site: "上海张江边缘", role: "远端节点", status: "healthy", latencyMs: 19, qps: 312, version: "2.0.0-rc1", certExpiresInDays: 62 },
  { id: "beijing-edge-02", name: "beijing-edge-02", site: "北京亦庄边缘", role: "远端节点", status: "degraded", latencyMs: 68, qps: 94, version: "2.0.0-beta9", certExpiresInDays: 14 },
];

const seededPlatformSettings: MockRecord[] = [
  {
    id: "ssrf-guard",
    enabled: true,
    operatorAllowlistEnabled: false,
    operatorAllowlist: ["10.20.0.15:8080", "erp.internal.corp:443"],
    builtinAllowlist: ["127.0.0.1:3010", "127.0.0.1:3080"],
    httpEgressProtectionEnabled: true,
    updatedAt: "2026-11-30T08:00:00.000Z",
    updatedBy: "Carlos",
  },
];

function initializePlatformRecords(db: DatabaseSync) {
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)");
  for (const node of seededPlatformNodes) insert.run(platformRecordScope(), "platformNodes", node.id, JSON.stringify(node));
  for (const setting of seededPlatformSettings) insert.run(platformRecordScope(), "platformSettings", setting.id, JSON.stringify(setting));
}

function initializeWorksAgents(db: DatabaseSync, agents = seededWorksAgents) {
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, 'agents', ?, ?)");
  for (const { tenantId, ...agent } of agents) {
    insert.run(`${tenantId}/${agent.workspaceId}`, agent.id, JSON.stringify(agent));
  }
}

function sessionAgentFields({ id, name, modelId }: StoredWorksAgent) {
  return { agentId: id, agent: name, agentModelId: modelId };
}

function bindExistingWorksSessions(db: DatabaseSync) {
  const findAgent = db.prepare("SELECT payload FROM records WHERE scope = ? AND collection = 'agents' AND id = ?");
  const bindSessions = db.prepare(`UPDATE records SET payload = json_patch(payload, ?)
    WHERE scope = ? AND collection = 'sessions' AND COALESCE(json_extract(payload, '$.agentId'), '') = ''`);
  for (const [scope, { id }] of sessionSeedAgents) {
    const row = findAgent.get(scope, id);
    if (!row) continue;
    const agent = JSON.parse(String(row.payload)) as StoredWorksAgent;
    bindSessions.run(JSON.stringify(sessionAgentFields(agent)), scope);
  }
  // Preserve old mock transcripts in workspaces without a matching agent.
  db.exec(`UPDATE records AS session SET collection = 'legacy-sessions'
    WHERE session.collection = 'sessions' AND NOT EXISTS (
      SELECT 1 FROM records AS agent WHERE agent.scope = session.scope AND agent.collection = 'agents'
      AND agent.id = json_extract(session.payload, '$.agentId')
    )`);
}

function initializeSkills(db: DatabaseSync, skills = seededSkills) {
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, 'skills', ?, ?)");
  for (const skill of skills) {
    const scope = skill.forkWorkspaceId ? `${skill.tenantId}/${skill.forkWorkspaceId}` : tenantRecordScope(skill.tenantId);
    insert.run(scope, skill.id, JSON.stringify(skill));
  }
}

function initializeWorksDemoRecords(db: DatabaseSync) {
  initializeWorksAgents(db, demoWorksAgents);
  initializeSkills(db, demoWorksSkills);
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)");
  for (const { tenantId, ...app } of seededWorksDemoApps) {
    insert.run(tenantRecordScope(tenantId), "mcp", app.id, JSON.stringify(app));
  }
  for (const { tenantId, workspaceId, record, traces, requests } of worksDemoSessionRecords()) {
    const tenant = tenantRecordScope(tenantId);
    insert.run(`${tenantId}/${workspaceId}`, "sessions", record.id, JSON.stringify(record));
    for (const trace of traces) insert.run(tenant, "traces", trace.id, JSON.stringify(trace));
    for (const request of requests) insert.run(tenant, "requests", request.id, JSON.stringify(request));
  }
}

function initializeDemoRequestAttribution(db: DatabaseSync) {
  const annotate = db.prepare(`UPDATE records SET payload = json_patch(payload, ?)
    WHERE scope = ? AND collection = 'requests' AND id = ? AND json_extract(payload, '$.timestamp') = ?
    AND json_type(payload, '$.ownerId') IS NULL AND json_type(payload, '$.source') IS NULL`);
  for (const { tenantId, record, requests } of worksDemoSessionRecords()) {
    const attribution = JSON.stringify({ source: "works", agentName: record.agent, ownerId: record.agentSessionOwnerId });
    for (const { id, timestamp } of requests) annotate.run(attribution, tenantRecordScope(tenantId), id, timestamp);
  }
  const connectedAgents = new Map([
    ["req-gateway-001", "OpenClaw 研究助手"],
    ["req-gateway-003", "项目简报 Agent"],
  ]);
  for (const { id, timestamp } of seed.requests) {
    const agentName = connectedAgents.get(id);
    if (agentName) annotate.run(JSON.stringify({ source: "external-agent", agentName, ownerId: "stellar-user" }), tenantRecordScope("stellar"), id, timestamp);
  }
}

function initializeConnectRequestHistory(db: DatabaseSync, overwrite = false) {
  const insert = db.prepare(overwrite
    ? "INSERT OR REPLACE INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)"
    : "INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)");
  const scope = tenantRecordScope("stellar");
  for (const { request, trace } of connectRequestHistorySeed()) {
    insert.run(scope, "requests", request.id, JSON.stringify(request));
    insert.run(scope, "traces", trace.id, JSON.stringify(trace));
  }
}

function initializeWorksSessionHistory(db: DatabaseSync) {
  const { scope, agentId, records } = worksDemoSessionHistory();
  const agentExists = db.prepare("SELECT 1 FROM records WHERE scope = ? AND collection = 'agents' AND id = ?").get(scope, agentId);
  if (!agentExists) return;
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, 'sessions', ?, ?)");
  for (const record of records) insert.run(scope, record.id, JSON.stringify(record));
}

function initializeEnterpriseChannels(db: DatabaseSync) {
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)");
  for (const { tenantId, ...connection } of seededEnterpriseConnections) {
    insert.run(tenantRecordScope(tenantId), "enterpriseChannels", connection.id, JSON.stringify(connection));
  }
  for (const { scope, ...binding } of seededChannelBindings) {
    insert.run(scope, "worksChannelBindings", binding.id, JSON.stringify(binding));
  }
  for (const { tenantId, accountId, ...identity } of seededChannelIdentities) {
    const id = `${tenantId}/${identity.id}`;
    insert.run(accountRecordScope(accountId), "worksChannelIdentities", id, JSON.stringify({ ...identity, id, kind: identity.id }));
  }
  for (const { tenantId, ...entry } of seededChannelAudit) {
    insert.run(tenantRecordScope(tenantId), "enterpriseChannelAudit", entry.id, JSON.stringify(entry));
  }
}

function migrateWorkspaceChannels(db: DatabaseSync) {
  const all = db.prepare("SELECT payload FROM records WHERE scope = ? AND collection = ?");
  const get = db.prepare("SELECT payload FROM records WHERE scope = ? AND collection = ? AND id = ?");
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)");
  const upsert = db.prepare(`INSERT INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)
    ON CONFLICT(scope, collection, id) DO UPDATE SET payload = excluded.payload`);
  const read = <T>(scope: string, collection: CollectionName, id: string): T | undefined => {
    const row = get.get(scope, collection, id);
    return row ? JSON.parse(String(row.payload)) as T : undefined;
  };

  for (const tenant of demoTenants) {
    const tenantScope = tenantRecordScope(tenant.id);
    const workspaces = tenant.workspaces.map(({ id }) => id);
    const primary = tenant.workspaces.find(({ products }) => products.includes("works"))?.id;
    const grants = new Map(enterpriseChannelKinds.map((kind) => [kind, new Set<string>()]));
    const legacy = all.all(tenantScope, "enterpriseChannels").map(({ payload }) => JSON.parse(String(payload)) as LegacyEnterpriseConnection);
    for (const { workspaceIds, ...connection } of legacy) {
      const targets = workspaces.filter((id) => workspaceIds.includes(id));
      for (const id of targets) grants.get(connection.kind)?.add(id);
      const bindings = new Map(workspaces.map((id) => [id, read<ChannelBinding>(`${tenant.id}/${id}`, "worksChannelBindings", connection.id)]));
      const destinations = workspaces.filter((id) => targets.includes(id) || bindings.get(id));
      if (!destinations.length && primary) destinations.push(primary);
      for (const id of destinations) {
        const ownBinding = bindings.get(id);
        const copy = { ...connection, enabled: connection.enabled && targets.includes(id), lastMessageAt: ownBinding?.lastMessageAt };
        insert.run(`${tenant.id}/${id}`, "enterpriseChannels", copy.id, JSON.stringify(copy));
      }
    }
    for (const [kind, ids] of grants) {
      const previous = read<{ enabled: boolean; workspaceIds?: string[] }>(tenantScope, "enterpriseChannelTypes", kind);
      // Preserve an explicit policy if this migration is replayed.
      if (previous?.workspaceIds) continue;
      upsert.run(tenantScope, "enterpriseChannelTypes", kind, JSON.stringify({
        id: kind, enabled: previous?.enabled ?? (ids.size > 0), workspaceIds: workspaces.filter((id) => ids.has(id)),
      }));
    }

    if (tenant.id === "stellar") {
      const scope = "stellar/platform";
      for (const exchange of seededChannelExchanges) {
        const connection = legacy.find(({ id }) => id === exchange.connectionId);
        const agent = read<StoredWorksAgent>(scope, "agents", exchange.agentId);
        if (!connection || !agent) continue;
        const user: WorksMessage = { id: `in-${exchange.id}`, role: "user", text: exchange.prompt, startedAt: exchange.receivedAt };
        const assistant: WorksMessage = {
          id: `out-${exchange.id}`, role: "assistant", parentId: user.id, text: exchange.reply,
          startedAt: exchange.receivedAt, model: agent.model, modelId: getWorksAgentDefaultModelId(agent),
          metrics: { durationMs: Date.parse(exchange.repliedAt) - Date.parse(exchange.receivedAt), ttftMs: 210 },
        };
        insert.run(scope, "sessions", exchange.id, JSON.stringify({
          id: exchange.id, title: exchange.prompt, description: `${connection.name}的私聊消息`,
          ...sessionAgentFields(agent), agentSessionOwnerId: "stellar-admin", updatedAt: exchange.repliedAt,
          tools: [], messages: [user, assistant], channelSource: { kind: connection.kind, connectionName: connection.name },
        }));
      }
      const expired: ChannelCall = {
        id: "im-demo-stellar-release-expired", kind: "wecom", workspaceId: "platform",
        connectionName: "发布值守机器人", agentId: "stellar-release", agentName: "发布巡检助手",
        at: "2026-12-03T01:17:34.000Z", direction: "inbound", status: "failed",
        error: { code: "CHANNEL_NOT_READY", message: "机器人凭据已过期，请在 Works 轮换凭据。" },
      };
      insert.run(tenantScope, "enterpriseChannelCalls", expired.id, JSON.stringify(expired));
    }

    for (const workspaceId of workspaces) {
      for (const row of all.all(`${tenant.id}/${workspaceId}`, "sessions")) {
        const session = JSON.parse(String(row.payload)) as {
          id: string; agentId?: string; agent?: string; updatedAt?: string; messages?: WorksMessage[];
          channelSource?: { kind: EnterpriseChannelKind; connectionName: string };
        };
        const { id, agentId, agent, updatedAt, messages, channelSource } = session;
        const user = messages?.[0];
        const reply = messages?.[1];
        if (!id.startsWith("im-") || !channelSource || !agentId || !agent || !updatedAt ||
          user?.role !== "user" || !user.startedAt || reply?.role !== "assistant") continue;
        const traceId = traceForReply(reply).data.id;
        const repliedAt = reply.metrics?.durationMs !== undefined
          ? new Date(Date.parse(user.startedAt) + reply.metrics.durationMs).toISOString()
          : updatedAt;
        const events = channelExchangeCalls({ ...channelSource, workspaceId, agentId, agentName: agent }, id, user.startedAt, repliedAt,
          get.get(tenantScope, "traces", traceId) ? traceId : undefined);
        for (const event of events) insert.run(tenantScope, "enterpriseChannelCalls", event.id, JSON.stringify(event));
      }
    }
  }
}

function initializeWorksFiles(db: DatabaseSync) {
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)");
  for (const [scope, { files, stars }] of Object.entries(worksFileSeed)) {
    for (const { entry, content } of files) {
      insert.run(scope, "worksFiles", entry.id, JSON.stringify(entry));
      if (content !== undefined) insert.run(scope, "worksFileContents", entry.id, JSON.stringify({ id: entry.id, content }));
    }
    for (const [id, fileIds] of Object.entries(stars ?? {})) insert.run(scope, "worksFileStars", id, JSON.stringify({ id, fileIds }));
  }
}

function initializeWorksScheduledTasks(db: DatabaseSync) {
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)");
  for (const { scope, task, run } of worksScheduledTaskSeeds) {
    insert.run(scope, "worksScheduledTasks", task.id, JSON.stringify(task));
    if (run) insert.run(scope, "worksTaskRuns", run.id, JSON.stringify(run));
  }
}

function initializeDirectoryAccounts(db: DatabaseSync, onlyAccount?: (typeof mockAccounts)[number]["id"]) {
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)");
  const northDepartment = { id: "polaris-research", name: "北辰研发部", status: "active" };
  const northMember = {
    id: "polaris-researcher", name: "林星", email: "linxing@polaris.example", functionGroup: "研发",
    status: "active", departmentId: northDepartment.id, departmentPath: [northDepartment.name],
  };
  if (!onlyAccount) {
    insert.run(tenantRecordScope("polaris"), "departments", northDepartment.id, JSON.stringify(northDepartment));
    insert.run(tenantRecordScope("polaris"), "members", northMember.id, JSON.stringify(northMember));
  }
  const stellarScope = tenantRecordScope("stellar");
  const departmentForFixture = db.prepare("SELECT payload FROM records WHERE scope = ? AND collection = 'departments' AND id = ?");
  const root = departmentForFixture.get(stellarScope, "research-and-development");
  const stellarDepartment = root ? JSON.parse(String(root.payload)) as { name: string; children?: { id: string; name: string }[] } : undefined;
  const platform = stellarDepartment?.children?.find(({ id }) => id === "platform");
  const stellarPath = stellarDepartment && platform ? [stellarDepartment.name, platform.name] : [];
  for (const account of mockAccounts) {
    if (onlyAccount && account.id !== onlyAccount) continue;
    const profile = account.id === "carlos" ? seed.profile : {
      displayName: account.displayName, email: account.email, avatarLabel: account.avatarLabel, devices: [],
    };
    insert.run(accountRecordScope(account.id), "profile", account.id, JSON.stringify({ ...profile, id: account.id }));
    if (account.role === "platform_ops") continue;
    const { tenantId } = accountAccess(account).defaultScope;
    if (!tenantId) continue;
    const member = {
      id: memberIdForAccount(account.id), name: account.displayName, email: account.email, functionGroup: "平台",
      status: "active", departmentId: tenantId === "polaris" ? northDepartment.id : "platform",
      departmentPath: tenantId === "polaris" ? [northDepartment.name] : stellarPath,
    };
    insert.run(tenantRecordScope(tenantId), "members", member.id, JSON.stringify(member));
  }
}

function seedTenantCollections(db: DatabaseSync) {
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)");
  for (const tenant of demoTenants) {
    const scope = tenantRecordScope(tenant.id);
    const workspaceIds = tenant.workspaces.map(({ id }) => id);
    for (const collection of tenantSeedCollections) {
      const source = collection === "traces"
        ? seed.traces.map((trace, index) => ({ ...trace, id: trace.data.id, workspaceId: workspaceIds[index % workspaceIds.length] }))
        : collection === "requests"
          ? seed.requests.map((request, index) => ({ ...request, workspaceId: workspaceIds[index % workspaceIds.length] }))
          : seed[collection];
      for (const record of source) insert.run(scope, collection, record.id, JSON.stringify(record));
    }
  }
}

function initializeConnectChatModels(db: DatabaseSync) {
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, 'models', ?, ?)");
  const stellarTargets: Record<keyof typeof worksAgentModels, string[]> = {
    "sonnet-5.5": ["platform"],
    "haiku-5.5": ["platform", "design"],
    "opus-5.5": ["design"],
  };
  for (const tenant of demoTenants) {
    for (const id of Object.keys(worksAgentModels) as (keyof typeof worksAgentModels)[]) {
      const model = {
        id, modelId: id, name: worksAgentModels[id], kind: "model", category: "chat", typeLabel: "Chat", description: "用于智能体对话的演示模型。",
        vendor: "Anthropic", provider: "Anthropic", directWorkspaceIds: tenant.id === "stellar" ? stellarTargets[id] : null,
      };
      insert.run(tenantRecordScope(tenant.id), id, JSON.stringify(model));
    }
  }
}

function initializeConnectModelGroup(db: DatabaseSync) {
  const group = { id: "sonnet-demo", name: "Sonnet 联调分组", status: "正常", models: ["sonnet-5.5"], workspaceIds: [] };
  db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, 'modelServices', ?, ?)")
    .run(tenantRecordScope("stellar"), group.id, JSON.stringify(group));
}

function initializeEvalReportsAndExtraHistory(db: DatabaseSync) {
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)");
  const stellarScope = tenantRecordScope("stellar");
  for (const { request, trace } of designerRequestHistorySeed()) {
    insert.run(stellarScope, "requests", request.id, JSON.stringify(request));
    insert.run(stellarScope, "traces", trace.id, JSON.stringify(trace));
  }
  const polarisScope = tenantRecordScope("polaris");
  for (const { request, trace } of polarisRequestHistorySeed()) {
    insert.run(polarisScope, "requests", request.id, JSON.stringify(request));
    insert.run(polarisScope, "traces", trace.id, JSON.stringify(trace));
  }
  for (const [tenantId, reports] of Object.entries(seededEvalReports)) {
    const scope = tenantRecordScope(tenantId);
    for (const report of reports) {
      insert.run(scope, "evalReports", report.id, JSON.stringify(report));
    }
  }
}

function initializeModelProviders(db: DatabaseSync) {
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, 'modelProviders', ?, ?)");
  for (const tenant of demoTenants) {
    for (const provider of seededModelProviders(tenant.id)) {
      insert.run(tenantRecordScope(tenant.id), provider.id, JSON.stringify(provider));
    }
  }
}

function initializeRouting(db: DatabaseSync) {
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)");
  for (const { id } of demoTenants) {
    for (const rule of seedRoutingRules) insert.run(tenantRecordScope(id), "routingRules", rule.id, JSON.stringify(rule));
    for (const limit of seedRoutingLimits) insert.run(tenantRecordScope(id), "routingLimits", limit.id, JSON.stringify(limit));
  }
}

function seedDatabase(db: DatabaseSync) {
  const insert = db.prepare("INSERT INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)");
  for (const [scope, agent] of sessionSeedAgents) {
    for (const record of seed.sessions) {
      insert.run(scope, "sessions", record.id, JSON.stringify({ ...record, ...sessionAgentFields(agent) }));
    }
  }
  seedTenantCollections(db);
  initializeModelProviders(db);
  initializeRouting(db);
  initializeConnectChatModels(db);
  initializeConnectModelGroup(db);
  for (const collection of ["departments", "members"] as const) {
    for (const record of seed[collection]) insert.run(tenantRecordScope("stellar"), collection, record.id, JSON.stringify(record));
  }
  initializeDirectoryAccounts(db);
  initializePlatformRecords(db);
  initializeWorksAgents(db);
  initializeSkills(db);
  initializeWorksDemoRecords(db);
  initializeWorksSessionHistory(db);
  initializeWorksFiles(db);
  initializeWorksScheduledTasks(db);
  initializeEnterpriseChannels(db);
  migrateWorkspaceChannels(db);
  initializeDemoRequestAttribution(db);
  initializeConnectRequestHistory(db);
  initializeEvalReportsAndExtraHistory(db);
  db.prepare("INSERT INTO metadata(key, value) VALUES ('seed-version', ?)").run(currentSeedVersion);
}

function migrateDatabase(db: DatabaseSync) {
  const version = () => db.prepare("SELECT value FROM metadata WHERE key = 'seed-version'").get()?.value;
  if (version() === currentSeedVersion) return;
  db.exec("BEGIN IMMEDIATE");
  try {
    if (!version()) seedDatabase(db);
    if (version() === "1") {
      const directory = db.prepare(`INSERT OR IGNORE INTO records(scope, collection, id, payload)
        SELECT ?, collection, id, payload FROM records WHERE scope = ? AND collection IN ('members', 'departments')`);
      directory.run(tenantRecordScope("stellar"), "stellar/platform");
      directory.run(tenantRecordScope("polaris"), "polaris/research");
      db.prepare(`INSERT OR IGNORE INTO records(scope, collection, id, payload)
        SELECT ?, collection, id, payload FROM records
        WHERE scope = 'stellar/platform' AND id = 'carlos' AND collection IN ('profile', 'preferences')`).run(accountRecordScope("carlos"));
      initializeDirectoryAccounts(db);
      db.prepare("UPDATE metadata SET value = '2' WHERE key = 'seed-version'").run();
    }
    if (version() === "2") {
      const migrateTenant = db.prepare(`INSERT OR IGNORE INTO records(scope, collection, id, payload)
        SELECT ?, collection, id, payload FROM records WHERE scope = ? AND collection IN ('models', 'mcp', 'modelServices', 'apiKeys', 'credentials', 'policies', 'audits', 'requests', 'traces')`);
      for (const tenant of demoTenants) {
        const primary = tenant.workspaces[0]?.id;
        if (primary) migrateTenant.run(tenantRecordScope(tenant.id), `${tenant.id}/${primary}`);
      }
      seedTenantCollections(db);
      initializeDirectoryAccounts(db);
      initializePlatformRecords(db);
      db.prepare("UPDATE metadata SET value = '3' WHERE key = 'seed-version'").run();
    }
    if (version() === "3") {
      initializeWorksAgents(db);
      db.prepare("UPDATE metadata SET value = '4' WHERE key = 'seed-version'").run();
    }
    if (version() === "4" || version() === "5") {
      initializeSkills(db);
      db.prepare("UPDATE metadata SET value = '6' WHERE key = 'seed-version'").run();
    }
    if (version() === "6") {
      bindExistingWorksSessions(db);
      db.prepare("UPDATE metadata SET value = '7' WHERE key = 'seed-version'").run();
    }
    if (version() === "7") {
      initializeWorksDemoRecords(db);
      db.prepare("UPDATE metadata SET value = '8' WHERE key = 'seed-version'").run();
    }
    if (version() === "8") {
      initializeWorksFiles(db);
      db.prepare("UPDATE metadata SET value = '9' WHERE key = 'seed-version'").run();
    }
    if (version() === "9") {
      initializeWorksScheduledTasks(db);
      db.prepare("UPDATE metadata SET value = '10' WHERE key = 'seed-version'").run();
    }
    if (version() === "10") {
      initializeConnectChatModels(db);
      db.prepare("UPDATE metadata SET value = '11' WHERE key = 'seed-version'").run();
    }
    if (version() === "11") {
      initializeWorksSessionHistory(db);
      db.prepare("UPDATE metadata SET value = '12' WHERE key = 'seed-version'").run();
    }
    if (version() === "12") {
      initializeEnterpriseChannels(db);
      db.prepare("UPDATE metadata SET value = '13' WHERE key = 'seed-version'").run();
    }
    if (version() === "13") {
      migrateWorkspaceChannels(db);
      db.prepare("UPDATE metadata SET value = '14' WHERE key = 'seed-version'").run();
    }
    if (version() === "14") {
      initializeDemoRequestAttribution(db);
      db.prepare("UPDATE metadata SET value = '15' WHERE key = 'seed-version'").run();
    }
    if (version() === "15") {
      initializeConnectRequestHistory(db);
      db.prepare("UPDATE metadata SET value = '16' WHERE key = 'seed-version'").run();
    }
    if (version() === "16") {
      initializeConnectRequestHistory(db, true);
      db.prepare("UPDATE metadata SET value = '17' WHERE key = 'seed-version'").run();
    }
    if (version() === "17") {
      initializeDirectoryAccounts(db, "stellar-designer");
      initializeConnectModelGroup(db);
      db.prepare("UPDATE metadata SET value = '18' WHERE key = 'seed-version'").run();
    }
    if (version() === "18") {
      initializeEvalReportsAndExtraHistory(db);
      db.prepare("UPDATE metadata SET value = '19' WHERE key = 'seed-version'").run();
    }
    if (version() === "19") {
      initializeRouting(db);
      db.prepare("UPDATE metadata SET value = '20' WHERE key = 'seed-version'").run();
    }
    if (version() === "20") {
      initializeModelProviders(db);
      db.prepare("UPDATE metadata SET value = ? WHERE key = 'seed-version'").run(currentSeedVersion);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function database() {
  const cached = state.zentrixMockDatabase;
  if (cached && migratedDatabases.has(cached)) return cached;

  let db = cached;
  if (!db) {
    const file = mockDatabasePath();
    mkdirSync(dirname(file), { recursive: true });
    db = new DatabaseSync(file);
  }

  try {
    if (!cached) db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS records(scope TEXT NOT NULL, collection TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(scope, collection, id)); CREATE TABLE IF NOT EXISTS metadata(key TEXT PRIMARY KEY, value TEXT NOT NULL);");
    migrateDatabase(db);
  } catch (error) {
    delete state.zentrixMockDatabase;
    db.close();
    throw error;
  }

  migratedDatabases.add(db);
  state.zentrixMockDatabase = db;
  return db;
}

export function listRecords(scope: string, collection: CollectionName): MockRecord[] {
  return database().prepare("SELECT payload FROM records WHERE scope = ? AND collection = ? ORDER BY rowid").all(scope, collection).map(row => JSON.parse(String(row.payload)));
}
export function getRecord(scope: string, collection: CollectionName, id: string): MockRecord | undefined {
  const row = database().prepare("SELECT payload FROM records WHERE scope = ? AND collection = ? AND id = ?").get(scope, collection, id);
  return row ? JSON.parse(String(row.payload)) : undefined;
}
export function saveRecord(scope: string, collection: CollectionName, record: MockRecord) {
  database().prepare("INSERT INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?) ON CONFLICT(scope, collection, id) DO UPDATE SET payload = excluded.payload").run(scope, collection, record.id, JSON.stringify(record));
  return record;
}
export function removeRecord(scope: string, collection: CollectionName, id: string) {
  return database().prepare("DELETE FROM records WHERE scope = ? AND collection = ? AND id = ?").run(scope, collection, id).changes > 0;
}
export function getSetting<T>(key: string, fallback: T): T {
  const row = database().prepare("SELECT value FROM metadata WHERE key = ?").get(key);
  return row ? JSON.parse(String(row.value)) as T : fallback;
}
export function saveSetting<T>(key: string, value: T) {
  database().prepare("INSERT INTO metadata(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(value));
  return value;
}

export function inTransaction<T>(operation: () => T): T {
  const db = database();
  db.exec("BEGIN IMMEDIATE");
  try {
    const value = operation();
    db.exec("COMMIT");
    return value;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function updateSetting<T>(key: string, fallback: T, update: (current: T) => T) {
  return inTransaction(() => saveSetting(key, update(getSetting(key, fallback))));
}

export function resetDatabase() {
  inTransaction(() => {
    const db = database();
    db.exec("DELETE FROM records; DELETE FROM metadata WHERE key <> 'mock-session-secret';");
    seedDatabase(db);
  });
}
