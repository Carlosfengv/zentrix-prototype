"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ResourceListItemIdentity } from "@/components/blocks/resource-list-table-01";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownContent, DropdownMenu, DropdownTrigger } from "@/components/ui/dropdown";
import { Input } from "@/components/ui/input";
import { MenuItem } from "@/components/ui/menu-item";
import { PageDescription } from "@/components/ui/page-layout";
import { useMockCollection, useMockRecord, useMockScope } from "@/lib/api/hooks";
import { worksAgentInformationPath, type WorksAgentInformation } from "@/lib/api/works-agent-information";
import { tenantWorksAgentQueryScope, worksAgentsPath, type WorksAgentSummary } from "@/lib/api/works-agents";
import { useIcons } from "@/lib/icon-context";
import { mcpListIconProps } from "../connect/mcp-resource-view";
import { WorkspaceLoadState, WorkspaceSurface } from "../workspace/zentrix-workspace-views";
import { WorksPromptInput } from "./components/conversation-parts";
import { useWorksModelSelection } from "./use-works-model-selection";
import type { WorksFirstTurn } from "./use-works-session";
import { WorksAgentAvatar } from "./works-agent-avatar";
import { worksAgentRuntimeStates } from "./works-agent-display";
import type { WorksApplicationTarget } from "./works-application-detail";

const agentNameOrder = new Intl.Collator("zh-CN");
const locale = "zh-CN";
type PromptDraft = Pick<WorksFirstTurn, "text" | "files">;
const emptyDraft: PromptDraft = { text: "", files: [] };

function ConversationAgentPicker({ agents, agent, disabled, onSelect }: {
  agents: readonly WorksAgentSummary[];
  agent: WorksAgentSummary;
  disabled: boolean;
  onSelect: (id: string) => void;
}) {
  const { "chevron-down": Chevron, search: Search } = useIcons();
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const options = agents.filter(({ name }) => name.toLowerCase().includes(term));
  const checkedIndex = options.findIndex(({ id }) => id === agent.id);

  return <DropdownMenu disabled={disabled} onOpenChange={(open) => { if (!open) setSearch(""); }}>
    <DropdownTrigger render={<button type="button" disabled={disabled} aria-label={`切换智能体，当前为${agent.name}`}
      className="inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-lg px-2 text-title font-medium text-fg-default outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-focus-ring disabled:opacity-60">
      <span className="min-w-0 truncate">👋 Hi，我是 {agent.name}</span>
      <Chevron aria-hidden size={16} className="shrink-0 text-fg-muted" />
    </button>} />
    <DropdownContent aria-label="切换智能体" align="center" sideOffset={8} checkedIndex={checkedIndex >= 0 ? checkedIndex : undefined}
      className="w-80 max-w-[calc(100vw-2rem)]">
      <div className="relative mb-1">
        <Search aria-hidden size={16} className="pointer-events-none absolute top-1/2 left-2.5 z-content -translate-y-1/2 text-fg-muted" />
        <Input autoFocus aria-label="搜索智能体" placeholder="搜索智能体" className="w-full pl-8" value={search}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => { if (event.key.length === 1) event.stopPropagation(); }} />
      </div>
      <div className="max-h-64 overflow-y-auto">
        {options.map(({ id, name, status }, index) => <MenuItem key={id} index={index} label={name} checked={agent.id === id}
          disabled={status !== "running"} onSelect={() => onSelect(id)} leading={<WorksAgentAvatar name={name} size="sm" />}
          trailing={<Badge size="sm" variant="dot" status={worksAgentRuntimeStates[status].tone}>{worksAgentRuntimeStates[status].label}</Badge>} />)}
        {options.length === 0 && <p role="status" className="px-2 py-4 text-center text-label text-fg-muted">没有匹配的智能体。</p>}
      </div>
    </DropdownContent>
  </DropdownMenu>;
}

