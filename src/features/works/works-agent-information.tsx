"use client";

import { useId, useState } from "react";
import { Badge, type BadgeStatus } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DetailList, DetailListItem, DetailListLabel, DetailListValue } from "@/components/ui/detail-list";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownContent, DropdownMenu, DropdownTrigger } from "@/components/ui/dropdown";
import { Input } from "@/components/ui/input";
import { Markdown, type MarkdownComponents } from "@/components/ui/markdown";
import { MenuItem } from "@/components/ui/menu-item";
import { PageAside, PageColumns, PageDescription, PagePrimary } from "@/components/ui/page-layout";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { agentResponseStyles, type AgentMindFilename, type AgentRuntimePhase, type WorksAgentInformation, type WorksAgentInformationChange } from "@/lib/api/works-agent-information";
import { useIcon } from "@/lib/icon-context";
import { WorksAgentAvatar } from "./works-agent-avatar";
import { formatAgentTime } from "./works-agent-display";
const numberFormat = new Intl.NumberFormat("zh-CN");
const activityDayFormat = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Asia/Shanghai" });
const mindLabels = { "SOUL.md": "行为准则", "AGENTS.md": "工作流程", "IDENTITY.md": "智能体档案", "USER.md": "用户档案" } satisfies Record<AgentMindFilename, string>;
const mindMarkdown: MarkdownComponents = {
  h1: ({ children }) => <h3 className="mb-2 text-body font-semibold">{children}</h3>,
  h2: ({ children }) => <h4 className="mb-2 mt-4 text-body font-medium">{children}</h4>,
};
const styleLabels = { professional: "专业", friendly: "友好", creative: "创意", concise: "简洁", casual: "轻松", expert: "专家" };
const phasePresentation = {
  ready: { label: "运行中", status: "success" }, disabled: { label: "已停止", status: "neutral" }, needs_attention: { label: "需要处理", status: "danger" },
} satisfies Record<AgentRuntimePhase, { label: string; status: BadgeStatus }>;

type EditDraft = { kind: "profile"; name: string; description: string } | { kind: "mind"; filename: AgentMindFilename; content: string };

