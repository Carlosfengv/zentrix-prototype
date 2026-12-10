import type { CapabilityDistribution, DistributionTargetSelection } from "./capability-distribution";
import type { ConnectResourceAccess } from "./connect-resources";
import type { WorksCapabilityCallRecord, WorksCapabilityCallSummary } from "./works-capability-calls";

export const skillCatalogPaths = { connect: "connect/skills", works: "works/skills" } as const;
export type SkillCatalogArea = keyof typeof skillCatalogPaths;
export const skillResourcePath = (area: SkillCatalogArea, id: string) => `${skillCatalogPaths[area]}/${encodeURIComponent(id)}`;

export type SkillCatalogEntry = {
  id: string;
  name: string;
  description: string;
  tenantId: string;
  forkWorkspaceId?: string;
  categoryMeta: { key: string; raw: string };
  source: string;
  skillType: "prompt";
  surface: "skills";
  status: "active";
  installed: boolean;
  installCount: number;
  skillVersion: number;
  createdAt: string;
  updatedAt: string;
  distribution?: CapabilityDistribution;
  access?: ConnectResourceAccess;
  effectiveEnabled?: boolean;
} & Partial<WorksCapabilityCallSummary>;

export type SkillFile = { path: string; content: string };
export type SkillBindingTarget = { id: string; name: string; bound: boolean };
export type SkillResource = SkillCatalogEntry & {
  files?: readonly SkillFile[];
  bindingTargets?: readonly SkillBindingTarget[];
  callRecords?: readonly WorksCapabilityCallRecord[];
};

export type StoredSkill = Omit<SkillResource, "access" | "effectiveEnabled" | "bindingTargets" | "callRecords" | keyof WorksCapabilityCallSummary> & { files: readonly SkillFile[] };

export type SkillDistributionSelection = { type: "tenant" } | { type: "workspaces"; workspaceIds: string[] };
export type ConnectSkillChange = { installed?: boolean; distribution?: SkillDistributionSelection; distributionTargets?: DistributionTargetSelection[] };
