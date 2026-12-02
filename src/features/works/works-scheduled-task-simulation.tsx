"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import type { MockScope } from "@/lib/api/client";
import { worksTaskRunScenarios, type WorksTaskRunScenario } from "@/lib/api/works-scheduled-tasks";
import { taskRunTime } from "./works-scheduled-task-display";
import { useWorksTaskAction, useWorksTaskDetail } from "./use-works-scheduled-tasks";

const labels: Record<WorksTaskRunScenario, string> = {
  normal: "正常完成", collaboration: "模拟协作", shield: "护栏拦截",
  timeout: "数据源超时", delivery_failure: "投递失败",
};

export function WorksScheduledTaskSimulation({ id, scope }: { id: string; scope: MockScope }) {
  const query = useWorksTaskDetail(id, scope);
  const action = useWorksTaskAction(scope);
  const [scenario, setScenario] = useState<WorksTaskRunScenario>("normal");
  const [lastSimulated, setLastSimulated] = useState<string>();
  const data = query.data;
  const scheduledAt = lastSimulated ?? data?.simulationTime;
  const selectedScenario = scenario === "shield" && !data?.canSimulateShield ? "normal" : scenario;

  async function simulate() {
    if (!scheduledAt || !data?.permissions.simulate || action.isPending) return;
    try {
      const result = await action.mutateAsync({ kind: "run", id, data: { trigger: "scheduled", scheduledAt, scenario: selectedScenario } });
      setLastSimulated(scheduledAt);
      toast.success(result.reused ? "该时点已有运行记录" : "已触发模拟运行");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "模拟运行失败，请重试。");
      void query.refetch();
    }
  }

  return <section className="grid gap-2 border-t border-border-subtle pt-2.5" aria-label="定时任务模拟">
    <p className="text-label text-fg-muted">定时任务模拟</p>
    {query.error ? <p className="text-label text-fg-danger" role="alert">{query.error.message}</p>
      : !data ? <p className="text-label text-fg-muted">正在读取计划…</p>
      : !data.permissions.simulate || !scheduledAt ? <p className="text-label text-fg-muted">
        {scope.scenario === "readonly" ? "切换到可写场景后即可模拟。" : data.owned ? "启用计划后即可模拟到点。" : "计划创建者可以模拟到点。"}
      </p> : <>
        <time dateTime={scheduledAt} className="text-body tabular-nums">{taskRunTime(scheduledAt)} · UTC+8</time>
        <Select value={selectedScenario} onValueChange={(value) => {
          const selected = worksTaskRunScenarios.find((item) => item === value);
          if (selected) setScenario(selected);
        }} size="sm" disabled={action.isPending}>
          <SelectTrigger aria-label="模拟运行结果" className="w-full" />
          <SelectContent>{worksTaskRunScenarios.filter((value) => value !== "shield" || data.canSimulateShield).map((value) =>
            <SelectItem key={value} value={value}>{labels[value]}</SelectItem>)}</SelectContent>
        </Select>
        <div className="flex flex-wrap gap-1.5">
          <Button type="button" size="sm" variant="tertiary" loading={action.isPending} onClick={() => void simulate()}>模拟到点</Button>
          {lastSimulated && data.simulationTime !== lastSimulated && <Button type="button" size="sm" variant="ghost"
            disabled={action.isPending} onClick={() => setLastSimulated(undefined)}>使用下一时点</Button>}
        </div>
      </>}
  </section>;
}
