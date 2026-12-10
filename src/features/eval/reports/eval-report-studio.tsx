"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChatWorkspace } from "@/components/blocks/chat-workspace-01";
import { ArtifactCard } from "@/components/ui/artifact-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChatAssistantMessage, ChatUserMessage } from "@/components/ui/chat-thread";
import { CodeBlock, CodeDiff } from "@/components/ui/code-block";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InlineNotice, InlineNoticeContent } from "@/components/ui/inline-notice";
import { Input } from "@/components/ui/input";
import { InputMessage } from "@/components/ui/input-message";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { TabItem, Tabs, TabsList } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ThinkingStep, ThinkingSteps, ThinkingStepsContent, ThinkingStepsHeader } from "@/components/ui/thinking-steps";
import { toast } from "@/components/ui/toast";
import {
  defaultEvalReportQueryParams,
  useDuplicateEvalReport,
  useEvalReport,
  useEvalReportDataset,
  useGenerateEvalReport,
  useRestoreEvalReportRevision,
  useSaveEvalReportManual,
  useUpdateEvalReportMeta,
  type EvalReportQueryParams,
  type EvalReportRevision,
} from "@/lib/api/eval-reports";
import { cn } from "@/lib/utils";
import type { OpenTrace } from "../workspace-diagnostics";
import { WorkspaceLoadState } from "../../workspace/zentrix-workspace-views";
import { EvalReportDataGrid } from "./eval-report-data-grid";
import { EvalReportRenderer, exportReportMarkdownWithTables } from "./eval-report-renderer";
import { EvalReportShareDialog } from "./eval-report-share-dialog";

type RightPaneTab = "data" | "report";
type ReportCanvasView = "preview" | "edit" | "source" | "diff";

const starterPrompts = [
  "生成近 7 天模型成本与延迟周报，包含费用对比和趋势图",
  "排查 5xx 超时与 429 限流根因并给出优化建议",
  "对比各工作空间与智能体的 Token 消耗和费用占比",
  "分析模型自动降级情况，评估对延迟和成本的影响",
] as const;

const followUpPrompts = [
  "把第一张图改成按工作空间分组的柱状图",
  "补充 P95 延迟趋势折线图与文字解读",
  "补充结构化优化行动清单表格",
  "在顶部增加管理层一页纸摘要",
] as const;

