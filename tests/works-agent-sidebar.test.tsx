// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import type { StoredSession } from "@/features/works/use-works-session";
import { groupWorksAgentSessions, WorksAgentSidebar } from "@/features/works/works-agent-sidebar";
import { defaultMockScope } from "@/lib/api/client";
import { mockKey } from "@/lib/api/hooks";
import { worksAgentsPath, type WorksAgentSummary } from "@/lib/api/works-agents";
import { IconProvider } from "@/lib/icon-context";
import { seededWorksAgents } from "@/server/mock/works-agents";

afterEach(cleanup);

it("groups sessions only under their visible agent ID, even when names match", () => {
  const original: WorksAgentSummary = { ...seededWorksAgents[0], workspaceLabel: "平台工程" };
  const sameName: WorksAgentSummary = { ...original, id: "same-name" };
  const linked: StoredSession = {
    id: "linked", title: "新会话", agent: original.name, agentId: sameName.id, description: "", tools: [],
  };
  const hidden: StoredSession = { ...linked, id: "hidden", agentId: "hidden-agent" };

  expect(groupWorksAgentSessions([linked, hidden], [original, sameName]))
    .toEqual([{ agent: original, sessions: [] }, { agent: sameName, sessions: [linked] }]);
});

it("reveals five sessions per agent and independently appends up to ten at a time", () => {
  const agents: WorksAgentSummary[] = seededWorksAgents.slice(0, 2).map((agent) => ({ ...agent, workspaceLabel: "平台工程" }));
  const [first, second] = agents;
  const sessions: StoredSession[] = agents.flatMap((agent, index) => Array.from({ length: index === 0 ? 26 : 16 }, (_, i) => ({
    id: `${agent.id}-${i}`, agentId: agent.id, agent: agent.name, title: `${agent.name} 会话 ${i + 1}`, description: "", tools: [],
  })));
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(mockKey(defaultMockScope, worksAgentsPath), agents);
  const openSession = vi.fn();
  render(<QueryClientProvider client={client}><IconProvider>
    <WorksAgentSidebar scope={defaultMockScope} tenantWide={false} canWrite={false} sessions={sessions}
      onSessionOpen={openSession} onAgentOpen={vi.fn()} onStartConversation={vi.fn()}
      onSessionRename={vi.fn()} onSessionDelete={vi.fn()} onNavigate={vi.fn()} />
  </IconProvider></QueryClientProvider>);

  const sessionButtons = (agent: WorksAgentSummary) => within(screen.getByRole("navigation", { name: `${agent.name}的会话` })).getAllByRole("button");
  const loadMoreName = (agent: WorksAgentSummary) => `加载更多「${agent.name}」的会话`;
  const loadMore = (agent: WorksAgentSummary) => fireEvent.click(screen.getByRole("button", { name: loadMoreName(agent) }));

  fireEvent.click(screen.getByRole("button", { name: second.name }));
  expect(sessionButtons(first)).toHaveLength(5);
  expect(sessionButtons(second)).toHaveLength(5);

  loadMore(first);
  expect(sessionButtons(first)).toHaveLength(15);
  expect(document.activeElement).toBe(sessionButtons(first)[5]);
  expect(sessionButtons(second)).toHaveLength(5);
  loadMore(first);
  expect(sessionButtons(first)).toHaveLength(25);
  loadMore(first);
  expect(sessionButtons(first)).toHaveLength(26);
  expect(document.activeElement).toBe(sessionButtons(first)[25]);
  expect(screen.queryByRole("button", { name: loadMoreName(first) })).toBeNull();

  loadMore(second);
  expect(sessionButtons(second)).toHaveLength(15);
  fireEvent.click(sessionButtons(second).at(-1)!);
  expect(openSession).toHaveBeenCalledWith(expect.objectContaining({ agentId: second.id, title: `${second.name} 会话 15` }));
});
