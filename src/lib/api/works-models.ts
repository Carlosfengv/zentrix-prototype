import { z } from "zod";

export const worksModelsPath = "works/models";

export const worksModelPreferenceSchema = z.strictObject({
  visibleModelIds: z.array(z.string().trim().min(1).max(160)).max(500),
});

export type WorksPromptModel = {
  id: string;
  name: string;
  vendor: string;
  provider: string;
};

export type WorksModelOptions = {
  workspaceLabel: string;
  models: WorksPromptModel[];
  visibleModelIds: string[] | null;
};
