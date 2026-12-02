import type { WorkspaceProduct } from "./workspace-products";

export const workspaceExtensions = [
  { id: "trace", slot: "global.context.slide_drawer", label: "Trace 诊断", description: "在 Works 会话详情和网关请求的诊断抽屉中查看调用链。" },
  { id: "shield-guardrail", slot: "flow.canvas.action_nodes", label: "Shield 护栏节点", description: "在 Connect 路由画布中选择 Shield 护栏策略。", requires: "shield", referencedBy: ["生产默认路由策略", "研发编程工具路由"] },
  { id: "directory-dimensions", slot: "flow.policy.condition_dimensions", label: "部门与职能组维度", description: "在 Connect 路由与流量限额中按部门与职能组匹配条件。", requires: "directory" },
  { id: "workspace-agents", slot: "workspace.detail.tabs", label: "工作空间智能体与配额", description: "在 Directory 工作空间详情中注入智能体与配额页签。", requires: "works" },
  { id: "skill-candidates", slot: "skill.candidate.draft_source", label: "技能建议草稿回写", description: "将 Eval 会话诊断发现的技能建议一键带入 Works 技能广场。", requires: "eval" },
  { id: "agent-files", slot: "zenova.agent.detail_tabs", label: "Agent 文件", description: "在 Works 会话详情中查看文件。", requires: "works" },
  { id: "agent-mcp", slot: "zenova.agent.detail_tabs", label: "应用与 MCP", description: "在 Works 会话详情中查看工具调用。", requires: "connect" },
  { id: "agent-skills", slot: "zenova.agent.detail_tabs", label: "Agent 技能", description: "在 Works 会话详情中查看已配置的技能。", requires: "works" },
  { id: "agent-eval", slot: "zenova.agent.detail_tabs", label: "Agent 评测", description: "在 Works 会话详情中查看运行摘要并进入 Eval。", requires: "eval" },
] as const satisfies readonly {
  id: string;
  slot: string;
  label: string;
  description: string;
  requires?: WorkspaceProduct;
  referencedBy?: readonly string[];
}[];

export type WorkspaceExtension = (typeof workspaceExtensions)[number];
export type ExtensionId = WorkspaceExtension["id"];
export type ExtensionOverrides = Partial<Record<ExtensionId, boolean>>;

export function canEnableExtension(extension: WorkspaceExtension, products: readonly WorkspaceProduct[]) {
  return !("requires" in extension) || products.includes(extension.requires);
}

export function resolveWorkspaceSlots(products: readonly WorkspaceProduct[], overrides: ExtensionOverrides) {
  const active = workspaceExtensions.filter((extension) => canEnableExtension(extension, products) && (overrides[extension.id] ?? true));
  return {
    "global.context.slide_drawer": active.some(({ slot }) => slot === "global.context.slide_drawer"),
    "flow.canvas.action_nodes": active.filter((extension) => extension.slot === "flow.canvas.action_nodes").map(({ id }) => id),
    "flow.policy.condition_dimensions": active.filter((extension) => extension.slot === "flow.policy.condition_dimensions").map(({ id }) => id),
    "workspace.detail.tabs": active.filter((extension) => extension.slot === "workspace.detail.tabs").map(({ id }) => id),
    "skill.candidate.draft_source": active.some(({ slot }) => slot === "skill.candidate.draft_source"),
    "zenova.agent.detail_tabs": active.filter((extension) => extension.slot === "zenova.agent.detail_tabs").map(({ id }) => id),
  };
}

export type WorkspaceSlots = ReturnType<typeof resolveWorkspaceSlots>;
