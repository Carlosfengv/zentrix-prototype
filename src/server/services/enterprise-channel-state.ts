import type { WorkspaceScope } from "@/features/workspace/workspace-scope";
import type { ChannelBinding, ChannelState, ChannelTypePolicy, EnterpriseChannelKind, EnterpriseConnection, WorksChannelConnection } from "@/lib/api/enterprise-channels";
import type { StoredWorksAgent } from "@/lib/api/works-agents";
import { getRecord, listRecords, tenantRecordScope } from "../repositories/database";

export const channelWorkspaceScope = ({ tenantId, workspaceId }: WorkspaceScope) => `${tenantId}/${workspaceId}`;

export function readEnterpriseConnections(scope: WorkspaceScope) {
  return listRecords(channelWorkspaceScope(scope), "enterpriseChannels") as EnterpriseConnection[];
}

export function readEnterpriseConnection(scope: WorkspaceScope, id: string) {
  return getRecord(channelWorkspaceScope(scope), "enterpriseChannels", id) as EnterpriseConnection | undefined;
}

export function readChannelBindings(scope: WorkspaceScope) {
  return listRecords(channelWorkspaceScope(scope), "worksChannelBindings") as ChannelBinding[];
}

export function readChannelType(tenantId: string, kind: EnterpriseChannelKind): ChannelTypePolicy {
  const policy = getRecord(tenantRecordScope(tenantId), "enterpriseChannelTypes", kind) as (ChannelTypePolicy & { id: string }) | undefined;
  return { kind, enabled: policy?.enabled ?? false, workspaceIds: policy?.workspaceIds ?? [] };
}

export function channelAuthorization(scope: WorkspaceScope, kind: EnterpriseChannelKind): "type_closed" | "revoked" | undefined {
  const policy = readChannelType(scope.tenantId, kind);
  if (!policy.enabled) return "type_closed";
  if (!policy.workspaceIds.includes(scope.workspaceId)) return "revoked";
}

export function credentialExpired(connection: EnterpriseConnection) {
  return Boolean(connection.credentialExpiresAt && Date.parse(connection.credentialExpiresAt) <= Date.now());
}

export function channelState(scope: WorkspaceScope, connection: EnterpriseConnection): ChannelState {
  const authorization = channelAuthorization(scope, connection.kind);
  if (authorization) return authorization;
  if (!connection.enabled) return "disabled";
  if (credentialExpired(connection) || connection.lastProbe?.status === "expired") return "expired";
  return connection.lastProbe?.status === "healthy" ? "ready" : "unverified";
}

export function boundChannelState(scope: WorkspaceScope, connection: EnterpriseConnection, agent: StoredWorksAgent): ChannelState {
  const state = channelState(scope, connection);
  return state === "ready" && agent.status !== "running" ? "agent_unavailable" : state;
}

export function worksChannelConnection(scope: WorkspaceScope, connection: EnterpriseConnection): WorksChannelConnection {
  const { id, kind, name, description, lastMessageAt } = connection;
  return { id, kind, name, description, lastMessageAt, state: channelState(scope, connection) };
}

export function readAgentChannelBindings(tenantId: string, agent: StoredWorksAgent) {
  const scope = { tenantId, workspaceId: agent.workspaceId };
  return readChannelBindings(scope).filter((binding) => binding.agentId === agent.id).flatMap((binding) => {
    const connection = readEnterpriseConnection(scope, binding.id);
    return connection ? [{
      ...worksChannelConnection(scope, connection), ...binding,
      state: boundChannelState(scope, connection, agent),
    }] : [];
  });
}
