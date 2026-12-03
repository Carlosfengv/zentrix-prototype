"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, AlertAction, AlertIcon, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownContent, DropdownMenu, DropdownTrigger } from "@/components/ui/dropdown";
import { InlineNotice } from "@/components/ui/inline-notice";
import { MenuItem } from "@/components/ui/menu-item";
import { PageBody, PageContentHeader, PageTitle } from "@/components/ui/page-layout";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { mockRequest } from "@/lib/api/client";
import { mockKey, useMockRecord, useMockScope } from "@/lib/api/hooks";
import { worksAgentInformationPath, type AgentRuntimeAction, type WorksAgentInformation, type WorksAgentInformationChange } from "@/lib/api/works-agent-information";
import { tenantWorksAgentQueryScope, worksAgentPath, worksAgentsPath, type WorksAgentSummary } from "@/lib/api/works-agents";
import { worksScheduledTasksPath } from "@/lib/api/works-scheduled-tasks";
import { useIcon } from "@/lib/icon-context";
import { worksAgentsPage } from "../workspace/workspace-products";
import { WorkspaceTitleBar } from "../workspace/workspace-title-bar";
import { WorkspaceLoadState, WorkspaceSurface } from "../workspace/zentrix-workspace-views";
import { AgentInformationPanel } from "./works-agent-information";
import { WorksAgentChannelsSection } from "./works-agent-channels";
import { AgentAuditPanel, AgentCapabilitiesPanel, AgentEventsPanel, AgentMemoryPanel, AgentTerminalPanel, AgentUsagePanel } from "./works-agent-panels";
import { WorksScheduledTasks, type WorksTaskTarget } from "./works-scheduled-tasks";
import { worksTabIcons } from "./works-tab-icons";

const WorksAgentFolder = dynamic(() => import("./works-file-space").then(({ WorksAgentFolder }) => WorksAgentFolder));

const detailTabs = [
  { id: "information", label: "智能体", icon: "user" },
  { id: "apps", label: "应用", icon: "grid" },
  { id: "skills", label: "技能", icon: "file-text" },
  { id: "automations", label: "定时任务", icon: "calendar" },
  { id: "events", label: "运行历史", icon: "clock" },
  { id: "workspace", label: "文件夹", icon: "folder" },
  { id: "workspaceConsole", label: "终端", icon: "monitor" },
  { id: "memory", label: "记忆", icon: "brain" },
  { id: "conversations", label: "用量统计", icon: "table" },
  { id: "audit", label: "操作审计", icon: "shield" },
] as const satisfies readonly { id: string; label: string; icon: keyof typeof worksTabIcons }[];
const actionLabels = { enable: "启动", disable: "停止", restart: "重启" };
type InformationCommand = WorksAgentInformationChange | { action: AgentRuntimeAction };

