import type { WorkspaceProduct } from "@/features/workspace/workspace-products";
import type { MockAccount, PlatformDomain, TenantGrant, WorkspaceAccess, WorkspaceGrant, WorkspacePermission } from "@/features/workspace/workspace-scope";

const allProducts: readonly WorkspaceProduct[] = ["works", "connect", "eval", "shield", "directory"];
const allPermissions: readonly WorkspacePermission[] = [
  "read",
  "write",
  "manage_mcp",
  "manage_skills",
  "invoke_models",
  "manage_models",
  "manage_keys",
  "view_connect_requests",
  "manage_routing",
  "manage_policies",
  "manage_collector",
  "manage_agents",
  "manage_directory",
];
const usePermissions: readonly WorkspacePermission[] = ["read", "write", "invoke_models"];
const everydayProducts: readonly WorkspaceProduct[] = ["works", "connect", "eval"];
const allPlatformDomains: readonly PlatformDomain[] = ["operations", "config", "audit", "governance"];
const opsOnlyDomains: readonly PlatformDomain[] = ["operations", "config"];

const stellar: TenantGrant = {
  id: "stellar",
  label: "恒星科技",
  monogram: "恒",
  directory: true,
  tenantProducts: allProducts,
  tenantPermissions: allPermissions,
  workspaces: [
    { id: "platform", label: "平台工程", monogram: "平", role: "admin", roleLabel: "管理员", permissions: allPermissions, products: allProducts },
    { id: "design", label: "设计协作", monogram: "设", role: "member", roleLabel: "开发者", permissions: usePermissions, products: everydayProducts },
    { id: "quality", label: "质量实验室", monogram: "质", role: "auditor", roleLabel: "质量审计", permissions: ["read"], products: ["eval", "shield"] },
  ],
};

const polaris: TenantGrant = {
  id: "polaris",
  label: "北辰实验室",
  monogram: "北",
  directory: true,
  tenantProducts: allProducts,
  tenantPermissions: allPermissions,
  workspaces: [
    { id: "research", label: "研发沙盒", monogram: "研", role: "admin", roleLabel: "空间负责人", permissions: allPermissions, products: allProducts },
    { id: "experiments", label: "评测实验", monogram: "评", role: "member", roleLabel: "评测成员", permissions: usePermissions, products: ["eval"] },
  ],
};

export const demoTenants = [stellar, polaris];
export const mockAccounts = [
  { id: "carlos", displayName: "Carlos", email: "carlos@zentrix.dev", avatarLabel: "C", role: "super_admin", platformDomains: allPlatformDomains },
  { id: "platform-ops", displayName: "平台运维员", email: "ops@zentrix.dev", avatarLabel: "运", role: "platform_ops", platformDomains: opsOnlyDomains },
  { id: "stellar-admin", displayName: "恒星管理员", email: "admin@stellar.example", avatarLabel: "恒", role: "tenant_admin", tenantLabel: stellar.label },
  { id: "polaris-admin", displayName: "北辰管理员", email: "admin@polaris.example", avatarLabel: "北", role: "tenant_admin", tenantLabel: polaris.label },
  { id: "stellar-user", displayName: "恒星普通用户", email: "member@stellar.example", avatarLabel: "员", role: "member", tenantLabel: stellar.label },
  { id: "stellar-designer", displayName: "恒星设计成员", email: "design@stellar.example", avatarLabel: "设", role: "member", tenantLabel: stellar.label },
] as const satisfies readonly MockAccount[];

export function mockAccountById(id: string) {
  return mockAccounts.find((account) => account.id === id);
}

export function accountAccess(account: MockAccount): WorkspaceAccess {
  const memberWorkspaces: WorkspaceGrant[] = stellar.workspaces.slice(0, 2)
    .filter((space) => account.id !== "stellar-designer" || space.id === "design").map((space) => ({
    ...space, role: "member", roleLabel: "开发者", products: everydayProducts, permissions: usePermissions,
  }));
  const tenants: TenantGrant[] = account.role === "super_admin"
    ? demoTenants.map((tenant) => ({
      ...tenant,
      tenantProducts: allProducts,
      tenantPermissions: allPermissions,
      workspaces: tenant.workspaces.map((space): WorkspaceGrant => ({
        ...space, role: "admin", roleLabel: "管理员", products: allProducts, permissions: allPermissions,
      })),
    }))
    : account.role === "platform_ops"
      ? []
      : account.id === "polaris-admin" ? [polaris]
      : account.role === "tenant_admin" ? [stellar]
      : [{ ...stellar, directory: false, tenantProducts: everydayProducts, tenantPermissions: usePermissions, workspaces: memberWorkspaces }];
  const tenant = tenants[0];
  return {
    account,
    tenants,
    defaultScope: tenant ? { tenantId: tenant.id, workspaceId: tenant.workspaces[0]?.id ?? "" } : { tenantId: "", workspaceId: "" },
  };
}

export function memberIdForAccount(id: string) {
  return `account-${id}`;
}
