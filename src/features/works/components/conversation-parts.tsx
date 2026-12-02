"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChatMarkdown } from "@/components/ui/chat-thread";
import { ContextWindowUsage } from "@/components/ui/context-window";
import { ContextWindowCompact, createContextWindowCompactDemoData, contextWindowCompactZhLabels } from "@/components/blocks/context-window-02";
import { Button } from "@/components/ui/button";
import { InputMessage, type InputMessageProps } from "@/components/ui/input-message";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ThinkingIndicator } from "@/components/ui/thinking-indicator";
import { ThinkingSteps, ThinkingStepsHeader, ThinkingStepsContent, ThinkingStep, ThinkingStepDetails } from "@/components/ui/thinking-steps";
import { useIcon } from "@/lib/icon-context";
import type { WorksModelSelection } from "../use-works-model-selection";
import { WorksModelNotice, WorksModelPicker } from "./works-model-picker";

type WorksPromptInputProps = Pick<InputMessageProps,
  "value" | "onValueChange" | "onSend" | "placeholder" | "files" | "onFilesChange" | "status" | "onStop" |
  "disabled" | "history" | "header" | "textareaRef" | "textareaProps" | "minRows"
> & {
  locale: string;
  modelSelection: WorksModelSelection;
};

export function WorksPromptInput({ locale, modelSelection, onSend, disabled, minRows = 1, ...input }: WorksPromptInputProps) {
  const zh = locale.startsWith("zh");
  const Plus = useIcon("plus");
  const [modelMenuOpen, setModelMenuOpen] = useState(false);

  function changeModelMenu(open: boolean) {
    setModelMenuOpen(open);
    if (open) modelSelection.refresh();
  }

  return <>
    <InputMessage {...input} layout="compact" minRows={minRows} maxRows={6} disabled={disabled}
      accept="image/*,application/pdf,application/json,.txt" sendLabel={modelSelection.canSend ? zh ? "发送" : "Send" : zh ? "选择模型后发送" : "Choose a model to send"}
      onSend={modelSelection.canSend ? onSend : () => changeModelMenu(true)}
      leftSlot={({ openFilePicker }) => <>
        <Button variant="ghost" size="sm" iconOnly aria-label={zh ? "添加附件" : "Add files"} onClick={() => openFilePicker()} disabled={disabled}><Plus /></Button>
        <div className="min-w-0 flex-1"><WorksModelPicker selection={modelSelection} open={modelMenuOpen} onOpenChange={changeModelMenu} /></div>
      </>}
      rightSlot={<ChatDemoContextControl locale={locale} disabled={disabled} />}
      disclaimer={zh ? "产品原型 · 回复由 Mock 服务生成" : "Local demo · Replies and review actions are simulated"} />
    <WorksModelNotice selection={modelSelection} />
  </>;
}

function ChatDemoContextControl({ locale, disabled }: {
  locale: string;
  disabled?: boolean;
}) {
  const zh = locale.startsWith("zh");
  const context = useMemo(() => createContextWindowCompactDemoData(), []);
  const [localNotice, setLocalNotice] = useState("");
  return <Popover>
    <PopoverTrigger render={<Button variant="ghost" size="sm" disabled={disabled}><span className="sr-only">{zh ? "上下文用量：" : "Context usage: "}</span><ContextWindowUsage data={context} locale={locale} /></Button>} />
    <PopoverContent align="end" side="top" className="w-80">
      <ContextWindowCompact embedded data={context} labels={zh ? contextWindowCompactZhLabels : undefined} locale={locale} notice={localNotice}
        onCompact={() => setLocalNotice(zh ? "本地演示：已模拟压缩历史。" : "Local demo: history compaction simulated.")} />
    </PopoverContent>
  </Popover>;
}

export function ChatDemoResponseContent({ locale, text, streaming, thinking, reasoning, children }: {
  locale: string;
  text: string;
  streaming?: boolean;
  thinking?: boolean;
  reasoning?: { description: string; label: string; summary?: string; files?: string[] };
  children?: ReactNode;
}) {
  if (thinking) return <ThinkingIndicator showIcon={false} />;
  return <>
    {reasoning && <ThinkingSteps defaultOpen={false} className="w-full">
      <ThinkingStepsHeader>{reasoning.summary ? (locale.startsWith("zh") ? "思考了 6 秒" : "Thought for 6s") : reasoning.label}</ThinkingStepsHeader>
      <ThinkingStepsContent><ThinkingStep label={reasoning.label} description={reasoning.description}>
        {reasoning.summary && reasoning.files && <ThinkingStepDetails summary={reasoning.summary} details={reasoning.files} />}
      </ThinkingStep></ThinkingStepsContent>
    </ThinkingSteps>}
    <ChatMarkdown text={text} streaming={streaming} />
    {children}
  </>;
}
