"use client";

import { useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownContent, DropdownMenu, DropdownTrigger } from "@/components/ui/dropdown";
import { MenuItem } from "@/components/ui/menu-item";
import { NavItem, NavItemContent, NavItemLabel, NavItemLeading, NavItemTrigger } from "@/components/ui/nav-item";
import { NavMenu } from "@/components/ui/nav-menu";
import { useIcons } from "@/lib/icon-context";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import type { OpenTrace } from "../eval/workspace-diagnostics";
import { workspaceIcons } from "../workspace/workspace-icons";
import { WorkspaceTitleBar } from "../workspace/workspace-title-bar";
import type { WorkspaceSlots } from "../workspace/workspace-slots";
import { traceForReply } from "../eval/workspace-trace-data";
import { useWorksSession, type StoredSession, type WorksSessionSummary } from "./use-works-session";
import { WorkspaceSurface } from "../workspace/zentrix-workspace-views";

export function renderWorksSidebarSessions({ sessions, activeSessionId, query, onSessionOpen, onNavigate }: {
  sessions: readonly WorksSessionSummary[];
  activeSessionId?: string;
  query: string;
  onSessionOpen: (session: WorksSessionSummary) => void;
  onNavigate: () => void;
}) {
  const SessionIcon = workspaceIcons.chat;
  const term = query.trim().toLowerCase();
  const filtered = sessions.filter(({ title }) => title.toLowerCase().includes(term));
  if (filtered.length === 0) return { hasItems: false, node: null };

  return {
    hasItems: true,
    node: (
      <section>
        <p className="px-3 pb-1 text-label text-fg-subtle">会话</p>
        <NavMenu activeValue={activeSessionId} aria-label="Works 会话" keyboardNavigation="roving">
          {filtered.map((session) => (
            <NavItem key={session.id} value={session.id}>
              <NavItemTrigger
                className="h-8 gap-1.5 px-2"
                onClick={() => {
                  onSessionOpen(session);
                  onNavigate();
                }}
                render={<button type="button" title={session.title} />}
              >
                <NavItemLeading><SessionIcon aria-hidden size={16} /></NavItemLeading>
                <NavItemContent><NavItemLabel>{session.title}</NavItemLabel></NavItemContent>
              </NavItemTrigger>
            </NavItem>
          ))}
        </NavMenu>
      </section>
    ),
  };
}

const Conversation = dynamic(() => import("@/features/works/components/conversation").then(({ WorkspaceConversation }) => WorkspaceConversation));

const detailTabs = [
  { id: "info", label: "信息" },
  { id: "agent-files", label: "文件" },
  { id: "agent-mcp", label: "应用与 MCP" },
  { id: "agent-skills", label: "技能" },
  { id: "agent-eval", label: "评测" },
] as const;

export function WorksAgentDetail({ sessionId, extensions, onTraceOpen, onEvalOpen, onReturn }: {
  sessionId: string;
  extensions: WorkspaceSlots["zenova.agent.detail_tabs"];
  onTraceOpen?: OpenTrace;
  onEvalOpen: () => void;
  onReturn?: () => void;
}) {
  const { "info": InfoIcon, ellipsis: MoreIcon, "arrow-left": ReturnIcon, copy: CopyIcon } = useIcons();
  const [selected, setSelected] = useState("info");
  const conversation = useWorksSession(sessionId);
  const sessionQuery = conversation.session;
  const session = sessionQuery.data;
  const showFiles = extensions.includes("agent-files");
  const tabs = detailTabs.filter(({ id }) => id === "info" || extensions.includes(id));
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

  if (!session || sessionQuery.error) return <WorkspaceSurface title="会话">
    <p role={sessionQuery.error ? "alert" : "status"} className="text-body text-fg-muted">{sessionQuery.error?.message ?? "正在加载会话…"}</p>
    {sessionQuery.error && <Button variant="tertiary" onClick={() => void sessionQuery.refetch()}>重试</Button>}
  </WorkspaceSurface>;

  const demoArtifacts = session.id === "works-theme";
  return (
    <Conversation
      key={conversation.identity}
      conversation={conversation}
      demoArtifacts={demoArtifacts}
      title={session.title}
      renderHeader={({ title, actions }) => <WorkspaceTitleBar title={title} actions={actions} />}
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
      onReplyTraceOpen={onTraceOpen ? (message, trigger) => onTraceOpen(
        (!message.attemptId && session.traces?.[message.id]) || traceForReply(message),
        trigger,
      ) : undefined}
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
      />}
    />
  );
}

function WorksSessionPanel({ session, demoArtifacts, tabs, active, onSelect, onEvalOpen, files }: {
  session: StoredSession;
  demoArtifacts: boolean;
  tabs: readonly (typeof detailTabs)[number][];
  active: string;
  onSelect: (id: string) => void;
  onEvalOpen: () => void;
  files: ReactNode;
}) {
  const fields = [
    ["会话 ID", session.id],
    ["智能体", session.agent],
    ...(session.description ? [["说明", session.description]] : []),
  ];

  return (
    <Tabs value={active} onValueChange={onSelect} variant="underline" color="default" className="flex h-full min-h-0 flex-col">
      <TabsList aria-label="会话详情页签" className="mx-0 mb-0 mt-1 shrink-0 self-stretch px-2">
        {tabs.map(({ id, label }) => <TabItem key={id} value={id} label={label} className="shrink-0 px-2 sm:px-3" />)}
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
          {demoArtifacts ? files : <p className="p-4 text-body text-fg-muted">此会话暂无文件。</p>}
        </TabPanel>
      )}
      {tabs.some(({ id }) => id === "agent-mcp") && (
        <TabPanel value="agent-mcp" className="min-h-0 flex-1 overflow-y-auto p-4">
          <h3 className="text-body font-semibold">会话工具调用</h3>
          {session.tools.length ? <ul className="mt-2 divide-y divide-border-subtle">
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
          <p className="text-body text-fg-muted">此智能体暂无已配置的技能。</p>
        </TabPanel>
      )}
      {tabs.some(({ id }) => id === "agent-eval") && (
        <TabPanel value="agent-eval" className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <p className="text-body text-fg-muted">此会话暂无评测结果。</p>
          <Button variant="tertiary" size="sm" onClick={onEvalOpen}>打开 Eval</Button>
        </TabPanel>
      )}
    </Tabs>
  );
}
