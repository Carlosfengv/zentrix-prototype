import { createHash } from "node:crypto";
import type { ChannelAuditEntry, ChannelBinding, ChannelCall, ChannelIdentity, EnterpriseChannelKind, EnterpriseConnection } from "@/lib/api/enterprise-channels";

const identityLabels = { dingtalk: "staffId", feishu: "open_id", wecom: "userId" };

export function mockChannelIdentityHint(tenantId: string, accountId: string, kind: EnterpriseChannelKind) {
  const identity = createHash("sha256").update(`${tenantId}/${kind}/${accountId}`).digest("hex");
  return `${identityLabels[kind]} · ${identity.slice(0, 2)}••••${identity.slice(-3)}`;
}

export type LegacyEnterpriseConnection = EnterpriseConnection & { workspaceIds: string[] };

export const seededEnterpriseConnections: readonly (LegacyEnterpriseConnection & { tenantId: string })[] = [
  {
    tenantId: "stellar", id: "stellar-ding-service", kind: "dingtalk", name: "恒星工单助手",
    description: "客服值班人员在钉钉私聊查询工单分派及回归进度。",
    enabled: true, workspaceIds: ["platform"], clientIdHint: "ding••••7N2K",
    credentialUpdatedAt: "2026-11-20T03:16:00.000Z", createdBy: "恒星管理员",
    lastProbe: { at: "2026-12-03T05:42:10.000Z", status: "healthy", latencyMs: 184 },
    lastMessageAt: "2026-12-03T05:48:21.000Z",
  },
  {
    tenantId: "stellar", id: "stellar-feishu-knowledge", kind: "feishu", name: "研发知识库问答",
    description: "从飞书咨询平台工程手册、值班流程及发布规则。",
    enabled: true, workspaceIds: ["platform"], clientIdHint: "cli_••••1C4F",
    credentialUpdatedAt: "2026-11-18T01:10:00.000Z", createdBy: "恒星管理员",
    lastProbe: { at: "2026-12-03T02:08:14.000Z", status: "healthy", latencyMs: 132 },
    lastMessageAt: "2026-12-03T03:23:06.000Z",
  },
  {
    tenantId: "stellar", id: "stellar-feishu-design", kind: "feishu", name: "设计评审机器人",
    description: "设计协作工作空间用于收集评审前的问题。",
    enabled: true, workspaceIds: ["design"], clientIdHint: "cli_••••6E9B",
    credentialUpdatedAt: "2026-12-02T07:34:00.000Z", createdBy: "恒星管理员",
    lastProbe: { at: "2026-12-02T07:36:41.000Z", status: "healthy", latencyMs: 147 },
  },
  {
    tenantId: "stellar", id: "stellar-wecom-release", kind: "wecom", name: "发布值守机器人",
    description: "在企业微信中接收发布窗口与回滚检查相关咨询。",
    enabled: true, workspaceIds: ["platform"], clientIdHint: "aibot••••F08D",
    credentialUpdatedAt: "2026-09-02T02:20:00.000Z", credentialExpiresAt: "2026-12-01T02:20:00.000Z", createdBy: "恒星管理员",
    lastProbe: { at: "2026-12-03T01:15:39.000Z", status: "expired" },
    lastMessageAt: "2026-11-30T08:29:44.000Z",
  },
  {
    tenantId: "polaris", id: "polaris-ding-research", kind: "dingtalk", name: "北辰实验记录机器人",
    description: "研发沙盒成员查询实验批次、复测记录和样品交接。",
    enabled: true, workspaceIds: ["research"], clientIdHint: "ding••••4R6A",
    credentialUpdatedAt: "2026-11-28T08:13:00.000Z", createdBy: "北辰管理员",
    lastProbe: { at: "2026-12-02T06:48:06.000Z", status: "healthy", latencyMs: 171 },
  },
];

