"use client";

import { useMemo } from "react";
import { queryOptions, useMutation, useMutationState, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/toast";
import { MockApiError, type MockScope } from "@/lib/api/client";
import { mockKey, useMockScope } from "@/lib/api/hooks";
import { connectMyCredentialsPath, connectMyResourcesPath } from "@/lib/api/connect-resources";
import { worksApplicationPath, worksApplicationsPath } from "@/lib/api/works-applications";
import { isWorksAgentInformationPath } from "@/lib/api/works-agent-information";
import {
  fetchMcpResource, fetchMcpResources, mcpResourcePath, mcpResourcesPath, patchMcpResource, type McpChange, type McpResource,
} from "@/lib/api/mcp";

export type McpRecordTarget = { id: string; name: string; scope: MockScope; recordIds: readonly string[] };

function listOptions(scope: MockScope) {
  return queryOptions({
    queryKey: mockKey(scope, mcpResourcesPath),
    queryFn: ({ signal }) => fetchMcpResources(scope, signal),
  });
}

function detailOptions(scope: MockScope, id: string) {
  return queryOptions({
    queryKey: mockKey(scope, mcpResourcePath(id)),
    queryFn: ({ signal }) => fetchMcpResource(scope, id, signal),
    staleTime: 0,
    retry: (count, error) => !(error instanceof MockApiError && error.status < 500) && count < 1,
  });
}

export async function refreshMcpTab(client: QueryClient, scope: MockScope, id?: string) {
  if (id === undefined) await client.fetchQuery({ ...listOptions(scope), staleTime: 0 });
  else await client.fetchQuery({ ...detailOptions(scope, id), staleTime: 0 });
}

export function useMcpCatalog(enabled = true) {
  const scope = useMockScope();
  return { scope, list: useQuery({ ...listOptions(scope), enabled }) };
}

type SaveResource = { scope: MockScope; id: string; change: McpChange };

export function useMcpResource(target: McpRecordTarget) {
  const { scope, list } = useMcpCatalog();
  const client = useQueryClient();
  const options = detailOptions(scope, target.id);
  const detail = useQuery(options);
  const mutationKey = [...options.queryKey, "save"] as const;
  const { mutateAsync } = useMutation({
    mutationKey,
    scope: { id: JSON.stringify(mutationKey) },
    mutationFn: ({ scope, id, change }: SaveResource) => patchMcpResource(scope, id, change),
    onSuccess: async (resource, { scope, id }) => {
      const listKey = listOptions(scope).queryKey;
      const detailKey = detailOptions(scope, id).queryKey;
      await Promise.all([
        client.cancelQueries({ queryKey: listKey, exact: true }),
        client.cancelQueries({ queryKey: detailKey, exact: true }),
      ]);
      client.setQueryData(detailKey, resource);
      client.setQueryData(listKey, current => current?.map(item => item.id === id ? resource : item));
      // Works reads the same tenant catalog with workspace-specific query keys.
      void client.invalidateQueries({
        queryKey: listKey.slice(0, -3),
        predicate: ({ queryKey }) => {
          const path = queryKey.at(-1);
          return path === worksApplicationsPath || path === worksApplicationPath(id) || isWorksAgentInformationPath(path)
            || path === connectMyCredentialsPath || (typeof path === "string" && path.startsWith(connectMyResourcesPath));
        },
      });
      toast.success("设置已保存");
    },
    onError: (error, { scope, id }) => {
      toast.error(error instanceof MockApiError ? error.message : "保存失败，请重试。");
      if (error instanceof MockApiError && error.status === 404) {
        void client.invalidateQueries({ queryKey: detailOptions(scope, id).queryKey, exact: true });
        void client.invalidateQueries({ queryKey: listOptions(scope).queryKey, exact: true });
      }
    },
  });
  const edits = useMutationState({
    filters: { mutationKey, exact: true },
    select: ({ state }) => ({ status: state.status, change: (state.variables as SaveResource | undefined)?.change }),
  });
  // The block syncs its fields from data. Settlement produces a new view even
  // when an edit fails before the optimistic value has been painted.
  const resource = useMemo(() => detail.data && edits.reduce<McpResource>(
    (current, edit) => edit.status === "pending" ? { ...current, ...edit.change } : current,
    { ...detail.data },
  ), [detail.data, edits]);
  const isSaving = edits.some(edit => edit.status === "pending");
  const records = useMemo(() => {
    const current = list.isError ? [] : (list.data ?? []);
    const sameScope = scope.deployment === target.scope.deployment
      && scope.tenantId === target.scope.tenantId;
    if (!sameScope) return current;
    const byId = new Map(current.map(resource => [resource.id, resource]));
    return target.recordIds.flatMap(id => { const record = byId.get(id); return record ? [record] : []; });
  }, [list.data, list.isError, scope, target]);
  const categoryOptions = useMemo(() => [...new Map((list.data ?? []).flatMap(({ categoryId, category }) => {
    if (!category) return [];
    const id = categoryId ?? category;
    return [[id, { id, label: category }] as const];
  })).values()], [list.data]);

  async function saveAsync(change: McpChange) {
    try {
      await mutateAsync({ scope, id: target.id, change });
      return true;
    } catch {
      return false;
    }
  }

  return { scope, detail, resource, records, categoryOptions, isSaving, save: (change: McpChange) => { void saveAsync(change); }, saveAsync };
}
