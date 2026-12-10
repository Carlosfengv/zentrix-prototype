import { describe, expect, it } from "vitest";
import { accessibleProductPages, accessibleProductSections, marketProductsPage, productAccess, productPages } from "../src/features/workspace/workspace-products";
import { accessibleTenants, canAccessOps, canImpersonateTenant, productScopeMode, resolveWorkspaceScope } from "../src/features/workspace/workspace-scope";
import { resolveWorkspaceSlots } from "../src/features/workspace/workspace-slots";
import { accountAccess, mockAccountById } from "../src/server/mock/accounts";

const superAdmin = accountAccess(mockAccountById("carlos")!);
const platformOps = accountAccess(mockAccountById("platform-ops")!);
const stellar = accountAccess(mockAccountById("stellar-admin")!);
const polaris = accountAccess(mockAccountById("polaris-admin")!);
const member = accountAccess(mockAccountById("stellar-user")!);

describe("workspace product access", () => {
  it("offers unactivated SaaS products and moves trial products into the workspace", () => {
    expect(productAccess("saas", [])).toEqual({
      enabled: ["works", "connect", "eval"],
      available: ["shield", "directory"],
    });
    expect(productAccess("saas", ["shield", "shield"])).toEqual({
      enabled: ["works", "connect", "eval", "shield"],
      available: ["directory"],
    });
  });

  it("restricts private deployments to the license even when trial state exists", () => {
    expect(productAccess("private", ["eval"])).toEqual({
      enabled: ["works", "connect", "shield", "directory"],
      available: [],
    });
  });

  it("offers product management in the application center", () => {
    expect(productPages("market")).toContain(marketProductsPage);
  });

  it("uses the same IM tools label in Works and Connect for admins and members", () => {
    const adminPages = accessibleProductPages(stellar, "works", stellar.defaultScope).map(({ label }) => label);
    const memberPages = accessibleProductPages(member, "works", member.defaultScope).map(({ label }) => label);

    for (const pages of [adminPages, memberPages]) {
      const agentsIndex = pages.indexOf("智能体");
      expect(pages.slice(agentsIndex, agentsIndex + 3)).toEqual(["智能体", "定时任务", "文件空间"]);
    }
    expect(adminPages).not.toContain("智能体运营");
    const adminSections = accessibleProductSections(stellar, "works", stellar.defaultScope);
    expect(adminSections.find(({ label }) => label === "装配与任务")?.pages.map(({ label }) => label))
      .toEqual(["应用与技能", "Persona 模板", "IM 工具"]);
    expect(adminSections.some(({ label }) => label === "管理")).toBe(false);
    expect(memberPages).toContain("Persona 模板");
    expect(memberPages).toContain("IM 工具");
    expect(accessibleProductPages(stellar, "connect", stellar.defaultScope).map(({ label }) => label)).toContain("IM 工具");
    expect(accessibleProductPages(member, "connect", member.defaultScope).map(({ label }) => label)).toContain("IM 工具");
  });
});

