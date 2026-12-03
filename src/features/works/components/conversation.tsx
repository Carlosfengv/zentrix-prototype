"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { ChatAssistantMessage, ChatDivider, ChatUserMessage, chatThreadZhLabels } from "@/components/ui/chat-thread";
import { createChatThreadDemoData } from "@/components/blocks/chat-thread-01";
import { ArtifactPanel, getPendingReviewResources, type ArtifactResource, type ArtifactReviewDecision } from "@/components/ui/artifact-panel";
import { ArtifactCard, ChatWorkspace, createChatWorkspaceDemoResources, type ChatWorkspaceProps } from "@/components/blocks/chat-workspace-01";
import { Button } from "@/components/ui/button";
import { ChatMessageAction, ChatMessageAttachments } from "@/components/ui/chat-message";
import { DropdownContent, DropdownMenu, DropdownTrigger } from "@/components/ui/dropdown";
import { FileType } from "@/components/ui/file-type";
import { MenuItem } from "@/components/ui/menu-item";
import { toast } from "@/components/ui/toast";
import { ConversationTraceIcon } from "./conversation-icons";
import { useIcon } from "@/lib/icon-context";
import type { WorksMessage, WorksModel } from "@/lib/api/works";
import type { WorksAgentModelId } from "@/lib/api/works-agents";
import { getModelProviderIcon } from "../../connect/connect-model-icons";
import { useWorksModelSelection } from "../use-works-model-selection";
import type { useWorksSession } from "../use-works-session";
import { ChatDemoResponseContent, WorksPromptInput } from "./conversation-parts";
import { ChatWorkspaceSessionMenu } from "./session-actions";

export type WorkspaceMessage = WorksMessage & {
  localFiles?: readonly File[];
  resources?: ArtifactResource[];
  artifactIds?: string[];
};

function createWorkspaceMessages(locale: string, resources: readonly ArtifactResource[]): WorkspaceMessage[] {
  const zh = locale.startsWith("zh");
  const reply = createChatThreadDemoData(locale).messages.find((message) => message.role === "assistant");
  return [
    { id: "request", role: "user", text: zh ? "为设置页增加浅色、深色和跟随系统选项，记住我的选择。同时补充说明文档和界面预览。" : "Add Light, Dark and System options to settings and remember my choice. Include a guide and a preview of the interface." },
    { ...reply, id: "result", parentId: "request", role: "assistant", artifactIds: resources.map((resource) => resource.id),
      text: zh ? "已补齐主题逻辑与使用说明，并附上设计稿和可交互页面。\n\n**2 项变更**可审阅；文档、图片和网页可以在同一面板中查看。" : "The theme logic and guide are ready, together with a design and an interactive page.\n\n**2 changes** are ready for review. Read the guide, inspect the design, and try the page in the same panel.",
      reasoning: zh ? "检查主题状态、持久化逻辑和系统偏好，并补齐使用说明与页面预览。" : "Check theme state, persistence and system preferences, then include a guide and a page preview." },
  ];
}

function ArtifactAddMenu({ resources, onOpen, locale }: { resources: readonly ArtifactResource[]; onOpen: (resource: ArtifactResource) => void; locale: string }) {
  const Plus = useIcon("plus");
  const Globe = useIcon("globe");
  return <DropdownMenu>
    <DropdownTrigger render={<Button iconOnly variant="tertiary" aria-label={locale === "zh-CN" ? "打开内容" : "Open content"}><Plus aria-hidden /></Button>} />
    <DropdownContent align="end">{resources.map((resource, index) => <MenuItem key={resource.id} index={index} label={resource.name}
      leading={resource.kind === "url" ? <Globe aria-hidden /> : <FileType fileName={resource.name} variant="mono" size="mini" aria-hidden />}
      onSelect={() => onOpen(resource)} />)}</DropdownContent>
  </DropdownMenu>;
}

