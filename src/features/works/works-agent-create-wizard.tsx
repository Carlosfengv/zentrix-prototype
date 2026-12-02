"use client";

import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldLabel, Fieldset, FieldsetLegend } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { SidebarIdentityAvatar } from "@/components/ui/sidebar-identity-row";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { mockRequest } from "@/lib/api/client";
import { mockKey, useMockCollection, useMockScope } from "@/lib/api/hooks";
import { useIcon } from "@/lib/icon-context";
import {
  tenantWorksAgentQueryScope, worksAgentModels, worksAgentPath, worksAgentsPath, worksAgentTemplatesPath,
  type CreateWorksAgentInput, type WorksAgent, type WorksAgentModelId, type WorksAgentSummary, type WorksAgentTemplate,
} from "@/lib/api/works-agents";
import { cn } from "@/lib/utils";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";

const steps = ["选择 Persona 模板", "身份与模型", "技能与创建"];
const modelEntries = Object.entries(worksAgentModels) as [WorksAgentModelId, string][];

function draftFromTemplate({ id, name, description, modelId, skills }: WorksAgentTemplate): CreateWorksAgentInput {
  return { templateId: id, name, description, modelId, skills };
}

export function WorksAgentCreateWizard({ tenantWide, workspaceLabel, initialTemplate, onCreated, onStartConversation }: {
  tenantWide: boolean;
  workspaceLabel: string;
  initialTemplate?: WorksAgentTemplate;
  onCreated: (startsConversation: boolean) => void;
  onStartConversation: (id: string) => Promise<void>;
}) {
  const scope = useMockScope();
  const client = useQueryClient();
  const Plus = useIcon("plus");
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<CreateWorksAgentInput | null>(null);
  const templates = useMockCollection<WorksAgentTemplate>(worksAgentTemplatesPath, { enabled: open });
  const template = templates.data?.find(({ id }) => id === draft?.templateId)
    ?? (initialTemplate?.id === draft?.templateId ? initialTemplate : undefined);
  const mutation = useMutation({
    mutationFn: (input: CreateWorksAgentInput) => mockRequest<WorksAgent>(worksAgentsPath, { scope, method: "POST", body: input }),
    onSuccess: async (agent) => {
      const catalogScope = tenantWide ? { ...scope, ...tenantWorksAgentQueryScope } : scope;
      const queryKeys = [mockKey(catalogScope, worksAgentsPath)];
      if (tenantWide) queryKeys.push(mockKey(scope, worksAgentsPath));
      await Promise.all(queryKeys.map((queryKey) => client.cancelQueries({ queryKey, exact: true })));
      client.setQueryData(mockKey(catalogScope, worksAgentPath(agent.id)), agent);
      for (const queryKey of queryKeys) {
        client.setQueryData<WorksAgentSummary[]>(queryKey, (current) => [agent, ...(current ?? []).filter(({ id }) => id !== agent.id)]);
        void client.invalidateQueries({ queryKey, exact: true });
      }
    },
  });

  function changeOpen(nextOpen: boolean) {
    if (mutation.isPending) return;
    if (nextOpen) {
      setStep(initialTemplate ? 1 : 0);
      setDraft(initialTemplate ? draftFromTemplate(initialTemplate) : null);
      mutation.reset();
    }
    setOpen(nextOpen);
  }

  function selectTemplate(item: WorksAgentTemplate) {
    if (draft?.templateId === item.id) return;
    setDraft(draftFromTemplate(item));
  }

  async function create(startConversation: boolean) {
    if (!draft || mutation.isPending) return;
    const agent = await mutation.mutateAsync(draft).catch(() => undefined);
    if (!agent) return;
    setOpen(false);
    onCreated(startConversation);
    toast.success(`已创建「${agent.name}」`);
    if (startConversation) await onStartConversation(agent.id);
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger render={<Button size="sm" leadingIcon={initialTemplate ? undefined : Plus} disabled={scope.scenario === "readonly"} />}>
        {initialTemplate ? "使用模板" : "新建智能体"}
      </DialogTrigger>
      <DialogContent size="lg" className="max-h-[calc(100dvh-2rem)] overflow-y-auto" closeButtonLabel="关闭新建智能体" closeButtonDisabled={mutation.isPending}>
        <DialogHeader>
          <DialogTitle>新建智能体</DialogTitle>
          <DialogDescription>创建到「{workspaceLabel}」，初始可见范围为仅自己。</DialogDescription>
        </DialogHeader>
        <ol aria-label="创建步骤" className="mb-5 flex flex-wrap gap-x-3 gap-y-1 border-b border-border-subtle pb-3 text-label">
          {steps.map((label, index) => <li key={label} aria-current={step === index ? "step" : undefined}
            className={cn(step === index ? "font-semibold text-fg-default" : "text-fg-muted")}>
            {index + 1}. {label}
          </li>)}
        </ol>
        {step === 0 && <div className="space-y-2" role="group" aria-label={steps[0]}>
          {(templates.isPending || templates.isError) && <WorkspaceLoadState error={templates.error} loadingLabel="正在加载 Persona 模板…" onRetry={() => void templates.refetch()} />}
          {templates.data?.length === 0 && <p className="text-body text-fg-muted">当前没有可用的 Persona 模板。</p>}
          {templates.data?.map((item) => {
            const selected = item.id === draft?.templateId;
            return <Button key={item.id} type="button" contentSized variant="tertiary" active={selected} aria-pressed={selected}
              className="w-full justify-start whitespace-normal px-3 py-2.5 text-left" labelClassName="w-full" onClick={() => selectTemplate(item)}>
              <span className="flex items-center gap-3">
                <SidebarIdentityAvatar aria-hidden tone="brand" className="size-8 rounded-lg text-label">{Array.from(item.name)[0]}</SidebarIdentityAvatar>
                <span className="min-w-0">
                  <span className="block font-medium text-fg-default">{item.name}</span>
                  <span className="block text-label text-fg-muted">{item.description}</span>
                </span>
              </span>
            </Button>;
          })}
        </div>}
        {step === 1 && draft && <div className="space-y-4">
          {template && <p className="px-1.5 text-label text-fg-muted">Persona 模板 · {template.name}</p>}
          <Field>
            <FieldLabel htmlFor={`${fieldId}-name`}>智能体名称</FieldLabel>
            <div className="flex items-center gap-2">
              <SidebarIdentityAvatar aria-hidden tone="brand" className="size-8 rounded-lg text-label">{Array.from(draft.name.trim())[0] ?? "A"}</SidebarIdentityAvatar>
              <Input id={`${fieldId}-name`} autoFocus maxLength={80} required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            </div>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${fieldId}-description`}>描述</FieldLabel>
            <Textarea id={`${fieldId}-description`} rows={3} maxLength={400} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${fieldId}-model`}>默认模型</FieldLabel>
            <Select value={draft.modelId} onValueChange={(modelId) => setDraft({ ...draft, modelId: modelId as WorksAgentModelId })}>
              <SelectTrigger id={`${fieldId}-model`} />
              <SelectContent>{modelEntries.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
        </div>}
        {step === 2 && draft && template && <div className="space-y-4">
          <p className="text-body text-fg-default"><strong>{draft.name}</strong><span className="text-fg-muted"> · {worksAgentModels[draft.modelId]}</span></p>
          <Fieldset disabled={mutation.isPending}>
            <FieldsetLegend>启用模板技能</FieldsetLegend>
            {template.skills.map((skill) => <label key={skill} className="flex items-center gap-2 px-1.5 text-body text-fg-default">
              <Checkbox checked={draft.skills.includes(skill)} onCheckedChange={(checked) => setDraft({
                ...draft, skills: checked ? [...draft.skills, skill] : draft.skills.filter((item) => item !== skill),
              })} />
              {skill}
            </label>)}
          </Fieldset>
        </div>}
        {mutation.error && <p role="alert" className="mt-4 text-body text-fg-danger">{mutation.error.message}</p>}
        <DialogFooter className="flex-wrap">
          <Button variant="tertiary" disabled={mutation.isPending} onClick={() => step === 0 ? changeOpen(false) : setStep(step - 1)}>{step === 0 ? "取消" : "上一步"}</Button>
          {step < 2 ? <Button disabled={!template || !draft?.name.trim()} onClick={() => setStep(step + 1)}>下一步</Button> : <>
            <Button variant="tertiary" disabled={mutation.isPending || !template} onClick={() => void create(false)}>创建智能体</Button>
            <Button loading={mutation.isPending} disabled={!template} onClick={() => void create(true)}>创建并开始对话</Button>
          </>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
