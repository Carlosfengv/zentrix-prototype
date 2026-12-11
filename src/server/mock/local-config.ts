import { randomBytes, randomUUID } from "node:crypto";
import { linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";

function isHostedPreview() {
  return process.env.VERCEL === "1" && process.env.VERCEL_ENV !== "development";
}

export function publicDemoLoginEnabled() {
  const enabled = process.env.MOCK_PUBLIC_DEMO ?? (isHostedPreview() ? "1" : "0");
  return enabled === "1" && !process.env.MOCK_LOGIN_PASSWORD;
}

export function mockLoginPrefillEnabled(host: string | null) {
  if (publicDemoLoginEnabled()) return true;
  return process.env.MOCK_LOGIN_PREFILL === "1" && process.env.HOSTNAME === "127.0.0.1" &&
    !isHostedPreview() && /^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/.test(host ?? "");
}

export function hasSameOrigin(request: Request) {
  return request.headers.get("origin") === `${new URL(request.url).protocol}//${request.headers.get("host")}`;
}

export function mockDatabasePath() {
  const hosted = isHostedPreview();
  const defaultPath = hosted ? "zentrix-prototype.sqlite" : ".data/prototype.sqlite";
  return resolve(hosted ? tmpdir() : process.cwd(), process.env.MOCK_DATABASE_PATH || defaultPath);
}

export function mockLoginPassword() {
  return process.env.MOCK_LOGIN_PASSWORD || (isHostedPreview() ? undefined : localDemoPassword());
}

export function localDemoPassword() {
  const file = `${mockDatabasePath()}.login-password`;
  try {
    return readFileSync(file, "utf8").trim() || undefined;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  mkdirSync(dirname(file), { recursive: true });
  const password = randomBytes(18).toString("base64url");
  const pending = `${file}.${randomUUID()}.tmp`;
  writeFileSync(pending, `${password}\n`, { flag: "wx", mode: 0o600 });
  try {
    // Publish the complete file so concurrent first requests share one password.
    linkSync(pending, file);
    return password;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    return readFileSync(file, "utf8").trim() || undefined;
  } finally {
    unlinkSync(pending);
  }
}
