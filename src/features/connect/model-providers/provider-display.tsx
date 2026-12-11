"use client";

import { Badge, type BadgeStatus } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import {
  connectModelProvidersPath, providerBlockerLabels, type ProviderDetail, type ProviderListRow,
} from "@/lib/api/connect-model-providers";
import { useMockMutation, useMockScope } from "@/lib/api/hooks";
import { EMPTY_VALUE } from "@/lib/display-value";
import { workspaceIcons } from "../../workspace/workspace-icons";
import { modelProviderIcons } from "../connect-model-icons";

const icons = {
  openai: modelProviderIcons.OpenAI, anthropic: modelProviderIcons.Anthropic, qwen: modelProviderIcons["Alibaba Cloud"],
  deepseek: modelProviderIcons.DeepSeek, zhipu: modelProviderIcons["Z.ai"], google: modelProviderIcons.Google,
};

export function ProviderLogo({ type, size = 28 }: { type: string; size?: number }) {
  const Icon = Object.hasOwn(icons, type) ? icons[type as keyof typeof icons] : workspaceIcons.provider;
  return <Icon size={size} aria-hidden />;
}

const healthLabels = { healthy: "健康", unhealthy: "探活失败", unknown: "待探查" };
export function ProviderHealth({ provider }: { provider: Pick<ProviderListRow, "blocker" | "health"> }) {
  const { blocker, health } = provider;
  const tones: Record<typeof health.status, BadgeStatus> = { healthy: "success", unhealthy: "danger", unknown: "neutral" };
  const tone = blocker === "providerDisabled" ? "neutral" : blocker ? "warning" : tones[health.status];
  return <Badge size="sm" variant="dot" status={tone}>{blocker ? providerBlockerLabels[blocker] : healthLabels[health.status]}</Badge>;
}

export function ProviderStateSwitch({ provider }: { provider: ProviderListRow }) {
  const readOnly = useMockScope().scenario === "readonly";
  const update = useMockMutation<ProviderDetail>(connectModelProvidersPath);
  return <Switch label={`启用 ${provider.name}`} labelVisibility="sr-only"
    checked={provider.desiredState === "active"} disabled={readOnly || update.isPending}
    onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}
    onCheckedChange={active => update.mutate({
      method: "PATCH", id: provider.id, data: { desiredState: active ? "active" : "inactive" },
    }, { onSuccess: () => toast.success(`${provider.name}${active ? "已启用" : "已停用"}`) })} />;
}

const dateTime = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Shanghai",
});

export function providerDate(value?: string | null) {
  return value ? dateTime.format(new Date(value)) : EMPTY_VALUE;
}

export function providerMoney(micro: number, currency = "USD") {
  return new Intl.NumberFormat("zh-CN", { style: "currency", currency, maximumFractionDigits: 4 }).format(micro / 1_000_000);
}

export const balanceLabels = { normal: "余额正常", low: "余额偏低", exhausted: "余额已耗尽" };
export const verdictLabels = { verified: "已验证", no_fraud_found: "未发现造假", pending: "未核验" };
