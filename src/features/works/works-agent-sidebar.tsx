"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownContent, DropdownMenu, DropdownTrigger } from "@/components/ui/dropdown";
import { Input } from "@/components/ui/input";
import { MenuItem } from "@/components/ui/menu-item";
import { NavItem, NavItemContent, NavItemLabel, NavItemLeading, NavItemTrigger } from "@/components/ui/nav-item";
import { NavMenu } from "@/components/ui/nav-menu";
import { SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarGroupTrigger } from "@/components/ui/sidebar";
import { toast } from "@/components/ui/toast";
import type { MockScope } from "@/lib/api/client";
import { useMockCollection, useMockMutation } from "@/lib/api/hooks";
import { worksSessionsPath } from "@/lib/api/works";
import { tenantWorksAgentQueryScope, worksAgentsPath, type WorksAgentSummary } from "@/lib/api/works-agents";
import { useIcons } from "@/lib/icon-context";
import { cn } from "@/lib/utils";
import type { StoredSession, WorksSessionSummary } from "./use-works-session";
import { WorksAgentAvatar } from "./works-agent-avatar";

export function groupWorksAgentSessions(sessions: readonly StoredSession[], agents: readonly WorksAgentSummary[]) {
  const groups = new Map(agents.map((agent) => [agent.id, { agent, sessions: [] as StoredSession[] }]));
  for (const session of sessions) {
    groups.get(session.agentId)?.sessions.push(session);
  }
  return [...groups.values()];
}

const relativeTime = new Intl.RelativeTimeFormat("zh-CN", { numeric: "auto", style: "short" });
const shortDate = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", timeZone: "Asia/Shanghai" });
const fullDate = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Shanghai" });
const initialSessionCount = 5;
const additionalSessionCount = 10;

function SessionTimestamp({ session }: { session: StoredSession }) {
  const lastMessage = session.messages?.at(-1)?.startedAt;
  const value = !lastMessage || (session.updatedAt && session.updatedAt > lastMessage) ? session.updatedAt : lastMessage;
  const timestamp = value ? Date.parse(value) : NaN;
  if (Number.isNaN(timestamp)) return null;
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000));
  const label = minutes === 0 ? "刚刚" : minutes < 60 ? relativeTime.format(-minutes, "minute")
    : minutes < 1440 ? relativeTime.format(-Math.floor(minutes / 60), "hour") : shortDate.format(timestamp);
  return <time dateTime={value} title={fullDate.format(timestamp)} className="whitespace-nowrap text-[10px] text-fg-subtle">{label}</time>;
}

