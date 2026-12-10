import {
  chartBlockSchema, formatEvalMetric, kpiBlockSchema,
  type EvalChartDatasetRef, type EvalReportDatasetResponse, type EvalReportQueryParams,
} from "@/lib/api/eval-reports";

const metricLabels = new Map(Object.entries({
  totalRequests: "总调用量", successCount: "成功数", errorCount: "失败数", degradedCount: "降级数",
  successRate: "成功率", errorRate: "失败率", degradedRate: "降级率", avgDurationMs: "平均耗时",
  p95DurationMs: "P95 延迟", avgTtftMs: "平均首字延迟", totalInputTokens: "输入 Tokens",
  totalOutputTokens: "输出 Tokens", totalTokens: "总 Tokens", totalCostUsd: "总费用",
  requests: "调用量", errors: "失败数", degraded: "降级数", costUsd: "预估费用", count: "次数", share: "占比",
}));

const chartDimensions: Record<EvalChartDatasetRef, { title: string; keys: string[] }> = {
  trend_by_day: { title: "每日趋势", keys: ["label", "bucket", "timestamp"] },
  by_model: { title: "模型对比", keys: ["model", "provider"] },
  by_workspace: { title: "工作空间对比", keys: ["label", "workspaceId"] },
  by_agent: { title: "智能体对比", keys: ["agentName", "source"] },
  errors_by_code: { title: "错误码分布", keys: ["label", "code"] },
};

// Old and manually edited revisions store rendered prose next to chart definitions.
// Carry over the structural settings and supply labels and values from the viewer's scope.
export function liveReportContent(title: string, markdown: string, data: EvalReportDatasetResponse, scopeLabel: string) {
  const { overview } = data.datasets;
  const summary = `共 ${overview.totalRequests} 条调用，成功 ${overview.successCount} 条，失败 ${overview.errorCount} 条，预估费用 ${formatEvalMetric(overview.totalCostUsd, "usd")}`;
  const sections = [`# ${title}`, `> 数据口径：${scopeLabel}`, overview.totalRequests ? summary : "当前权限和筛选范围内没有匹配的调用。"];
  let blockIndex = 0;
  for (const [, kind, raw] of markdown.matchAll(/^`{3}(chart|kpi)[ \t]*\r?\n([\s\S]*?)^`{3}[ \t]*\r?$/gm)) {
    let value: unknown;
    try { value = JSON.parse(raw); } catch { continue; }
    const id = `${kind}-${++blockIndex}`;
    if (kind === "kpi") {
      const parsed = kpiBlockSchema.safeParse(value);
      if (!parsed.success) continue;
      const items = parsed.data.items.map((item) => ({ ...item, label: metricLabels.get(item.key)! }));
      sections.push(`\`\`\`kpi\n${JSON.stringify({ id, datasetRef: "overview", items }, null, 2)}\n\`\`\``);
    } else {
      const parsed = chartBlockSchema.safeParse(value);
      if (!parsed.success) continue;
      const { datasetRef, type, orientation, stacked, height, xKey } = parsed.data;
      const dimension = chartDimensions[datasetRef];
      const series = parsed.data.series.flatMap(({ key, format }) => {
        const label = metricLabels.get(key);
        return label ? [{ key, label, format }] : [];
      });
      if (!series.length) continue;
      const chartTitle = `${dimension.title} · ${series.map(({ label }) => label).join("、")}`;
      const spec = { id, type, title: chartTitle, datasetRef, xKey: dimension.keys.includes(xKey) ? xKey : dimension.keys[0], series, orientation, stacked, height };
      sections.push(`## ${dimension.title}`, `\`\`\`chart\n${JSON.stringify(spec, null, 2)}\n\`\`\``);
    }
  }
  return { summary, markdown: sections.join("\n\n") };
}

export function viewerQueryParams(params: EvalReportQueryParams, data: EvalReportDatasetResponse): EvalReportQueryParams {
  const { allowedWorkspaces, availableModels, availableProviders } = data.scopeSummary;
  const visibleIds = new Set(data.rows.map(({ id }) => id));
  const selectedIds = params.selectedIds.filter((id) => visibleIds.has(id));
  const workspaceId = allowedWorkspaces.some(({ id }) => id === params.workspaceId) || data.rows.some((row) => row.workspaceId === params.workspaceId)
    ? params.workspaceId : "all";
  const model = availableModels.includes(params.model) ? params.model : "all";
  const provider = availableProviders.includes(params.provider) ? params.provider : "all";
  const search = data.rows.length ? params.search : "";
  const hiddenFilter = workspaceId !== params.workspaceId || model !== params.model || provider !== params.provider || search !== params.search;
  return {
    ...params, workspaceId, model, provider, search, selectedIds,
    selectionOnly: params.selectionOnly || (params.selectedIds.length > 0 && !selectedIds.length) || hiddenFilter,
  };
}
