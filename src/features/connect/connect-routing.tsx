"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  PageActions,
  PageBody,
  PageContentHeader,
  PageSubnav,
  PageSubnavItem,
  PageSubnavList,
} from "@/components/ui/page-layout";
import { toast } from "@/components/ui/toast";
import { mockRequest } from "@/lib/api/client";
import { mockKey, useMockMutation, useMockScope } from "@/lib/api/hooks";
import {
  maxRoutingRules,
  routingPath,
  type RoutingCatalog,
  type RoutingSection,
  type RoutingTarget,
} from "@/lib/api/routing/catalog";
import type { RuleFormValue } from "@/lib/api/routing/rule-config";
import type { GlobalLimit } from "@/lib/api/routing/traffic-types";
import { WorkspaceTitleBar } from "../workspace/workspace-title-bar";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";
import { LimitDetailView } from "./routing/limit-detail";
import { LimitForm } from "./routing/limit-form";
import { LimitList, RuleList, type RoutingAction } from "./routing/routing-lists";
import { RoutingOptionsProvider } from "./routing/routing-options";
import { RuleDetailView } from "./routing/rule-detail";
import { RuleWorkflow } from "./routing/rule-workflow";

type RoutingRecord = RoutingTarget & { section: RoutingSection };
const sections = { rules: "规则清单", limits: "全局限额" };
const verbs = { enable: "启用", disable: "停用", delete: "删除" };
const historyTime = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Shanghai",
});

