import type { BadgeStatus } from "@/components/ui/badge";
import type { WorksAgentStatus } from "@/lib/api/works-agents";

const agentTime = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Shanghai" });

export const formatAgentTime = (time: string) => agentTime.format(new Date(time));
export const worksAgentRuntimeStates = {
  running: { label: "运行中", tone: "success" },
  stopped: { label: "已停止", tone: "neutral" },
  failed: { label: "启动失败", tone: "danger" },
} satisfies Record<WorksAgentStatus, { label: string; tone: BadgeStatus }>;