function AgentActivityGrid({ timestamps }: { timestamps: readonly string[] }) {
  const counts = new Map<string, number>();
  for (const timestamp of timestamps) {
    const key = activityDayFormat.format(new Date(timestamp));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const current = new Date(`${activityDayFormat.format(new Date())}T00:00:00Z`);
  const mondayOffset = (current.getUTCDay() + 6) % 7;
  const firstDay = current.getTime() - (11 * 7 + mondayOffset) * 86_400_000;
  const levels = ["bg-muted", "bg-brand/25", "bg-brand/45", "bg-brand/70", "bg-brand"];
  const days = Array.from({ length: 84 }, (_, i) => new Date(firstDay + i * 86_400_000).toISOString().slice(0, 10));

  return <section className="space-y-2">
    <h2 className="text-body font-medium text-fg-default">活跃度</h2>
    <div role="img" aria-label={`最近十二周活动记录 ${days.reduce((total, day) => total + (counts.get(day) ?? 0), 0)} 条`} className="grid grid-cols-[auto_minmax(0,1fr)] gap-2.5">
      <div className="flex flex-col justify-between py-0.5 text-label text-fg-muted" aria-hidden><span>一</span><span>四</span><span>日</span></div>
      <div className="grid grid-flow-col grid-cols-12 grid-rows-7 gap-1" aria-hidden>
        {days.map((day) => {
          const count = counts.get(day) ?? 0;
          return <span key={day} className={`aspect-square min-w-0 rounded-sm ${levels[Math.min(count, 4)]}`} title={`${day} · ${count} 条活动`} />;
        })}
      </div>
    </div>
  </section>;
}

function AgentIdentity({ information, saving, canChat, starting, onChat, onEdit, onSave }: {
  information: WorksAgentInformation;
  saving: boolean;
  canChat: boolean;
  starting: boolean;
  onChat: () => void;
  onEdit: () => void;
  onSave: (change: WorksAgentInformationChange) => Promise<boolean>;
}) {
  const Chat = useIcon("message-circle");
  const Edit = useIcon("pencil");
  const { agent, access, channels, statistics, activity } = information;
  const phase = phasePresentation[agent.runtime.phase];
  const version = agent.runtime.version.current?.version ?? agent.runtime.version.nextStart?.version;
  const style = agent.responseStyle ? styleLabels[agent.responseStyle] : "默认风格";
  const counters = [["陪伴天数", statistics.companionDays], ["近期消息", statistics.monthlyLlmCalls], ["完成任务", statistics.completedTasks]] as const;

  return <div className="space-y-5">
    <section className="flex flex-col items-center gap-2 text-center">
      <WorksAgentAvatar name={agent.name} size="lg" className="size-16" />
      <div className="flex min-w-0 max-w-full items-center gap-1.5">
        <h2 className="min-w-0 break-words text-title font-semibold text-fg-default">{agent.name}</h2>
        {access.canEdit && <Button type="button" variant="ghost" size="xs" iconOnly aria-label="编辑智能体档案" onClick={onEdit}><Edit aria-hidden /></Button>}
      </div>
      {agent.description && <PageDescription className="mt-0">{agent.description}</PageDescription>}
      {canChat && <Button size="sm" variant="tertiary" leadingIcon={Chat} disabled={!agent.runtime.chat.canSend} loading={starting} onClick={onChat}>开始对话</Button>}
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <Badge size="sm" variant="dot" status={phase.status}>{phase.label}</Badge>
        {version && <Badge size="sm" status="neutral">{version}</Badge>}
        {access.canEdit ? <DropdownMenu>
          <DropdownTrigger render={<Button type="button" size="xs" variant="ghost" aria-label="回复风格" disabled={saving} />}>{style}</DropdownTrigger>
          <DropdownContent align="center">
            {agentResponseStyles.map((value, index) => <MenuItem key={value} index={index} label={styleLabels[value]} checked={agent.responseStyle === value}
              onSelect={() => { if (agent.responseStyle !== value) void onSave({ responseStyle: value }); }} />)}
          </DropdownContent>
        </DropdownMenu> : <Badge size="sm" status="neutral">{style}</Badge>}
      </div>
    </section>
    <dl className="grid grid-cols-3 gap-2 rounded-xl bg-hover p-3 text-center">
      {counters.map(([label, count]) => <div className="flex min-w-0 flex-col-reverse" key={label}>
        <dt className="text-label text-fg-muted">{label}</dt>
        <dd className="text-title font-semibold tabular-nums text-fg-default">{numberFormat.format(count)}</dd>
      </div>)}
    </dl>
    <section className="space-y-2 border-b border-border pb-4">
      <h2 className="text-body font-medium text-fg-default">渠道</h2>
      {channels.bound.length ? <div className="flex flex-wrap gap-2">
        {channels.bound.map((channel) => <div key={channel.id} className="flex min-w-0 items-center gap-2 rounded-lg border-hairline border-border px-2.5 py-2 text-label">
          <span className="truncate">{channel.name}</span>
          <Badge size="sm" variant="dot" status={channel.channelReadiness.status === "ready" ? "success" : "neutral"}>
            {channel.channelReadiness.status === "ready" ? "已连接" : "未连接"}
          </Badge>
        </div>)}
      </div> : <PageDescription className="mt-0">暂无渠道绑定。</PageDescription>}
    </section>
    <AgentActivityGrid timestamps={activity.timestamps} />
    <DetailList aria-label="智能体基本属性" className="border-t border-border pt-3">
      {[["工作空间", agent.workspaceLabel], ["拥有者", agent.owner], ["可见范围", agent.visibility === "private" ? "仅自己" : "工作空间共享"],
        ["Persona 模板", agent.persona], ["创建时间", formatAgentTime(agent.createdAt)]].map(([label, value]) => <DetailListItem key={label}>
        <DetailListLabel>{label}</DetailListLabel><DetailListValue>{value}</DetailListValue>
      </DetailListItem>)}
    </DetailList>
  </div>;
}

export function AgentInformationPanel({ information, saving, canChat, starting, onChat, onOpenEvents, onSave }: {
  information: WorksAgentInformation;
  saving: boolean;
  canChat: boolean;
  starting: boolean;
  onChat: () => void;
  onOpenEvents: () => void;
  onSave: (change: WorksAgentInformationChange) => Promise<boolean>;
}) {
  const fieldId = useId();
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const { agent, mind, activity } = information;
  const recent = activity.recentEvents.items.slice(0, 4);

  return <PageColumns asideSide="left" asideWidth={340} columnsAt="xl" className="gap-5">
    <PageAside aria-label="智能体档案" className="xl:pr-4">
      <AgentIdentity information={information} saving={saving} canChat={canChat} starting={starting} onChat={onChat} onSave={onSave}
        onEdit={() => setDraft({ kind: "profile", name: agent.name, description: agent.description })} />
    </PageAside>
    <PagePrimary className="space-y-5">
      <section className="space-y-3 border-b border-border pb-5">
        <h2 className="text-body font-medium text-fg-default">行为准则</h2>
        {mind.files.length ? <Tabs defaultValue={mind.defaultFile?.filename ?? mind.files[0].filename} variant="pill">
          <TabsList aria-label="行为准则文件" className="max-w-full overflow-x-auto">
            {mind.files.map(({ filename }) => <TabItem key={filename} value={filename} label={mindLabels[filename]} className="shrink-0" />)}
          </TabsList>
          {mind.files.map((file) => <TabPanel key={file.filename} value={file.filename} className="mt-2">
            <div className="overflow-hidden rounded-xl border-hairline border-border">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b-hairline border-border bg-surface-subtle p-3">
                <div className="min-w-0">
                  <span className="font-mono text-label font-medium text-fg-default">{file.filename}</span>
                  <p className="mt-1 text-label text-fg-muted">{file.description}</p>
                </div>
                {file.editable && <Button size="sm" variant="tertiary" onClick={() => setDraft({ kind: "mind", filename: file.filename, content: file.content })}>编辑</Button>}
              </header>
              {file.content ? <Markdown text={file.content} components={mindMarkdown} codeVariant="plain" className="min-h-40 p-4" /> : <p className="min-h-40 p-4 text-body text-fg-muted">文件为空。</p>}
            </div>
          </TabPanel>)}
        </Tabs> : <PageDescription className="mt-0">暂无行为准则文件。</PageDescription>}
      </section>
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-body font-medium text-fg-default">最近活动</h2>
          {recent.length > 0 && <Button size="sm" variant="ghost" onClick={onOpenEvents}>查看运行历史</Button>}
        </div>
        {recent.length ? <ul className="divide-y divide-border-subtle">
          {recent.map((event) => <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-body">
            <span>{event.message}</span><time dateTime={event.createdAt} className="text-label text-fg-muted">{formatAgentTime(event.createdAt)}</time>
          </li>)}
        </ul> : <PageDescription className="mt-0">暂无活动记录。</PageDescription>}
      </section>
      <Dialog open={Boolean(draft)} onOpenChange={(open) => { if (!open && !saving) setDraft(null); }}>
        {draft && <DialogContent size={draft.kind === "mind" ? "lg" : "sm"} closeButtonLabel="关闭" closeButtonDisabled={saving}>
          <DialogHeader>
            <DialogTitle>{draft.kind === "mind" ? `编辑 ${draft.filename}` : "编辑智能体档案"}</DialogTitle>
            <DialogDescription>{draft.kind === "mind" ? mindLabels[draft.filename] : agent.workspaceLabel}</DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={async (event) => {
            event.preventDefault();
            const change = draft.kind === "mind" ? { mindFile: { filename: draft.filename, content: draft.content } } : { name: draft.name, description: draft.description };
            if (await onSave(change)) setDraft(null);
          }}>
            {draft.kind === "profile" ? <>
              <label htmlFor={`${fieldId}-name`} className="block text-label font-medium">名称</label>
              <Input id={`${fieldId}-name`} maxLength={80} value={draft.name} required disabled={saving} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
              <label htmlFor={`${fieldId}-desc`} className="block text-label font-medium">简介</label>
              <Textarea id={`${fieldId}-desc`} maxLength={400} value={draft.description} disabled={saving} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
            </> : <Textarea aria-label={`${draft.filename} 内容`} rows={12} maxLength={20_000} value={draft.content} disabled={saving} className="font-mono"
              onChange={(event) => setDraft({ ...draft, content: event.target.value })} />}
            <DialogFooter>
              <Button type="button" variant="tertiary" disabled={saving} onClick={() => setDraft(null)}>取消</Button>
              <Button type="submit" disabled={saving || (draft.kind === "profile" && !draft.name.trim())}>{saving ? "正在保存…" : "保存"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>}
      </Dialog>
    </PagePrimary>
  </PageColumns>;
}
