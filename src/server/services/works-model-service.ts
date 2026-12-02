import { hasWorkspacePermission, type WorkspaceAccess, type WorkspaceScope } from "@/features/workspace/workspace-scope";
import { worksModelPreferenceSchema, type WorksModelOptions } from "@/lib/api/works-models";
import { accountRecordScope, getRecord, saveRecord, tenantRecordScope } from "../repositories/database";
import { ApiError } from "./api-error";
import { availableConnectChatModels } from "./connect-model-service";

function availableModels(access: WorkspaceAccess, scope: WorkspaceScope) {
  if (!hasWorkspacePermission(access, "works", scope, "invoke_models") || !hasWorkspacePermission(access, "connect", scope, "invoke_models")) return [];
  return availableConnectChatModels(tenantRecordScope(scope.tenantId), scope.workspaceId);
}

export function worksModelOptions(access: WorkspaceAccess, scope: WorkspaceScope, empty: boolean, change?: unknown): WorksModelOptions {
  const models = empty ? [] : availableModels(access, scope);
  const available = new Set(models.map(model => model.id));
  const owner = accountRecordScope(access.account.id);
  const preferenceId = `works-models:${scope.tenantId}/${scope.workspaceId}`;
  const workspaceLabel = access.tenants.find(tenant => tenant.id === scope.tenantId)?.workspaces.find(item => item.id === scope.workspaceId)?.label ?? scope.workspaceId;
  if (change !== undefined) {
    const { visibleModelIds } = worksModelPreferenceSchema.parse(change);
    const scopedIds = [...new Set(visibleModelIds)].filter(id => available.has(id));
    saveRecord(owner, "preferences", { id: preferenceId, visibleModelIds: scopedIds });
    return { workspaceLabel, models, visibleModelIds: scopedIds };
  }
  const saved = getRecord(owner, "preferences", preferenceId)?.visibleModelIds;
  const visibleModelIds = Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string" && available.has(id)) : null;
  return { workspaceLabel, models, visibleModelIds };
}

export function resolveWorksRunModel(access: WorkspaceAccess, scope: WorkspaceScope, id: unknown) {
  if (typeof id !== "string" || !id) throw new ApiError(400, "MODEL_REQUIRED", "请先选择一个可用的模型。");
  const model = availableModels(access, scope).find(model => model.id === id);
  if (!model) throw new ApiError(403, "MODEL_UNAVAILABLE", "当前模型已不可用，请重新选择。");
  return { modelId: model.id, model: model.name, provider: model.provider };
}
