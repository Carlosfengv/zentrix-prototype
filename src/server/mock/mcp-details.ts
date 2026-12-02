import type { McpResource, McpTool } from "@/lib/api/mcp";

function readTool(toolName: string, description: string): McpTool {
  return { toolName, description, sideEffects: "read", status: "active", discoveredAt: "2026-11-25T03:00:00.000Z" };
}

// Catalog records remain in SQLite. These mock values represent additional service and tool read responses.
export const mockMcpDetails: Readonly<Record<string, Partial<McpResource>>> = {
  "feishu-suite": {
    identity: "feishu-suite", source: "builtin", providerName: "飞书", trustTier: "builtin",
    capabilityPublication: { version: "v1.0" },
    endpointDisplay: { policy: "public", visible: true, value: "https://feishu.mcp.example.com/mcp" },
    protocolFacts: { transport: "streamable_http", protocolVersion: "2025-11-25" },
    authMethod: "oauth", credentialsConfigured: true, callTimeoutMs: 30_000, probeTimeoutMs: 15_000,
    tools: [
      readTool("search_docs", "按关键词查找已授权的飞书文档和知识库页面。"),
      readTool("get_doc", "读取文档正文以供问答或整理摘要。"),
      readTool("query_bitable", "读取多维表格记录和字段，用于汇总项目进展。"),
      readTool("list_calendar_events", "查看指定时间范围内的会议与日程。"),
      readTool("get_chat", "查看已授权会话的基本信息。"),
    ],
    usage: { callCount: 0, userCount: 0 },
  },
  github: {
    identity: "github", source: "external_intake", providerName: "GitHub", trustTier: "verified",
    endpointDisplay: { policy: "hidden", visible: false },
    protocolFacts: { transport: "streamable_http", protocolVersion: "2025-06-18" },
    authMethod: "bearer", credentialsConfigured: false, callTimeoutMs: 30_000,
    tools: [
      readTool("list_issues", "按仓库和状态查看问题与任务。"),
      readTool("list_pull_requests", "查看拉取请求、评审状态和变更摘要。"),
    ],
  },
  notion: {
    identity: "notion", source: "external_intake", providerName: "Notion", authMethod: "oauth",
    tools: [readTool("search_pages", "按关键词查找共享给应用的页面。"), readTool("get_page", "查看指定页面的内容和属性。")],
  },
  figma: {
    identity: "figma", source: "external_intake", providerName: "Figma", authMethod: "oauth",
    tools: [readTool("get_file", "查看设计稿中的页面与组件结构。"), readTool("list_variables", "读取设计文件中的变量和模式。")],
  },
};