function ConversationLauncher({ agent, agents, tenantWide, readOnly, draft, focusComposer, onDraftChange, onSelect, onStart, onOpenApplication }: {
  agent: WorksAgentSummary;
  agents: readonly WorksAgentSummary[];
  tenantWide: boolean;
  readOnly: boolean;
  draft: PromptDraft;
  focusComposer: boolean;
  onDraftChange: (change: Partial<PromptDraft>) => void;
  onSelect: (id: string) => void;
  onStart: (agentId: string, turn: WorksFirstTurn) => Promise<boolean>;
  onOpenApplication: (target: WorksApplicationTarget) => void;
}) {
  const { link: Link } = useIcons();
  const information = useMockRecord<WorksAgentInformation>(worksAgentInformationPath(agent.id), tenantWide ? tenantWorksAgentQueryScope : undefined);
  const modelSelection = useWorksModelSelection(information.data?.model.current?.modelId);
  const [sending, setSending] = useState(false);
  const pending = useRef(false);
  const apps = (information.data?.capabilities.apps ?? []).flatMap((app) =>
    app.effectiveEnabled && app.catalogId ? [{ ...app, id: app.catalogId }] : []).slice(0, 4);
  const unavailable = agent.status !== "running" || information.data?.agent.runtime.chat.canSend === false;
  const disabled = readOnly || unavailable || information.isPending || sending;

  async function send(text: string, files: File[]) {
    const model = modelSelection.selected;
    if (pending.current || disabled || !modelSelection.canSend || !model || (!text && !files.length)) return;
    pending.current = true;
    setSending(true);
    try {
      if (await onStart(agent.id, { text, files, model })) onDraftChange(emptyDraft);
    } finally {
      pending.current = false;
      setSending(false);
    }
  }

  return <>
    <header className="grid w-full min-w-0 justify-items-center gap-2.5 pb-2 text-center">
      <WorksAgentAvatar name={agent.name} size="lg" className="size-24" fallbackClassName="group-data-[size=lg]/avatar:text-heading" />
      <ConversationAgentPicker agents={agents} agent={agent} disabled={sending} onSelect={onSelect} />
      <p className="max-w-[48ch] text-body leading-7 text-fg-muted">{agent.description.trim() || "你的智能助手"}</p>
    </header>
    <div className="w-full">
      <WorksPromptInput locale={locale} modelSelection={modelSelection}
        minRows={4}
        value={draft.text} onValueChange={(text) => onDraftChange({ text })}
        files={draft.files} onFilesChange={(files) => onDraftChange({ files })}
        onSend={(text, files) => void send(text, files)} disabled={disabled}
        textareaProps={{ "aria-label": "消息", autoFocus: focusComposer && !disabled, maxLength: 100_000 }}
        placeholder={`可以向 ${agent.name} 询问任何事情…`} />
    </div>
    {(sending || readOnly || unavailable) && <p role="status" className="text-center text-label text-fg-muted">
      {sending ? "正在创建会话…" : readOnly ? "当前为只读模式。" : "当前智能体暂时无法对话。"}
    </p>}
    {apps.length > 0 && <section className="w-full min-w-0 px-1 pt-1" aria-label="常用应用">
      <div className="mb-2 flex items-center gap-1.5 text-fg-muted">
        <Link aria-hidden size={16} />
        <h2 className="text-body font-medium">常用应用</h2>
      </div>
      <ul className="grid gap-2 md:grid-cols-2">
        {apps.map((app) => <li key={app.id} className="min-w-0">
          <button type="button" aria-label={`查看${app.name}`} title={app.description || app.name}
            className="w-full min-w-0 rounded-xl bg-hover p-2.5 text-left outline-none hover:bg-active focus-visible:ring-2 focus-visible:ring-focus-ring"
            onClick={() => onOpenApplication({ id: app.id, name: app.name, recordIds: apps.map(({ id }) => id) })}>
            <ResourceListItemIdentity resource={{ id: app.id, name: app.name, description: app.description, status: "enabled", ...mcpListIconProps(app) }} />
          </button>
        </li>)}
      </ul>
    </section>}
  </>;
}

export function WorksConversationStart({ workspaceId, tenantWide, selectedAgentId, incomingFiles, onFilesApplied, onSelectAgent, onStart, onOpenAgents, onOpenApplication }: {
  workspaceId?: string;
  tenantWide: boolean;
  selectedAgentId?: string;
  incomingFiles?: File[];
  onFilesApplied: (files: File[]) => void;
  onSelectAgent: (agentId?: string) => void;
  onStart: (agentId: string, turn: WorksFirstTurn) => Promise<boolean>;
  onOpenAgents: () => void;
  onOpenApplication: (target: WorksApplicationTarget) => void;
}) {
  const { accountId, tenantId, impersonationId, scenario } = useMockScope();
  const draftScope = `${accountId}:${tenantId}:${workspaceId}:${impersonationId ?? "direct"}`;
  const query = useMockCollection<WorksAgentSummary>(worksAgentsPath, { scope: tenantWide ? tenantWorksAgentQueryScope : undefined });
  const agents = useMemo(() => (query.data ?? []).filter((agent) => agent.workspaceId === workspaceId)
    .sort((left, right) => agentNameOrder.compare(left.name, right.name)), [query.data, workspaceId]);
  const [drafts, setDrafts] = useState<Record<string, PromptDraft>>({});
  useEffect(() => {
    if (!incomingFiles?.length || !selectedAgentId) return;
    const draftKey = `${draftScope}:${selectedAgentId}`;
    setDrafts((previous) => {
      const draft = previous[draftKey] ?? emptyDraft;
      const fileKey = (file: File) => JSON.stringify([file.name, file.size, file.lastModified]);
      const files = new Map([...draft.files, ...incomingFiles].map((file) => [fileKey(file), file]));
      return { ...previous, [draftKey]: { ...draft, files: [...files.values()] } };
    });
    onFilesApplied(incomingFiles);
  }, [draftScope, incomingFiles, selectedAgentId, onFilesApplied]);
  const agent = selectedAgentId ? agents.find(({ id }) => id === selectedAgentId)
    : agents.find(({ status }) => status === "running") ?? agents[0];
  const draftKey = `${draftScope}:${agent?.id}`;

  return <WorkspaceSurface title="新会话" bodyClassName="@container/thread p-0">
    <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col items-center justify-center-safe gap-3 px-4 py-6 @sm/thread:px-8">
      {query.error || query.isPending
        ? <WorkspaceLoadState error={query.error} loadingLabel="正在加载智能体…" onRetry={() => void query.refetch()} />
        : agent ? <ConversationLauncher key={draftKey} agent={agent} agents={agents} tenantWide={tenantWide} readOnly={scenario === "readonly"}
          draft={drafts[draftKey] ?? emptyDraft} focusComposer={selectedAgentId === agent.id}
          onDraftChange={(change) => setDrafts((current) => ({
            ...current, [draftKey]: { ...(current[draftKey] ?? emptyDraft), ...change },
          }))}
          onSelect={onSelectAgent} onStart={onStart} onOpenApplication={onOpenApplication} />
        : selectedAgentId && agents.length > 0 ? <>
          <PageDescription className="mt-0 text-center">所选智能体已不可用。</PageDescription>
          <Button type="button" size="sm" variant="tertiary" onClick={() => onSelectAgent()}>重新选择</Button>
        </>
        : <>
          <PageDescription className="mt-0 text-center">当前工作空间还没有可用的智能体。</PageDescription>
          <Button type="button" size="sm" variant="tertiary" onClick={onOpenAgents}>前往智能体</Button>
        </>}
    </div>
  </WorkspaceSurface>;
}
