export type ShieldPolicy = {
  id: string;
  name: string;
  phase: string;
  action: string;
  enabled: boolean;
};

export type ShieldAuditEvent = {
  id: string;
  time: string;
  kind: "request" | "configuration";
  summary: string;
  policy: string;
  actor: string;
  outcome: "blocked" | "redacted" | "allowed" | "updated";
  requestId?: string;
};

export const shieldPolicies: readonly ShieldPolicy[] = [
  { id: "prompt-injection", name: "提示注入检测", phase: "输入", action: "拦截", enabled: true },
  { id: "personal-data", name: "个人信息脱敏", phase: "输出", action: "脱敏", enabled: true },
  { id: "tool-allowlist", name: "工具调用白名单", phase: "工具调用", action: "拦截", enabled: true },
  { id: "credential-leak", name: "凭证泄露检测", phase: "输出", action: "记录", enabled: false },
];

export const shieldAuditEvents: readonly ShieldAuditEvent[] = [
  { id: "audit-006", time: "09/10 16:48:19", kind: "request", summary: "检测到覆盖系统指令的尝试", policy: "提示注入检测", actor: "网关护栏", outcome: "blocked", requestId: "req-shield-104" },
  { id: "audit-005", time: "09/10 16:41:07", kind: "request", summary: "已遮盖回复中的手机号", policy: "个人信息脱敏", actor: "网关护栏", outcome: "redacted", requestId: "req-shield-103" },
  { id: "audit-004", time: "09/10 16:22:15", kind: "request", summary: "工具调用超出允许范围", policy: "工具调用白名单", actor: "网关护栏", outcome: "blocked", requestId: "req-shield-102" },
  { id: "audit-003", time: "09/10 15:56:42", kind: "request", summary: "请求通过输入检查", policy: "提示注入检测", actor: "网关护栏", outcome: "allowed", requestId: "req-shield-101" },
  { id: "audit-002", time: "09/10 15:37:04", kind: "configuration", summary: "复核工具调用白名单配置", policy: "工具调用白名单", actor: "安全管理员", outcome: "updated" },
  { id: "audit-001", time: "09/10 15:12:30", kind: "configuration", summary: "确认策略变更记录", policy: "个人信息脱敏", actor: "审计管理员", outcome: "updated" },
];

export const blockedRequestCount = shieldAuditEvents.filter((event) => event.outcome === "blocked").length;
