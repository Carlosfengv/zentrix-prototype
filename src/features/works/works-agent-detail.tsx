"use client";

import { useRef, useState, type ReactNode, type Ref } from "react";
import dynamic from "next/dynamic";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownContent, DropdownMenu, DropdownTrigger } from "@/components/ui/dropdown";
import { MenuItem } from "@/components/ui/menu-item";
import { enterpriseChannelProviders } from "@/lib/api/enterprise-channels";
import type { WorksPromptModel } from "@/lib/api/works-models";
import { useIcons } from "@/lib/icon-context";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { SessionMessageTrace } from "../eval/workspace-diagnostics";
import { WorkspaceTitleBar } from "../workspace/workspace-title-bar";
import { WebPreviewUnavailable } from "../workspace/web-preview-unavailable";
import type { WorkspaceSlots } from "../workspace/workspace-slots";
import { traceForReply, type WorkspaceTrace } from "../eval/workspace-trace-data";
import { useWorksSession, type StoredSession } from "./use-works-session";
import { WorkspaceSurface } from "../workspace/zentrix-workspace-views";
import { worksAgentsPage } from "../workspace/workspace-products";

const Conversation = dynamic(() => import("@/features/works/components/conversation").then(({ WorkspaceConversation }) => WorkspaceConversation));
const ResourceFiles = dynamic(() => import("../workspace/resource-files").then((module) => module.ResourceFiles));

const detailTabs = [
  { id: "info", label: "信息" },
  { id: "agent-files", label: "文件" },
  { id: "agent-mcp", label: "应用与 MCP" },
  { id: "agent-skills", label: "技能" },
  { id: "agent-eval", label: "评测" },
  { id: "trace", label: "Trace" },
] as const;

export function WorksAgentDetail({ sessionId, sessionTitle, initialModel, extensions, onTraceDetailOpen, showShieldScore, onEvalOpen, onBack, onReturn }: {
  sessionId: string;
  sessionTitle: string;
  initialModel?: WorksPromptModel;
  extensions: WorkspaceSlots["zenova.agent.detail_tabs"];
  onTraceDetailOpen?: (trace: WorkspaceTrace) => void;
  showShieldScore: boolean;
  onEvalOpen?: () => void;
  onBack: () => void;
  onReturn?: () => void;
}) {
  const { "info": InfoIcon, ellipsis: MoreIcon, "arrow-left": ReturnIcon, copy: CopyIcon } = useIcons();
  const [selected, setSelected] = useState("info");
  const [selectedTrace, setSelectedTrace] = useState<WorkspaceTrace>();
  const traceTab = useRef<HTMLButtonElement>(null);
  const conversation = useWorksSession(sessionId);
  const sessionQuery = conversation.session;
  const session = sessionQuery.data;
  const breadcrumb = { label: worksAgentsPage.label, onBack };
  const showFiles = extensions.includes("agent-files");
  const tabs = detailTabs.filter(({ id }) => {
    if (id === "info") return true;
    if (id === "trace") return Boolean(onTraceDetailOpen);
    return extensions.includes(id);
  });
  const active = tabs.some(({ id }) => id === selected) ? selected : "info";
  if (active !== selected) setSelected(active);

  async function copySessionId() {
    try {
      await navigator.clipboard.writeText(sessionId);
      toast.success("已复制会话 ID");
    } catch {
      toast.error("复制失败，请重试。");
    }
  }

  if (!session || sessionQuery.error) return <WorkspaceSurface title={sessionTitle} breadcrumb={breadcrumb}>
    <p role={sessionQuery.error ? "alert" : "status"} className="text-body text-fg-muted">{sessionQuery.error?.message ?? "正在加载会话…"}</p>
    {sessionQuery.error && <Button variant="tertiary" onClick={() => void sessionQuery.refetch()}>重试</Button>}
  </WorkspaceSurface>;

  const demoArtifacts = session.id === "works-theme";
  const lastModel = session.messages?.findLast(message => message.role === "assistant" && (message.modelId || message.model));
  return (
    <Conversation
      key={conversation.identity}
      conversation={conversation}
      demoArtifacts={demoArtifacts}
      defaultModelId={session.agentModelId}
      initialModel={lastModel ?? (initialModel && { modelId: initialModel.id, model: initialModel.name, provider: initialModel.provider })}
      title={session.title}
      renderHeader={({ title, actions }) => <>
        <WorkspaceTitleBar title={title} actions={actions} breadcrumb={breadcrumb} />
        <h1 className="sr-only">{title}</h1>
      </>}
      defaultPanelOpen={false}
      showFiles={showFiles}
      panelToggleIcon={InfoIcon}
      workspaceLabels={{ showPanel: "展开会话详情", hidePanel: "收起会话详情", preview: "详情" }}
      headerActions={<DropdownMenu>
        <DropdownTrigger render={<Button aria-label="更多会话操作" title="更多会话操作" iconOnly size="sm" variant="ghost"><MoreIcon aria-hidden /></Button>} />
        <DropdownContent align="end">
          <MenuItem index={0} icon={CopyIcon} label="复制会话 ID" onSelect={() => void copySessionId()} />
          {onReturn && <MenuItem index={1} icon={ReturnIcon} label="返回来源" onSelect={onReturn} />}
        </DropdownContent>
      </DropdownMenu>}
      onReplyTraceOpen={onTraceDetailOpen ? (message) => {
        setSelectedTrace((!message.attemptId && session.traces?.[message.id]) || traceForReply(message));
        setSelected("trace");
        requestAnimationFrame(() => traceTab.current?.focus());
      } : undefined}
      onArtifactOpen={() => {
        if (showFiles) setSelected("agent-files");
      }}
      renderArtifacts={(files) => <WorksSessionPanel
        session={session}
        demoArtifacts={demoArtifacts}
        tabs={tabs}
        active={active}
        onSelect={setSelected}
        onEvalOpen={onEvalOpen}
        files={files}
        traceTabRef={traceTab}
        trace={selectedTrace}
        onTraceDetailOpen={onTraceDetailOpen}
        showShieldScore={showShieldScore}
      />}
    />
  );
}

