// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkspaceRecordHeader } from "../src/features/workspace/workspace-record-header";

afterEach(cleanup);

const records = [{ id: "a", name: "Alpha" }, { id: "b", name: "Beta" }];

describe("workspace resource navigation", () => {
  it("uses the filtered order and disables browsing past its boundaries", () => {
    const onNavigate = vi.fn();
    const onBack = vi.fn();
    const { rerender } = render(<WorkspaceRecordHeader record={records[0]} records={records} listLabel="MCP" onBack={onBack} onNavigate={onNavigate} />);
    expect(screen.getByRole("button", { name: "上一个MCP" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "下一个MCP" }));
    expect(onNavigate).toHaveBeenCalledWith(records[1]);
    rerender(<WorkspaceRecordHeader record={records[1]} records={records} listLabel="MCP" onBack={onBack} onNavigate={onNavigate} />);
    expect(screen.getByRole("button", { name: "下一个MCP" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "关闭详情" }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("keeps breadcrumb back separate from closing an independent resource tab", () => {
    const onBack = vi.fn();
    const onClose = vi.fn();
    render(<WorkspaceRecordHeader record={records[0]} records={[records[0]]} listLabel="模型中心" recordLabel="模型" onBack={onBack} onClose={onClose} onNavigate={vi.fn()} />);
    const breadcrumb = screen.getByRole("navigation", { name: "模型中心面包屑" });
    expect(breadcrumb.textContent).toBe("模型中心/Alpha");
    expect(breadcrumb.querySelector('[aria-current="page"]')?.textContent).toBe("Alpha");
    fireEvent.click(screen.getByRole("link", { name: "模型中心" }));
    expect(onBack).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "关闭详情" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
