"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/toast";
import { defaultMockScope, mockRequest, type MockScope } from "./client";

const ScopeContext = createContext<MockScope>(defaultMockScope);
export function MockScopeProvider({ value, children }: { value?: Partial<MockScope>; children: ReactNode }) {
  const parent = useContext(ScopeContext);
  const { tenantId, workspaceId, deployment } = { ...parent, ...value };
  const scope = useMemo(() => ({ tenantId, workspaceId, deployment }), [tenantId, workspaceId, deployment]);
  return <ScopeContext.Provider value={scope}>{children}</ScopeContext.Provider>;
}
export function useMockScope(override?: Partial<MockScope>): MockScope {
  const parent = useContext(ScopeContext);
  const { tenantId, workspaceId, deployment } = { ...parent, ...override };
  return useMemo(() => ({ tenantId, workspaceId, deployment }), [tenantId, workspaceId, deployment]);
}
export function mockKey(scope: MockScope, path?: string) {
  return ["mock", scope.deployment, scope.tenantId, scope.workspaceId, ...(path ? [path] : [])] as const;
}
export function useMockCollection<T>(path: string, options: { scope?: Partial<MockScope>; enabled?: boolean } = {}) {
  const scope = useMockScope(options.scope);
  return useQuery({ queryKey: mockKey(scope, path), queryFn: ({ signal }) => mockRequest<T[]>(path, { scope, signal }), enabled: options.enabled });
}
export function useMockMutation<T>(path: string, options: { scope?: Partial<MockScope> } = {}) {
  const scope = useMockScope(options.scope), client = useQueryClient();
  return useMutation({
    mutationFn: (input: { method?: "POST" | "PATCH" | "DELETE"; id?: string; data?: unknown }) => mockRequest<T>(`${path}${input.id ? `/${encodeURIComponent(input.id)}` : ""}`, { scope, method: input.method ?? "POST", body: input.data }),
    onSuccess: () => client.invalidateQueries({ queryKey: mockKey(scope) }),
    onError: (error) => toast.error(error.message),
  });
}
