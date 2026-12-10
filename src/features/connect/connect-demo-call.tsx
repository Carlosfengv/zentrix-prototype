"use client";

import { Fragment, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChatAssistantMessage, ChatMarkdown, ChatThread, ChatUserMessage, chatThreadZhLabels } from "@/components/ui/chat-thread";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { InlineNotice } from "@/components/ui/inline-notice";
import { InputMessage } from "@/components/ui/input-message";
import { Markdown } from "@/components/ui/markdown";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { ThinkingIndicator } from "@/components/ui/thinking-indicator";
import { toast } from "@/components/ui/toast";
import { mockRequest } from "@/lib/api/client";
import { connectMyRequestsPath, connectRequestsPath } from "@/lib/api/connect-requests";
import {
  connectDemoCallsPath, connectMyCredentialsPath, defaultConnectModelParameters,
  type ConnectCredential, type ConnectDemoCallInput, type ConnectDemoCallResult, type ConnectWorkspaceOption,
} from "@/lib/api/connect-resources";
import { useMockCollection, useMockScope } from "@/lib/api/hooks";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";
import { ConnectModelParameterMenu } from "./connect-model-parameters";
import { useConnectGrantedResources } from "./connect-resource-access";

export function useConnectDemoCall() {
  const scope = useMockScope();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: ConnectDemoCallInput) => mockRequest<ConnectDemoCallResult>(connectDemoCallsPath, { scope, method: "POST", body }),
    onSuccess: () => {
      void client.invalidateQueries({
        predicate: ({ queryKey }) => queryKey[0] === "mock" && queryKey[5] === scope.tenantId
          && (queryKey.at(-1) === connectRequestsPath || queryKey.at(-1) === connectMyRequestsPath || queryKey.at(-1) === "eval/requests"),
      });
    },
  });
}

function ConnectRequestActions({ requestId, onOpenUsage }: {
  requestId: string;
  onOpenUsage?: () => void;
}) {
  async function copyRequestId() {
    try {
      await navigator.clipboard.writeText(requestId);
      toast.success("已复制请求 ID");
    } catch {
      toast.error("复制失败，请手动选择请求 ID。");
    }
  }
  return <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-2">
    <code className="break-all text-label text-fg-muted">{requestId}</code>
    <Button type="button" size="xs" variant="ghost" onClick={() => void copyRequestId()}>复制请求 ID</Button>
    {onOpenUsage && <Button type="button" size="xs" variant="tertiary" onClick={onOpenUsage}>查看请求日志</Button>}
  </span>;
}

export function ConnectCallResult({ result, error, onOpenUsage }: {
  result?: ConnectDemoCallResult;
  error?: Error | null;
  onOpenUsage?: () => void;
}) {
  if (error) return <InlineNotice variant="emphasized" tone="danger" role="alert">{error.message}</InlineNotice>;
  if (!result) return null;
  return <section aria-label="调用结果" aria-live="polite" className="space-y-3 rounded-lg border border-border-subtle bg-surface-base p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge size="sm" status={result.status === "success" ? "success" : "danger"}>{result.status === "success" ? "成功" : "失败"}</Badge>
        <span className="text-body font-medium">{result.target}</span>
      </div>
      <span className="text-label text-fg-muted">{result.durationMs} ms{result.tokens ? ` · ${result.tokens} Tokens` : ""}</span>
    </div>
    {result.status === "failed" ? <p className="text-body text-fg-danger">{result.errorMessage}</p>
      : result.text && <Markdown className="text-body" text={result.text} codeVariant="plain" footnoteLabel="脚注" />}
    <div className="border-t border-border-subtle pt-2">
      <ConnectRequestActions requestId={result.requestId} onOpenUsage={onOpenUsage} />
    </div>
  </section>;
}

type TrialTarget = { id: string; name: string };
type TrialReply = { result: ConnectDemoCallResult; error?: never } | { result?: never; error: string };
type TrialTurn = { id: string; prompt: string; reply?: TrialReply };

