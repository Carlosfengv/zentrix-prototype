import type { WorkspaceProduct } from "./workspace-products";

export const workspaceExtensions = [
  { id: "trace", slot: "global.context.slide_drawer", label: "Trace 诊断", description: "从聊天回复和网关请求查看调用链。" },
  { id: "shield-guardrail", slot: "flow.canvas.action_nodes", label: "Shield 护栏节点", description: "在 Connect 路由画布中选择 Shield 策略。", requires: "shield" },
  { id: "agent-files", slot: "zenova.agent.detail_tabs", label: "Agent 文件", description: "在 Works 会话详情中查看文件。", requires: "works" },
  { id: "agent-mcp", slot: "zenova.agent.detail_tabs", label: "应用与 MCP", description: "在 Works 会话详情中查看工具调用。", requires: "connect" },
  { id: "agent-skills", slot: "zenova.agent.detail_tabs", label: "Agent 技能", description: "在 Works 会话详情中查看已配置的技能。", requires: "works" },
  { id: "agent-eval", slot: "zenova.agent.detail_tabs", label: "Agent 评测", description: "在 Works 会话详情中查看运行摘要并进入 Eval。", requires: "eval" },
] as const satisfies readonly { id: string; slot: string; label: string; description: string; requires?: WorkspaceProduct }[];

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
    "zenova.agent.detail_tabs": active.filter((extension) => extension.slot === "zenova.agent.detail_tabs").map(({ id }) => id),
  };
}

export type WorkspaceSlots = ReturnType<typeof resolveWorkspaceSlots>;
