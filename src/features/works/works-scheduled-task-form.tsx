"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { InlineNotice } from "@/components/ui/inline-notice";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import {
  nextWorksTaskRuns, worksScheduledTaskTimeZone, worksTaskFrequencies,
  type WorksTaskAgent, type WorksTaskDetail, type WorksTaskSchedule,
} from "@/lib/api/works-scheduled-tasks";
import { useIcon } from "@/lib/icon-context";
import { taskFrequencyLabels, taskRunTime, taskWeekdays } from "./works-scheduled-task-display";
import { useWorksTaskAction } from "./use-works-scheduled-tasks";

export function WorksScheduledTaskForm({ task, agents = [], initialAgentId, onClose, onSaved }: {
  task?: WorksTaskDetail;
  agents?: readonly WorksTaskAgent[];
  initialAgentId?: string;
  onClose: () => void;
  onSaved: (task: { id: string; name: string }) => void;
}) {
  const id = useId();
  const Clock = useIcon("clock");
  const action = useWorksTaskAction();
  const readyAgents = agents.filter(({ status }) => status === "running");
  const [name, setName] = useState(task?.name ?? "");
  const [agentId, setAgentId] = useState(task?.agentId ?? initialAgentId ?? (readyAgents.length === 1 ? readyAgents[0].id : ""));
  const [instructions, setInstructions] = useState(task?.instructions ?? "");
  const [schedule, setSchedule] = useState<WorksTaskSchedule>(task?.schedule ?? { frequency: "weekdays", time: "09:00", days: [1] });
  const anchor = new Date(Math.max(Date.now(), task?.lastScheduledAt ? Date.parse(task.lastScheduledAt) : 0));
  const preview = nextWorksTaskRuns(schedule, anchor);
  const canSubmit = Boolean(name.trim() && instructions.trim() && preview.length && (task || readyAgents.some((agent) => agent.id === agentId)));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || action.isPending) return;
    const values = { name, instructions, schedule };
    try {
      const saved = await action.mutateAsync(task
        ? { kind: "change", id: task.id, data: { action: "update", values } }
        : { kind: "create", data: { ...values, agentId } });
      toast.success(task ? "计划已保存" : "定时任务已创建并启用");
      onSaved({ id: saved.id, name: saved.name ?? name.trim() });
    } catch {
      // The dialog keeps the draft and shows the request error by the submit action.
    }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !action.isPending) onClose(); }}>
    <DialogContent size="lg" closeButtonLabel="关闭表单" closeButtonDisabled={action.isPending}
      className="max-h-[calc(100dvh-1.5rem)] overflow-y-auto">
      <form onSubmit={submit}>
        <DialogHeader>
          <DialogTitle>{task ? "编辑定时任务" : "新建定时任务"}</DialogTitle>
          <DialogDescription>指定执行智能体，以及每次运行需要交付的结果。</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 px-4 pb-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={id + "-name"}>任务名称</FieldLabel>
              <Input id={id + "-name"} value={name} onChange={(event) => setName(event.target.value)}
                maxLength={80} required readOnly={Boolean(task)} placeholder="工作日工单简报" />
            </Field>
            <Field>
              <FieldLabel htmlFor={id + "-agent"}>执行智能体</FieldLabel>
              {task || initialAgentId
                ? <Input id={id + "-agent"} value={task?.agentName ?? agents.find((agent) => agent.id === initialAgentId)?.name ?? "当前智能体"} readOnly />
                : <Select value={agentId} onValueChange={(value) => setAgentId(value ?? "")}>
                  <SelectTrigger id={id + "-agent"} aria-label="执行智能体" placeholder="选择智能体" className="w-full" />
                  <SelectContent>{agents.map((agent) => <SelectItem key={agent.id} value={agent.id} disabled={agent.status !== "running"}>
                    {agent.name}{agent.status === "stopped" ? " · 已停止" : agent.status === "failed" ? " · 运行异常" : ""}
                  </SelectItem>)}</SelectContent>
                </Select>}
            </Field>
          </div>
          {!task && (initialAgentId ? !readyAgents.some((agent) => agent.id === initialAgentId) : readyAgents.length === 0)
            && <InlineNotice variant="emphasized" tone="warning">启动可用的智能体后即可创建计划。</InlineNotice>}
          <Field>
            <FieldLabel htmlFor={id + "-instructions"}>任务指令</FieldLabel>
            <Textarea id={id + "-instructions"} value={instructions} onChange={(event) => setInstructions(event.target.value)}
              rows={4} maxLength={8000} required placeholder="汇总上一个工作日的新增和积压工单，复核数字并生成简报。" />
          </Field>
          <div className="grid gap-4 border-t border-border-subtle pt-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={id + "-frequency"}>运行频率</FieldLabel>
              <Select value={schedule.frequency} onValueChange={(value) => {
                const frequency = worksTaskFrequencies.find((item) => item === value);
                if (frequency) setSchedule((current) => ({ ...current, frequency }));
              }}>
                <SelectTrigger id={id + "-frequency"} aria-label="运行频率" className="w-full" />
                <SelectContent>{worksTaskFrequencies.map((frequency) => <SelectItem key={frequency} value={frequency}>
                  {taskFrequencyLabels[frequency]}
                </SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor={id + "-time"}>运行时间</FieldLabel>
              <Input id={id + "-time"} type="time" value={schedule.time} required
                onChange={(event) => setSchedule((current) => ({ ...current, time: event.target.value }))} />
            </Field>
          </div>
          {schedule.frequency === "weekly" && <div className="flex flex-wrap gap-1.5" role="group" aria-label="每周运行日">
            {taskWeekdays.map(({ value, label }) => <Button key={value} type="button" size="sm" variant="tertiary"
              active={schedule.days.includes(value)} aria-pressed={schedule.days.includes(value)}
              onClick={() => setSchedule((current) => ({ ...current,
                days: current.days.includes(value) ? current.days.filter((day) => day !== value) : [...current.days, value],
              }))}>{label}</Button>)}
          </div>}
          <div className="rounded-lg border border-border-subtle bg-bg-muted/40 px-3.5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <div className="flex items-center gap-2 text-body font-medium"><Clock size={16} aria-hidden />接下来三次运行</div>
              <span className="text-label text-fg-muted">UTC+8 · {worksScheduledTaskTimeZone}</span>
            </div>
            {preview.length
              ? <ol className="mt-2 grid gap-x-2 gap-y-1 text-label tabular-nums text-fg-secondary sm:grid-cols-3">
                {preview.map((time) => <li key={time}><time dateTime={time}>{taskRunTime(time)}</time></li>)}
              </ol>
              : <p className="mt-2 text-label text-fg-muted">选择有效的日期和运行时间。</p>}
          </div>
          <div className="flex items-center justify-between gap-2 text-body">
            <span className="text-fg-muted">结果交付</span><span>本人 Works 会话</span>
          </div>
          {action.error && <InlineNotice variant="emphasized" tone="danger" role="alert">{action.error.message}</InlineNotice>}
        </div>
        <DialogFooter>
          <Button type="button" variant="tertiary" disabled={action.isPending} onClick={onClose}>取消</Button>
          <Button type="submit" disabled={!canSubmit} loading={action.isPending}>{task ? "保存计划" : "创建并启用"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
