"use client";

import { useMemo, useState } from "react";
import { defaultRuleFlow, defaultRuleFlowActions, RuleFlowEditor, type RuleFlowActionOption, type RuleFlowValue } from "@/components/blocks/rule-flow-editor-01";
import { InlineNotice, InlineNoticeContent } from "@/components/ui/inline-notice";
import { shieldPolicies } from "../shield/shield-data";
import type { ShieldPolicyStates } from "../shield/shield-workspace";
import { WorkspaceSurface } from "../workspace/zentrix-workspace-views";

const shieldNode = "sensitive-content-check";
const unavailableShieldNode = "Shield 护栏（已停用）";
const baseActions = defaultRuleFlowActions.filter((action) => action.value !== shieldNode);

export function ConnectRouting({ guardrailEnabled, policyStates }: { guardrailEnabled: boolean; policyStates: ShieldPolicyStates }) {
  const [draft, setDraft] = useState<RuleFlowValue>(defaultRuleFlow);
  const policies = useMemo(() => shieldPolicies.filter((policy) => policy.phase === "输入" && (policyStates[policy.id] ?? policy.enabled)), [policyStates]);
  const canAddGuardrail = guardrailEnabled && policies.length > 0;
  const actions = useMemo<readonly RuleFlowActionOption[]>(() => {
    if (!canAddGuardrail) return baseActions;
    return [...baseActions, {
      value: shieldNode,
      label: "Shield 护栏",
      branches: ["matched"],
      phase: "before-upstream",
      fields: [{
        key: "policyId", label: "Shield 策略", control: "select", placeholder: "选择已启用的输入策略",
        options: policies.map((policy) => ({ value: policy.id, label: policy.name })),
      }],
    }];
  }, [canAddGuardrail, policies]);
  const invalidNodes = draft.outcomes.matched.filter((node) => node.type === shieldNode && (
    !canAddGuardrail || !policies.some((policy) => policy.id === node.config?.policyId)
  ));
  // Keep unavailable references editable/removable in the draft without putting them back in the picker.
  const draftView = canAddGuardrail ? draft : {
    ...draft,
    outcomes: { ...draft.outcomes, matched: draft.outcomes.matched.map((node) => node.type === shieldNode ? { ...node, type: unavailableShieldNode } : node) },
  };

  return (
    <WorkspaceSurface title="配置策略">
      <div className="flex h-full min-h-0 flex-col gap-3">
        {invalidNodes.length > 0 && (
          <InlineNotice variant="emphasized" tone="warning" className="shrink-0" role="status">
            <InlineNoticeContent>
              {canAddGuardrail
                ? "草稿中有 Shield 护栏未选择可用策略，请重新选择或移除该节点。"
                : "草稿仍引用不可用的 Shield 护栏。请移除该动作并选择替代节点，或恢复组件及输入策略。"}
            </InlineNoticeContent>
          </InlineNotice>
        )}
        <div className="min-h-0 flex-1">
          <RuleFlowEditor actions={actions} minHeight={420} value={draftView} onValueChange={(value) => setDraft({
            ...value,
            outcomes: { ...value.outcomes, matched: value.outcomes.matched.map((node) => node.type === unavailableShieldNode ? { ...node, type: shieldNode } : node) },
          })} />
        </div>
      </div>
    </WorkspaceSurface>
  );
}
