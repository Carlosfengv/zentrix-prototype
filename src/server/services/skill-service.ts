import { z } from "zod";
import { hasWorkspacePermission, type WorkspaceAccess, type WorkspaceScope } from "@/features/workspace/workspace-scope";
import { distributionTargetsSchema, type CapabilityDistribution } from "@/lib/api/capability-distribution";
import type { ConnectWorkspaceOption } from "@/lib/api/connect-resources";
import type { SkillCatalogArea, SkillDistributionSelection, SkillResource, StoredSkill } from "@/lib/api/skills";
import { getRecord, inTransaction, listRecords, saveRecord, tenantRecordScope } from "../repositories/database";
import { ApiError } from "./api-error";
import { buildConnectDistribution, collectResourceAccess } from "./connect-distribution";
import { listEditableWorksAgents, readWorkspaceCapabilityCallRecords, readWorkspaceCapabilityCalls } from "./works-agent-service";
import { effectiveSkillTargets, presentWorksSkill, readWorksSkillCatalog } from "./works-skill-catalog";

const identifier = z.string().min(1).max(160);
const skillChange = z.strictObject({
  installed: z.boolean().optional(),
  distribution: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("tenant") }),
    z.strictObject({ type: z.literal("workspaces"), workspaceIds: z.array(identifier).max(50) }),
  ]).optional(),
  distributionTargets: distributionTargetsSchema.optional(),
});
const bindingInput = z.strictObject({ agentId: identifier });

function findSkill(storageScope: string, id: string) {
  return getRecord(storageScope, "skills", id) as StoredSkill | undefined;
}

function skillNotFound() {
  return new ApiError(404, "SKILL_NOT_FOUND", "当前范围内没有此技能。");
}

function buildLegacyDistribution(workspaces: readonly ConnectWorkspaceOption[], tenantId: string, selection: SkillDistributionSelection): CapabilityDistribution {
  if (selection.type === "tenant") return {
    enabledForDistribution: true,
    reachesNobody: false,
    targets: [{ targetType: "tenant", targetId: tenantId, displayName: "全租户", status: "effective" }],
  };
  const targets = [...new Set(selection.workspaceIds)].map((id) => {
    const displayName = workspaces.find(({ id: workspaceId }) => workspaceId === id)?.label;
    if (!displayName) throw new ApiError(400, "INVALID_SKILL_WORKSPACE", "请选择当前租户下可用的 Works 工作空间。");
    return { targetType: "workspace", targetId: id, displayName, status: "effective" } as const;
  });
  return { enabledForDistribution: true, reachesNobody: targets.length === 0, targets };
}

export async function handleSkills(request: Request, area: SkillCatalogArea, access: WorkspaceAccess, scope: WorkspaceScope, id?: string) {
  const empty = new URL(request.url).searchParams.get("scenario") === "empty";
  const tenantScope = tenantRecordScope(scope.tenantId);
  const audience = { ...scope, accountId: access.account.id };
  if (area === "connect") {
    const canManage = hasWorkspacePermission(access, "connect", scope, "manage_skills");
    const workspaces = access.tenants.find(({ id }) => id === scope.tenantId)?.workspaces
      .filter(({ products }) => products.includes("works")) ?? [];
    const readableWorkspaces = workspaces.filter(({ permissions }) => permissions.includes("read")).map(({ id, label }) => ({ id, label }));
    function present(skill: StoredSkill, detail = false): SkillResource | undefined {
      const accessScope = collectResourceAccess(readableWorkspaces, (workspaceId) =>
        effectiveSkillTargets(skill, { ...audience, workspaceId }).map((target) => ({ name: "直接分发", target })));
      if (!canManage && accessScope.workspaces.length === 0) return;
      const { distribution, files, ...entry } = skill;
      return {
        ...entry,
        ...(canManage ? { distribution } : { effectiveEnabled: true }),
        ...(accessScope.workspaces.length > 0 && { access: accessScope }),
        ...(detail && { files }),
      };
    }
    if (request.method === "GET") {
      if (!id) return empty ? [] : (listRecords(tenantScope, "skills") as StoredSkill[])
        .flatMap((skill) => present(skill) ?? []);
      const skill = empty ? undefined : findSkill(tenantScope, id);
      const resource = skill && present(skill, true);
      if (!resource) throw skillNotFound();
      return resource;
    }
    if (request.method !== "PATCH" || !id) throw new ApiError(405, "METHOD_NOT_ALLOWED", "不支持此操作。");
    const change = skillChange.parse(await request.json());
    if (change.distributionTargets?.some((target) => target.targetType === "workspace"
      && !workspaces.some(({ id }) => id === target.targetId))) {
      throw new ApiError(400, "INVALID_SKILL_WORKSPACE", "请选择当前租户下可用的 Works 工作空间。");
    }
    const distribution = change.distributionTargets ? buildConnectDistribution(access, scope.tenantId, change.distributionTargets)
      : change.distribution && buildLegacyDistribution(workspaces, scope.tenantId, change.distribution);

    return inTransaction(() => {
      const skill = findSkill(tenantScope, id);
      if (!skill) throw skillNotFound();
      const installed = change.installed ?? skill.installed;
      const installCount = Math.max(0, skill.installCount + Number(installed) - Number(skill.installed));
      const updated = { ...skill, installed, installCount, distribution: distribution ?? skill.distribution, updatedAt: new Date().toISOString() };
      saveRecord(tenantScope, "skills", updated);
      return present(updated, true);
    });
  }

  const workspaceScope = `${scope.tenantId}/${scope.workspaceId}`;
  const requireWorksSkill = (id: string) => {
    const skill = findSkill(workspaceScope, id) ?? findSkill(tenantScope, id);
    const resource = skill && presentWorksSkill(skill, audience, true);
    if (!resource) throw skillNotFound();
    return resource;
  };
  const detail = (resource: SkillResource): SkillResource => {
    const callRecords = readWorkspaceCapabilityCallRecords(access, scope, `skill.${resource.id}`);
    return {
      ...resource, callRecords, callCount: callRecords.length,
      lastCalledAt: callRecords[0]?.calledAt,
      bindingTargets: listEditableWorksAgents(access, scope).map(({ id, name, skills }) => ({ id, name, bound: skills.includes(resource.name) })),
    };
  };

  if (request.method === "GET") {
    if (id) return detail(requireWorksSkill(id));
    if (empty) return [];
    const calls = readWorkspaceCapabilityCalls(access, scope);
    return readWorksSkillCatalog(audience).map((resource) => ({ ...resource, ...(calls.get(`skill.${resource.id}`) ?? { callCount: 0 }) }));
  }
  if (request.method !== "PATCH" || !id) throw new ApiError(405, "METHOD_NOT_ALLOWED", "不支持此操作。");
  const { agentId } = bindingInput.parse(await request.json());
  return inTransaction(() => {
    const skill = requireWorksSkill(id);
    const agent = listEditableWorksAgents(access, scope).find((item) => item.id === agentId);
    if (!agent) throw new ApiError(404, "AGENT_NOT_FOUND", "当前工作空间中没有可编辑的目标智能体。");
    if (!agent.skills.includes(skill.name)) saveRecord(workspaceScope, "agents", { ...agent, skills: [...agent.skills, skill.name] });
    return detail(skill);
  });
}