function ReplyTraceAction({ label, onOpen }: { label: string; onOpen: () => void }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [container, setContainer] = useState<HTMLSpanElement>();

  useLayoutEffect(() => {
    const actions = anchor.current?.closest('[data-slot="chat-message"]')
      ?.querySelector(':scope > [data-slot="chat-message-footer"] > span:first-child');
    if (!actions) return;

    // Share the reply's action visibility and put Trace first in keyboard order.
    const mount = document.createElement("span");
    mount.className = "contents";
    actions.prepend(mount);
    setContainer(mount);
    return () => mount.remove();
  }, []);

  return <>
    <span ref={anchor} hidden />
    {container && createPortal(<ChatMessageAction label={label} onClick={onOpen}>
      <ConversationTraceIcon aria-hidden />
    </ChatMessageAction>, container)}
  </>;
}

function useDemoArtifacts(locale: string, seed = true) {
  const [resources, setResources] = useState(() => seed ? createChatWorkspaceDemoResources(locale) : []);
  const [openIds, setOpenIds] = useState(() => resources.map((resource) => resource.id));
  const [activeId, setActiveId] = useState("theme");
  const review = async (resource: ArtifactResource, decision: ArtifactReviewDecision) => {
    // A real host commits the file operation before resolving this callback.
    await new Promise((resolve) => setTimeout(resolve, 250));
    setResources((current) => current.map((item) => item.id === resource.id && item.version === resource.version && "review" in item ? { ...item, review: decision === "accept" ? "accepted" : "rejected" } : item));
  };
  const open = (resource: ArtifactResource) => {
    setOpenIds((current) => current.includes(resource.id) ? current : [...current, resource.id]);
    setActiveId(resource.id);
  };
  const openResources = useMemo(() => {
    const byId = new Map(resources.map((resource) => [resource.id, resource]));
    return openIds.flatMap((id) => { const resource = byId.get(id); return resource ? [resource] : []; });
  }, [resources, openIds]);
  const closeMany = (items: readonly ArtifactResource[]) => {
    const ids = new Set(items.map((resource) => resource.id));
    setOpenIds((current) => current.filter((id) => !ids.has(id)));
  };
  return { resources, openResources, activeId, setActiveId, review, open, closeMany };
}

type WorkspaceDemoProps = {
  conversation: Pick<ReturnType<typeof useWorksSession>, "messages" | "messageFiles" | "activeReplyId" | "thinking" | "send" | "retry" | "stop">;
  demoArtifacts: boolean;
  defaultModelId?: WorksAgentModelId;
  initialModel?: WorksModel;
  onReplyTraceOpen?: (message: WorkspaceMessage) => void;
  showFiles?: boolean;
  onArtifactOpen?: () => void;
  renderArtifacts?: (files: React.ReactNode) => React.ReactNode;
} & Pick<ChatWorkspaceProps, "title" | "headerActions" | "renderHeader" | "panelToggleIcon" | "defaultPanelOpen" | "workspaceLabels">;

export function WorkspaceConversation(props: WorkspaceDemoProps) {
  const locale = "zh-CN";
  return <WorkspaceDemo key={locale} locale={locale} {...props} />;
}