export function WorksAgentProfile({ id, name, tenantWide, onBack, conversationWorkspaceId, onStartConversation, onAgentUpdated, onOpenCapability, onOpenSession, onOpenTask }: {
  id: string;
  name: string;
  tenantWide: boolean;
  onBack: () => void;
  conversationWorkspaceId?: string;
  onStartConversation: (agentId: string) => Promise<void>;
  onAgentUpdated?: (agent: WorksAgentSummary) => void;
  onOpenCapability?: (kind: "apps" | "skills", id: string, name: string) => void;
  onOpenSession?: (session: { id: string; title: string }) => void;
  onOpenTask?: (task: WorksTaskTarget) => void;
}) {
  const queryScope = tenantWide ? tenantWorksAgentQueryScope : undefined;
  const scope = useMockScope(queryScope);
  const client = useQueryClient();
  const path = worksAgentInformationPath(id);
  const query = useMockRecord<WorksAgentInformation>(path, queryScope);
  const [tab, setTab] = useState("information");
  const [action, setAction] = useState<AgentRuntimeAction | null>(null);
  const [starting, setStarting] = useState(false);
  const breadcrumb = { label: worksAgentsPage.label, onBack };

  const { mutateAsync, isPending } = useMutation({
    scope: { id: JSON.stringify(mockKey(scope, path)) },
    mutationFn: (change: InformationCommand) => mockRequest<WorksAgentInformation>(path, { scope, method: "PATCH", body: change }),
    onSuccess: async (saved, change) => {
      const key = mockKey(scope, path);
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData(key, saved);
      onAgentUpdated?.(saved.agent);
      void client.invalidateQueries({
        queryKey: key.slice(0, -3),
        predicate: ({ queryKey }) => queryKey.at(-1) === worksAgentsPath || queryKey.at(-1) === worksAgentPath(id)
          || String(queryKey.at(-1)).startsWith(worksScheduledTasksPath),
      });
      toast.success("action" in change ? `已${actionLabels[change.action]}智能体` : "智能体配置已保存");
    },
    onError: (error) => { toast.error(error.message); void query.refetch(); },
  });

  async function save(change: InformationCommand) {
    try { await mutateAsync(change); return true; }
    catch { return false; }
  }

  async function startConversation() {
    setStarting(true);
    try { await onStartConversation(id); }
    finally { setStarting(false); }
  }

  const information = query.data;
  const needsAttention = information?.agent.runtime.phase === "needs_attention";
  const RuntimeStatusIcon = useIcon(needsAttention ? "circle-x" : "pause");
  if (!information || query.error) return <WorkspaceSurface title={name} breadcrumb={breadcrumb}>
    <WorkspaceLoadState error={query.error} loadingLabel="正在加载智能体…" onRetry={() => void query.refetch()} />
  </WorkspaceSurface>;

  const { agent, activity, capabilities, terminal, memory, usage, statistics, audit } = information;
  const canChat = conversationWorkspaceId === agent.workspaceId;
  const allowed = agent.runtime.allowedActions;
  const visibleTabs = detailTabs.filter(({ id }) => id !== "audit" || audit !== undefined);
  const activeTab = visibleTabs.some(({ id }) => id === tab) ? tab : "information";
  const unavailable = agent.runtime.phase !== "ready";

  return <div className="flex h-full min-h-0 min-w-0 flex-col">
    <WorkspaceTitleBar title={agent.name} breadcrumb={breadcrumb} actions={allowed.length > 0 && <DropdownMenu>
      <DropdownTrigger render={<Button size="sm" variant="tertiary" disabled={isPending} />}>管理</DropdownTrigger>
      <DropdownContent align="end">
        {allowed.map(({ action: item }, index) => <MenuItem key={item} index={index} label={actionLabels[item]} onSelect={() => setAction(item)} />)}
      </DropdownContent>
    </DropdownMenu>} />
    <PageTitle className="sr-only">{agent.name}</PageTitle>
    {unavailable && <div className="shrink-0 px-4 pt-2">
      <Alert status={needsAttention ? "danger" : "warning"} role="group">
        <AlertIcon><RuntimeStatusIcon size={16} /></AlertIcon>
        <AlertTitle>{needsAttention ? "智能体运行需要处理。" : "智能体已停止。"}</AlertTitle>
        {agent.runtime.nextStep === "view_events" && <AlertAction>
          <Button type="button" size="sm" variant="tertiary" onClick={() => setTab("events")}>查看运行历史</Button>
        </AlertAction>}
      </Alert>
    </div>}
    <Tabs value={activeTab} onValueChange={setTab} variant="pill" className="flex min-h-0 min-w-0 flex-1 flex-col gap-0">
      <PageContentHeader className="flex-nowrap overflow-hidden border-b-hairline px-3 py-1.5">
        <TabsList aria-label="智能体详情页签" className="w-max max-w-full min-w-0 justify-start overflow-x-auto scrollbar-hide bg-transparent">
          {visibleTabs.map(({ id, label, icon }) => <TabItem key={id} value={id} label={label} icon={worksTabIcons[icon]} className="shrink-0" />)}
        </TabsList>
      </PageContentHeader>
      <PageBody className={activeTab === "workspace" && !unavailable ? "flex max-w-none flex-col overflow-hidden p-0" : "max-w-none p-4"}>
        <TabPanel value="information">
          <AgentInformationPanel information={information} saving={isPending} canChat={canChat} starting={starting} onChat={() => void startConversation()}
            channelTools={<WorksAgentChannelsSection key={`${agent.workspaceId}/${id}`} agentId={id} workspaceId={agent.workspaceId} canUse={canChat} onOpenSession={onOpenSession} />}
            onOpenEvents={() => setTab("events")} onSave={save} />
        </TabPanel>
        <TabPanel value="apps"><AgentCapabilitiesPanel kind="apps" capabilities={capabilities.apps}
          onOpen={onOpenCapability ? (id, name) => onOpenCapability("apps", id, name) : undefined} /></TabPanel>
        <TabPanel value="skills"><AgentCapabilitiesPanel kind="skills" capabilities={capabilities.skills}
          onOpen={onOpenCapability ? (id, name) => onOpenCapability("skills", id, name) : undefined} /></TabPanel>
        <TabPanel value="automations">{onOpenTask
          ? <WorksScheduledTasks agentId={id} onOpenTask={onOpenTask} />
          : <InlineNotice>任务记录按智能体所属工作空间授权。</InlineNotice>}
        </TabPanel>
        <TabPanel value="events"><AgentEventsPanel events={activity.recentEvents.items} /></TabPanel>
        <TabPanel value="workspace" className="flex min-h-0 min-w-0 flex-1 flex-col">
          {unavailable ? <InlineNotice variant="emphasized" tone="warning">智能体已停止。启动后可查看工作目录。</InlineNotice>
            : <WorksAgentFolder agentId={agent.id} workspaceId={agent.workspaceId} />}
        </TabPanel>
        <TabPanel value="workspaceConsole"><AgentTerminalPanel terminal={unavailable ? [] : terminal} /></TabPanel>
        <TabPanel value="memory"><AgentMemoryPanel memory={memory} /></TabPanel>
        <TabPanel value="conversations"><AgentUsagePanel usage={usage} statistics={statistics} onOpenSession={onOpenSession} /></TabPanel>
        {audit && <TabPanel value="audit"><AgentAuditPanel audit={audit} /></TabPanel>}
      </PageBody>
    </Tabs>
    <Dialog open={Boolean(action)} onOpenChange={(open) => { if (!open && !isPending) setAction(null); }}>
      {action && <DialogContent size="sm" closeButtonLabel="关闭" closeButtonDisabled={isPending}>
        <DialogHeader><DialogTitle>{actionLabels[action]}「{agent.name}」</DialogTitle><DialogDescription>结果将记录在运行历史和操作审计中。</DialogDescription></DialogHeader>
        <DialogFooter>
          <Button variant="tertiary" disabled={isPending} onClick={() => setAction(null)}>取消</Button>
          <Button loading={isPending} onClick={async () => { if (await save({ action })) setAction(null); }}>确认{actionLabels[action]}</Button>
        </DialogFooter>
      </DialogContent>}
    </Dialog>
  </div>;
}