function WorksSessionPanel({ session, demoArtifacts, tabs, active, onSelect, onEvalOpen, files, traceTabRef, trace, onTraceDetailOpen, showShieldScore }: {
  session: StoredSession;
  demoArtifacts: boolean;
  tabs: readonly (typeof detailTabs)[number][];
  active: string;
  onSelect: (id: string) => void;
  onEvalOpen?: () => void;
  files: ReactNode;
  traceTabRef: Ref<HTMLButtonElement>;
  trace?: WorkspaceTrace;
  onTraceDetailOpen?: (trace: WorkspaceTrace) => void;
  showShieldScore: boolean;
}) {
  const fields = [
    ["会话 ID", session.id],
    ["智能体", session.agent],
    ...(session.channelSource ? [["会话来源", `${enterpriseChannelProviders[session.channelSource.kind].label}私聊 · ${session.channelSource.connectionName}`]] : []),
    ...(session.description ? [["说明", session.description]] : []),
  ];

  return (
    <Tabs value={active} onValueChange={onSelect} variant="underline" color="default" className="flex h-full min-h-0 flex-col">
      <TabsList aria-label="会话详情页签" className="mx-0 mb-0 mt-1 max-w-full shrink-0 self-stretch px-2">
        {tabs.map(({ id, label }) => <TabItem key={id} ref={id === "trace" ? traceTabRef : undefined} value={id} label={label} className="shrink-0 px-2 sm:px-3" />)}
      </TabsList>
      <TabPanel value="info" className="min-h-0 flex-1 overflow-y-auto p-4">
        <dl className="space-y-4 text-body">
          {fields.map(([label, value]) => (
            <div key={label} className="space-y-1">
              <dt className="text-label text-fg-muted">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
          {session.badge && (
            <div className="space-y-1">
              <dt className="text-label text-fg-muted">状态</dt>
              <dd><Badge size="sm" status={session.badgeStatus ?? "neutral"}>{session.badge}</Badge></dd>
            </div>
          )}
        </dl>
      </TabPanel>
      {tabs.some(({ id }) => id === "agent-files") && (
        <TabPanel value="agent-files" keepMounted className="min-h-0 flex-1 overflow-hidden">
          {demoArtifacts ? files : session.files?.length
            ? <div className="h-full overflow-y-auto p-4"><ResourceFiles files={session.files} directoryLabel="会话文件" emptyLabel="此会话暂无文件。" /></div>
            : <p className="p-4 text-body text-fg-muted">此会话暂无文件。</p>}
        </TabPanel>
      )}
      {tabs.some(({ id }) => id === "agent-mcp") && (
        <TabPanel value="agent-mcp" className="min-h-0 flex-1 overflow-y-auto p-4">
          <h3 className="text-body font-semibold">会话工具调用</h3>
          {session.tools?.length ? <ul className="mt-2 divide-y divide-border-subtle">
            {session.tools.map((tool) => (
              <li key={tool.id} className="space-y-1 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="text-body">{tool.name}</code>
                  <Badge size="sm" status={tool.status === "success" ? "success" : tool.status === "error" ? "danger" : "info"}>{tool.status === "success" ? "成功" : tool.status === "error" ? "失败" : "运行中"}</Badge>
                </div>
                {tool.result && <p className="break-words text-body text-fg-muted">{tool.result}</p>}
              </li>
            ))}
          </ul> : <p className="mt-2 text-body text-fg-muted">此会话暂无工具调用。</p>}
        </TabPanel>
      )}
      {tabs.some(({ id }) => id === "agent-skills") && (
        <TabPanel value="agent-skills" className="min-h-0 flex-1 overflow-y-auto p-4">
          {session.skillUses?.length ? <ul className="divide-y divide-border-subtle text-body">
            {session.skillUses.map((skill) => <li key={skill.id} className="py-3">
              <div className="font-medium">{skill.name}</div>
              <code className="text-label text-fg-muted">{skill.id}</code>
            </li>)}
          </ul> : <p className="text-body text-fg-muted">此会话暂无技能调用。</p>}
        </TabPanel>
      )}
      {tabs.some(({ id }) => id === "agent-eval") && (
        <TabPanel value="agent-eval" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <WebPreviewUnavailable />
          {onEvalOpen && <Button variant="tertiary" size="sm" onClick={onEvalOpen}>打开 Eval</Button>}
        </TabPanel>
      )}
      {onTraceDetailOpen && (
        <TabPanel value="trace" className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {trace
            ? <SessionMessageTrace trace={trace} showShieldScore={showShieldScore} onOpenInEval={() => onTraceDetailOpen(trace)} />
            : <p className="p-4 text-body text-fg-muted">在对话回复下方点击「查看 Trace」，即可查看对应的调用链。</p>}
        </TabPanel>
      )}
    </Tabs>
  );
}
