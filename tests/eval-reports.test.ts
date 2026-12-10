import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET, POST, PATCH, DELETE } from "@/app/api/v1/[...path]/route";
import type { EvalReport, EvalReportDatasetResponse, EvalReportSummary } from "@/lib/api/eval-reports";
import { defaultEvalReportQueryParams } from "@/lib/api/eval-reports";
import { exportReportMarkdownWithTables } from "@/features/eval/reports/eval-report-renderer";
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

async function reportData<T = EvalReport>(cookie: string, path: string, method = "GET", body?: unknown, query = ""): Promise<T> {
  const response = await call(path, method, body, query, cookie);
  expect(response.status).toBe(200);
  return (await response.json()).data;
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

  it("renders live detail, list, export and copy from the recipient's data and chart settings", async () => {
    const [admin, designer] = await Promise.all([signIn("stellar-admin"), signIn("stellar-designer")]);
    const params = { ...defaultEvalReportQueryParams, timeRange: "all" };
    const personal = await reportData<EvalReportDatasetResponse>(designer, "eval/report-dataset", "GET", undefined, "timeRange=all");
    const tenant = await reportData<EvalReportDatasetResponse>(admin, "eval/report-dataset", "GET", undefined, "timeRange=all");
    const privateRow = tenant.rows.find((row) => row.ownerId === "stellar-admin")!;
    const { id } = await reportData(admin, "eval/reports", "POST", { title: "质量周报" });
    const path = `eval/reports/${id}`;
    const generated = await reportData(admin, `${path}/generate`, "POST", { prompt: "仅供创建人的提问", queryParams: params });
    const chart = {
      id: "author-chart", type: "pie", title: "内部统计", subtitle: "仅供创建人的说明",
      datasetRef: "by_workspace", xKey: "label", series: [{ key: "requests", label: "内部统计" }],
    };
    const edited = await reportData(admin, `${path}/revisions`, "POST", {
      markdown: `租户调用数为 ${tenant.rows.length}\n\n\`\`\`chart\n${JSON.stringify(chart)}\n\`\`\``, summary: "内部统计",
    });
    await reportData(admin, `${path}/share`, "PATCH", { enabled: true, mode: "live", audience: "tenant" });
    const view = await reportData(designer, path);
    const [revision] = view.revisions;
    expect(view.revisions).toHaveLength(1);
    expect(view.messages).toEqual([]);
    expect(revision.id).toBe(edited.activeRevisionId);
    expect(revision.datasets).toEqual(personal.datasets);
    expect(view.effectiveDatasets).toEqual(personal.datasets);
    expect(revision.markdown).toContain(`共 ${personal.rows.length} 条调用`);
    expect(revision.markdown).toContain('"type": "pie"');
    expect(revision.scopeLabel).toContain("本人调用");
    const exported = exportReportMarkdownWithTables(revision.markdown, revision.datasets);
    expect(exported).toContain(`| 设计协作 | ${personal.rows.length} |`);
    const hub = await reportData<EvalReportSummary[]>(designer, "eval/reports");
    const entry = hub.find((r) => r.id === id)!;
    const copy = await reportData(designer, `${path}/duplicate`, "POST");
    expect(copy.revisions[0]).toMatchObject({ markdown: revision.markdown, datasets: personal.datasets });
    const visible = JSON.stringify([view, entry, exported, copy]);
    for (const field of ["内部统计", "仅供创建人", "租户调用数为", generated.activeRevisionId, "author-chart"]) {
      expect(visible).not.toContain(field);
    }
    const owner = await reportData(admin, path);
    expect(owner.revisions).toHaveLength(2);
    expect(owner.messages).toHaveLength(2);

    await reportData(admin, path, "PATCH", { queryParams: { ...params, selectedIds: [privateRow.id] } });
    const empty = await reportData(designer, path);
    expect(empty.revisions[0].datasets.overview.totalRequests).toBe(0);
    expect(empty.revisions[0].markdown).toContain("没有匹配的调用");
    expect(empty.queryParams).toMatchObject({ selectedIds: [], selectionOnly: true });
    expect(JSON.stringify(empty)).not.toContain(privateRow.id);
    const emptyCopy = await reportData(designer, `${path}/duplicate`, "POST");
    expect((await call(`eval/reports/${emptyCopy.id}/generate`, "POST", {
      prompt: "重新统计", queryParams: emptyCopy.queryParams,
    }, "", designer)).status).toBe(400);
  });

  it("pins the shared snapshot across later edits, the hub, exported Markdown and a personal copy", async () => {
    const [admin, designer] = await Promise.all([signIn("stellar-admin"), signIn("stellar-designer")]);
    const { id } = await reportData(admin, "eval/reports", "POST", {});
    const path = `eval/reports/${id}`;
    const share = { enabled: true, mode: "snapshot", audience: "tenant" };
    expect((await call(`${path}/share`, "PATCH", share, "", admin)).status).toBe(400);
    const tenant = await reportData<EvalReportDatasetResponse>(admin, "eval/report-dataset", "GET", undefined, "timeRange=all");
    const selectedId = tenant.rows.find((row) => row.ownerId === "stellar-admin")!.id;
    const first = await reportData(admin, `${path}/generate`, "POST", {
      prompt: "生成成本周报", queryParams: { timeRange: "all", selectedIds: [selectedId] },
    });
    const pinned = first.revisions[0];
    await reportData(admin, `${path}/share`, "PATCH", { ...share, snapshotRevisionId: pinned.id });
    const next = await reportData(admin, `${path}/revisions`, "POST", {
      title: "尚未分享的标题", summary: "尚未分享的摘要", markdown: "# 尚未分享的正文", queryParams: { status: "failed" },
    });
    expect((await call(`${path}/share`, "PATCH", { ...share, snapshotRevisionId: "missing" }, "", admin)).status).toBe(400);
    const snapshot = await reportData(designer, path);
    const hub = await reportData<EvalReportSummary[]>(designer, "eval/reports");
    const entry = hub.find((r) => r.id === id)!;
    const copy = await reportData(designer, `${path}/duplicate`, "POST");
    expect(snapshot).toMatchObject({ title: pinned.title, activeRevisionId: pinned.id, messages: [], effectiveDatasets: pinned.datasets });
    expect(snapshot.revisions).toHaveLength(1);
    expect(snapshot.revisions[0]).toMatchObject({ id: pinned.id, markdown: pinned.markdown, datasets: pinned.datasets });
    expect(snapshot.revisions[0]).not.toHaveProperty("messageId");
    expect(entry).toMatchObject({ title: pinned.title, revisionCount: 1, latestVersion: 1, latestSummary: pinned.summary });
    expect(copy.revisions[0]).toMatchObject({ markdown: pinned.markdown, datasets: pinned.datasets, scopeLabel: pinned.scopeLabel });
    expect(copy.queryParams.timeRange).toBe("all");
    const exported = exportReportMarkdownWithTables(snapshot.revisions[0].markdown, snapshot.revisions[0].datasets);
    expect(exported).toBe(exportReportMarkdownWithTables(pinned.markdown, pinned.datasets));
    expect(JSON.stringify([snapshot, entry, copy, exported])).not.toContain("尚未分享");
    expect(JSON.stringify([snapshot, copy])).not.toContain(selectedId);
    expect(JSON.stringify(snapshot)).not.toContain(next.activeRevisionId);
    await reportData(admin, `${path}/share`, "PATCH", { ...share, enabled: false, audience: "private" });
    expect((await call(path, "GET", undefined, "", designer)).status).toBe(403);
    expect((await call(`${path}/duplicate`, "POST", undefined, "", designer)).status).toBe(403);
  });

  it("freezes the displayed aggregates when publishing a seeded report as a snapshot", async () => {
    const [admin, designer] = await Promise.all([signIn("stellar-admin"), signIn("stellar-designer")]);
    const path = "eval/reports/rep-stellar-weekly-gateway";
    const preview = await reportData(admin, path);
    expect(preview.effectiveDatasets).toBeDefined();
    await reportData(admin, `${path}/share`, "PATCH", {
      enabled: true, mode: "snapshot", audience: "tenant", snapshotRevisionId: preview.activeRevisionId,
    });
    const snapshot = await reportData(designer, path);
    expect(snapshot.revisions[0].datasets).toEqual(preview.effectiveDatasets);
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
