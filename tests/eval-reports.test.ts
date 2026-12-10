import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET, POST, PATCH, DELETE } from "@/app/api/v1/[...path]/route";
import type { EvalReport, EvalReportDatasetResponse, EvalReportSummary } from "@/lib/api/eval-reports";
import { mockAccountById } from "@/server/mock/accounts";
import { mockLoginPassword } from "@/server/mock/local-config";

const tempDir = mkdtempSync(join(tmpdir(), "zentrix-eval-reports-"));
const dbPath = join(tempDir, "test.sqlite");
const state = globalThis as typeof globalThis & { zentrixMockDatabase?: { close: () => void } };

async function call(path: string, method = "GET", body?: unknown, query = "", cookie = "") {
  const url = `http://127.0.0.1:3000/api/v1/${path}${query ? `?${query}` : ""}`;
  const headers: Record<string, string> = {};
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers["content-type"] = "application/json";
  const request = new Request(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const handler = method === "POST" ? POST : method === "PATCH" ? PATCH : method === "DELETE" ? DELETE : GET;
  return handler(request, { params: Promise.resolve({ path: path.split("/") }) });
}

async function signIn(accountId: string) {
  const email = mockAccountById(accountId)!.email;
  const response = await call("auth/login", "POST", { email, password: mockLoginPassword() });
  expect(response.status).toBe(200);
  const cookie = response.headers.get("set-cookie")?.split(";")[0] ?? "";
  expect(cookie).toContain("zentrix_mock_session=");
  return cookie;
}

describe("eval conversational reports API", () => {
  beforeAll(() => {
    vi.stubEnv("MOCK_DATABASE_PATH", dbPath);
    state.zentrixMockDatabase?.close();
    delete state.zentrixMockDatabase;
  });

  afterAll(() => {
    state.zentrixMockDatabase?.close();
    delete state.zentrixMockDatabase;
    rmSync(tempDir, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  it("enforces role-based data boundaries across tenant admin, regular members, and cross-tenant admins", async () => {
    const [admin, member, designer, polaris] = await Promise.all([
      signIn("stellar-admin"),
      signIn("stellar-user"),
      signIn("stellar-designer"),
      signIn("polaris-admin"),
    ]);

    const adminRes = await call("eval/report-dataset", "GET", undefined, "tenantId=stellar&timeRange=all", admin);
    expect(adminRes.status).toBe(200);
    const adminData: EvalReportDatasetResponse = (await adminRes.json()).data;
    expect(adminData.scopeSummary.mode).toBe("tenant");
    expect(adminData.scopeSummary.canViewTraces).toBe(true);
    expect(adminData.scopeSummary.canShareTenant).toBe(true);
    expect(adminData.rows.length).toBeGreaterThan(100);

    const memberRes = await call("eval/report-dataset", "GET", undefined, "tenantId=stellar&timeRange=all", member);
    expect(memberRes.status).toBe(200);
    const memberData: EvalReportDatasetResponse = (await memberRes.json()).data;
    expect(memberData.scopeSummary.mode).toBe("personal");
    expect(memberData.scopeSummary.canViewTraces).toBe(false);
    expect(memberData.scopeSummary.canShareTenant).toBe(false);
    expect(memberData.rows.length).toBeGreaterThan(0);
    expect(memberData.rows.every((row) => row.ownerId === "stellar-user")).toBe(true);

    const designerRes = await call("eval/report-dataset", "GET", undefined, "tenantId=stellar&timeRange=all", designer);
    expect(designerRes.status).toBe(200);
    const designerData: EvalReportDatasetResponse = (await designerRes.json()).data;
    expect(designerData.scopeSummary.mode).toBe("personal");
    expect(designerData.rows.length).toBe(16);
    expect(designerData.rows.every((row) => row.ownerId === "stellar-designer" && row.workspaceId === "design")).toBe(true);

    // Cross-tenant access must be rejected
    expect((await call("eval/report-dataset", "GET", undefined, "tenantId=stellar", polaris)).status).toBe(403);
    // Private deployment without Eval license must be rejected
    expect((await call("eval/report-dataset", "GET", undefined, "deployment=private", admin)).status).toBe(403);
    // Regular member still cannot read tenant-wide eval traces
    expect((await call("eval/requests", "GET", undefined, "tenantId=stellar", member)).status).toBe(403);
  });

  it("supports report generation, block-targeted revision, manual save, restore, and permission-scoped sharing", async () => {
    const [admin, member, designer] = await Promise.all([
      signIn("stellar-admin"),
      signIn("stellar-user"),
      signIn("stellar-designer"),
    ]);

    // 1. Member creates a personal report and generates v1
    const createdRes = await call("eval/reports", "POST", { title: "成员自查报表" }, "tenantId=stellar", member);
    expect(createdRes.status).toBe(200);
    const created: EvalReport = (await createdRes.json()).data;
    expect(created.isOwner).toBe(true);
    expect(created.canShareTenant).toBe(false);

    const gen1Res = await call(
      `eval/reports/${created.id}/generate`,
      "POST",
      { prompt: "生成近 7 天模型成本与延迟周报", queryParams: { timeRange: "7d" } },
      "tenantId=stellar",
      member,
    );
    expect(gen1Res.status).toBe(200);
    const gen1: EvalReport = (await gen1Res.json()).data;
    expect(gen1.revisions).toHaveLength(1);
    expect(gen1.revisions[0].version).toBe(1);
    expect(gen1.revisions[0].markdown).toContain("```chart");
    expect(gen1.revisions[0].markdown).toContain("```kpi");
    expect(gen1.messages).toHaveLength(2);

    // 2. Member modifies chart via targeted prompt -> v2
    const gen2Res = await call(
      `eval/reports/${created.id}/generate`,
      "POST",
      {
        prompt: "把第一张图改为按工作空间分组的饼图并补充优化建议",
        queryParams: { timeRange: "7d" },
        referencedBlockId: "chart-cost-by-model",
      },
      "tenantId=stellar",
      member,
    );
    expect(gen2Res.status).toBe(200);
    const gen2: EvalReport = (await gen2Res.json()).data;
    expect(gen2.revisions).toHaveLength(2);
    expect(gen2.revisions[1].version).toBe(2);
    expect(gen2.revisions[1].markdown).toContain('"datasetRef": "by_workspace"');
    expect(gen2.revisions[1].markdown).toContain('"type": "pie"');
    expect(gen2.revisions[1].markdown).toContain("补充行动清单");

    // 3. Manual edit -> v3, then restore v1 -> v4 (preserves full history)
    const manualRes = await call(
      `eval/reports/${created.id}/revisions`,
      "POST",
      { markdown: `${gen2.revisions[1].markdown}\n\n### 手动补充批注\n已同步周会。`, summary: "增加周会批注" },
      "tenantId=stellar",
      member,
    );
    expect(manualRes.status).toBe(200);
    const manual: EvalReport = (await manualRes.json()).data;
    expect(manual.revisions).toHaveLength(3);
    expect(manual.revisions[2].source).toBe("manual");

    const restoreRes = await call(
      `eval/reports/${created.id}/restore`,
      "POST",
      { revisionId: gen1.revisions[0].id },
      "tenantId=stellar",
      member,
    );
    expect(restoreRes.status).toBe(200);
    const restored: EvalReport = (await restoreRes.json()).data;
    expect(restored.revisions).toHaveLength(4);
    expect(restored.revisions[3].source).toBe("restore");
    expect(restored.revisions[3].markdown).toBe(gen1.revisions[0].markdown);

    // 4. Member cannot share to whole tenant, but can share to authorized workspace
    const forbiddenShare = await call(
      `eval/reports/${created.id}/share`,
      "PATCH",
      { enabled: true, mode: "snapshot", audience: "tenant" },
      "tenantId=stellar",
      member,
    );
    expect(forbiddenShare.status).toBe(403);

    // Designer cannot view private report before sharing
    expect((await call(`eval/reports/${created.id}`, "GET", undefined, "tenantId=stellar", designer)).status).toBe(403);

    // Share as live view to design workspace -> designer opens and gets recalculated personal datasets
    const liveShare = await call(
      `eval/reports/${created.id}/share`,
      "PATCH",
      { enabled: true, mode: "live", audience: "workspaces", workspaceIds: ["design"] },
      "tenantId=stellar",
      member,
    );
    expect(liveShare.status).toBe(200);

    const designerViewRes = await call(`eval/reports/${created.id}`, "GET", undefined, "tenantId=stellar", designer);
    expect(designerViewRes.status).toBe(200);
    const designerView: EvalReport = (await designerViewRes.json()).data;
    expect(designerView.canEdit).toBe(false);
    expect(designerView.viewerMode).toBe("live");
    expect(designerView.viewerNotice).toContain("动态权限视图");
    expect(designerView.effectiveDatasets?.overview.totalRequests).toBeLessThanOrEqual(16);

    // Designer can duplicate the shared report into their own editable copy
    const dupRes = await call(`eval/reports/${created.id}/duplicate`, "POST", undefined, "tenantId=stellar", designer);
    expect(dupRes.status).toBe(200);
    const dup: EvalReport = (await dupRes.json()).data;
    expect(dup.isOwner).toBe(true);
    expect(dup.canEdit).toBe(true);

    // Readonly scenario blocks write operations
    expect((await call(`eval/reports/${created.id}`, "PATCH", { title: "Blocked" }, "tenantId=stellar&scenario=readonly", member)).status).toBe(403);

    // Empty scenario returns empty reports list
    const emptyList: EvalReportSummary[] = (await (await call("eval/reports", "GET", undefined, "tenantId=stellar&scenario=empty", admin)).json()).data;
    expect(emptyList).toEqual([]);

    // Delete personal report
    expect((await call(`eval/reports/${created.id}`, "DELETE", undefined, "tenantId=stellar", member)).status).toBe(200);
  });
});
