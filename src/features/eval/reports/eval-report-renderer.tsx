"use client";

import { displayValue } from "@/lib/display-value";
import { Children, isValidElement, useMemo, useState, type ReactNode } from "react";
import { curveLinear } from "@visx/curve";
import { Area, AreaChart } from "@/components/ui/area-chart";
import { Badge } from "@/components/ui/badge";
import { Bar, BarChart, BarXAxis } from "@/components/ui/bar-chart";
import { Button } from "@/components/ui/button";
import { ChartTooltip, Grid, TooltipContent, XAxis, YAxis } from "@/components/ui/chart-core";
import { chartColor, chartStatusColors } from "@/components/ui/chart-primitives";
import { DonutSummary } from "@/components/ui/chart-summary";
import { InlineNotice, InlineNoticeContent } from "@/components/ui/inline-notice";
import { Line, LineChart } from "@/components/ui/line-chart";
import { Markdown, type MarkdownComponents } from "@/components/ui/markdown";
import { MetricCard } from "@/components/ui/metric-card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  chartBlockSchema,
  formatEvalMetric,
  kpiBlockSchema,
  type EvalChartBlockSpec,
  type EvalKpiBlockSpec,
  type EvalMetricFormat,
  type EvalReportDatasetMap,
} from "@/lib/api/eval-reports";
import { cn } from "@/lib/utils";

const chartPalette = [chartColor(1), chartColor(2), chartColor(3), chartColor(4)];

function seriesColor(key: string, index: number, explicit?: string): string {
  if (explicit) return explicit;
  if (key === "errors" || key === "errorCount" || key === "errorRate") return chartStatusColors.danger;
  return chartPalette[index % chartPalette.length];
}

function chartTypeLabel(type: EvalChartBlockSpec["type"]): string {
  switch (type) {
    case "bar":
      return "柱状图";
    case "line":
      return "折线图";
    case "area":
      return "面积图";
    case "pie":
      return "占比图";
  }
}

function resolveDatasetRows(datasets: EvalReportDatasetMap, ref: EvalChartBlockSpec["datasetRef"]): Record<string, unknown>[] {
  const list = datasets[ref];
  return Array.isArray(list) ? (list as Record<string, unknown>[]) : [];
}

function numericValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function KpiBlockView({ spec, datasets }: { spec: EvalKpiBlockSpec; datasets: EvalReportDatasetMap }) {
  const overview = datasets.overview;
  return (
    <div
      data-slot="eval-report-kpi"
      data-block-id={spec.id}
      className="my-4 grid grid-cols-2 gap-3 sm:grid-cols-4"
    >
      {spec.items.map((item) => (
        <MetricCard
          key={item.key}
          label={item.label}
          value={formatEvalMetric(overview[item.key], item.format)}
          tone={item.tone ?? "default"}
          className="border border-border bg-surface-raised/60"
        />
      ))}
    </div>
  );
}

