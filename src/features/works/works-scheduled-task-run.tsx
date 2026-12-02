"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DetailList, DetailListItem, DetailListLabel, DetailListSection, DetailListSectionLabel, DetailListValue } from "@/components/ui/detail-list";
import { InfoItem, InfoItemContent, InfoItemDescription, InfoItemGroup, InfoItemTitle, InfoItemTrailing } from "@/components/ui/info-item";
import { InlineNotice } from "@/components/ui/inline-notice";
import { PageBody, PageDescription } from "@/components/ui/page-layout";
import { ResourceDetailLayout } from "@/components/ui/resource-detail-layout";
import { toast } from "@/components/ui/toast";
import { mockRequest } from "@/lib/api/client";
import { mockKey, useMockScope } from "@/lib/api/hooks";
import { readWorksFile, worksFilesPath, type WorksFileSpace } from "@/lib/api/works-files";
import type { WorksTaskRun } from "@/lib/api/works-scheduled-tasks";
import { useIcon } from "@/lib/icon-context";
import type { WorkspaceTrace } from "../eval/workspace-trace-data";
import { WorkspaceRecordHeader } from "../workspace/workspace-record-header";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";
import { downloadWorkspaceFile, FilePreviewContent } from "./works-file-preview";
import { TaskRunBadge, taskRunTarget, taskRunTime, taskScheduleLabel, taskTriggerLabels, type WorksTaskRunTarget } from "./works-scheduled-task-display";
import { isActiveTaskRun, useWorksTaskDetail } from "./use-works-scheduled-tasks";
import type { WorksSessionSummary } from "./use-works-session";

function TaskArtifact({ artifact }: { artifact: NonNullable<WorksTaskRun["artifact"]> }) {
  const scope = useMockScope();
  const query = useQuery({
    queryKey: mockKey(scope, worksFilesPath),
    queryFn: ({ signal }) => mockRequest<WorksFileSpace>(worksFilesPath, { scope, signal }),
    refetchOnMount: "always",
  });
  const [downloading, setDownloading] = useState(false);
  const entry = query.data?.entries.find(({ id }) => id === artifact.id);

  async function download() {
    if (!entry) return;
    setDownloading(true);
    try {
      downloadWorkspaceFile(await readWorksFile(scope, entry));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "文件下载失败，请重试。");
    } finally {
      setDownloading(false);
    }
  }

  if (query.isPending || query.error || (!entry && query.isFetching)) return <WorkspaceLoadState error={query.error} loadingLabel="正在加载产物…" onRetry={() => void query.refetch()} />;
  if (!entry) return <InlineNotice variant="emphasized" tone="warning">当前工作空间中找不到该产物。</InlineNotice>;

  return <div className="min-w-0 overflow-hidden rounded-lg border border-border-subtle">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-3 py-2">
      <span className="min-w-0 break-all text-body font-medium">{entry.name}</span>
      <Button type="button" size="sm" variant="tertiary" loading={downloading} onClick={() => void download()}>下载文件</Button>
    </div>
    <FilePreviewContent entry={entry} mode="markdown" />
  </div>;
}

