"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { mockRequest, type MockScope } from "@/lib/api/client";
import { mockKey, useMockScope } from "@/lib/api/hooks";
import {
  worksScheduledTasksPath, worksScheduledTaskPath, type WorksTaskChange, type WorksTaskCollection,
  type WorksTaskDetail, type WorksTaskInput, type WorksTaskRunInput, type WorksTaskRunStatus,
} from "@/lib/api/works-scheduled-tasks";

export function isActiveTaskRun(status?: WorksTaskRunStatus) {
  return status === "queued" || status === "running";
}

export function useWorksTaskList() {
  const scope = useMockScope();
  return useQuery({
    queryKey: mockKey(scope, worksScheduledTasksPath),
    queryFn: ({ signal }) => mockRequest<WorksTaskCollection>(worksScheduledTasksPath, { scope, signal }),
    refetchInterval: ({ state }) => state.data?.tasks.some(({ latestRun }) => isActiveTaskRun(latestRun?.status)) ? 450 : false,
  });
}

export function useWorksTaskDetail(id: string, scopeOverride?: Partial<MockScope>) {
  const scope = useMockScope(scopeOverride);
  const path = worksScheduledTaskPath(id);
  return useQuery({
    queryKey: mockKey(scope, path),
    queryFn: ({ signal }) => mockRequest<WorksTaskDetail>(path, { scope, signal }),
    refetchInterval: ({ state }) => state.data?.runs.some(({ status }) => isActiveTaskRun(status)) ? 450 : false,
  });
}

type TaskAction = { kind: "create"; data: WorksTaskInput }
  | { kind: "change"; id: string; data: WorksTaskChange }
  | { kind: "run"; id: string; data: WorksTaskRunInput };
type TaskActionResult = { id: string; name?: string; reused?: boolean };

export function useWorksTaskAction(scopeOverride?: Partial<MockScope>) {
  const scope = useMockScope(scopeOverride);
  const client = useQueryClient();
  const key = mockKey(scope, worksScheduledTasksPath);
  return useMutation({
    scope: { id: JSON.stringify(key.slice(0, 7)) },
    mutationFn: (action: TaskAction) => {
      const path = action.kind === "create" ? worksScheduledTasksPath : worksScheduledTaskPath(action.id);
      return mockRequest<TaskActionResult>(action.kind === "run" ? path + "/runs" : path, {
        scope, method: action.kind === "change" ? "PATCH" : "POST", body: action.data,
      });
    },
    onSuccess: () => client.invalidateQueries({
      queryKey: key.slice(0, 7),
      predicate: ({ queryKey }) => String(queryKey.at(-1)).startsWith(worksScheduledTasksPath),
    }),
  });
}
