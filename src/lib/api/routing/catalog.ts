import type { ConditionKind, RuleFormValue } from "./rule-config";
import type { GlobalLimit } from "./traffic-types";

export const routingPath = "connect/routing";
export const maxRoutingRules = 500;
export const guardrailAction = "内容检测（护栏）";
export const limitAction = "应用限额";
export type RoutingOption = { value: string; label: string };
export type RoutingOptions = {
  models: RoutingOption[];
  modelServices: RoutingOption[];
  guardrails: RoutingOption[];
  limits: RoutingOption[];
};
export type RoutingHistoryEntry = { at: string; actor: string; action: string };
export type RoutingRule = RuleFormValue & { history: RoutingHistoryEntry[] };
export type RoutingLimit = GlobalLimit & { history: RoutingHistoryEntry[] };
export type RoutingCatalog = { rules: RoutingRule[]; limits: RoutingLimit[]; options: RoutingOptions };
export type RoutingSection = "rules" | "limits";
export type RoutingTarget = { id: string; name: string };

export function routingConditionOptions(kind: ConditionKind, options: RoutingOptions) {
  if (kind === "gateway-model") return options.models;
  if (kind === "model-service") return options.modelServices;
}

export function routingActionOptions(type: string, options: RoutingOptions) {
  if (type === guardrailAction) return options.guardrails;
  if (type === limitAction) return options.limits;
  if (type === "转发到") return options.models;
}
