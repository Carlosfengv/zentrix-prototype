// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ResourceListTable } from "@/components/blocks/resource-list-table-01";
import { McpDetailContent } from "@/features/connect/mcp-detail-content";
import { mcpResourceSchema } from "@/lib/api/mcp";
import { displayValue } from "@/lib/display-value";

it("uses the ASCII hyphen for missing data and preserves real values", () => {
  for (const missing of [null, undefined, "", "  ", "—"]) expect(displayValue(missing)).toBe("-");
  for (const value of [0, false, "0", "11/23—11/29"]) expect(displayValue(value)).toBe(value);
});

it("renders missing MCP metadata alongside configured values", () => {
  const resource = mcpResourceSchema.parse({
    id: "dropbox", name: "Dropbox", category: "创意设计", credentialsConfigured: false, callTimeoutMs: 0,
  });
  const html = renderToStaticMarkup(<McpDetailContent resource={resource} header={null} />);
  const doc = new DOMParser().parseFromString(html, "text/html");
  const facts = [...doc.querySelectorAll('[aria-label="MCP 服务属性"] [role="listitem"]')].map(item => item.textContent);
  expect(facts).toEqual(expect.arrayContaining(["服务地址-", "传输协议-", "凭证状态未配置", "调用超时0 秒", "分类创意设计"]));
});

it("renders a missing category in the resource table", () => {
  const resource = { id: "dropbox", name: "Dropbox", description: "", status: "enabled" } as const;
  const html = renderToStaticMarkup(<ResourceListTable preset="mcp" resources={[resource]} />);
  const doc = new DOMParser().parseFromString(html, "text/html");
  const headers = [...doc.querySelectorAll("thead th")].map(cell => cell.textContent);
  const category = headers.findIndex(label => label.includes("分类"));
  const row = doc.querySelector<HTMLTableRowElement>("tbody tr");
  expect(category).toBeGreaterThanOrEqual(0);
  expect(row?.cells[category]?.textContent).toBe("-");
});
