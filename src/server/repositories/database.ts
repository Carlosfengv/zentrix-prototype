import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import seed from "../mock/seed.json";

export type MockRecord = { id: string; [key: string]: unknown };
export const collectionNames = ["models", "mcp", "modelServices", "apiKeys", "credentials", "members", "departments", "policies", "audits", "requests", "traces", "sessions", "profile", "preferences"] as const;
export type CollectionName = (typeof collectionNames)[number];
const workspaceScopes = ["stellar/platform", "stellar/design", "stellar/quality", "polaris/research", "polaris/experiments"];
const state = globalThis as typeof globalThis & { zentrixMockDatabase?: DatabaseSync };

function seedDatabase(db: DatabaseSync) {
  const insert = db.prepare("INSERT INTO records(scope, collection, id, payload) VALUES (?, ?, ?, ?)");
  for (const scope of workspaceScopes) for (const collection of collectionNames) {
    if (collection === "preferences") continue;
    const source = collection === "profile" ? [{ id: "carlos", ...seed.profile }]
      : collection === "traces" ? seed.traces.map(trace => ({ ...trace, id: trace.data.id }))
      : seed[collection];
    for (const record of source) insert.run(scope, collection, record.id, JSON.stringify(record));
  }
  db.prepare("INSERT INTO metadata(key, value) VALUES ('seed-version', '1')").run();
}

export function database() {
  if (state.zentrixMockDatabase) return state.zentrixMockDatabase;
  const vercelDeployment = process.env.VERCEL === "1" && process.env.VERCEL_ENV !== "development";
  const directory = vercelDeployment ? tmpdir() : process.cwd();
  const defaultPath = vercelDeployment ? "zentrix-prototype.sqlite" : ".data/prototype.sqlite";
  const file = resolve(directory, process.env.MOCK_DATABASE_PATH || defaultPath);
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS records(scope TEXT NOT NULL, collection TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(scope, collection, id)); CREATE TABLE IF NOT EXISTS metadata(key TEXT PRIMARY KEY, value TEXT NOT NULL);");
  if (!db.prepare("SELECT value FROM metadata WHERE key = 'seed-version'").get()) {
    db.exec("BEGIN IMMEDIATE");
    try { seedDatabase(db); db.exec("COMMIT"); } catch (error) { db.exec("ROLLBACK"); db.close(); throw error; }
  }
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

export function updateSetting<T>(key: string, fallback: T, update: (current: T) => T) {
  const db = database();
  db.exec("BEGIN IMMEDIATE");
  try {
    const value = saveSetting(key, update(getSetting(key, fallback)));
    db.exec("COMMIT");
    return value;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function resetDatabase() {
  const db = database(); db.exec("BEGIN IMMEDIATE");
  try { db.exec("DELETE FROM records; DELETE FROM metadata;"); seedDatabase(db); db.exec("COMMIT"); } catch (error) { db.exec("ROLLBACK"); throw error; }
}