function revisionSourceLabel(source: EvalReportRevision["source"]): string {
  return source === "ai" ? "AI 生成" : source === "manual" ? "手动编辑" : "版本恢复";
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function EvalReportStudio({
  reportId,
  initialTitle,
  initialFilter,
  onBack,
  onOpenReport,
  onTraceOpen,
}: {
  reportId: string;
  initialTitle?: string;
  initialFilter?: Partial<EvalReportQueryParams>;
  onBack: () => void;
  onOpenReport: (report: { id: string; name: string }) => void;
  onTraceOpen?: OpenTrace;
}) {
  const reportQuery = useEvalReport(reportId);
  const report = reportQuery.data;

  const [queryParams, setQueryParams] = useState<EvalReportQueryParams>(() => ({
    ...defaultEvalReportQueryParams,
    ...initialFilter,
  }));
  const hydratedReportId = useRef<string | null>(null);

  useEffect(() => {
    if (!report || hydratedReportId.current === report.id) return;
    hydratedReportId.current = report.id;
    setQueryParams({
      ...defaultEvalReportQueryParams,
      ...report.queryParams,
      ...initialFilter,
    });
  }, [report, initialFilter]);

  const isSharedSnapshot = report?.viewerMode === "snapshot";
  const datasetQuery = useEvalReportDataset(queryParams, Boolean(report) && !isSharedSnapshot);
  const generateMutation = useGenerateEvalReport(reportId);
  const saveManualMutation = useSaveEvalReportManual(reportId);
  const restoreMutation = useRestoreEvalReportRevision(reportId);
  const updateMetaMutation = useUpdateEvalReportMeta(reportId);
  const duplicateMutation = useDuplicateEvalReport();

  const [prompt, setPrompt] = useState("");
  const [referencedBlock, setReferencedBlock] = useState<{ id: string; title: string } | null>(null);
  const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<RightPaneTab>("data");
  const [canvasView, setCanvasView] = useState<ReportCanvasView>("preview");
  const [diffSplit, setDiffSplit] = useState(false);
  const [draftMarkdown, setDraftMarkdown] = useState("");
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(initialTitle ?? "");
  const [shareOpen, setShareOpen] = useState(false);

  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const previousRevCount = useRef(0);

  const revisions = useMemo(() => report?.revisions ?? [], [report?.revisions]);
  const latestRevision = revisions.at(-1);
  const activeRevision = useMemo(() => {
    if (!revisions.length) return undefined;
    if (selectedRevisionId) {
      const found = revisions.find((item) => item.id === selectedRevisionId);
      if (found) return found;
    }
    if (report?.activeRevisionId) {
      const active = revisions.find((item) => item.id === report.activeRevisionId);
      if (active) return active;
    }
    return latestRevision;
  }, [revisions, selectedRevisionId, report?.activeRevisionId, latestRevision]);

  const activeRevisionIndex = activeRevision ? revisions.findIndex((item) => item.id === activeRevision.id) : -1;
  const previousRevision = activeRevisionIndex > 0 ? revisions[activeRevisionIndex - 1] : undefined;
  const isViewingHistory = Boolean(activeRevision && latestRevision && activeRevision.id !== latestRevision.id);

  // Switch to report tab automatically once revisions exist or a new revision is generated
  useEffect(() => {
    const count = revisions.length;
    if (count > 0 && previousRevCount.current === 0) {
      setRightTab("report");
    }
    if (count > previousRevCount.current && latestRevision) {
      setSelectedRevisionId(latestRevision.id);
      if (canvasView === "edit") setCanvasView("preview");
    }
    previousRevCount.current = count;
  }, [revisions.length, latestRevision, canvasView]);

  useEffect(() => {
    if (activeRevision) {
      setDraftMarkdown(activeRevision.markdown);
    }
  }, [activeRevision]);

  useEffect(() => {
    if (report) setTitleDraft(report.title);
  }, [report]);

  const effectiveDatasets = useMemo(() => {
    if (!activeRevision) return datasetQuery.data?.datasets;
    if (report?.effectiveDatasets && activeRevision.id === latestRevision?.id) {
      return report.effectiveDatasets;
    }
    return activeRevision.datasets;
  }, [activeRevision, datasetQuery.data?.datasets, report?.effectiveDatasets, latestRevision?.id]);

  const scopeSummary = datasetQuery.data?.scopeSummary;
  const contextChipLabel = useMemo(() => {
    if (isSharedSnapshot && activeRevision) return activeRevision.scopeLabel;
    const timeText = queryParams.timeRange === "1h" ? "近 1 小时" : queryParams.timeRange === "24h" ? "近 24 小时" : queryParams.timeRange === "7d" ? "近 7 天" : "全部时间";
    if (queryParams.selectedIds.length > 0 || queryParams.selectionOnly) {
      return `${timeText} · 已勾选 ${queryParams.selectedIds.length} 条请求`;
    }
    const count = scopeSummary?.filteredCount ?? 0;
    const scopeName = queryParams.workspaceId !== "all"
      ? (scopeSummary?.allowedWorkspaces.find(({ id }) => id === queryParams.workspaceId)?.label ?? queryParams.workspaceId)
      : (scopeSummary?.mode === "personal" ? "本人有权数据" : scopeSummary?.tenantLabel ?? "当前租户");
    return `${timeText} · ${scopeName} · ${count} 条调用`;
  }, [queryParams, scopeSummary, isSharedSnapshot, activeRevision]);

  const handleSend = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || !report) return;
    if (!report.canEdit) {
      toast.error("当前报表为只读视图，请先点击「复制副本」后继续分析。");
      return;
    }
    setPrompt("");
    try {
      const updated = await generateMutation.mutateAsync({
        prompt: text,
        queryParams,
        baseRevisionId: activeRevision?.id,
        referencedBlockId: referencedBlock?.id,
      });
      setReferencedBlock(null);
      const newest = updated.revisions.at(-1);
      if (newest) setSelectedRevisionId(newest.id);
      setCanvasView("preview");
      setRightTab("report");
    } catch (error) {
      setPrompt(text);
      toast.error(error instanceof Error ? error.message : "生成报表失败，请重试。");
    }
  };

  const handleSaveManual = async () => {
    if (!report || !draftMarkdown.trim()) return;
    try {
      const updated = await saveManualMutation.mutateAsync({
        markdown: draftMarkdown,
        queryParams,
        summary: "手动修改报表文案与图表配置",
      });
      const newest = updated.revisions.at(-1);
      if (newest) setSelectedRevisionId(newest.id);
      setCanvasView("preview");
      toast.success(`已保存为 v${newest?.version ?? ""}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存修改失败。");
    }
  };

  const handleRestore = async (revision: EvalReportRevision) => {
    try {
      const updated = await restoreMutation.mutateAsync(revision.id);
      const newest = updated.revisions.at(-1);
      if (newest) setSelectedRevisionId(newest.id);
      setCanvasView("preview");
      toast.success(`已从 v${revision.version} 恢复并生成 v${newest?.version ?? ""}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "恢复历史版本失败。");
    }
  };

  const handleRenameCommit = async () => {
    setEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (!report || !trimmed || trimmed === report.title) {
      setTitleDraft(report?.title ?? initialTitle ?? "");
      return;
    }
    try {
      await updateMetaMutation.mutateAsync({ title: trimmed });
      toast.success("已更新报表标题。");
    } catch (error) {
      setTitleDraft(report.title);
      toast.error(error instanceof Error ? error.message : "重命名失败。");
    }
  };

  const handleDuplicate = async () => {
    try {
      const copy = await duplicateMutation.mutateAsync(reportId);
      toast.success("已复制为个人副本。");
      onOpenReport({ id: copy.id, name: copy.title });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "复制副本失败。");
    }
  };

  const handleExportMarkdown = () => {
    if (!activeRevision || !effectiveDatasets) {
      toast.error("尚未生成可导出的报表内容。");
      return;
    }
    const content = exportReportMarkdownWithTables(activeRevision.markdown, effectiveDatasets);
    const safeName = (report?.title ?? "eval-report").replace(/[/\\:*?"<>|]/g, "_");
    downloadTextFile(`${safeName}-v${activeRevision.version}.md`, content);
    toast.success("已导出 Markdown 报表（含图表数据回退表）。");
  };

  if (reportQuery.isPending) {
    return <div className="p-6 text-body text-fg-muted" role="status">正在加载数据分析工作台…</div>;
  }

  if (reportQuery.error || !report) {
    return (
      <div className="p-6">
        <WorkspaceLoadState error={reportQuery.error ?? new Error("无法加载报表。")} onRetry={() => void reportQuery.refetch()} />
      </div>
    );
  }

  const reportCanvasSection = (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface-floating" data-slot="eval-report-canvas">
      {report.viewerNotice && (
        <div className="shrink-0 border-b-hairline border-border px-4 py-2">
          <InlineNotice variant="emphasized" tone="info">
            <InlineNoticeContent>{report.viewerNotice}</InlineNoticeContent>
          </InlineNotice>
        </div>
      )}

      {!activeRevision || !effectiveDatasets ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <Empty reason="first-use" scope="inline" density="compact">
            <EmptyHeader>
              <EmptyTitle>尚未生成报表</EmptyTitle>
              <EmptyDescription>可在「数据源」标签页筛选或勾选 AI 网关数据，并在左侧对话区发起提问，即可自动生成 Chart 与 Markdown 混排报表。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      ) : (
        <>
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-hairline border-border bg-surface-raised/30 px-4 py-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Tabs
                value={canvasView}
                onValueChange={(value) => setCanvasView(value as ReportCanvasView)}
                variant="segment"
                color="neutral"
              >
                <TabsList aria-label="报表画布视图">
                  <TabItem value="preview" label="预览" />
                  {report.canEdit && <TabItem value="edit" label="编辑" />}
                  <TabItem value="source" label="源码" />
                  {previousRevision && <TabItem value="diff" label="变更对比" />}
                </TabsList>
              </Tabs>

              <Select
                size="xs"
                value={activeRevision.id}
                onValueChange={(value) => {
                  if (value) setSelectedRevisionId(value);
                }}
              >
                <SelectTrigger aria-label="切换报表版本" className="min-w-36" />
                <SelectContent>
                  {[...revisions].reverse().map((rev) => (
                    <SelectItem key={rev.id} value={rev.id}>
                      v{rev.version} · {revisionSourceLabel(rev.source)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {canvasView === "diff" && (
                <Button size="xs" variant="ghost" type="button" onClick={() => setDiffSplit((prev) => !prev)}>
                  {diffSplit ? "统一视图" : "分栏对比"}
                </Button>
              )}
              {canvasView === "edit" && report.canEdit && (
                <>
                  <Button
                    size="xs"
                    variant="ghost"
                    type="button"
                    onClick={() => {
                      setDraftMarkdown(activeRevision.markdown);
                      setCanvasView("preview");
                    }}
                  >
                    取消
                  </Button>
                  <Button
                    size="xs"
                    variant="primary"
                    type="button"
                    disabled={saveManualMutation.isPending}
                    onClick={() => void handleSaveManual()}
                  >
                    {saveManualMutation.isPending ? "保存中…" : "保存为新版本"}
                  </Button>
                </>
              )}
              <Button
                size="xs"
                variant="ghost"
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(activeRevision.markdown);
                    toast.success("已复制报表 Markdown 源码。");
                  } catch {
                    toast.error("复制失败。");
                  }
                }}
              >
                复制
              </Button>
              <Button size="xs" variant="ghost" type="button" onClick={handleExportMarkdown}>
                导出 .md
              </Button>
            </div>
          </div>

          {isViewingHistory && (
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-hairline border-border bg-surface-raised px-4 py-2 text-label">
              <span className="text-fg-muted">
                正在预览历史版本 <strong>v{activeRevision.version}</strong>（{activeRevision.summary}）
              </span>
              <div className="flex items-center gap-2">
                <Button size="xs" variant="ghost" type="button" onClick={() => latestRevision && setSelectedRevisionId(latestRevision.id)}>
                  回到最新 v{latestRevision?.version}
                </Button>
                {report.canEdit && (
                  <Button
                    size="xs"
                    variant="tertiary"
                    type="button"
                    disabled={restoreMutation.isPending}
                    onClick={() => void handleRestore(activeRevision)}
                  >
                    {restoreMutation.isPending ? "恢复中…" : "恢复为此版本"}
                  </Button>
                )}
              </div>
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-auto">
            {canvasView === "preview" && (
              <EvalReportRenderer
                markdown={activeRevision.markdown}
                datasets={effectiveDatasets}
                readOnly={!report.canEdit}
                onReferenceBlock={(id, title) => {
                  setReferencedBlock({ id, title });
                  composerRef.current?.focus();
                  toast.success(`已引用「${title}」，请在左侧输入修改要求。`);
                }}
              />
            )}

            {canvasView === "edit" && (
              <div className="flex h-full min-h-72 flex-col gap-2 p-4">
                <p className="text-label text-fg-muted">
                  直接编辑 Markdown 正文或 <code className="rounded bg-surface-raised px-1">```chart</code> / <code className="rounded bg-surface-raised px-1">```kpi</code> JSON 配置，保存后自动生成新版本并保留历史记录。
                </p>
                <Textarea
                  aria-label="编辑报表 Markdown 源码"
                  value={draftMarkdown}
                  onChange={(event) => setDraftMarkdown(event.target.value)}
                  className="min-h-72 flex-1 font-mono text-label leading-relaxed"
                />
              </div>
            )}

            {canvasView === "source" && (
              <div className="p-4">
                <CodeBlock
                  file={{
                    name: `${report.title}-v${activeRevision.version}.md`,
                    contents: activeRevision.markdown,
                    lang: "markdown",
                  }}
                />
              </div>
            )}

            {canvasView === "diff" && previousRevision && (
              <div className="p-4">
                <CodeDiff
                  oldFile={{
                    name: `v${previousRevision.version}.md`,
                    contents: previousRevision.markdown,
                    lang: "markdown",
                  }}
                  newFile={{
                    name: `v${activeRevision.version}.md`,
                    contents: activeRevision.markdown,
                    lang: "markdown",
                  }}
                  options={{ diffStyle: diffSplit ? "split" : "unified" }}
                />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );

  const rightWorkspace = isSharedSnapshot ? reportCanvasSection : (
    <div className="flex size-full min-h-0 min-w-0 flex-col overflow-hidden bg-surface-floating">
      {/* Top Tabs switching between Data Source (DataGrid) and Report Canvas */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-hairline border-border px-4 py-2">
        <Tabs
          value={rightTab}
          onValueChange={(value) => {
            if (value === "data" || value === "report") setRightTab(value);
          }}
          variant="segment"
          color="default"
        >
          <TabsList aria-label="切换数据源与报表画布">
            <TabItem value="data" label={`数据源 (${scopeSummary?.filteredCount ?? 0})`} />
            <TabItem value="report" label={activeRevision ? `报表 · v${activeRevision.version}` : "报表画布"} />
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-1.5">
          <Badge size="sm" variant="solid">
            {scopeSummary?.mode === "personal" ? "个人数据范围" : "租户数据范围"}
          </Badge>
        </div>
      </div>

      {/* Active Tab Content */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {rightTab === "data" ? (
          <div className="flex size-full min-h-0 flex-col overflow-hidden">
            <EvalReportDataGrid
              queryParams={queryParams}
              onQueryParamsChange={setQueryParams}
              dataset={datasetQuery.data}
              isLoading={datasetQuery.isPending}
              error={datasetQuery.error}
              onRetry={() => void datasetQuery.refetch()}
              onTraceOpen={onTraceOpen}
              onAskWithData={() => composerRef.current?.focus()}
            />
          </div>
        ) : (
          reportCanvasSection
        )}
      </div>
    </div>
  );

  const composer = (
    <div className="space-y-2">
      {report.canEdit && (
        <div className="flex flex-wrap items-center gap-1.5">
          {(activeRevision ? followUpPrompts : starterPrompts).slice(0, 2).map((suggestion) => (
            <Button
              key={suggestion}
              size="xs"
              variant="tertiary"
              type="button"
              disabled={generateMutation.isPending}
              onClick={() => void handleSend(suggestion)}
              className="max-w-full truncate"
            >
              {suggestion}
            </Button>
          ))}
        </div>
      )}
      <InputMessage
        textareaRef={composerRef}
        value={prompt}
        onValueChange={setPrompt}
        disabled={!report.canEdit || generateMutation.isPending}
        placeholder={
          !report.canEdit
            ? "当前为只读共享报表，点击右上角「复制副本」后可继续对话分析"
            : activeRevision
              ? "输入报表修改要求，例如“把成本图改为按工作空间分组”…"
              : "对右侧观测数据发起提问，自动生成 Chart + Markdown 报表…"
        }
        header={
          <div className="flex flex-wrap items-center justify-between gap-2 text-label text-fg-muted">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge size="sm" status={queryParams.selectedIds.length > 0 ? "info" : "neutral"}>
                {contextChipLabel}
              </Badge>
              {!isSharedSnapshot && (queryParams.selectedIds.length > 0 || queryParams.selectionOnly) && (
                <button
                  type="button"
                  className="text-label text-fg-subtle underline hover:text-fg-default"
                  onClick={() => setQueryParams((prev) => ({ ...prev, selectedIds: [], selectionOnly: false }))}
                >
                  恢复全集
                </button>
              )}
              {referencedBlock && (
                <Badge size="sm" status="warning">
                  引用：{referencedBlock.title}
                  <button
                    type="button"
                    aria-label="取消引用区块"
                    className="ml-1 font-semibold"
                    onClick={() => setReferencedBlock(null)}
                  >
                    ×
                  </button>
                </Badge>
              )}
            </div>
          </div>
        }
        onSend={(text) => {
          void handleSend(text);
        }}
      />
    </div>
  );

  return (
    <div className="flex size-full min-h-0 flex-col overflow-hidden" data-slot="eval-report-studio">
      <ChatWorkspace
        locale="zh-CN"
        title={report.title}
        chatDefaultSize="36%"
        chatMinSize="280px"
        artifactMinSize="420px"
        busy={generateMutation.isPending}
        composer={composer}
        composerRef={composerRef}
        artifacts={rightWorkspace}
        empty={
          <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-8 text-center">
            <div>
              <h3 className="text-subtitle font-semibold text-fg-default">对话式网关数据分析</h3>
              <p className="mt-1 text-body text-fg-muted">
                基于当前账号有权限的 AI 网关观测数据提问，自动完成确定性聚合与 Chart + Markdown 报表编排。
              </p>
            </div>
            {report.canEdit && (
              <div className="flex w-full flex-col gap-2">
                {starterPrompts.map((item) => (
                  <Button
                    key={item}
                    variant="tertiary"
                    type="button"
                    disabled={generateMutation.isPending}
                    className="h-auto justify-start whitespace-normal py-2 text-left"
                    onClick={() => void handleSend(item)}
                  >
                    {item}
                  </Button>
                ))}
              </div>
            )}
          </div>
        }
        renderHeader={({ actions }) => (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-hairline border-border px-4 py-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Button size="sm" variant="ghost" type="button" onClick={onBack}>
                ← 报表列表
              </Button>
              {editingTitle && report.canEdit ? (
                <Input
                  aria-label="编辑报表标题"
                  value={titleDraft}
                  autoFocus
                  onChange={(event) => setTitleDraft(event.target.value)}
                  onBlur={() => void handleRenameCommit()}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void handleRenameCommit();
                    if (event.key === "Escape") {
                      setTitleDraft(report.title);
                      setEditingTitle(false);
                    }
                  }}
                  className="h-8 max-w-72"
                />
              ) : (
                <button
                  type="button"
                  disabled={!report.canEdit}
                  onClick={() => setEditingTitle(true)}
                  className={cn(
                    "min-w-0 truncate rounded px-1.5 py-0.5 text-body font-semibold text-fg-default",
                    report.canEdit && "hover:bg-hover",
                  )}
                  title={report.canEdit ? "点击修改报表标题" : report.title}
                >
                  {report.title}
                </button>
              )}
              {report.share.enabled && (
                <Badge size="sm" status="info">
                  {report.share.mode === "snapshot" ? "已分享 · 快照" : "已分享 · 动态权限"}
                </Badge>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {!report.isOwner && (
                <Button
                  size="sm"
                  variant="tertiary"
                  type="button"
                  disabled={duplicateMutation.isPending}
                  onClick={() => void handleDuplicate()}
                >
                  {duplicateMutation.isPending ? "复制中…" : "复制为我的副本"}
                </Button>
              )}
              <Button
                size="sm"
                variant="tertiary"
                type="button"
                onClick={() => setShareOpen(true)}
              >
                分享与导出
              </Button>
              {actions}
            </div>
          </div>
        )}
      >
        {report.messages.map((message, index) => {
          if (message.role === "user") {
            return (
              <ChatUserMessage
                key={message.id}
                id={message.id}
                text={message.text}
                time={new Date(message.createdAt)}
              />
            );
          }
          const linkedRev = message.revisionId
            ? revisions.find((item) => item.id === message.revisionId)
            : undefined;
          return (
            <ChatAssistantMessage
              key={message.id}
              id={message.id}
              text={message.text}
              last={index === report.messages.length - 1}
              model="Zentrix Eval Analyst"
            >
              {message.steps && message.steps.length > 0 && (
                <ThinkingSteps defaultOpen={false}>
                  <ThinkingStepsHeader>分析与聚合步骤（{message.steps.length}）</ThinkingStepsHeader>
                  <ThinkingStepsContent>
                    {message.steps.map((step, stepIndex) => (
                      <ThinkingStep
                        key={`${message.id}-step-${stepIndex}`}
                        status="complete"
                        label={`${step.label}：${step.detail}`}
                      />
                    ))}
                  </ThinkingStepsContent>
                </ThinkingSteps>
              )}
              {linkedRev && (
                <ArtifactCard
                  locale="zh-CN"
                  title="报表版本"
                  className="mt-2"
                  resources={[
                    {
                      id: linkedRev.id,
                      name: `${linkedRev.title} · v${linkedRev.version}`,
                      kind: "markdown",
                      description: linkedRev.summary,
                    },
                  ]}
                  onOpen={() => {
                    setSelectedRevisionId(linkedRev.id);
                    setCanvasView("preview");
                    setRightTab("report");
                  }}
                />
              )}
            </ChatAssistantMessage>
          );
        })}
        {generateMutation.isPending && (
          <ChatAssistantMessage
            id="generating-pending"
            streaming
            last
            model="Zentrix Eval Analyst"
            text="正在按您的权限范围聚合网关数据并编排 Chart + Markdown 报表…"
          />
        )}
      </ChatWorkspace>

      <EvalReportShareDialog
        report={report}
        open={shareOpen}
        onOpenChange={setShareOpen}
        onExportMarkdown={handleExportMarkdown}
      />
    </div>
  );
}
