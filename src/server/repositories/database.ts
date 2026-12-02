import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { worksAgentModels, type StoredWorksAgent } from "@/lib/api/works-agents";
import seed from "../mock/seed.json";
import { accountAccess, demoTenants, memberIdForAccount, mockAccounts } from "../mock/accounts";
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
  "apiKeys",
  "credentials",
  "members",
  "departments",
  "policies",
  "audits",
  "requests",
  "traces",
  "sessions",
  "agents",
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
const currentSeedVersion = "12";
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

function initializeWorksSessionHistory(db: DatabaseSync) {
  const { scope, agentId, records } = worksDemoSessionHistory();
  const agentExists = db.prepare("SELECT 1 FROM records WHERE scope = ? AND collection = 'agents' AND id = ?").get(scope, agentId);
  if (!agentExists) return;
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, 'sessions', ?, ?)");
  for (const record of records) insert.run(scope, record.id, JSON.stringify(record));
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

function initializeDirectoryAccounts(db: DatabaseSync) {
  const insert = db.prepare("INSERT OR IGNORE INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)");
  const northDepartment = { id: "polaris-research", name: "北辰研发部", status: "active" };
  const northMember = {
    id: "polaris-researcher", name: "林星", email: "linxing@polaris.example", functionGroup: "研发",
    status: "active", departmentId: northDepartment.id, departmentPath: [northDepartment.name],
  };
  insert.run(tenantRecordScope("polaris"), "departments", northDepartment.id, JSON.stringify(northDepartment));
  insert.run(tenantRecordScope("polaris"), "members", northMember.id, JSON.stringify(northMember));
  const stellarScope = tenantRecordScope("stellar");
  const departmentForFixture = db.prepare("SELECT payload FROM records WHERE scope = ? AND collection = 'departments' AND id = ?");
  const root = departmentForFixture.get(stellarScope, "research-and-development");
  const stellarDepartment = root ? JSON.parse(String(root.payload)) as { name: string; children?: { id: string; name: string }[] } : undefined;
  const platform = stellarDepartment?.children?.find(({ id }) => id === "platform");
  const stellarPath = stellarDepartment && platform ? [stellarDepartment.name, platform.name] : [];
  for (const account of mockAccounts) {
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

function seedDatabase(db: DatabaseSync) {
  const insert = db.prepare("INSERT INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)");
  for (const [scope, agent] of sessionSeedAgents) {
    for (const record of seed.sessions) {
      insert.run(scope, "sessions", record.id, JSON.stringify({ ...record, ...sessionAgentFields(agent) }));
    }
  }
  seedTenantCollections(db);
  initializeConnectChatModels(db);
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
