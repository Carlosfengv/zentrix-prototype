"use client";

import { useMemo } from "react";
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/toast";
import { mockRequest } from "@/lib/api/client";
import { mockKey, useMockScope } from "@/lib/api/hooks";
import type { MockBootstrap } from "@/lib/api/session";
import type { WorkspaceProduct } from "./workspace-products";
import type { ExtensionId, ExtensionOverrides } from "./workspace-slots";

type ExtensionChange = { id: ExtensionId; enabled: boolean };

export function useProductRuntime() {
  const scope = useMockScope();
  const client = useQueryClient();
  const bootstrapKey = mockKey(scope, "bootstrap");
  const extensionsKey = mockKey(scope, "extensions");
  const trialMutationKey = ["product-trial", scope.deployment] as const;
  const extensionMutationKey = ["extension-setting", scope.deployment] as const;
  const bootstrap = useQuery({
    queryKey: bootstrapKey,
    queryFn: ({ signal }) => mockRequest<MockBootstrap>("bootstrap", { scope, signal }),
    refetchOnWindowFocus: true,
  });
  const controlScope = { ...scope, sessionId: bootstrap.data?.sessionId };
  const extensions = useQuery({
    queryKey: extensionsKey,
    queryFn: ({ signal }) => mockRequest<ExtensionOverrides>("extensions", { scope: controlScope, signal }),
    enabled: bootstrap.isSuccess,
  });
  const { mutate: startTrial } = useMutation({
    mutationKey: trialMutationKey,
    mutationFn: (product: WorkspaceProduct) => mockRequest<WorkspaceProduct[]>("products/trials", {
      scope: controlScope, method: "PATCH", body: { product },
    }),
    onSuccess: async (confirmed, product) => {
      await client.cancelQueries({ queryKey: bootstrapKey, exact: true });
      client.setQueryData<MockBootstrap>(bootstrapKey, (current) => current && ({
        ...current, trials: [...new Set([...current.trials, ...confirmed.filter(id => id === product)])],
      }));
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => {
      if (client.isMutating({ mutationKey: trialMutationKey, exact: true }) === 1) {
        void client.invalidateQueries({ queryKey: bootstrapKey, exact: true });
      }
    },
  });
  const { mutate: setExtension } = useMutation({
    mutationKey: extensionMutationKey,
    scope: { id: `extensions:${scope.deployment}` },
    mutationFn: (change: ExtensionChange) => mockRequest<ExtensionOverrides>("extensions", {
      scope: controlScope, method: "PATCH", body: change,
    }),
    onSuccess: async (confirmed, { id }) => {
      await client.cancelQueries({ queryKey: extensionsKey, exact: true });
      client.setQueryData<ExtensionOverrides>(extensionsKey, current => ({ ...current, [id]: confirmed[id] }));
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => {
      if (client.isMutating({ mutationKey: extensionMutationKey, exact: true }) === 1) {
        void client.invalidateQueries({ queryKey: extensionsKey, exact: true });
      }
    },
  });
  const pendingTrials = useMutationState({
    filters: { mutationKey: trialMutationKey, exact: true, status: "pending" },
    select: ({ state }) => state.variables as WorkspaceProduct,
  });
  const pendingExtensions = useMutationState({
    filters: { mutationKey: extensionMutationKey, exact: true, status: "pending" },
    select: ({ state }) => state.variables as ExtensionChange,
  });

  // Apply pending actions individually so failed actions leave other changes intact.
  const trials = useMemo(
    () => [...new Set([...(bootstrap.data?.trials ?? []), ...pendingTrials])],
    [bootstrap.data, pendingTrials],
  );
  const extensionOverrides = useMemo(
    () => ({ ...extensions.data, ...Object.fromEntries(pendingExtensions.map(({ id, enabled }) => [id, enabled])) }),
    [extensions.data, pendingExtensions],
  );

  return { bootstrap, trials, startTrial, extensionOverrides, setExtension };
}