export function ConnectModelTrialDialog({ model, workspaces, onOpenUsage }: {
  model: TrialTarget;
  workspaces: readonly ConnectWorkspaceOption[];
  onOpenUsage?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger render={<Button size="sm" variant="primary" disabled={workspaces.length === 0} />}>
      打开模型试验台
    </DialogTrigger>
    <DialogContent size="lg" closeButtonLabel="关闭模型试验台" className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>模型试验台</DialogTitle>
        <DialogDescription>{model.name} · 演示网关</DialogDescription>
      </DialogHeader>
      {open && <ConnectModelTrial model={model} workspaces={workspaces} onOpenUsage={onOpenUsage && (() => {
        setOpen(false);
        onOpenUsage();
      })} />}
    </DialogContent>
  </Dialog>;
}

type ModelTrialProps = {
  model: TrialTarget;
  workspaces: readonly ConnectWorkspaceOption[];
  requiresKey?: boolean;
  title?: string;
  onOpenUsage?: () => void;
};

export function ConnectModelTrial({ workspaces, ...trial }: ModelTrialProps) {
  const scope = useMockScope();
  if (!workspaces.some(({ id }) => id === scope.workspaceId)) {
    return <div className="space-y-4">
      {trial.title && <h2 className="text-title font-semibold text-fg-default">{trial.title}</h2>}
      <InlineNotice variant="emphasized" tone="warning">当前工作空间未获此模型授权。</InlineNotice>
    </div>;
  }
  const sessionKey = JSON.stringify([scope.sessionId, scope.impersonationId, scope.tenantId, scope.workspaceId, trial.model.id]);
  return <ConnectModelTrialSession key={sessionKey} {...trial} workspaceId={scope.workspaceId} />;
}

function ConnectModelTrialSession({ model, workspaceId, requiresKey = false, title, onOpenUsage }: Omit<ModelTrialProps, "workspaces"> & { workspaceId: string }) {
  const scope = useMockScope();
  const [credentialId, setCredentialId] = useState("");
  const [prompt, setPrompt] = useState("");
  const [parameters, setParameters] = useState(defaultConnectModelParameters);
  const [turns, setTurns] = useState<TrialTurn[]>([]);
  const turnSequence = useRef(0);
  const mutation = useConnectDemoCall();
  const credentials = useMockCollection<ConnectCredential>(connectMyCredentialsPath, { enabled: requiresKey });
  const keys = (credentials.data ?? []).filter((key) => key.kind === "model-key" && key.status === "active" && key.workspaceId === workspaceId);
  const selectedKey = keys.some(({ id }) => id === credentialId) ? credentialId
    : keys.find((key) => key.resourceIds.includes(model.id) && !key.limited)?.id ?? keys.find((key) => key.resourceIds.includes(model.id))?.id;
  const busy = mutation.isPending || turns.some((turn) => !turn.reply);
  const disabled = busy || scope.scenario === "readonly";
  const cannotSend = disabled || (requiresKey && !selectedKey);

  async function send(text: string) {
    if (cannotSend || !text.trim()) return;
    const id = `turn-${++turnSequence.current}`;
    setTurns((current) => [...current, { id, prompt: text }]);
    setPrompt("");
    let reply: TrialReply;
    try {
      const result = await mutation.mutateAsync({
        kind: "model", resourceId: model.id, workspaceId, prompt: text,
        ...(requiresKey ? { credentialId: selectedKey } : { parameters }),
      });
      reply = { result };
    } catch (error) {
      reply = { error: error instanceof Error ? error.message : "调用失败，请重试。" };
    }
    setTurns((current) => current.map((turn) => turn.id === id ? { ...turn, reply } : turn));
  }

  return <div className="space-y-4">
    {(title || !requiresKey) && <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
      {title && <h2 className="mr-auto text-title font-semibold text-fg-default">{title}</h2>}
      {!requiresKey && <ConnectModelParameterMenu value={parameters} onChange={setParameters} disabled={disabled} />}
    </div>}
    {requiresKey && <Field className="max-w-sm">
      <FieldLabel>API 密钥</FieldLabel>
      <Select value={selectedKey ?? ""} onValueChange={setCredentialId} size="sm" disabled={disabled || keys.length === 0}>
        <SelectTrigger aria-label="API 密钥" placeholder={credentials.isPending ? "正在加载…" : "请选择覆盖此模型的密钥"} />
        <SelectContent>{keys.map((key) => <SelectItem key={key.id} value={key.id}>{key.name}</SelectItem>)}</SelectContent>
      </Select>
    </Field>}
    {requiresKey && credentials.error && <WorkspaceLoadState error={credentials.error} onRetry={() => void credentials.refetch()} />}
    <div className="h-[clamp(21rem,48dvh,34rem)] min-w-0 overflow-hidden rounded-xl border-hairline border-border-subtle">
      <ChatThread
        busy={busy}
        locale="zh-CN"
        labels={chatThreadZhLabels}
        empty={<p className="text-body text-fg-muted">输入内容以试用 {model.name}</p>}
        composer={<InputMessage layout="compact" minRows={2} maxRows={5} value={prompt} onValueChange={setPrompt}
          placeholder="输入要发送给模型的内容"
          textareaProps={{ "aria-label": requiresKey ? "调用输入" : "提示词", maxLength: 2000 }}
          sendLabel={requiresKey ? "模拟调用" : "发送"} sendVariant="primary" disabled={cannotSend}
          onSend={(text) => void send(text)} />}
      >
        {turns.map(({ id, prompt: input, reply }, index) => {
          const result = reply?.result;
          const success = result?.status === "success";
          const error = reply?.error ?? (result?.status === "failed" ? result.errorMessage ?? "调用失败，请重试。" : undefined);
          const latest = index === turns.length - 1;
          return <Fragment key={id}>
            <ChatUserMessage id={`${id}-user`} text={input} pin={latest} />
            <ChatAssistantMessage id={`${id}-reply`} model={model.name} streaming={!reply} last={latest}
              text={success ? result.text : undefined} error={error} metrics={result && { durationMs: result.durationMs }}
              meta={result && <span className="inline-flex min-w-0 flex-wrap items-center gap-2">
                <Badge size="sm" status={success ? "success" : "danger"}>{success ? "成功" : "失败"}</Badge>
                {result.tokens !== undefined && <span>{result.tokens} Tokens</span>}
                {result.parameters && <span>温度 {result.parameters.temperature} · Top P {result.parameters.top_p} · 最大输出 {result.parameters.max_tokens}</span>}
                <ConnectRequestActions requestId={result.requestId} onOpenUsage={onOpenUsage} />
              </span>}>
              {!reply ? <ThinkingIndicator aria-label="正在生成回复" showIcon={false} /> : success && result.text && <ChatMarkdown text={result.text} />}
            </ChatAssistantMessage>
          </Fragment>;
        })}
      </ChatThread>
    </div>
  </div>;
}

export function ConnectPlayground({ onOpenUsage }: { onOpenUsage?: () => void }) {
  const { workspaceId } = useMockScope();
  const resources = useConnectGrantedResources();
  const [modelId, setModelId] = useState("");
  if (resources.isPending || resources.isError) {
    return <WorkspaceLoadState error={resources.error} loadingLabel="正在加载可用模型…" onRetry={() => void resources.refetch()} />;
  }
  const models = resources.data.models.filter((model) => model.category === "chat" &&
    model.access.workspaces.some(({ id }) => id === workspaceId));
  const selected = models.find(({ id }) => id === modelId) ?? models.find(({ id }) => id === "sonnet-5.5") ?? models[0];
  if (!selected) return <p className="text-body text-fg-muted">当前工作空间暂无可试用的对话模型。</p>;
  return <Card className="max-w-3xl border-hairline border-border-subtle bg-surface-floating">
    <CardHeader><CardTitle>模型试验台</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      <Field className="max-w-sm"><FieldLabel>选择模型</FieldLabel>
        <Select value={selected.id} onValueChange={setModelId}>
          <SelectTrigger aria-label="选择试用模型" />
          <SelectContent>{models.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
        </Select></Field>
      <ConnectModelTrial key={selected.id} model={selected} workspaces={selected.access.workspaces} onOpenUsage={onOpenUsage} />
    </CardContent>
  </Card>;
}
