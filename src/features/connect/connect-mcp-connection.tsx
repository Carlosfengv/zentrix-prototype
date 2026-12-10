"use client";

import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CodeBlock } from "@/components/ui/code-block";
import { Field, FieldLabel } from "@/components/ui/field";
import { InlineNotice } from "@/components/ui/inline-notice";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { connectMyCredentialsPath, type ConnectCredential, type ConnectCredentialResult, type ConnectResourceAccess } from "@/lib/api/connect-resources";
import { useMockCollection, useMockMutation, useMockScope } from "@/lib/api/hooks";
import type { McpResource } from "@/lib/api/mcp";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";
import { ConnectCallResult, useConnectDemoCall } from "./connect-demo-call";
import { ConnectResourceScope, ConnectWorkspacePicker } from "./connect-resource-access";

const labels = {
  copy: "复制连接配置", copied: "已复制", copyFailed: "复制失败", wrap: "自动换行", scroll: "横向滚动",
  highlightLoading: "正在加载语法高亮…", highlightFailed: "语法高亮不可用", highlightRetry: "重试",
};
const dateTime = new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "short" });

export function ConnectMcpConnection({ resource, access, onOpenUsage }: {
  resource: McpResource;
  access: ConnectResourceAccess;
  onOpenUsage?: () => void;
}) {
  const scope = useMockScope();
  const credentials = useMockCollection<ConnectCredential>(connectMyCredentialsPath);
  const mutation = useMockMutation<ConnectCredentialResult>(connectMyCredentialsPath);
  const trial = useConnectDemoCall();
  const [workspace, setWorkspace] = useState(access.workspaces.find(({ id }) => id === scope.workspaceId)?.id ?? access.workspaces[0]?.id ?? "");
  const [hours, setHours] = useState("8");
  const [tool, setTool] = useState("");
  const [configuration, setConfiguration] = useState<{ id: string; text: string }>();
  if (credentials.isPending || credentials.isError) {
    return <WorkspaceLoadState error={credentials.error} loadingLabel="正在读取连接凭据…" onRetry={() => void credentials.refetch()} />;
  }
  const workspaceId = access.workspaces.some(({ id }) => id === workspace) ? workspace : access.workspaces[0]?.id ?? "";
  const relevant = credentials.data.filter((entry) => entry.workspaceId === workspaceId && entry.resourceIds.includes(resource.id));
  const personal = resource.authMethod === "oauth";
  const authorized = !personal || relevant.some((entry) => entry.kind === "mcp-oauth" && entry.status === "active");
  const token = relevant.find((entry) => entry.kind === "mcp-token" && entry.status === "active");
  const lastToken = relevant.find((entry) => entry.kind === "mcp-token");
  const tools = resource.tools?.filter(({ status }) => status === "active") ?? [];
  const toolName = tools.some(({ toolName }) => toolName === tool) ? tool
    : tools.find(({ toolName }) => toolName === "get_ticket")?.toolName ?? tools[0]?.toolName ?? "";
  const disabled = scope.scenario === "readonly" || mutation.isPending || trial.isPending || !workspaceId;

  async function issue() {
    try {
      const result = await mutation.mutateAsync({
        data: { action: "issue", resourceId: resource.id, workspaceId, hours: Number(hours) },
      });
      if (result.configuration) setConfiguration({ id: result.credential.id, text: result.configuration });
      toast.success("连接配置已生成");
    } catch {
      // Keep the setup visible with its error.
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || !token || !toolName) return;
    trial.mutate({ kind: "mcp", resourceId: resource.id, workspaceId, credentialId: token.id, toolName });
  }

  return <div className="max-w-3xl space-y-5">
    <ConnectResourceScope access={access} />
    <section className="space-y-3" aria-label="连接凭据">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-title font-semibold">连接凭据</h2>
        <ConnectWorkspacePicker value={workspaceId} options={access.workspaces} disabled={disabled}
          onChange={(id) => { setWorkspace(id); setConfiguration(undefined); trial.reset(); }} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge size="sm" status={authorized ? "success" : "warning"}>{personal ? authorized ? "已完成个人授权" : "需要个人授权" : "企业连接"}</Badge>
        {token ? <Badge size="sm" status="success">令牌有效至 {dateTime.format(new Date(token.expiresAt ?? token.createdAt))}</Badge>
          : lastToken && <Badge size="sm" status="neutral">{lastToken.status === "expired" ? "令牌已到期" : "令牌已回收"}</Badge>}
      </div>
      {!authorized ? <Button size="sm" disabled={disabled} loading={mutation.isPending}
        onClick={() => mutation.mutate({ data: { action: "authorize", resourceId: resource.id, workspaceId } },
          { onSuccess: () => toast.success("个人授权已完成") })}>完成个人授权</Button>
        : <div className="flex flex-wrap items-end gap-2">
          <Field>
            <FieldLabel>令牌有效期</FieldLabel>
            <Select value={hours} onValueChange={setHours} size="sm" disabled={disabled}>
              <SelectTrigger aria-label="令牌有效期" className="w-auto min-w-28" />
              <SelectContent><SelectItem value="1">1 小时</SelectItem><SelectItem value="8">8 小时</SelectItem><SelectItem value="24">24 小时</SelectItem></SelectContent>
            </Select>
          </Field>
          <Button size="sm" disabled={disabled} loading={mutation.isPending} onClick={() => void issue()}>
            {token ? "生成新的连接配置" : "获取连接配置"}
          </Button>
        </div>}
      {mutation.error && <InlineNotice variant="emphasized" tone="danger" role="alert">{mutation.error.message}</InlineNotice>}
      {configuration && token?.id === configuration.id && <CodeBlock file={{ name: "mcp.json", contents: configuration.text }}
        options={{ overflow: "wrap" }} messages={labels} />}
    </section>
    <form onSubmit={submit} className="space-y-3 border-t border-border-subtle pt-4">
      <h2 className="text-title font-semibold">工具调用测试</h2>
      <div className="flex flex-wrap items-end gap-2">
        <Field className="min-w-40">
          <FieldLabel>工具</FieldLabel>
          <Select value={toolName} onValueChange={setTool} size="sm" disabled={!tools.length || disabled}>
            <SelectTrigger aria-label="选择 MCP 工具" placeholder="暂无可调用工具" />
            <SelectContent>{tools.map(({ toolName }) => <SelectItem key={toolName} value={toolName}>{toolName}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Button type="submit" size="sm" variant="tertiary" disabled={disabled || !token || !toolName || !authorized} loading={trial.isPending}>模拟调用</Button>
      </div>
      {toolName === "get_ticket" && <p className="text-label text-fg-muted">样例参数 <code>ticketId: ZT-1842</code></p>}
      <ConnectCallResult result={trial.data} error={trial.error} onOpenUsage={onOpenUsage} />
    </form>
  </div>;
}
