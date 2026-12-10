"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CodeBlock } from "@/components/ui/code-block";
import { InlineNotice } from "@/components/ui/inline-notice";
import { InputCopy } from "@/components/ui/input-copy";
import { connectModelGatewayUrl, connectModelInvocationPath, type ConnectModelRecord } from "@/lib/api/connect-models";
import { ConnectApplyKeyDialog } from "./connect-credentials";
import { ConnectModelTrial } from "./connect-demo-call";

const unavailableMessages = {
  unpublished: "模型已停用。启用后，可用范围内的账号可以调用。",
  not_distributed: "此模型尚未向当前账号开放，请联系租户管理员。",
  forbidden: "当前账号缺少模型调用权限，请联系租户管理员。",
};

const copyLabels = { copy: "复制", copied: "已复制", failed: "复制失败", copyFailed: "复制失败" };
const codeMessages = {
  copy: "复制调用示例", copied: "已复制", copyFailed: "复制失败",
  wrap: "自动换行", scroll: "横向滚动", highlightLoading: "正在加载语法高亮…",
  highlightFailed: "语法高亮不可用", highlightRetry: "重试",
};

const chatExample = { messages: [{ role: "user", content: "请用一句话介绍 Zentrix。" }] };
const examples: Record<string, object> = {
  Chat: chatExample,
  Vision: { messages: [{ role: "user", content: [
    { type: "text", text: "请描述这张图片。" },
    { type: "image_url", image_url: { url: "https://example.com/image.jpg" } },
  ] }] },
  Embedding: { input: "用于检索的一段文本。" },
  Rerank: { query: "如何接入模型？", documents: ["获取 API Key。", "查看组织成员。"] },
  Image: { prompt: "白底蓝色线稿，一座城市图书馆。" },
  Video: { prompt: "镜头缓慢掠过清晨的城市街道。" },
};

function shellArgument(value: string) {
  return "'" + value.replaceAll("'", "'\"'\"'") + "'";
}

function invocationExample(model: ConnectModelRecord, modelId: string) {
  const authorization = '  -H "Authorization: Bearer $ZENTRIX_API_KEY"';
  const command = (path: string, args: string[]) => [
    "curl " + shellArgument(connectModelGatewayUrl + path),
    authorization,
    ...args,
  ].join(" \\\n");

  const path = connectModelInvocationPath(model.id, model.typeLabel);
  if (path === "/audio/transcriptions") {
    return { path, code: command(path, ["  -F " + shellArgument("model=" + modelId), "  -F 'file=@example.wav'"]) };
  }
  const example = model.typeLabel === "Speech"
    ? path === "/audio/speech" ? { input: "欢迎使用 Zentrix。", voice: "alloy" } : chatExample
    : examples[model.typeLabel];
  if (!example) return undefined;

  const payload = JSON.stringify({ model: modelId, ...example }, null, 2);
  const args = ["  -H 'Content-Type: application/json'", "  -d " + shellArgument(payload)];
  if (path === "/audio/speech") args.push("  --output speech.mp3");
  return { path, code: command(path, args) };
}

export function ConnectModelApi({ model, onApiKeyOpen, onOpenUsage }: {
  model: ConnectModelRecord;
  onApiKeyOpen?: () => void;
  onOpenUsage?: () => void;
}) {
  const modelId = model.modelId ?? model.id;
  const workspaces = model.access?.workspaces ?? [];
  const { availability } = model;
  const available = availability === "available";
  const reason = available ? "当前工作空间未获此模型授权。" : unavailableMessages[availability];
  return <div className="@container">
    <div className="grid min-w-0 items-start gap-3 @min-[46rem]:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <Card role="region" aria-label="API 调用信息" className="min-w-0 border-hairline border-border bg-surface-floating py-4">
        <CardContent className="@container space-y-4 px-3 sm:px-5">
          <h2 className="text-title font-semibold text-fg-default">API 调用信息</h2>
          <div className="grid gap-3 @lg:grid-cols-2">
            <InputCopy className="min-w-0" label="网关地址" value={connectModelGatewayUrl}
              labels={{ ...copyLabels, copyToClipboard: "复制网关地址" }} />
            <InputCopy className="min-w-0" label="模型 ID" value={modelId}
              labels={{ ...copyLabels, copyToClipboard: "复制模型 ID" }} />
          </div>
          {available && <ModelRequestExample model={model} modelId={modelId} onApiKeyOpen={onApiKeyOpen} />}
        </CardContent>
      </Card>
      <Card role="region" aria-label="Playground" className="min-w-0 border-hairline border-border bg-surface-floating py-4">
        <CardContent className="space-y-4 px-3 sm:px-5">
          {available && workspaces.length > 0
            ? <ConnectModelTrial title="Playground" model={model} workspaces={workspaces}
                requiresKey={model.category !== "chat"} onOpenUsage={onOpenUsage} />
            : <>
                <h2 className="text-title font-semibold text-fg-default">Playground</h2>
                <InlineNotice variant="emphasized" tone="warning">{reason}</InlineNotice>
              </>}
        </CardContent>
      </Card>
    </div>
  </div>;
}

function ModelRequestExample({ model, modelId, onApiKeyOpen }: {
  model: ConnectModelRecord;
  modelId: string;
  onApiKeyOpen?: () => void;
}) {
  const example = invocationExample(model, modelId);
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-2">
      {model.access && <ConnectApplyKeyDialog models={[{ id: model.id, name: model.name, access: model.access }]} preselectedId={model.id} />}
      {onApiKeyOpen && <Button size="sm" variant="tertiary" onClick={onApiKeyOpen}>密钥与凭据</Button>}
    </div>
    {example ? <>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-body font-semibold text-fg-default">请求示例</h3>
        <code className="text-label text-fg-muted">POST {example.path}</code>
      </div>
      <CodeBlock file={{ name: "curl.sh", contents: example.code }} options={{ overflow: "wrap" }} messages={codeMessages} />
      <p className="text-label text-fg-subtle">网关地址与密钥使用演示配置。</p>
    </> : <p className="text-body text-fg-muted">此模型暂未配置请求示例。</p>}
  </div>;
}
