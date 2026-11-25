export type MockScope = { tenantId: string; workspaceId: string; deployment: "saas" | "private" };
export const defaultMockScope: MockScope = { tenantId: "stellar", workspaceId: "platform", deployment: "saas" };
export class MockApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
type MockRequestOptions = {
  scope?: MockScope; method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown; signal?: AbortSignal;
};

export async function mockResponse(path: string, options: MockRequestOptions = {}): Promise<Response> {
  const scope = options.scope ?? defaultMockScope;
  const query = new URLSearchParams(scope);
  const response = await fetch(`/api/v1/${path}?${query}`, {
    method: options.method ?? "GET", signal: options.signal,
    ...(options.body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(options.body) } : {}),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => undefined);
    throw new MockApiError(response.status, payload?.error?.code ?? "REQUEST_FAILED", payload?.error?.message ?? "请求失败，请重试。");
  }
  return response;
}

export async function mockRequest<T>(path: string, options?: MockRequestOptions): Promise<T> {
  const response = await mockResponse(path, options);
  const payload = await response.json();
  return payload.data as T;
}
