import type { WorkspaceScope } from "@/features/workspace/workspace-scope";
import type { SkillResource, StoredSkill } from "@/lib/api/skills";
import { listRecords, tenantRecordScope } from "../repositories/database";

export function presentWorksSkill(skill: StoredSkill, scope: WorkspaceScope, includeFiles = false): SkillResource | undefined {
  const { distribution, files, ...entry } = skill;
  if (skill.forkWorkspaceId === scope.workspaceId) return { ...entry, effectiveEnabled: true, ...(includeFiles && { files }) };
  if (!distribution?.enabledForDistribution || distribution.reachesNobody) return;

  const targets = distribution.targets.filter((target) => target.status === "effective" && (
    (target.targetType === "tenant" && target.targetId === scope.tenantId) ||
    (target.targetType === "workspace" && target.targetId === scope.workspaceId)
  ));
  if (!targets.length) return;
  return { ...entry, effectiveEnabled: true, distribution: { ...distribution, targets }, ...(includeFiles && { files }) };
}

export function readWorksSkillCatalog(scope: WorkspaceScope) {
  const workspaceScope = `${scope.tenantId}/${scope.workspaceId}`;
  const skills = [...listRecords(workspaceScope, "skills"), ...listRecords(tenantRecordScope(scope.tenantId), "skills")] as StoredSkill[];
  return skills.flatMap((skill) => presentWorksSkill(skill, scope) ?? []);
}
