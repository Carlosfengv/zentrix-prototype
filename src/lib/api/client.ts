import { mockPagePath } from "./session";

export const mockScenarios = ["normal", "empty", "slow", "error", "readonly"] as const;
export type MockScenario = (typeof mockScenarios)[number];
export type MockScenarioSelection = { scenario: MockScenario; scenarioKey: string };
export type MockScope = {
  tenantId: string;
  workspaceId: string;
  deployment: "saas" | "private";
  accountId?: string;
  sessionId?: string;
  impersonationId?: string;
  scenario?: MockScenario;
  scenarioKey?: string;
};
export const defaultMockScope: MockScope = { tenantId: "stellar", workspaceId: "platform", deployment: "saas" };
export class MockApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
type MockRequestOptions = {
  scope?: MockScope; method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown; signal?: AbortSignal;
};

export async function mockResponse(path: string, options: MockRequestOptions = {}): Promise<Response> {
  const scope = options.scope ?? defaultMockScope;
  const separator = path.indexOf("?");
  const pathname = separator < 0 ? path : path.slice(0, separator);
  const query = new URLSearchParams(separator < 0 ? "" : path.slice(separator + 1));
  query.set("deployment", scope.deployment);
  if (scope.tenantId) query.set("tenantId", scope.tenantId);
  if (scope.workspaceId) query.set("workspaceId", scope.workspaceId);
  if (scope.scenario && scope.scenario !== "normal") query.set("scenario", scope.scenario);
  const headers = new Headers();
  const form = options.body instanceof FormData ? options.body : undefined;
  if (options.body !== undefined && !form) headers.set("Content-Type", "application/json");
  if (scope.sessionId) headers.set("X-Mock-Session", scope.sessionId);
  const response = await fetch(`/api/v1/${pathname}?${query}`, {
    method: options.method ?? "GET", signal: options.signal, headers,
    body: form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => undefined);
    if ((response.status === 401 || payload?.error?.code === "ACCOUNT_SUSPENDED") && !path.startsWith("auth/") &&
      typeof window !== "undefined" && window.location.pathname === "/workspace") {
      window.location.replace(mockPagePath("login", scope.deployment));
    }
    throw new MockApiError(response.status, payload?.error?.code ?? "REQUEST_FAILED", payload?.error?.message ?? "请求失败，请重试。");
  }
  return response;
}

export async function mockRequest<T>(path: string, options?: MockRequestOptions): Promise<T> {
  const response = await mockResponse(path, options);
  const payload = await response.json();
  return payload.data as T;
}
