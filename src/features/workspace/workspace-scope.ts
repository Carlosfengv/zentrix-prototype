import type { WorkspaceArea, WorkspaceProduct } from "./workspace-products";

export type WorkspaceScopeMode = "workspace" | "tenant" | "platform" | "none";
export type AccountRole = "super_admin" | "platform_ops" | "tenant_admin" | "member";
export type PlatformDomain = "operations" | "config" | "audit" | "governance";
export type WorkspaceRole = "admin" | "member" | "auditor";
export type WorkspacePermission =
  | "read"
  | "write"
  | "manage_mcp"
  | "manage_skills"
  | "invoke_models"
  | "manage_models"
  | "manage_keys"
  | "view_connect_requests"
  | "manage_routing"
  | "manage_policies"
  | "manage_collector"
  | "manage_agents"
  | "manage_directory";

export const accountRoleLabels: Record<AccountRole, string> = {
  super_admin: "超级管理员",
  platform_ops: "平台运维员",
  tenant_admin: "租户管理员",
  member: "普通用户",
};

export const platformDomainLabels: Record<PlatformDomain, string> = {
  operations: "平台运维",
  config: "平台配置",
  audit: "平台审计",
  governance: "平台治理",
};

export type MockAccount = {
  id: string;
  displayName: string;
  email: string;
  avatarLabel: string;
  role: AccountRole;
  tenantLabel?: string;
  platformDomains?: readonly PlatformDomain[];
};

export type MockLoginAccount = MockAccount & { available: boolean };

type ScopeOption = { id: string; label: string; monogram: string };
export type WorkspaceGrant = ScopeOption & {
  role: WorkspaceRole;
  roleLabel: string;
  permissions: readonly WorkspacePermission[];
  products: readonly WorkspaceProduct[];
};

export type TenantGrant = ScopeOption & {
  directory: boolean;
  tenantProducts: readonly WorkspaceProduct[];
  tenantPermissions: readonly WorkspacePermission[];
  workspaces: readonly WorkspaceGrant[];
};

export type WorkspaceScope = { tenantId: string; workspaceId: string };
export type WorkspaceAccess = {
  account: MockAccount;
  tenants: readonly TenantGrant[];
  defaultScope: WorkspaceScope;
};

const areaScopeModes: Record<WorkspaceArea, WorkspaceScopeMode> = {
  works: "workspace",
  connect: "tenant",
  eval: "tenant",
  shield: "tenant",
  directory: "tenant",
  ops: "platform",
  market: "none",
};

export function productScopeMode(product: WorkspaceArea | null): WorkspaceScopeMode {
  return product ? areaScopeModes[product] : "none";
}

export function hasPlatformDomain(account: MockAccount, domain?: PlatformDomain): boolean {
  const domains = account.platformDomains ?? [];
  if (domains.length === 0) return false;
  return domain ? domains.includes(domain) : true;
}

export function canAccessOps(access: WorkspaceAccess): boolean {
  return hasPlatformDomain(access.account);
}

export function canImpersonateTenant(access: WorkspaceAccess): boolean {
  return hasPlatformDomain(access.account, "governance");
}

export function accessibleTenants(access: WorkspaceAccess, product: WorkspaceArea | null): TenantGrant[] {
  if (!product || product === "market" || product === "ops") return [];
  if (product === "directory") return access.tenants.filter(({ directory }) => directory);
  if (productScopeMode(product) === "tenant") {
    return access.tenants.filter((tenant) =>
      tenant.tenantProducts.includes(product as WorkspaceProduct) && tenant.tenantPermissions.includes("read"),
    );
  }
  return access.tenants.flatMap((tenant) => {
    const workspaces = tenant.workspaces.filter((workspace) =>
      workspace.products.includes(product as WorkspaceProduct) && workspace.permissions.includes("read"),
    );
    return workspaces.length ? [{ ...tenant, workspaces }] : [];
  });
}

export function resolveWorkspaceScope(tenants: readonly TenantGrant[], current?: WorkspaceScope): WorkspaceScope | undefined {
  const tenant = tenants.find(({ id }) => id === current?.tenantId) ?? tenants[0];
  if (!tenant) return undefined;
  if (current?.tenantId === tenant.id && tenant.workspaces.some(({ id }) => id === current.workspaceId)) return current;
  return { tenantId: tenant.id, workspaceId: tenant.workspaces[0]?.id ?? "" };
}

export function resolveProductScope(access: WorkspaceAccess, product: WorkspaceArea | null, current?: WorkspaceScope) {
  return resolveWorkspaceScope(accessibleTenants(access, product), current);
}

export function hasWorkspacePermission(
  access: WorkspaceAccess,
  product: WorkspaceProduct,
  scope: WorkspaceScope | undefined,
  permission: WorkspacePermission = "read",
) {
  const tenant = access.tenants.find(({ id }) => id === scope?.tenantId);
  if (!tenant) return false;
  if (product === "directory") {
    return tenant.directory && tenant.tenantPermissions.includes("read") && tenant.tenantPermissions.includes(permission);
  }
  if (productScopeMode(product) === "tenant") {
    return tenant.tenantProducts.includes(product) && tenant.tenantPermissions.includes("read") && tenant.tenantPermissions.includes(permission);
  }
  const workspace = tenant.workspaces.find(({ id }) => id === scope?.workspaceId);
  return Boolean(workspace?.products.includes(product) && workspace.permissions.includes("read") && workspace.permissions.includes(permission));
}

export function canReadDiagnostics(
  access: WorkspaceAccess,
  scope: WorkspaceScope | undefined,
  enabled: readonly WorkspaceProduct[],
) {
  return enabled.includes("eval") && hasWorkspacePermission(access, "eval", scope, "view_connect_requests");
}

export function canManageTenantAgents(access: WorkspaceAccess, tenantId?: string) {
  return access.tenants.some((tenant) => tenant.id === tenantId && tenant.tenantProducts.includes("works") &&
    tenant.tenantPermissions.includes("read") && tenant.tenantPermissions.includes("manage_agents"));
}