export const seededChannelBindings: readonly (ChannelBinding & { scope: string })[] = [
  { scope: "stellar/platform", id: "stellar-ding-service", agentId: "stellar-ticket-digest", directMessages: "workspace", boundAt: "2026-11-20T03:24:00.000Z", lastMessageAt: "2026-12-03T05:48:21.000Z" },
  { scope: "stellar/platform", id: "stellar-feishu-knowledge", agentId: "stellar-knowledge", directMessages: "workspace", boundAt: "2026-11-18T01:20:00.000Z", lastMessageAt: "2026-12-03T03:23:06.000Z" },
  { scope: "stellar/platform", id: "stellar-wecom-release", agentId: "stellar-release", directMessages: "linked_identity", boundAt: "2026-11-13T04:12:00.000Z", lastMessageAt: "2026-11-30T08:29:44.000Z" },
];

export const seededChannelIdentities: readonly (ChannelIdentity & { tenantId: string; accountId: string })[] = [
  { tenantId: "stellar", accountId: "stellar-user", id: "dingtalk", displayName: "恒星普通用户", identityHint: mockChannelIdentityHint("stellar", "stellar-user", "dingtalk"), linkedAt: "2026-11-25T02:19:00.000Z" },
];

export const seededChannelAudit: readonly (ChannelAuditEntry & { tenantId: string })[] = [
  { tenantId: "stellar", id: "channel-audit-design-probe", at: "2026-12-02T07:36:41.000Z", subject: "设计评审机器人", action: "验证连通性", detail: "连通正常 · 147 ms", actor: "恒星管理员" },
  { tenantId: "stellar", id: "channel-audit-design-share", at: "2026-12-02T07:38:12.000Z", subject: "设计评审机器人", action: "更新授权范围", detail: "开放给设计协作", actor: "恒星管理员" },
  { tenantId: "stellar", id: "channel-audit-release-expiry", at: "2026-12-03T01:15:39.000Z", subject: "发布值守机器人", action: "验证连通性", detail: "凭据已过期，等待管理员轮换", actor: "系统巡检" },
];

export const seededChannelExchanges = [
  {
    id: "im-demo-stellar-ticket-481", connectionId: "stellar-ding-service", agentId: "stellar-ticket-digest",
    receivedAt: "2026-12-03T05:48:20.000Z", repliedAt: "2026-12-03T05:48:21.000Z",
    prompt: "SUP-481 现在由谁跟进？",
    reply: "SUP-481 已分派给陆遥，正在等待回归结果。结果确认后请同步客服值班群。",
  },
  {
    id: "im-demo-stellar-runbook", connectionId: "stellar-feishu-knowledge", agentId: "stellar-knowledge",
    receivedAt: "2026-12-03T03:23:05.000Z", repliedAt: "2026-12-03T03:23:06.000Z",
    prompt: "轮值交接需要更新哪些内容？",
    reply: "交接时更新待处理告警、进行中的变更和下一个值班人的联系方式，并确认对方收到。",
  },
  {
    id: "im-demo-stellar-release", connectionId: "stellar-wecom-release", agentId: "stellar-release",
    receivedAt: "2026-11-30T08:29:43.000Z", repliedAt: "2026-11-30T08:29:44.000Z",
    prompt: "回滚演练需要准备哪些检查项？",
    reply: "先核对上一稳定版本及配置快照，再确认回滚负责人、验证指标和通知名单。",
  },
];

export function channelExchangeCalls(
  exchange: Pick<ChannelCall, "kind" | "workspaceId" | "agentId" | "agentName" | "connectionName">,
  sessionId: string,
  receivedAt: string,
  repliedAt: string,
  traceId?: string,
): ChannelCall[] {
  return [
    { ...exchange, sessionId, id: `${sessionId}:inbound`, at: receivedAt, direction: "inbound", status: "succeeded" },
    { ...exchange, sessionId, traceId, id: `${sessionId}:outbound`, at: repliedAt, direction: "outbound", status: "succeeded", durationMs: Date.parse(repliedAt) - Date.parse(receivedAt) },
  ];
}
