"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CodeBlock } from "@/components/ui/code-block";
import { InlineNotice } from "@/components/ui/inline-notice";
import { InputCopy } from "@/components/ui/input-copy";
import { connectModelGatewayUrl, type ConnectModelRecord } from "@/lib/api/connect-models";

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

const chatExample = { path: "/chat/completions", body: { messages: [{ role: "user", content: "请用一句话介绍 Zentrix。" }] } };
const examples: Record<string, { path: string; body: object }> = {
  Chat: chatExample,
  Vision: {
    path: "/chat/completions",
    body: { messages: [{ role: "user", content: [
      { type: "text", text: "请描述这张图片。" },
      { type: "image_url", image_url: { url: "https://example.com/image.jpg" } },
    ] }] },
  },
  Embedding: { path: "/embeddings", body: { input: "用于检索的一段文本。" } },
  Rerank: { path: "/rerank", body: { query: "如何接入模型？", documents: ["获取 API Key。", "查看组织成员。"] } },
  Image: { path: "/images/generations", body: { prompt: "白底蓝色线稿，一座城市图书馆。" } },
  Video: { path: "/videos", body: { prompt: "镜头缓慢掠过清晨的城市街道。" } },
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

  if (model.typeLabel === "Speech" && model.id === "qwen-audio") {
    const path = "/audio/transcriptions";
    return { path, code: command(path, ["  -F " + shellArgument("model=" + modelId), "  -F 'file=@example.wav'"]) };
  }
  const example = model.typeLabel === "Speech"
    ? model.id === "gpt-4o-mini-tts"
      ? { path: "/audio/speech", body: { input: "欢迎使用 Zentrix。", voice: "alloy" } }
      : chatExample
    : examples[model.typeLabel];
  if (!example) return undefined;

  const payload = JSON.stringify({ model: modelId, ...example.body }, null, 2);
  const args = ["  -H 'Content-Type: application/json'", "  -d " + shellArgument(payload)];
  if (example.path === "/audio/speech") args.push("  --output speech.mp3");
  return { path: example.path, code: command(example.path, args) };
}

export function ConnectModelApi({ model, onApiKeyOpen }: { model: ConnectModelRecord; onApiKeyOpen?: () => void }) {
  const modelId = model.modelId ?? model.id;
  return <Card role="region" aria-label="API 调用" className="min-w-0 border-hairline border-border bg-surface-floating py-4">
    <CardContent className="space-y-4 px-3 sm:px-5 @container">
      <h2 className="text-title font-semibold text-fg-default">接入配置</h2>
      <div className="grid gap-3 @lg:grid-cols-2">
        <InputCopy className="min-w-0" label="网关地址" value={connectModelGatewayUrl}
          labels={{ ...copyLabels, copyToClipboard: "复制网关地址" }} />
        <InputCopy className="min-w-0" label="模型 ID" value={modelId}
          labels={{ ...copyLabels, copyToClipboard: "复制模型 ID" }} />
      </div>
      {model.availability === "available"
        ? <ModelRequestExample model={model} modelId={modelId} onApiKeyOpen={onApiKeyOpen} />
        : <InlineNotice variant="emphasized" tone="warning">{unavailableMessages[model.availability]}</InlineNotice>}
    </CardContent>
  </Card>;
}

function ModelRequestExample({ model, modelId, onApiKeyOpen }: {
  model: ConnectModelRecord;
  modelId: string;
  onApiKeyOpen?: () => void;
}) {
  const example = invocationExample(model, modelId);
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-body text-fg-muted">
        {onApiKeyOpen ? "使用已获授权的 API Key，设置环境变量 ZENTRIX_API_KEY。"
          : "将获授权的 API Key 设置为 ZENTRIX_API_KEY。如需密钥，请联系租户管理员。"}
      </p>
      {onApiKeyOpen && <Button size="sm" variant="tertiary" onClick={onApiKeyOpen}>管理 API 密钥</Button>}
    </div>
    {example ? <>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-body font-semibold text-fg-default">请求示例</h3>
        <code className="text-label text-fg-muted">POST {example.path}</code>
      </div>
      <CodeBlock file={{ name: "curl.sh", contents: example.code }} options={{ overflow: "wrap" }} messages={codeMessages} />
      <p className="text-label text-fg-subtle">示例展示网关接入格式。实际调用时请使用部署环境提供的网关地址和密钥。</p>
    </> : <p className="text-body text-fg-muted">此模型暂未配置请求示例。</p>}
  </div>;
}