function WorkspaceDemo({
  locale, conversation, demoArtifacts, defaultModelId, initialModel, onReplyTraceOpen, showFiles = true, onArtifactOpen, renderArtifacts,
  title, headerActions, renderHeader, panelToggleIcon, defaultPanelOpen = true, workspaceLabels,
}: WorkspaceDemoProps & { locale: string }) {
  const zh = locale === "zh-CN";
  const artifacts = useDemoArtifacts(locale, demoArtifacts);
  const pending = showFiles ? getPendingReviewResources(artifacts.resources) : [];
  const firstPending = pending[0];
  const ArrowRight = useIcon("arrow-right");
  const workspace = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState("");
  const [sessionTitle, setSessionTitle] = useState("session title");
  const [files, setFiles] = useState<File[]>([]);
  const modelSelection = useWorksModelSelection(defaultModelId, initialModel);
  const [panelOpen, setPanelOpen] = useState(defaultPanelOpen);
  const [pane, setPane] = useState<"chat" | "artifacts">("chat");
  const [references, setReferences] = useState<ArtifactResource[]>([]);
  const [messageDetails, setMessageDetails] = useState<Record<string, Pick<WorkspaceMessage, "resources" | "feedback">>>({});
  const { messages: savedMessages, messageFiles, activeReplyId, thinking, send, retry, stop } = conversation;
  const messages = useMemo(() => {
    const samples = demoArtifacts ? createWorkspaceMessages(locale, artifacts.resources) : [];
    const byId = new Map(samples.map(message => [message.id, message]));
    for (const message of savedMessages) byId.set(message.id, { ...byId.get(message.id), ...message });
    return [...byId.values()].map(message => ({ ...message, ...messageDetails[message.id], localFiles: messageFiles?.[message.id] ?? message.localFiles }));
  }, [demoArtifacts, locale, artifacts.resources, savedMessages, messageDetails, messageFiles]);
  const editor = useRef<HTMLTextAreaElement>(null);

  function modelLogo(message: WorksMessage) {
    const model = modelSelection.models.find(item => item.id === message.modelId);
    const Logo = getModelProviderIcon(model?.vendor ?? message.provider);
    return Logo && <Logo size={16} aria-hidden />;
  }
  async function retryReply(message: WorkspaceMessage) {
    const model = modelSelection.selected;
    if (!model || !modelSelection.canSend) {
      toast.info("请先选择一个可用的模型。");
      return;
    }
    const user = messages.find((item) => item.id === message.parentId);
    if (user && await retry(user, message.id, model)) {
      setMessageDetails(current => ({ ...current, [message.id]: { feedback: null } }));
    }
  }

  async function sendDraft(text: string, attached: File[]) {
    const model = modelSelection.selected;
    if (!model || !modelSelection.canSend) return;
    const id = await send(text, model, attached);
    if (!id) return;
    if (references.length) setMessageDetails(current => ({ ...current, [id]: { resources: references } }));
    setReferences(current => current.filter(resource => !references.includes(resource)));
    setDraft(current => current === draft ? "" : current);
    setFiles(current => current.filter(file => !attached.includes(file)));
  }
  const openDetails = () => {
    setPanelOpen(true);
    setPane("artifacts");
  };
  const open = (resource: ArtifactResource) => {
    artifacts.open(resource);
    onArtifactOpen?.();
    openDetails();
  };
  const openFirstPending = () => {
    if (!firstPending) return;
    open(firstPending);
    requestAnimationFrame(() => {
      Array.from(workspace.current?.querySelectorAll<HTMLElement>("[data-artifact-id]") ?? []).find((tab) => tab.dataset.artifactId === firstPending.id)?.focus();
    });
  };
  const closeMany = (items: readonly ArtifactResource[]) => {
    artifacts.closeMany(items);
    if (!renderArtifacts && items.length === artifacts.openResources.length) {
      setPanelOpen(false);
      setPane("chat");
      requestAnimationFrame(() => editor.current?.focus());
    }
  };
  const reference = (resource: ArtifactResource) => {
    setReferences((current) => current.some((item) => item.id === resource.id && item.version === resource.version) ? current : [...current, resource]);
    setPane("chat");
    requestAnimationFrame(() => editor.current?.focus());
  };
  const composer = <>
        {references.length > 0 && <div className="mb-2 flex flex-wrap items-center gap-1" aria-label={zh ? "草稿引用" : "Draft references"}>{references.map((resource) => <Button key={`${resource.id}:${resource.version}`} size="xs" variant="secondary" aria-label={`${zh ? "移除引用" : "Remove reference"}: ${resource.name}`} onClick={() => setReferences((current) => current.filter((item) => item !== resource))}>{resource.name} ×</Button>)}</div>}
        <WorksPromptInput locale={locale} modelSelection={modelSelection}
          value={draft} onValueChange={setDraft} textareaRef={editor} status={activeReplyId ? "streaming" : "idle"}
          files={files} onFilesChange={setFiles}
          history={messages.filter((message) => message.role === "user").map((message) => message.text)}
          header={firstPending && <>
            <span role="status" className="flex min-h-control-md min-w-0 flex-1 items-center text-body text-fg-muted">{zh ? `还有 ${pending.length} 项待审阅确认的内容` : `${pending.length} ${pending.length === 1 ? "item needs" : "items need"} review confirmation`}</span>
            <Button type="button" variant="ghost" iconOnly aria-label={zh ? `查看第一项待审阅内容：${firstPending.name}` : `Review first pending item: ${firstPending.name}`} onClick={openFirstPending}><ArrowRight aria-hidden /></Button>
          </>}
          placeholder={zh ? (title ? "继续对话…" : "针对这些内容继续提问…") : (title ? "Continue the conversation…" : "Ask about these changes…")}
          onStop={stop}
          onSend={(text, attached) => void sendDraft(text, attached)} />
      </>;
  const thread = <>
      {demoArtifacts && <ChatDivider>{zh ? "今天" : "Today"}</ChatDivider>}
      {messages.map((message, index) => message.role === "user" ? <ChatUserMessage key={message.id} id={message.id} text={message.text} pin={index === messages.length - 2} time={message.startedAt ? new Date(message.startedAt) : demoArtifacts ? new Date("2026-10-20T01:38:00Z") : undefined}
        attachments={message.localFiles?.length || (showFiles && message.resources?.length) ? <>{!!message.localFiles?.length && <ChatMessageAttachments files={message.localFiles} label={zh ? "附件" : "Attachments"} />}{showFiles && !!message.resources?.length && <ArtifactCard locale={locale} resources={message.resources} onOpen={open} />}</> : undefined} /> :
        <ChatAssistantMessage key={message.id} id={message.id} text={message.text} streaming={activeReplyId === message.id} last={index === messages.length - 1}
          model={message.model} modelLogo={modelLogo(message)} provider={message.provider} metrics={message.metrics} stopped={message.stopped}
          feedback={message.feedback} onFeedback={(feedback) => setMessageDetails(current => ({ ...current, [message.id]: { feedback } }))} onRetry={() => void retryReply(message)}>
          <ChatDemoResponseContent locale={locale} text={message.text} streaming={activeReplyId === message.id} thinking={activeReplyId === message.id && thinking}
            reasoning={message.reasoning ? (message.id === "result" && demoArtifacts ? { description: message.reasoning, label: zh ? "检查主题与预览" : "Checked theme and previews", summary: zh ? "读取两个文件" : "Read two files", files: ["src/lib/theme.ts", "docs/README.md"] } : { description: message.reasoning, label: zh ? "查看推理" : "View reasoning" }) : undefined}>
            {showFiles && message.artifactIds && <div className="mt-4"><ArtifactCard locale={locale} title={zh ? "本次产出 · 5 项内容" : "Created in this turn · 5 items"} resources={artifacts.resources.filter((resource) => message.artifactIds?.includes(resource.id))} onOpen={open} /></div>}
          </ChatDemoResponseContent>
          {onReplyTraceOpen && activeReplyId !== message.id && (message.text || message.stopped) && (
            <ReplyTraceAction label={zh ? "查看 Trace" : "View trace"} onOpen={() => {
              onReplyTraceOpen(message);
              openDetails();
            }} />
          )}
        </ChatAssistantMessage>)}
    </>;
  const threadProps = { locale, labels: zh ? chatThreadZhLabels : undefined, busy: Boolean(activeReplyId), composerRef: editor, composer };
  const filePanel = showFiles && (
    <ArtifactPanel locale={locale} resources={artifacts.openResources} activeId={artifacts.activeId} onActiveIdChange={artifacts.setActiveId} onCloseMany={closeMany} onReview={artifacts.review} onReference={reference}
      addAction={artifacts.resources.length > 0 ? <ArtifactAddMenu resources={artifacts.resources} onOpen={open} locale={locale} /> : undefined} />
  );

  return <div ref={workspace} className="h-full min-h-0 w-full">
    <ChatWorkspace {...threadProps} title={title ?? sessionTitle} renderHeader={renderHeader} panelToggleIcon={panelToggleIcon} workspaceLabels={workspaceLabels}
      headerActions={headerActions ?? <ChatWorkspaceSessionMenu title={sessionTitle} onTitleChange={setSessionTitle} messages={messages} locale={locale} />}
      panelOpen={panelOpen} onPanelOpenChange={setPanelOpen} activePane={pane} onActivePaneChange={setPane}
      artifacts={renderArtifacts ? renderArtifacts(filePanel) : filePanel}
    >
      {thread}
    </ChatWorkspace>
  </div>;
}

