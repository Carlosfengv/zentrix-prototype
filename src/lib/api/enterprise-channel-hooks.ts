"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { mockRequest, type MockScope } from "./client";
import { connectChannelsPath, worksChannelIdentitiesPath, worksChannelsPath } from "./enterprise-channels";
import { mockKey, useMockScope } from "./hooks";
import { worksAgentsPath } from "./works-agents";
import { worksSessionsPath } from "./works";

const affectedPaths = [connectChannelsPath, worksChannelsPath, worksChannelIdentitiesPath, worksAgentsPath, worksSessionsPath];

export function useChannelMutation<T = unknown>(workspaceId?: MockScope["workspaceId"]) {
  const scope = useMockScope(workspaceId === undefined ? undefined : { workspaceId });
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method = "POST", body }: { path: string; method?: "POST" | "PATCH" | "DELETE"; body?: unknown }) =>
      mockRequest<T>(path, { method, body, scope }),
    onSettled: async (_result, error, { path }) => {
      const simulated = path.endsWith("/simulate");
      if (path.endsWith("/code") || (error && !simulated)) return;
      const paths = error ? [connectChannelsPath] : simulated ? [...affectedPaths, "connect/requests", "eval/requests", "eval/traces"] : affectedPaths;
      await client.invalidateQueries({
        queryKey: mockKey(scope, path).slice(0, 6),
        predicate: ({ queryKey }) => {
          const target = queryKey.at(-1);
          return typeof target === "string" && paths.some((prefix) => target === prefix || target.startsWith(`${prefix}/`));
        },
      });
    },
  });
}
