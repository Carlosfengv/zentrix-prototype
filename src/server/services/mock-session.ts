import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { mockSessionCookie } from "@/lib/api/session";
import type { MockAccount, MockLoginAccount } from "@/features/workspace/workspace-scope";
import { accountAccess, memberIdForAccount, mockAccountById, mockAccounts } from "../mock/accounts";
import { hasSameOrigin, localDemoPassword, mockLoginPassword, mockLoginPrefillEnabled, publicDemoLoginEnabled } from "../mock/local-config";
import { getRecord, getSetting, tenantRecordScope, updateSetting } from "../repositories/database";
import { ApiError } from "./api-error";

const maxAge = 60 * 60 * 12;
const secretKey = "mock-session-secret";

export function mockLoginEnabled() {
  return !["0", "false"].includes(process.env.MOCK_AUTH_ENABLED ?? "");
}

function isAccountAvailable(account: MockAccount) {
  if (account.role === "super_admin" || account.role === "platform_ops") return true;
  const { tenantId } = accountAccess(account).defaultScope;
  return getRecord(tenantRecordScope(tenantId), "members", memberIdForAccount(account.id))?.status === "active";
}

export function loginAccounts(): MockLoginAccount[] {
  return mockAccounts.map((account) => ({ ...account, available: isAccountAvailable(account) }));
}

export function requireActiveAccount(account: MockAccount) {
  if (!isAccountAvailable(account)) throw new ApiError(403, "ACCOUNT_SUSPENDED", "该演示账号的租户成员资格已停用。");
}

function requireMockAccount(accountId: string) {
  const account = mockAccountById(accountId);
  if (!account) throw new ApiError(400, "UNKNOWN_ACCOUNT", "请选择一个预置演示账号。");
  requireActiveAccount(account);
  return account;
}

export function mockLoginPrefill(accountId: string) {
  const account = requireMockAccount(accountId);
  const password = prefillPassword(account.id);
  if (!password) throw new ApiError(503, "LOGIN_UNAVAILABLE", "当前环境尚未配置演示密码。");
  return { email: account.email, password };
}

function signature(payload: string) {
  const secret = process.env.MOCK_SESSION_SECRET || process.env.MOCK_BUILD_SESSION_SECRET || getSetting(secretKey, "") ||
    updateSetting(secretKey, "", (current) => current || randomBytes(32).toString("base64url"));
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function prefillPassword(accountId: string) {
  return publicDemoLoginEnabled() ? signature(`mock-login-prefill:${accountId}`) : localDemoPassword();
}

function sessionCookie(request: Request, value: string, age: number) {
  return `${mockSessionCookie}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`;
}

export function credentialLoginCookie(request: Request, email: string, password: string) {
  const expected = mockLoginPassword();
  const canPrefill = mockLoginPrefillEnabled(request.headers.get("host"));
  if (!expected && !canPrefill) throw new ApiError(503, "LOGIN_UNAVAILABLE", "当前环境尚未配置登录密码。");
  const account = mockAccounts.find((item) => item.email === email);
  const digest = (value: string) => createHash("sha256").update(value).digest();
  const input = digest(password);
  let matches = Boolean(expected && timingSafeEqual(input, digest(expected)));
  if (!matches && account && canPrefill && hasSameOrigin(request)) {
    const demoPassword = prefillPassword(account.id);
    matches = Boolean(demoPassword && timingSafeEqual(input, digest(demoPassword)));
  }
  if (!account || !matches) throw new ApiError(401, "INVALID_CREDENTIALS", "邮箱或密码不正确。");
  return mockSessionForAccount(request, account.id);
}

export function mockSessionForAccount(request: Request, accountId: string) {
  const account = requireMockAccount(accountId);
  const payload = `${account.id}.${Math.floor(Date.now() / 1000) + maxAge}.${randomUUID()}`;
  return sessionCookie(request, `${payload}.${signature(payload)}`, maxAge);
}

export function logoutCookie(request: Request) {
  return sessionCookie(request, "", 0);
}

export function requireSession(request: Request) {
  const value = request.headers.get("cookie")?.split(/;\s*/).find((part) => part.startsWith(`${mockSessionCookie}=`))?.slice(mockSessionCookie.length + 1);
  const match = value?.match(/^([a-z-]+)\.(\d{10})\.([a-f0-9-]{36})\.([\w-]{43})$/);
  const fail = () => new ApiError(401, "LOGIN_REQUIRED", "请登录工作台。");
  if (!match) throw fail();
  const [, id, expires, sessionId, tag] = match;
  if (Number(expires) <= Date.now() / 1000) throw fail();
  const expected = signature(`${id}.${expires}.${sessionId}`);
  if (!timingSafeEqual(Buffer.from(tag), Buffer.from(expected))) throw fail();
  const account = mockAccountById(id);
  if (!account) throw fail();
  const requestedSession = request.headers.get("x-mock-session");
  if (requestedSession && requestedSession !== sessionId) throw fail();
  return { account, sessionId };
}
