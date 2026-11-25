import { describe, expect, it } from "vitest";
import { accessibleProductPages, marketProductsPage, productAccess, productPages } from "../src/features/workspace/workspace-products";
import { accessibleTenants, productScopeMode, resolveWorkspaceScope } from "../src/features/workspace/workspace-scope";
import { resolveWorkspaceSlots } from "../src/features/workspace/workspace-slots";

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
});

describe("workspace scope", () => {
  it("carries the selected tenant and workspace between products that allow them", () => {
    const selected = { tenantId: "stellar", workspaceId: "design" };
    expect(resolveWorkspaceScope(accessibleTenants("works"), selected)).toBe(selected);
    expect(resolveWorkspaceScope(accessibleTenants("connect"), selected)).toBe(selected);
  });

  it("uses another allowed workspace in the same tenant before falling back to another tenant", () => {
    expect(resolveWorkspaceScope(accessibleTenants("eval"), { tenantId: "stellar", workspaceId: "design" }))
      .toEqual({ tenantId: "stellar", workspaceId: "platform" });
    const connect = accessibleTenants("connect");
    expect(connect.map(({ id }) => id)).toEqual(["stellar"]);
    expect(resolveWorkspaceScope(connect, { tenantId: "polaris", workspaceId: "research" }))
      .toEqual({ tenantId: "stellar", workspaceId: "platform" });
    expect(resolveWorkspaceScope([], { tenantId: "polaris", workspaceId: "research" })).toBeUndefined();
  });

  it("hides tenant/workspace scope switcher for global control-plane products like IAM directory and market", () => {
    expect(productScopeMode("directory")).toBe("none");
    expect(productScopeMode("market")).toBe("none");
    expect(accessibleTenants("directory")).toEqual([]);
    expect(accessibleTenants("market")).toEqual([]);
    expect(accessibleTenants("eval", "tenant").map(({ id }) => id)).toEqual(["stellar", "polaris"]);
  });

  it("filters product navigation pages by workspace RBAC role and tenant subscription plan", () => {
    const adminPages = accessibleProductPages("connect", { tenantId: "stellar", workspaceId: "platform" }).map(({ id }) => id);
    const memberPages = accessibleProductPages("connect", { tenantId: "stellar", workspaceId: "design" }).map(({ id }) => id);
    expect(adminPages).toContain("connect-keys");
    expect(adminPages).toContain("routing");
    expect(adminPages).toContain("rule-templates");
    expect(memberPages).toContain("connect-models");
    expect(memberPages).not.toContain("connect-keys");
    expect(memberPages).not.toContain("routing");

    const enterpriseEval = accessibleProductPages("eval", { tenantId: "stellar", workspaceId: "platform" }).map(({ id }) => id);
    const auditorEval = accessibleProductPages("eval", { tenantId: "stellar", workspaceId: "quality" }).map(({ id }) => id);
    const starterEval = accessibleProductPages("eval", { tenantId: "polaris", workspaceId: "research" }).map(({ id }) => id);
    expect(enterpriseEval).toContain("eval-mcp");
    expect(enterpriseEval).toContain("collector");
    expect(auditorEval).toContain("eval-mcp");
    expect(auditorEval).not.toContain("collector");
    expect(starterEval).toContain("collector");
    expect(starterEval).not.toContain("eval-mcp");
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
      "zenova.agent.detail_tabs": ["agent-files", "agent-mcp", "agent-skills", "agent-eval"],
    });
    expect(resolveWorkspaceSlots(products, { trace: false, "shield-guardrail": false, "agent-mcp": false })).toEqual({
      "global.context.slide_drawer": false,
      "flow.canvas.action_nodes": [],
      "zenova.agent.detail_tabs": ["agent-files", "agent-skills", "agent-eval"],
    });
  });
});
