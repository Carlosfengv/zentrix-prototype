import type { WorkspaceAccess, WorkspaceScope } from "@/features/workspace/workspace-scope";
import { distributionTargetStatus, type CapabilityDistribution, type DistributionTarget, type DistributionTargetSelection } from "@/lib/api/capability-distribution";
import type { ConnectDistributionOption, ConnectResourceAccess, ConnectWorkspaceOption } from "@/lib/api/connect-resources";
import { accountAccess, memberIdForAccount, mockAccounts } from "../mock/accounts";
import { getRecord, tenantRecordScope } from "../repositories/database";
import { ApiError } from "./api-error";

export type ConnectAudience = WorkspaceScope & { accountId: string };
type Sources = ConnectResourceAccess["sources"];

export function matchesDistributionTarget(target: DistributionTarget, audience: ConnectAudience, now = Date.now()) {
  if (distributionTargetStatus(target, now) !== "effective") return false;
  return (target.targetType === "tenant" && target.targetId === audience.tenantId)
    || (target.targetType === "workspace" && target.targetId === audience.workspaceId)
    || (target.targetType === "user" && target.targetId === audience.accountId);
}

export function activeTargets(distribution: CapabilityDistribution | null | undefined, audience: ConnectAudience) {
  if (!distribution?.enabledForDistribution || distribution.reachesNobody) return [];
  const now = Date.now();
  return distribution.targets.filter((target) => matchesDistributionTarget(target, audience, now));
}

export function distributionFromWorkspaces(tenantId: string, targets: unknown, enabled = true): CapabilityDistribution {
  const ids = Array.isArray(targets) ? targets.filter((id): id is string => typeof id === "string") : null;
  return {
    enabledForDistribution: enabled,
    reachesNobody: !enabled || ids?.length === 0,
    targets: !enabled ? [] : ids === null
      ? [{ targetType: "tenant", targetId: tenantId, displayName: "全租户", status: "effective" }]
      : ids.map((id) => ({ targetType: "workspace", targetId: id, displayName: id, status: "effective" })),
  };
}

export function connectWorkspaces(access: WorkspaceAccess, tenantId: string): ConnectWorkspaceOption[] {
  return access.tenants.find((tenant) => tenant.id === tenantId)?.workspaces
    .filter((workspace) => workspace.permissions.includes("read"))
    .map(({ id, label }) => ({ id, label })) ?? [];
}

export function requireConnectAudience(access: WorkspaceAccess, tenantId: string, workspaceId: string): ConnectAudience {
  if (!connectWorkspaces(access, tenantId).some(({ id }) => id === workspaceId)) {
    throw new ApiError(403, "WORKSPACE_FORBIDDEN", "请选择当前账号可访问的工作空间。");
  }
  return { tenantId, workspaceId, accountId: access.account.id };
}

export function collectResourceAccess(workspaces: readonly ConnectWorkspaceOption[], resolve: (id: string) => Sources): ConnectResourceAccess {
  const eligible: ConnectWorkspaceOption[] = [];
  const sources = new Map<string, Sources[number]>();
  for (const workspace of workspaces) {
    const matches = resolve(workspace.id);
    if (matches.length === 0) continue;
    eligible.push(workspace);
    for (const source of matches) {
      const { target } = source;
      const displayName = target.targetType === "workspace" ? workspace.label : target.displayName;
      sources.set(JSON.stringify([source.name, target.targetType, target.targetId]), { ...source, target: { ...target, displayName } });
    }
  }
  return { workspaces: eligible, sources: [...sources.values()] };
}

export function distributionOptions(access: WorkspaceAccess, tenantId: string): ConnectDistributionOption[] {
  const tenant = access.tenants.find(({ id }) => id === tenantId);
  if (!tenant) return [];
  const options: ConnectDistributionOption[] = [
    { targetType: "tenant", targetId: tenant.id, displayName: "全租户" },
    ...tenant.workspaces.map(({ id, label }) => ({ targetType: "workspace" as const, targetId: id, displayName: label })),
  ];
  for (const account of mockAccounts) {
    if (accountAccess(account).defaultScope.tenantId !== tenantId) continue;
    const member = getRecord(tenantRecordScope(tenantId), "members", memberIdForAccount(account.id));
    if (member?.status !== "active") continue;
    options.push({
      targetType: "user", targetId: account.id,
      displayName: typeof member.name === "string" ? member.name : account.displayName,
    });
  }
  return options;
}

export function buildConnectDistribution(access: WorkspaceAccess, tenantId: string, selection: DistributionTargetSelection[]): CapabilityDistribution {
  const options = distributionOptions(access, tenantId);
  const seen = new Set<string>();
  const targets = selection.map((target) => {
    const option = options.find(({ targetType, targetId }) => targetType === target.targetType && targetId === target.targetId);
    if (!option) throw new ApiError(400, "INVALID_DISTRIBUTION_TARGET", "请选择本租户内有效的分发对象。");
    const key = `${target.targetType}:${target.targetId}`;
    if (seen.has(key)) throw new ApiError(400, "DUPLICATE_DISTRIBUTION_TARGET", "同一分发对象只能添加一次。");
    seen.add(key);
    return { ...target, displayName: option.displayName, status: "effective" };
  });
  return { enabledForDistribution: targets.length > 0, reachesNobody: targets.length === 0, targets };
}
