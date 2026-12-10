export const connectChannelsPath = "connect/enterprise-channels";
export const worksChannelsPath = "works/enterprise-channels";
export const worksChannelConnectionsPath = `${worksChannelsPath}/connections`;
export const worksChannelIdentitiesPath = "works/channel-identities";
export const worksAgentChannelsPath = (agentId: string) => `${worksChannelsPath}/${encodeURIComponent(agentId)}`;

export const enterpriseChannelKinds = ["dingtalk", "feishu", "wecom"] as const;
export type EnterpriseChannelKind = (typeof enterpriseChannelKinds)[number];

export const enterpriseChannelProviders = {
  dingtalk: { label: "钉钉", transport: "Stream 长连接", idLabel: "Client ID", secretLabel: "Client Secret" },
  feishu: { label: "飞书", transport: "WebSocket 长连接", idLabel: "App ID", secretLabel: "App Secret" },
  wecom: { label: "企业微信", transport: "智能机器人长连接", idLabel: "Bot ID", secretLabel: "Bot Secret" },
} as const satisfies Record<EnterpriseChannelKind, { label: string; transport: string; idLabel: string; secretLabel: string }>;

export type ChannelWorkspace = { id: string; label: string };
export type ChannelProbe = { at: string; status: "healthy"; latencyMs: number } | { at: string; status: "expired" };
export type EnterpriseConnection = {
  id: string;
  kind: EnterpriseChannelKind;
  name: string;
  description: string;
  enabled: boolean;
  clientIdHint: string;
  credentialUpdatedAt: string;
  credentialExpiresAt?: string;
  lastProbe?: ChannelProbe;
  lastMessageAt?: string;
  createdBy: string;
};

export const directMessagePolicies = ["workspace", "linked_identity"] as const;
export type DirectMessagePolicy = (typeof directMessagePolicies)[number];
export const directMessagePolicyLabels: Record<DirectMessagePolicy, string> = {
  workspace: "工作空间成员可私聊",
  linked_identity: "仅已绑定 IM 身份的成员可私聊",
};

export type ChannelBinding = {
  id: string;
  agentId: string;
  directMessages: DirectMessagePolicy;
  boundAt: string;
  lastMessageAt?: string;
};

export type ChannelState = "ready" | "unverified" | "expired" | "disabled" | "type_closed" | "revoked" | "agent_unavailable";
export type ChannelAuditEntry = { id: string; at: string; subject: string; action: string; detail: string; actor: string };
export type ChannelTypePolicy = { kind: EnterpriseChannelKind; enabled: boolean; workspaceIds: string[] };
export type ChannelAgentLink = {
  workspaceId: string;
  agentId: string;
  agentName: string;
  connectionId: string;
  connectionName: string;
  state: ChannelState;
  lastMessageAt?: string;
};
export type ChannelCall = Pick<ChannelAgentLink, "workspaceId" | "agentId" | "agentName" | "connectionName"> & {
  id: string;
  kind: EnterpriseChannelKind;
  at: string;
  direction: "inbound" | "outbound";
  status: "succeeded" | "blocked" | "failed";
  durationMs?: number;
  error?: { code: string; message: string };
  sessionId?: string;
  traceId?: string;
};
export type ConnectChannelCatalog = {
  canManage: boolean;
  types: (ChannelTypePolicy & {
    bindings: ChannelAgentLink[];
    calls: (ChannelCall & { session?: ChannelMessageReceipt["session"] })[];
  })[];
  workspaces: ChannelWorkspace[];
};

export type WorksChannelConnection = Pick<EnterpriseConnection, "id" | "kind" | "name" | "description" | "lastMessageAt"> & {
  state: ChannelState;
  boundAgentName?: string;
};
type ChannelConfiguration = Pick<EnterpriseConnection, "enabled" | "clientIdHint" | "credentialUpdatedAt" | "credentialExpiresAt" | "lastProbe">;
export type WorksChannelCatalog = {
  authorizedKinds: EnterpriseChannelKind[];
  canManage: boolean;
  connections: (WorksChannelConnection & { configuration?: ChannelConfiguration })[];
};

export type WorksAgentChannels = {
  canEdit: boolean;
  available: WorksChannelConnection[];
  bound: (WorksChannelConnection & ChannelBinding)[];
};

export type ChannelIdentity = {
  id: EnterpriseChannelKind;
  displayName: string;
  identityHint: string;
  linkedAt: string;
};

export type ChannelIdentityChallenge = { code: string; kind: EnterpriseChannelKind; expiresAt: string; identityHint: string };
export type ChannelMessageReceipt = {
  id: string;
  channel: EnterpriseChannelKind;
  receivedAt: string;
  repliedAt: string;
  reply: string;
  session: { id: string; title: string; agentId: string };
};