// Business views adapted from Zeron Design's traffic-rules-01 template (LICENSE.zeron).
export function ConnectRouting({
  record,
  guardrailEnabled,
  onOpen,
  onBack,
}: {
  record?: RoutingRecord;
  guardrailEnabled: boolean;
  onOpen: (section: RoutingSection, target: RoutingTarget, newTab?: boolean) => void;
  onBack: () => void;
}) {
  const scope = useMockScope();
  const queryClient = useQueryClient();
  const catalogKey = mockKey(scope, routingPath);
  const catalog = useQuery<RoutingCatalog>({
    queryKey: [...catalogKey, guardrailEnabled],
    queryFn: ({ signal }) => mockRequest<RoutingCatalog>(routingPath, { scope, signal }),
    placeholderData: () => queryClient.getQueryData<RoutingCatalog>([...catalogKey, !guardrailEnabled]),
  });
  const rulesMutation = useMockMutation<RoutingTarget>(`${routingPath}/rules`);
  const limitsMutation = useMockMutation<RoutingTarget>(`${routingPath}/limits`);
  const [tab, setTab] = useState<RoutingSection>("rules");
  const section = record?.section ?? tab;
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [confirmation, setConfirmation] = useState<{ action: RoutingAction; ids: string[] } | null>(null);
  const mutation = section === "rules" ? rulesMutation : limitsMutation;
  const readOnly = scope.scenario === "readonly";
  const busy = mutation.isPending;
  const disabled = readOnly || busy;
  const rule = record?.section === "rules" ? catalog.data?.rules.find((item) => item.id === record.id) : undefined;
  const limit = record?.section === "limits" ? catalog.data?.limits.find((item) => item.id === record.id) : undefined;
  const selected = rule ?? limit;
  const noun = section === "rules" ? "规则" : "限额";
  const createLabel = section === "rules" ? "新建规则" : "新增限额";
  const breadcrumb = record ? { label: sections[section], onBack } : undefined;
  const title = record ? `${noun}详情` : "路由策略";
  function ask(action: RoutingAction, ids: string[]) {
    if (!disabled) setConfirmation({ action, ids });
  }
  function confirm() {
    if (!confirmation || disabled) return;
    const { action, ids } = confirmation;
    mutation.mutate(
      action === "delete"
        ? { method: "DELETE", data: { ids } }
        : { method: "PATCH", data: { ids, enabled: action === "enable" } },
      {
        onSuccess: () => {
          setConfirmation(null);
          toast.success(`已${verbs[action]}${ids.length} 条${noun}`);
          if (action === "delete" && record && ids.includes(record.id)) onBack();
        },
      },
    );
  }
  function save(value: RuleFormValue | GlobalLimit) {
    if (disabled) return;
    mutation.mutate(
      { method: record ? "PATCH" : "POST", id: record?.id, data: value },
      {
        onSuccess: (saved) => {
          setEditing(false);
          toast.success(`${noun}已保存`);
          onOpen(section, saved);
        },
      },
    );
  }
  if (catalog.isPending || catalog.isError)
    return (
      <>
        <WorkspaceTitleBar title={title} breadcrumb={breadcrumb} />
        <PageBody className="p-4">
          <WorkspaceLoadState
            error={catalog.error}
            loadingLabel="正在加载路由策略…"
            onRetry={() => void catalog.refetch()}
          />
        </PageBody>
      </>
    );
  if (record && !selected)
    return (
      <>
        <WorkspaceTitleBar title={title} breadcrumb={breadcrumb} />
        <PageBody className="space-y-3 p-4">
          <p className="text-body text-fg-muted">这条{noun}已被移除。</p>
          <Button variant="tertiary" onClick={onBack}>
            返回{sections[section]}
          </Button>
        </PageBody>
      </>
    );
  const listProps = {
    disabled,
    onOpen: (target: RoutingTarget, newTab?: boolean) => onOpen(section, target, newTab),
    onAction: ask,
  };
  const detailProps = {
    disabled,
    onBack,
    onEdit: () => setEditing(true),
    onHistory: () => setShowHistory(true),
    onDelete: () => selected && ask("delete", [selected.id]),
    onToggle: () => selected && ask(selected.enabled ? "disable" : "enable", [selected.id]),
  };
  const options = guardrailEnabled ? catalog.data.options : { ...catalog.data.options, guardrails: [] };
  return (
    <RoutingOptionsProvider value={options}>
      <div className="flex h-full min-h-0 min-w-0 flex-col">
        <WorkspaceTitleBar title={title} breadcrumb={breadcrumb} />
        {rule ? (
          <RuleDetailView rule={rule} {...detailProps} />
        ) : limit ? (
          <LimitDetailView limit={limit} {...detailProps} />
        ) : (
          <>
            <PageContentHeader>
              <PageSubnav aria-label="路由策略视图">
                <PageSubnavList activeValue={section}>
                  {(["rules", "limits"] as const).map((key) => (
                    <PageSubnavItem
                      key={key}
                      value={key}
                      href={`#${key}`}
                      onClick={(event) => {
                        event.preventDefault();
                        setTab(key);
                      }}
                    >
                      {sections[key]}
                    </PageSubnavItem>
                  ))}
                </PageSubnavList>
              </PageSubnav>
              <PageActions>
                <Button
                  variant="primary"
                  disabled={disabled || (section === "rules" && catalog.data.rules.length >= maxRoutingRules)}
                  onClick={() => setEditing(true)}
                >
                  {createLabel}
                </Button>
              </PageActions>
            </PageContentHeader>
            <PageBody className="max-w-none p-4 pb-20">
              {section === "rules" ? (
                <RuleList
                  rules={catalog.data.rules}
                  {...listProps}
                  onOrder={(order) => rulesMutation.mutate({ method: "PATCH", data: { order } })}
                />
              ) : (
                <LimitList limits={catalog.data.limits} {...listProps} />
              )}
            </PageBody>
          </>
        )}
        {editing &&
          !readOnly &&
          (section === "rules" ? (
            <RuleWorkflow initial={rule} saving={busy} onCancel={() => setEditing(false)} onSave={save} />
          ) : (
            <LimitForm initial={limit} saving={busy} onCancel={() => setEditing(false)} onSave={save} />
          ))}
        {selected && (
          <Dialog open={showHistory} onOpenChange={setShowHistory}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>修改记录</DialogTitle>
                <DialogDescription>{selected.name}</DialogDescription>
              </DialogHeader>
              <ul className="max-h-80 divide-y divide-border-subtle overflow-y-auto">
                {selected.history.map((entry, index) => (
                  <li className="flex flex-wrap items-baseline gap-x-3 py-2 text-body" key={`${entry.at}-${index}`}>
                    <strong className="font-medium">{entry.action}</strong>
                    <span>{entry.actor}</span>
                    <time className="ml-auto text-label text-fg-muted" dateTime={entry.at}>
                      {historyTime.format(new Date(entry.at))}
                    </time>
                  </li>
                ))}
              </ul>
            </DialogContent>
          </Dialog>
        )}
        {confirmation && (
          <Dialog
            open
            onOpenChange={(open) => {
              if (!open && !busy) setConfirmation(null);
            }}
          >
            <DialogContent size="sm">
              <DialogHeader>
                <DialogTitle>
                  {verbs[confirmation.action]}所选{noun}
                </DialogTitle>
                <DialogDescription>
                  {confirmation.ids.length === 1
                    ? `确认${verbs[confirmation.action]}「${catalog.data[section].find((item) => item.id === confirmation.ids[0])?.name ?? noun}」？`
                    : `确认${verbs[confirmation.action]}这 ${confirmation.ids.length} 条${noun}？`}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="tertiary" disabled={busy} onClick={() => setConfirmation(null)}>
                  取消
                </Button>
                <Button
                  variant={confirmation.action === "delete" ? "destructive" : "primary"}
                  disabled={disabled}
                  onClick={confirm}
                >
                  {verbs[confirmation.action]}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>
    </RoutingOptionsProvider>
  );
}
