import type { SkillResource, StoredSkill } from "@/lib/api/skills";
import { listRecords, tenantRecordScope } from "../repositories/database";
import { activeTargets, type ConnectAudience } from "./connect-distribution";

export function effectiveSkillTargets(skill: StoredSkill, audience: ConnectAudience) {
  return skill.installed ? activeTargets(skill.distribution, audience) : [];
}

export function presentWorksSkill(skill: StoredSkill, scope: ConnectAudience, includeFiles = false): SkillResource | undefined {
  const { distribution, files, ...entry } = skill;
  if (skill.forkWorkspaceId) return skill.forkWorkspaceId === scope.workspaceId
    ? { ...entry, effectiveEnabled: true, ...(includeFiles && { files }) } : undefined;
  const targets = effectiveSkillTargets(skill, scope);
  if (!distribution || !targets.length) return;
  return { ...entry, effectiveEnabled: true, distribution: { ...distribution, targets }, ...(includeFiles && { files }) };
}

export function readWorksSkillCatalog(scope: ConnectAudience) {
  const workspaceScope = `${scope.tenantId}/${scope.workspaceId}`;
  const skills = [...listRecords(workspaceScope, "skills"), ...listRecords(tenantRecordScope(scope.tenantId), "skills")] as StoredSkill[];
  return skills.flatMap((skill) => presentWorksSkill(skill, scope) ?? []);
}
