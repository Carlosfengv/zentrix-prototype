"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/toast";
import { defaultMockScope, mockRequest, type MockScope } from "./client";
import { connectModelsEndpoint } from "./connect-models";
import { worksModelsPath } from "./works-models";

const ScopeContext = createContext<MockScope>(defaultMockScope);
export function MockScopeProvider({ value, children }: { value?: Partial<MockScope>; children: ReactNode }) {
  const scope = useMockScope(value);
  return <ScopeContext.Provider value={scope}>{children}</ScopeContext.Provider>;
}
export function useMockScope(override?: Partial<MockScope>): MockScope {
  const parent = useContext(ScopeContext);
  const { tenantId, workspaceId, deployment, accountId, sessionId, impersonationId, scenario, scenarioKey } = { ...parent, ...override };
  return useMemo(
    () => ({ tenantId, workspaceId, deployment, accountId, sessionId, impersonationId, scenario, scenarioKey }),
    [tenantId, workspaceId, deployment, accountId, sessionId, impersonationId, scenario, scenarioKey],
  );
}

function isWorkspaceScopedPath(path?: string) {
  return Boolean(path && path.startsWith("works/"));
}

function isPlatformScopedPath(path?: string) {
  return Boolean(path && (path.startsWith("ops/") || path === "bootstrap" || path === "extensions"));
}

export function mockKey(scope: MockScope, path?: string) {
  const tenantPart = isPlatformScopedPath(path) ? "platform" : scope.tenantId;
  const workspacePart = isWorkspaceScopedPath(path) ? scope.workspaceId : "tenant";
  return [
    "mock",
    scope.accountId,
    scope.sessionId,
    scope.impersonationId ?? "direct",
    scope.deployment,
    tenantPart,
    workspacePart,
    [scope.scenario ?? "normal", scope.scenarioKey],
    ...(path ? [path] : []),
  ] as const;
}

export function useMockCollection<T>(path: string, options: { scope?: Partial<MockScope>; enabled?: boolean } = {}) {
  const scope = useMockScope(options.scope);
  return useQuery({ queryKey: mockKey(scope, path), queryFn: ({ signal }) => mockRequest<T[]>(path, { scope, signal }), enabled: options.enabled });
}

export function useMockRecord<T>(path: string, scopeOverride?: Partial<MockScope>) {
  const scope = useMockScope(scopeOverride);
  return useQuery({ queryKey: mockKey(scope, path), queryFn: ({ signal }) => mockRequest<T>(path, { scope, signal }) });
}
export function useMockMutation<T>(path: string, options: { scope?: Partial<MockScope> } = {}) {
  const scope = useMockScope(options.scope), client = useQueryClient();
  return useMutation({
    mutationFn: (input: { method?: "POST" | "PATCH" | "DELETE"; id?: string; data?: unknown }) => mockRequest<T>(`${path}${input.id ? `/${encodeURIComponent(input.id)}` : ""}`, { scope, method: input.method ?? "POST", body: input.data }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: mockKey(scope, path).slice(0, -1) }),
        path === "directory/members" ? client.invalidateQueries({
          predicate: ({ queryKey }) => queryKey[0] === "mock" && queryKey.at(-1) === "bootstrap",
        }) : undefined,
        path === connectModelsEndpoint || path === "connect/model-services" ? client.invalidateQueries({
          queryKey: mockKey(scope, path).slice(0, 6),
          predicate: ({ queryKey }) => queryKey.at(-1) === worksModelsPath,
        }) : undefined,
      ]);
    },
    onError: (error) => toast.error(error.message),
  });
}