function ChartDataPreviewTable({
  spec,
  rows,
}: {
  spec: EvalChartBlockSpec;
  rows: Record<string, unknown>[];
}) {
  return (
    <div className="mt-3 border-t-hairline border-border pt-3">
      <Table variant="bordered" size="sm" containerClassName="w-full min-w-0">
        <TableHeader>
          <TableRow>
            <TableHead>维度</TableHead>
            {spec.series.map((s) => (
              <TableHead key={s.key} className="text-right">{s.label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, idx) => (
            <TableRow key={`${String(row[spec.xKey] ?? idx)}-${idx}`}>
              <TableCell className="font-medium">{String(displayValue(row[spec.xKey]))}</TableCell>
              {spec.series.map((s) => (
                <TableCell key={s.key} className="text-right tabular-nums">
                  {formatEvalMetric(row[s.key], s.format)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function ChartBlockView({
  spec,
  datasets,
  onReferenceBlock,
  readOnly,
}: {
  spec: EvalChartBlockSpec;
  datasets: EvalReportDatasetMap;
  onReferenceBlock?: (blockId: string, title: string) => void;
  readOnly?: boolean;
}) {
  const [showTable, setShowTable] = useState(false);
  const rows = useMemo(() => resolveDatasetRows(datasets, spec.datasetRef), [datasets, spec.datasetRef]);
  const primarySeries = spec.series[0];
  const primaryFormat: EvalMetricFormat = primarySeries?.format ?? "integer";
  const heightStyle = { height: `${spec.height ?? 240}px` };

  const formatAxis = (value: unknown) => {
    const num = typeof value === "number" && Number.isFinite(value) ? value : 0;
    return formatEvalMetric(num, primaryFormat);
  };

  // Build sequential timestamps for Line/Area charts when rows are categorical
  const timeSeriesData = useMemo(() => {
    const baseTs = Date.UTC(2026, 11, 1, 0, 0, 0);
    const stepMs = 86_400_000;
    return rows.map((row, index) => {
      const rawTs = typeof row.timestamp === "number" && Number.isFinite(row.timestamp)
        ? row.timestamp
        : baseTs + index * stepMs;
      const label = String(row[spec.xKey] ?? `#${index + 1}`);
      return {
        ...row,
        __xLabel: label,
        __ts: rawTs,
      };
    });
  }, [rows, spec.xKey]);

  const tsToLabel = useMemo(() => {
    const entries = timeSeriesData.map((item) => [item.__ts, item.__xLabel] as const);
    return (date: Date) => {
      const ms = date.getTime();
      let bestLabel = "";
      let bestDist = Infinity;
      for (const [ts, label] of entries) {
        const dist = Math.abs(ts - ms);
        if (dist < bestDist) {
          bestDist = dist;
          bestLabel = label;
        }
      }
      return bestLabel;
    };
  }, [timeSeriesData]);

  const pieSegments = useMemo(() => {
    if (!primarySeries) return [];
    return rows.map((row, index) => ({
      id: `${spec.id}-seg-${index}`,
      label: String(row[spec.xKey] ?? `项 ${index + 1}`),
      value: Math.max(0, numericValue(row[primarySeries.key])),
      color: seriesColor(primarySeries.key, index, primarySeries.color),
    }));
  }, [rows, spec.id, spec.xKey, primarySeries]);

  const pieTotal = useMemo(
    () => pieSegments.reduce((sum, seg) => sum + seg.value, 0),
    [pieSegments],
  );

  return (
    <section
      data-slot="eval-report-chart"
      data-block-id={spec.id}
      aria-label={spec.title}
      className="my-4 rounded-xl border border-border bg-surface-raised/50 p-4"
    >
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-body font-semibold text-fg-default">{spec.title}</h4>
            <Badge size="sm" variant="solid">{chartTypeLabel(spec.type)}</Badge>
          </div>
          {spec.subtitle && <p className="mt-0.5 text-label text-fg-muted">{spec.subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {!readOnly && onReferenceBlock && (
            <Button
              size="xs"
              variant="tertiary"
              type="button"
              onClick={() => onReferenceBlock(spec.id, spec.title)}
            >
              引用修改
            </Button>
          )}
          <Button
            size="xs"
            variant="ghost"
            type="button"
            aria-pressed={showTable}
            onClick={() => setShowTable((prev) => !prev)}
          >
            {showTable ? "收起数据" : "查看数据"}
          </Button>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-border text-label text-fg-subtle">
          当前筛选范围内暂无该维度数据
        </div>
      ) : spec.type === "pie" ? (
        <div className="flex flex-col items-center gap-4 py-2 sm:flex-row sm:items-center sm:justify-around">
          <DonutSummary
            segments={pieSegments}
            total={pieTotal}
            className="max-w-44 shrink-0"
            center={
              <>
                <span className="text-label text-fg-muted">总计</span>
                <span className="text-title font-semibold">{formatEvalMetric(pieTotal, primaryFormat)}</span>
              </>
            }
          />
          <div className="w-full max-w-xs space-y-2">
            {pieSegments.map((seg) => {
              const share = pieTotal > 0 ? seg.value / pieTotal : 0;
              return (
                <div key={seg.id} className="flex items-center justify-between gap-3 text-label">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: seg.color }} />
                    <span className="truncate text-fg-default">{seg.label}</span>
                  </span>
                  <span className="shrink-0 tabular-nums text-fg-muted">
                    {formatEvalMetric(seg.value, primaryFormat)} · {(share * 100).toFixed(1)}%
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : spec.type === "bar" ? (
        <div className="min-w-0" style={heightStyle}>
          <BarChart
            className="h-full"
            aspectRatio="auto"
            data={rows}
            xDataKey={spec.xKey}
            stacked={Boolean(spec.stacked)}
            margin={{ left: 60, right: 12, top: 10, bottom: 32 }}
            animationDuration={0}
          >
            <Grid horizontal />
            <BarXAxis maxLabels={6} />
            <YAxis formatValue={formatAxis} />
            {spec.series.map((s, idx) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                fill={seriesColor(s.key, idx, s.color)}
                lineCap={4}
                animate={false}
              />
            ))}
            <ChartTooltip
              showDatePill={false}
              showDots={false}
              content={({ point }) => (
                <TooltipContent
                  title={String(point[spec.xKey] ?? "")}
                  rows={spec.series.map((s, idx) => ({
                    label: s.label,
                    color: seriesColor(s.key, idx, s.color),
                    value: formatEvalMetric(point[s.key], s.format),
                  }))}
                />
              )}
            />
          </BarChart>
        </div>
      ) : spec.type === "line" ? (
        <div className="min-w-0" style={heightStyle}>
          <LineChart
            className="h-full"
            aspectRatio="auto"
            data={timeSeriesData}
            xDataKey="__ts"
            margin={{ left: 60, right: 12, top: 10, bottom: 32 }}
            animationDuration={0}
            yDomainTween={false}
          >
            <Grid horizontal />
            <XAxis formatDate={tsToLabel} numTicks={Math.min(6, Math.max(2, timeSeriesData.length))} />
            <YAxis formatValue={formatAxis} />
            {spec.series.map((s, idx) => (
              <Line
                key={s.key}
                dataKey={s.key}
                stroke={seriesColor(s.key, idx, s.color)}
                strokeWidth={2}
                curve={curveLinear}
                animate={false}
                fadeEdges={false}
                showMarkers={timeSeriesData.length <= 2}
              />
            ))}
            <ChartTooltip
              showDatePill={false}
              content={({ point }) => (
                <TooltipContent
                  title={String(point.__xLabel ?? "")}
                  rows={spec.series.map((s, idx) => ({
                    label: s.label,
                    color: seriesColor(s.key, idx, s.color),
                    value: formatEvalMetric(point[s.key], s.format),
                  }))}
                />
              )}
            />
          </LineChart>
        </div>
      ) : (
        <div className="min-w-0" style={heightStyle}>
          <AreaChart
            className="h-full"
            aspectRatio="auto"
            data={timeSeriesData}
            xDataKey="__ts"
            margin={{ left: 60, right: 12, top: 10, bottom: 32 }}
            animationDuration={0}
            yDomainTween={false}
          >
            <Grid horizontal />
            <XAxis formatDate={tsToLabel} numTicks={Math.min(6, Math.max(2, timeSeriesData.length))} />
            <YAxis formatValue={formatAxis} />
            {spec.series.map((s, idx) => {
              const color = seriesColor(s.key, idx, s.color);
              return (
                <Area
                  key={s.key}
                  dataKey={s.key}
                  stroke={color}
                  fill={color}
                  fillOpacity={idx === 0 ? 0.16 : 0.22}
                  gradientToOpacity={0.04}
                  curve={curveLinear}
                  animate={false}
                  showMarkers={timeSeriesData.length <= 2}
                />
              );
            })}
            <ChartTooltip
              showDatePill={false}
              content={({ point }) => (
                <TooltipContent
                  title={String(point.__xLabel ?? "")}
                  rows={spec.series.map((s, idx) => ({
                    label: s.label,
                    color: seriesColor(s.key, idx, s.color),
                    value: formatEvalMetric(point[s.key], s.format),
                  }))}
                />
              )}
            />
          </AreaChart>
        </div>
      )}

      {spec.series.length > 1 && spec.type !== "pie" && rows.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-4 text-label text-fg-muted">
          {spec.series.map((s, idx) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ backgroundColor: seriesColor(s.key, idx, s.color) }} />
              {s.label}
            </span>
          ))}
        </div>
      )}

      {showTable && rows.length > 0 && <ChartDataPreviewTable spec={spec} rows={rows} />}
    </section>
  );
}

function InvalidSpecNotice({ kind, message }: { kind: "kpi" | "chart"; message: string }) {
  return (
    <div className="my-3">
      <InlineNotice variant="emphasized" tone="warning" role="status">
        <InlineNoticeContent>
          {kind === "kpi" ? "KPI" : "图表"}配置解析失败：{message}（请切换至编辑或源码视图修正 JSON）
        </InlineNoticeContent>
      </InlineNotice>
    </div>
  );
}

export function EvalReportRenderer({
  markdown,
  datasets,
  onReferenceBlock,
  readOnly,
  className,
}: {
  markdown: string;
  datasets: EvalReportDatasetMap;
  onReferenceBlock?: (blockId: string, title: string) => void;
  readOnly?: boolean;
  className?: string;
}) {
  const components = useMemo<MarkdownComponents>(() => ({
    td: ({ children, style }) => <TableCell style={style}>{displayValue(children)}</TableCell>,
    pre: ({ children }: { children?: ReactNode }) => {
      const code = Children.toArray(children).find(isValidElement);
      if (isValidElement<{ children?: ReactNode; className?: string }>(code)) {
        const language = code.props.className?.match(/(?:^|\s)language-(\S+)/)?.[1];
        const rawText = String(code.props.children ?? "").trim();
        if (language === "kpi") {
          try {
            const spec = kpiBlockSchema.parse(JSON.parse(rawText));
            return <KpiBlockView spec={spec} datasets={datasets} />;
          } catch (error) {
            return <InvalidSpecNotice kind="kpi" message={error instanceof Error ? error.message : "格式无效"} />;
          }
        }
        if (language === "chart") {
          try {
            const spec = chartBlockSchema.parse(JSON.parse(rawText));
            return (
              <ChartBlockView
                spec={spec}
                datasets={datasets}
                onReferenceBlock={onReferenceBlock}
                readOnly={readOnly}
              />
            );
          } catch (error) {
            return <InvalidSpecNotice kind="chart" message={error instanceof Error ? error.message : "格式无效"} />;
          }
        }
      }
      return (
        <pre className="my-4 w-full min-w-0 max-w-full overflow-x-auto whitespace-pre rounded-md bg-surface-raised px-4 py-3 font-mono text-label [&>code]:bg-transparent [&>code]:p-0">
          {children}
        </pre>
      );
    },
  }), [datasets, onReferenceBlock, readOnly]);

  return (
    <div className={cn("mx-auto w-full max-w-4xl px-5 py-5", className)}>
      <Markdown text={markdown} codeVariant="plain" components={components} />
    </div>
  );
}

export function exportReportMarkdownWithTables(markdown: string, datasets: EvalReportDatasetMap): string {
  return markdown.replace(/```chart\n([\s\S]*?)```/g, (full, jsonText: string) => {
    try {
      const spec = chartBlockSchema.parse(JSON.parse(jsonText));
      const rows = resolveDatasetRows(datasets, spec.datasetRef);
      if (!rows.length) return full;
      const header = `| 维度 | ${spec.series.map((s) => s.label).join(" | ")} |`;
      const divider = `| --- | ${spec.series.map(() => "---:").join(" | ")} |`;
      const body = rows.map((row) =>
        `| ${String(displayValue(row[spec.xKey]))} | ${spec.series.map((s) => formatEvalMetric(row[s.key], s.format)).join(" | ")} |`,
      ).join("\n");
      return `${full}\n\n<!-- 图表「${spec.title}」离线数据回退表 -->\n${header}\n${divider}\n${body}`;
    } catch {
      return full;
    }
  });
}