export function WorksAgentSidebar({
  scope, tenantWide, canWrite, sessions, activeAgentId, activeSessionId, onSessionOpen, onAgentOpen, onStartConversation,
  onSessionRename, onSessionDelete, onNavigate,
}: {
  scope: MockScope;
  tenantWide: boolean;
  canWrite: boolean;
  sessions: readonly StoredSession[];
  activeAgentId?: string;
  activeSessionId?: string;
  onSessionOpen: (session: WorksSessionSummary) => void;
  onAgentOpen: (agent: WorksAgentSummary) => void;
  onStartConversation: (agentId: string) => Promise<void>;
  onSessionRename: (id: string, title: string) => void;
  onSessionDelete: (id: string) => void;
  onNavigate: () => void;
}) {
  const { "chevron-right": ChevronRight, ellipsis: More } = useIcons();
  const agentQuery = useMockCollection<WorksAgentSummary>(worksAgentsPath, { scope: tenantWide ? { ...scope, ...tenantWorksAgentQueryScope } : scope });
  const mutation = useMockMutation<WorksSessionSummary>(worksSessionsPath, { scope });
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [visibleSessionCounts, setVisibleSessionCounts] = useState<Record<string, number>>({});
  const [sessionToFocus, setSessionToFocus] = useState<string>();
  const revealedSessionRef = useRef<HTMLElement>(null);
  const [action, setAction] = useState<{ kind: "rename" | "delete"; session: StoredSession } | null>(null);
  const [titleInput, setTitleInput] = useState("");
  const groups = useMemo(() => groupWorksAgentSessions(sessions, (agentQuery.data ?? []).filter((agent) => agent.workspaceId === scope.workspaceId)),
    [sessions, agentQuery.data, scope.workspaceId]);
  const defaultOpenAgentId = activeAgentId ? undefined : groups.find((group) => group.sessions.length)?.agent.id;

  useEffect(() => {
    if (activeAgentId) setExpanded((current) => current[activeAgentId] ? current : { ...current, [activeAgentId]: true });
  }, [activeAgentId, activeSessionId]);

  useLayoutEffect(() => {
    if (sessionToFocus) revealedSessionRef.current?.focus({ preventScroll: true });
  }, [sessionToFocus]);

  function submitSessionAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || mutation.isPending) return;
    const { id } = action.session;
    if (action.kind === "rename") {
      const title = titleInput.trim();
      if (!title) return;
      mutation.mutate({ method: "PATCH", id, data: { title } }, { onSuccess: (session) => {
        onSessionRename(id, session.title);
        setAction(null);
        toast.success("已重命名会话");
      } });
    } else {
      mutation.mutate({ method: "DELETE", id }, { onSuccess: () => {
        onSessionDelete(id);
        setAction(null);
        toast.success("已删除会话");
      } });
    }
  }

  function renderSessionList(items: readonly StoredSession[], label: string) {
    return <NavMenu activeValue={activeSessionId ?? null} aria-label={label}
      keyboardNavigation="roving" className="[--active:var(--hover)] [&_[data-slot=nav-list]]:gap-0">
      {items.map((session) => <NavItem key={session.id} value={session.id} className="py-0">
        <NavItemTrigger ref={session.id === sessionToFocus ? revealedSessionRef : undefined}
          className="h-control-md gap-1 px-1.5" render={<button type="button" title={session.title} />}
          onClick={() => { onSessionOpen(session); onNavigate(); }}>
          <NavItemLeading className="size-5" />
          <NavItemContent><NavItemLabel>{session.title}</NavItemLabel></NavItemContent>
        </NavItemTrigger>
        <span className="relative mr-1 flex h-8 min-w-11 shrink-0 items-center justify-end">
          <span className={canWrite ? "transition-opacity group-hover/nav-item:opacity-0 group-focus-within/nav-item:opacity-0 pointer-coarse:pr-7" : undefined}>
            {session.badge ? <Badge size="sm" status={session.badgeStatus} className="h-5 rounded px-1 text-[10px] leading-5">{session.badge}</Badge> : <SessionTimestamp session={session} />}
          </span>
          {canWrite && <DropdownMenu>
            <DropdownTrigger render={<Button aria-label={`${session.title} 更多操作`} iconOnly size="xs" variant="ghost" type="button"
              className="pointer-events-none absolute right-0 opacity-0 group-hover/nav-item:pointer-events-auto group-hover/nav-item:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100"><More aria-hidden /></Button>} />
            <DropdownContent align="end" className="w-36">
              <MenuItem index={0} label="重命名会话" onSelect={() => { setTitleInput(session.title); setAction({ kind: "rename", session }); }} />
              <MenuItem index={1} label="删除会话" onSelect={() => setAction({ kind: "delete", session })} />
            </DropdownContent>
          </DropdownMenu>}
        </span>
      </NavItem>)}
    </NavMenu>;
  }

  if (!groups.length) return null;

  return <>
    <SidebarGroup>
      <SidebarGroupLabel>智能体</SidebarGroupLabel>
      <div className="space-y-1">
        {groups.map(({ agent, sessions: agentSessions }) => {
          const { id, name, status } = agent;
          const active = id === activeAgentId;
          const open = expanded[id] ?? (active || id === defaultOpenAgentId);
          const visibleCount = visibleSessionCounts[id] ?? initialSessionCount;
          const visibleSessions = agentSessions.slice(0, visibleCount);
          const activeIndex = active && activeSessionId ? agentSessions.findIndex((session) => session.id === activeSessionId) : -1;
          if (activeIndex >= visibleCount) visibleSessions[visibleCount - 1] = agentSessions[activeIndex];
          return <SidebarGroup key={id} collapsible open={open}
            onOpenChange={(open) => setExpanded((current) => ({ ...current, [id]: open }))}>
            <SidebarGroupTrigger aria-label={name} aria-current={active || undefined}
              className={cn("mb-0 h-8 gap-1 px-1.5 text-body font-semibold text-fg-default hover:bg-hover", active && "bg-hover")}
              indicator={<ChevronRight aria-hidden size={16} strokeWidth={1.5} className="shrink-0 transition-transform duration-fast group-data-[panel-open]/sidebar-group-trigger:rotate-90 motion-reduce:transition-none" />}>
              <span className={cn("flex min-w-0 items-center gap-1", open && "pr-6")}>
                <WorksAgentAvatar name={name} size="sm" className="size-5 rounded-md text-[10px]" />
                <span className="truncate" title={name}>{name}</span>
              </span>
            </SidebarGroupTrigger>
            {open && <DropdownMenu>
              <DropdownTrigger render={<Button aria-label={`${name} 更多操作`} iconOnly size="xs" variant="ghost" type="button"
                className="absolute right-6 top-1 text-fg-muted"><More aria-hidden size={16} strokeWidth={1.5} /></Button>} />
              <DropdownContent align="end" className="w-36">
                {canWrite && <MenuItem index={0} label="新建会话" disabled={status !== "running"} onSelect={() => { onNavigate(); void onStartConversation(id); }} />}
                <MenuItem index={canWrite ? 1 : 0} label="查看智能体" onSelect={() => { onAgentOpen(agent); onNavigate(); }} />
              </DropdownContent>
            </DropdownMenu>}
            <SidebarGroupContent className="pt-0">
              {visibleSessions.length ? renderSessionList(visibleSessions, `${name}的会话`)
                : <p className="py-1 pl-8 text-label text-fg-subtle">暂无会话</p>}
              {visibleCount < agentSessions.length && <Button type="button" variant="ghost" size="sm"
                aria-label={`加载更多「${name}」的会话`} className="ml-6 px-1.5"
                onClick={() => {
                  const firstNewIndex = activeIndex >= visibleCount ? visibleCount - 1 : visibleCount;
                  setSessionToFocus(agentSessions[firstNewIndex].id);
                  setVisibleSessionCounts((current) => ({
                    ...current, [id]: (current[id] ?? initialSessionCount) + additionalSessionCount,
                  }));
                }}>加载更多</Button>}
            </SidebarGroupContent>
          </SidebarGroup>;
        })}
      </div>
    </SidebarGroup>
    <Dialog open={Boolean(action)} onOpenChange={(nextOpen) => { if (!nextOpen && !mutation.isPending) setAction(null); }}>
      <DialogContent closeButtonLabel="关闭会话操作" closeButtonDisabled={mutation.isPending}>
        <form onSubmit={submitSessionAction}>
          <DialogHeader>
            <DialogTitle>{action?.kind === "rename" ? "重命名会话" : "删除会话"}</DialogTitle>
            <DialogDescription>{action?.kind === "rename" ? "输入新的会话名称。" : `确认删除「${action?.session.title ?? ""}」？`}</DialogDescription>
          </DialogHeader>
          {action?.kind === "rename" && <Input aria-label="会话名称" autoFocus maxLength={200} required value={titleInput} onChange={(event) => setTitleInput(event.target.value)} />}
          <DialogFooter>
            <Button type="button" variant="tertiary" disabled={mutation.isPending} onClick={() => setAction(null)}>取消</Button>
            <Button type="submit" variant={action?.kind === "delete" ? "destructive" : "primary"} loading={mutation.isPending} disabled={action?.kind === "rename" && !titleInput.trim()}>
              {action?.kind === "rename" ? "保存" : "删除会话"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}