export function WorksScheduledTaskRunDetail({ target, onBack, onClose, onNavigate, onOpenSession, onOpenTrace }: {
  target: WorksTaskRunTarget;
  onBack: () => void;
  onClose?: () => void;
  onNavigate: (run: WorksTaskRunTarget) => void;
  onOpenSession: (session: WorksSessionSummary) => void;
  onOpenTrace?: (trace: WorkspaceTrace) => void;
}) {
  const scope = useMockScope();
  const Clock = useIcon("clock");
  const Chat = useIcon("message-circle");
  const File = useIcon("file-text");
  const [showArtifact, setShowArtifact] = useState(false);
  const [openingTrace, setOpeningTrace] = useState(false);
  const query = useWorksTaskDetail(target.taskId);
  const task = query.error ? undefined : query.data;
  const run = task?.runs.find((item) => item.id === target.id);
  const records = task?.runs.map((item) => taskRunTarget(task, item)) ?? [];
  const record = task && run ? taskRunTarget(task, run) : target;
  const header = <WorkspaceRecordHeader record={record} records={records} listLabel={task?.name ?? target.taskName}
    recordLabel="运行记录" onBack={onBack} onClose={onClose} onNavigate={onNavigate} />;

  if (!task || !run) return <div className="flex h-full min-h-0 flex-col">
    {header}
    <PageBody className="max-w-none p-3">
      {query.error || query.isPending || query.isFetching
        ? <WorkspaceLoadState error={query.error} loadingLabel="正在加载运行记录…" onRetry={() => void query.refetch()} />
        : <InlineNotice variant="emphasized" tone="warning">当前任务下找不到可查看的运行记录。</InlineNotice>}
    </PageBody>
  </div>;

  const session = run.session;
  const artifact = run.artifact;
  const agentName = run.snapshot.agentName ?? task.agentName;
  const traceId = run.traceId;

  async function openTrace() {
    if (!traceId || !onOpenTrace) return;
    setOpeningTrace(true);
    try {
      onOpenTrace(await mockRequest<WorkspaceTrace>("eval/traces/" + encodeURIComponent(traceId), { scope }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Trace 加载失败，请重试。");
    } finally {
      setOpeningTrace(false);
    }
  }

  const metadata = <DetailList aria-label="运行信息">
    <DetailListSection>
      <DetailListSectionLabel>基本信息</DetailListSectionLabel>
      {[
        ["执行智能体", agentName],
        ["运行方式", taskTriggerLabels[run.trigger]],
        ...(run.scheduledAt ? [["计划触发时间", taskRunTime(run.scheduledAt, true)]] : []),
        ["记录时间", taskRunTime(run.recordedAt, true)],
        ["开始时间", taskRunTime(run.startedAt, true)],
        ["结束时间", taskRunTime(run.completedAt, true)],
      ].map(([label, value]) => <DetailListItem key={label}>
        <DetailListLabel>{label}</DetailListLabel><DetailListValue className="tabular-nums">{value}</DetailListValue>
      </DetailListItem>)}
    </DetailListSection>
  </DetailList>;

  return <ResourceDetailLayout embedded contentHeader={header} leading={<Clock size={20} aria-hidden />}
    title="运行详情" description={run.snapshot.name + " · " + agentName}
    status={<span className="flex flex-wrap items-center gap-1.5" aria-live="polite">
      <TaskRunBadge status={run.status} />
      {run.delivery && <Badge size="sm" status={run.delivery.status === "failed" ? "warning" : "success"}>
        {run.delivery.status === "failed" ? "投递失败" : "已投递"}
      </Badge>}
      {run.steps && <Badge size="sm" status="neutral">模拟协作</Badge>}
    </span>}
    aside={metadata} asideLabel="运行信息" asideSide="left" asideWidth="22rem" scrollMode="columns"
    actions={(session || artifact || (traceId && onOpenTrace)) && <>
      {session && <Button type="button" size="sm" variant="tertiary" leadingIcon={Chat} onClick={() => onOpenSession(session)}>打开结果会话</Button>}
      {artifact && <Button type="button" size="sm" variant="tertiary" leadingIcon={File} aria-expanded={showArtifact}
        onClick={() => setShowArtifact((open) => !open)}>{showArtifact ? "收起产物" : "查看产物"}</Button>}
      {traceId && onOpenTrace && <Button type="button" size="sm" variant="tertiary" loading={openingTrace} onClick={() => void openTrace()}>查看 Trace</Button>}
    </>}
  >
    <div className="grid min-w-0 gap-5">
      <section aria-label="执行结果">
        <h2 className="mb-2 text-title font-semibold text-fg-default">执行结果</h2>
        {isActiveTaskRun(run.status) && <PageDescription className="mt-0" role="status">任务正在处理，状态将自动更新。</PageDescription>}
        {run.reason && <InlineNotice variant="emphasized" tone={run.status === "skipped" ? "warning" : "danger"}>{run.reason}</InlineNotice>}
        {run.summary && <PageDescription className="mt-0 break-words">{run.summary}</PageDescription>}
        {run.delivery?.reason && <div className="mt-2"><InlineNotice variant="emphasized" tone="warning">{run.delivery.reason}</InlineNotice></div>}
      </section>
      {showArtifact && artifact && <TaskArtifact artifact={artifact} />}
      {run.steps && <section aria-label="模拟协作步骤">
        <h2 className="mb-2 text-title font-semibold text-fg-default">协作步骤</h2>
        <InfoItemGroup role="list" aria-label="协作步骤">
          {run.steps.map((step) => <InfoItem role="listitem" key={step.name}>
            <InfoItemContent>
              <InfoItemTitle>{step.name} · {step.agent}</InfoItemTitle>
              <InfoItemDescription>{step.summary}</InfoItemDescription>
            </InfoItemContent>
            <InfoItemTrailing><TaskRunBadge status={step.status} /></InfoItemTrailing>
          </InfoItem>)}
        </InfoItemGroup>
      </section>}
      <section aria-label="本次执行配置" className="border-t border-border-subtle pt-3">
        <h2 className="text-title font-semibold text-fg-default">本次执行配置</h2>
        <p className="mt-2 text-label text-fg-muted">{taskScheduleLabel(run.snapshot.schedule)} · UTC+8</p>
        <PageDescription className="whitespace-pre-wrap break-words">{run.snapshot.instructions}</PageDescription>
      </section>
    </div>
  </ResourceDetailLayout>;
}