describe("workspace scope", () => {
  it("enforces four-level scope modes across business and system apps", () => {
    expect(productScopeMode("works")).toBe("workspace");
    expect(productScopeMode("connect")).toBe("tenant");
    expect(productScopeMode("eval")).toBe("tenant");
    expect(productScopeMode("shield")).toBe("tenant");
    expect(productScopeMode("directory")).toBe("tenant");
    expect(productScopeMode("ops")).toBe("platform");
    expect(productScopeMode("market")).toBe("none");
  });

  it("carries the selected tenant and workspace between products that allow them", () => {
    const selected = { tenantId: "stellar", workspaceId: "design" };
    expect(resolveWorkspaceScope(accessibleTenants(stellar, "works"), selected)).toBe(selected);
    expect(resolveWorkspaceScope(accessibleTenants(stellar, "connect"), selected)).toBe(selected);
  });

  it("falls back to an allowed workspace in Works and to an authorized tenant in tenant-scoped products", () => {
    expect(resolveWorkspaceScope(accessibleTenants(stellar, "works"), { tenantId: "stellar", workspaceId: "quality" }))
      .toEqual({ tenantId: "stellar", workspaceId: "platform" });
    const connect = accessibleTenants(stellar, "connect");
    expect(connect.map(({ id }) => id)).toEqual(["stellar"]);
    expect(resolveWorkspaceScope(connect, { tenantId: "polaris", workspaceId: "research" }))
      .toEqual({ tenantId: "stellar", workspaceId: "platform" });
    expect(resolveWorkspaceScope([], { tenantId: "polaris", workspaceId: "research" })).toBeUndefined();
  });

  it("authorizes Directory by tenant independently of Workspace and keeps market/ops global", () => {
    expect(accessibleTenants(member, "directory")).toEqual([]);
    expect(accessibleTenants(superAdmin, "market")).toEqual([]);
    expect(accessibleTenants(superAdmin, "ops")).toEqual([]);
    expect(accessibleTenants(superAdmin, "directory").map(({ id }) => id)).toEqual(["stellar", "polaris"]);
    expect(accessibleProductPages(stellar, "directory", { tenantId: "stellar", workspaceId: "quality" }).map(({ id }) => id))
      .toEqual(["directory-overview", "organization", "teams", "identity-providers", "roles", "approvals", "tenant-settings"]);
    expect(accessibleProductPages(stellar, "directory", polaris.defaultScope)).toEqual([]);
  });

  it("gates Zentrix Ops pages and tenant impersonation by platform permission domains", () => {
    expect(canAccessOps(superAdmin)).toBe(true);
    expect(canAccessOps(platformOps)).toBe(true);
    expect(canAccessOps(stellar)).toBe(false);
    expect(canAccessOps(member)).toBe(false);

    expect(canImpersonateTenant(superAdmin)).toBe(true);
    expect(canImpersonateTenant(platformOps)).toBe(false);
    expect(canImpersonateTenant(stellar)).toBe(false);

    const superOpsPages = accessibleProductPages(superAdmin, "ops").map(({ id }) => id);
    const opsOnlyPages = accessibleProductPages(platformOps, "ops").map(({ id }) => id);
    expect(superOpsPages).toEqual(expect.arrayContaining(["ops-overview", "ops-tenants", "ops-gateway", "ops-security", "ops-accounts"]));
    expect(opsOnlyPages).toEqual(expect.arrayContaining(["ops-overview", "ops-gateway", "ops-security"]));
    expect(opsOnlyPages).not.toContain("ops-tenants");
    expect(opsOnlyPages).not.toContain("ops-accounts");
  });

  it("uses tenant permissions for Connect/Eval navigation across accounts and tenants", () => {
    const adminPages = accessibleProductPages(stellar, "connect", stellar.defaultScope).map(({ id }) => id);
    const memberPages = accessibleProductPages(member, "connect", stellar.defaultScope).map(({ id }) => id);
    expect(adminPages).toContain("connect-keys");
    expect(adminPages).toContain("routing");
    expect(adminPages).toContain("connect-requests");
    expect(memberPages).toEqual(["connect-requests", "connect-models", "connect-keys", "mcp", "connect-assets", "connect-enterprise-channels"]);
    expect(adminPages).toEqual(expect.arrayContaining(["connect-models", "connect-assets", "mcp"]));
    expect(accessibleProductSections(member, "connect", stellar.defaultScope)).toEqual(
      accessibleProductSections(stellar, "connect", stellar.defaultScope)
        .map((section) => ({ ...section, pages: section.pages.filter(({ id }) => memberPages.includes(id)) }))
        .filter(({ pages }) => pages.length > 0),
    );

    const stellarEval = accessibleProductPages(stellar, "eval", stellar.defaultScope).map(({ id }) => id);
    const polarisEval = accessibleProductPages(polaris, "eval", polaris.defaultScope).map(({ id }) => id);
    const memberEval = accessibleProductPages(member, "eval", stellar.defaultScope).map(({ id }) => id);
    expect(stellarEval).toContain("sessions");
    expect(stellarEval).toContain("gateway-requests");
    expect(stellarEval).toContain("eval-reports");
    expect(stellarEval).toContain("collector");
    expect(memberEval).toEqual(["eval-reports"]);
    expect(stellarEval).toEqual(polarisEval);
    expect(adminPages).toEqual(accessibleProductPages(polaris, "connect", polaris.defaultScope).map(({ id }) => id));
  });
});

describe("workspace extension slots", () => {
  it("requires a product entitlement even when a component is explicitly enabled", () => {
    const saas = productAccess("saas", []).enabled;
    const privateProducts = productAccess("private", []).enabled;
    expect(resolveWorkspaceSlots(saas, { "shield-guardrail": true })["flow.canvas.action_nodes"]).toEqual([]);
    expect(resolveWorkspaceSlots(privateProducts, { "agent-eval": true })["zenova.agent.detail_tabs"]).toEqual(["agent-files", "agent-mcp", "agent-skills"]);
  });

  it("withdraws individual contributions without affecting other slots or tabs", () => {
    const products = productAccess("saas", ["shield"]).enabled;
    expect(resolveWorkspaceSlots(products, {})).toEqual({
      "global.context.slide_drawer": true,
      "flow.canvas.action_nodes": ["shield-guardrail"],
      "flow.policy.condition_dimensions": [],
      "zenova.agent.detail_tabs": ["agent-files", "agent-mcp", "agent-skills", "agent-eval"],
      "workspace.detail.tabs": ["workspace-agents"],
      "skill.candidate.draft_source": true,
    });
    expect(resolveWorkspaceSlots(products, { trace: false, "shield-guardrail": false, "agent-mcp": false })).toEqual({
      "global.context.slide_drawer": false,
      "flow.canvas.action_nodes": [],
      "flow.policy.condition_dimensions": [],
      "zenova.agent.detail_tabs": ["agent-files", "agent-skills", "agent-eval"],
      "workspace.detail.tabs": ["workspace-agents"],
      "skill.candidate.draft_source": true,
    });
  });
});
