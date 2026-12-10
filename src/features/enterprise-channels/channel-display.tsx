"use client";

import Image from "next/image";
import { Badge, type BadgeStatus } from "@/components/ui/badge";
import { InfoItem, InfoItemContent, InfoItemDescription, InfoItemLeading, InfoItemTitle } from "@/components/ui/info-item";
import { SidebarIdentityAvatar, SidebarIdentityRow } from "@/components/ui/sidebar-identity-row";
import { enterpriseChannelProviders, type ChannelState, type EnterpriseChannelKind } from "@/lib/api/enterprise-channels";
import { EMPTY_VALUE } from "@/lib/display-value";

const presentation: Record<ChannelState, { label: string; tone: BadgeStatus; description?: string; tableDescription?: string }> = {
  ready: { label: "已就绪", tone: "success" },
  unverified: { label: "待验证", tone: "neutral", description: "请在 Works 测试机器人连接。", tableDescription: "请测试连通性" },
  expired: { label: "凭据已过期", tone: "danger", description: "请联系工作空间管理员轮换凭据。", tableDescription: "请管理员轮换凭据" },
  disabled: { label: "已停用", tone: "neutral", description: "管理员已停用此连接。" },
  type_closed: { label: "频道已关闭", tone: "neutral", description: "此租户已关闭该频道类型。", tableDescription: "租户已关闭此频道" },
  revoked: { label: "已撤权", tone: "warning", description: "当前工作空间已失去此频道的使用权。", tableDescription: "请联系管理员授权" },
  agent_unavailable: { label: "智能体未运行", tone: "warning", description: "智能体启动后可使用此连接。" },
};

const time = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export function ChannelTime({ value }: { value?: string }) {
  return value ? <time dateTime={value} className="whitespace-nowrap tabular-nums">{time.format(new Date(value))}</time> : <span className="text-fg-muted">{EMPTY_VALUE}</span>;
}

export function ChannelStateBadge({ state }: { state: ChannelState }) {
  const { tone, label } = presentation[state];
  return <Badge size="sm" variant="dot" status={tone}>{label}</Badge>;
}

export function ChannelStateDescription({ state, tableCell = false }: { state: ChannelState; tableCell?: boolean }) {
  const { description, tableDescription } = presentation[state];
  const summary = tableCell ? tableDescription : undefined;
  return description ? <p className="text-label text-fg-muted" title={summary ? description : undefined}>{summary ?? description}</p> : null;
}

export function ChannelLogo({ kind, size = 24 }: { kind: EnterpriseChannelKind; size?: number }) {
  return <Image src={`/zentrix-workspace/im-tools/${kind}.svg`} width={size} height={size} alt="" unoptimized className="object-contain" />;
}

export function ChannelIdentityRow({ kind, description, variant = "sidebar" }: {
  kind: EnterpriseChannelKind;
  description?: string;
  variant?: "sidebar" | "table";
}) {
  const { label, transport } = enterpriseChannelProviders[kind];
  const subtitle = description ?? transport;
  const logo = <ChannelLogo kind={kind} />;
  if (variant === "table") {
    return <InfoItem className="gap-2.5 p-0">
      <InfoItemLeading aria-hidden className="border-hairline border-border bg-surface-overlay">{logo}</InfoItemLeading>
      <InfoItemContent>
        <InfoItemTitle className="truncate">{label}</InfoItemTitle>
        <InfoItemDescription className="truncate">{subtitle}</InfoItemDescription>
      </InfoItemContent>
    </InfoItem>;
  }
  return <SidebarIdentityRow
    leading={<SidebarIdentityAvatar aria-hidden className="rounded-lg">{logo}</SidebarIdentityAvatar>}
    primary={label}
    description={subtitle}
  />;
}
