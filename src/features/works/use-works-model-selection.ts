"use client";

import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { mockRequest } from "@/lib/api/client";
import { mockKey, useMockRecord, useMockScope } from "@/lib/api/hooks";
import type { WorksModel } from "@/lib/api/works";
import { worksModelsPath, type WorksModelOptions, type WorksPromptModel } from "@/lib/api/works-models";

const noModels: readonly WorksPromptModel[] = [];
const modelOrder = new Intl.Collator("zh-CN", { numeric: true });

function modelForChoice(models: readonly WorksPromptModel[], choice?: WorksModel) {
  if (choice?.modelId) return models.find(model => model.id === choice.modelId);
  const matching = choice?.model ? models.filter(model => model.name === choice.model && (!choice.provider || model.provider === choice.provider)) : [];
  return matching.length === 1 ? matching[0] : undefined;
}

function modelChoice(model: WorksPromptModel): WorksModel {
  return { modelId: model.id, model: model.name, provider: model.provider };
}

export function useWorksModelSelection(defaultModelId?: string, initialModel?: WorksModel) {
  const scope = useMockScope();
  const client = useQueryClient();
  const query = useMockRecord<WorksModelOptions>(worksModelsPath);
  const availableModels = query.data?.models ?? noModels;
  const models = useMemo(() => [...availableModels].sort((a, b) =>
    modelOrder.compare(a.vendor, b.vendor) || modelOrder.compare(a.name, b.name) || modelOrder.compare(a.id, b.id)), [availableModels]);
  const visibleIds = query.data?.visibleModelIds;
  const quickModels = useMemo(() => {
    if (!visibleIds) return models;
    const byId = new Map(models.map(model => [model.id, model]));
    return [...new Set(visibleIds)].flatMap(id => {
      const model = byId.get(id);
      return model ? [model] : [];
    });
  }, [models, visibleIds]);
  const [choice, setChoice] = useState(initialModel);
  const preferred = !choice && !query.isError && defaultModelId ? modelForChoice(quickModels, { modelId: defaultModelId }) : undefined;
  const selected = choice ? modelForChoice(models, choice) : preferred;

  useEffect(() => {
    if (selected && !choice?.modelId && !query.isError) setChoice(current => current?.modelId ? current : modelChoice(selected));
  }, [selected, choice?.modelId, query.isError]);

  async function saveVisibleModels(ids: string[]) {
    const key = mockKey(scope, worksModelsPath);
    const next = await mockRequest<WorksModelOptions>(worksModelsPath, { scope, method: "PATCH", body: { visibleModelIds: ids } });
    await client.cancelQueries({ queryKey: key, exact: true });
    client.setQueryData(key, next);
    void client.invalidateQueries({ queryKey: key, exact: true });
  }

  return {
    models, quickModels, selected,
    selectedName: selected?.name ?? choice?.model ?? choice?.modelId,
    workspaceLabel: query.data?.workspaceLabel,
    pending: query.isPending,
    error: query.isError,
    unavailable: query.isSuccess && Boolean(choice && !selected),
    canSend: Boolean(selected && !query.isError),
    select: (model: WorksPromptModel) => setChoice(modelChoice(model)),
    refresh: () => void query.refetch(),
    saveVisibleModels,
  };
}

export type WorksModelSelection = ReturnType<typeof useWorksModelSelection>;
