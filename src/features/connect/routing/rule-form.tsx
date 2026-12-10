"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Tooltip } from "@/components/ui/tooltip";
import { useIcon } from "@/lib/icon-context";
import { cn } from "@/lib/utils";
import { capabilityIds, guardActions, trafficLabelDisabledReason } from "@/lib/api/routing/gateway-policy-data";
import {
  conditionDefinitions,
  conditionGroups,
  definitionMap,
  type ActionItem,
  type ConditionItem,
  type ConditionKind,
} from "@/lib/api/routing/rule-config";
import { useRoutingOptions } from "./routing-options";
import { routingConditionOptions } from "@/lib/api/routing/catalog";

type SelectFieldOption =
  | string
  | {
      label: string;
      value: string;
    };
function SelectField({
  ariaLabel,
  className,
  defaultValue,
  onValueChange,
  options,
  placeholder = "请选择",
  value,
}: {
  ariaLabel: string;
  className?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  options: SelectFieldOption[];
  placeholder?: string;
  value?: string;
}) {
  return (
    <Select defaultValue={defaultValue} itemDensity="compact" onValueChange={onValueChange} size="md" value={value}>
      <SelectTrigger
        aria-label={ariaLabel}
        className="w-full min-w-0"
        placeholder={placeholder}
        wrapperClassName={cn("w-full min-w-0", className)}
      />
      <SelectContent>
        {options.map((option) => {
          const item = typeof option === "string" ? { label: option, value: option } : option;
          return (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}
function ValueControl({
  ariaLabel,
  onChange,
  options,
  placeholder,
  value,
}: {
  ariaLabel: string;
  onChange: (value: string) => void;
  options?: SelectFieldOption[];
  placeholder: string;
  value: string;
}) {
  if (options) {
    return (
      <SelectField
        ariaLabel={ariaLabel}
        onValueChange={onChange}
        options={options}
        placeholder={placeholder}
        value={value}
      />
    );
  }
  return (
    <Input
      aria-label={ariaLabel}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      size="md"
      value={value}
    />
  );
}
export function ConditionEditor({
  condition,
  onChange,
}: {
  condition: ConditionItem;
  onChange: (next: ConditionItem) => void;
}) {
  const definition = definitionMap.get(condition.kind)!;
  const choices = routingConditionOptions(condition.kind, useRoutingOptions()) ?? definition.primaryOptions;
  const needsSecondary = Boolean(definition.secondaryLabel && condition.operator !== "存在");
  return (
    <div className="grid gap-3 border-t border-border-subtle bg-surface-floating px-4 py-4 sm:grid-cols-[132px_minmax(0,1fr)]">
      <Field>
        <FieldLabel>运算符</FieldLabel>
        <SelectField
          ariaLabel={`${definition.label}运算符`}
          onValueChange={(operator) => onChange({ ...condition, operator })}
          options={definition.operators}
          value={condition.operator}
        />
      </Field>
      <div className={cn("grid gap-3", needsSecondary && "md:grid-cols-2")}>
        <Field>
          <FieldLabel>{definition.primaryLabel}</FieldLabel>
          <ValueControl
            ariaLabel={definition.primaryLabel}
            onChange={(primary) => onChange({ ...condition, primary })}
            options={choices}
            placeholder={definition.primaryPlaceholder}
            value={condition.primary}
          />
        </Field>
        {needsSecondary ? (
          <Field>
            <FieldLabel>{definition.secondaryLabel}</FieldLabel>
            <ValueControl
              ariaLabel={definition.secondaryLabel!}
              onChange={(secondary) => onChange({ ...condition, secondary })}
              options={definition.secondaryOptions}
              placeholder={definition.secondaryPlaceholder!}
              value={condition.secondary ?? ""}
            />
          </Field>
        ) : null}
      </div>
    </div>
  );
}
export function AddConditionPanel({ onAdd, onClose }: { onAdd: (kind: ConditionKind) => void; onClose: () => void }) {
  const Search = useIcon("search");
  const X = useIcon("x");
  const [query, setQuery] = useState("");
  const visibleDefinitions = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return conditionDefinitions;
    return conditionDefinitions.filter((definition) =>
      `${definition.label} ${definition.description}`.toLowerCase().includes(normalizedQuery),
    );
  }, [query]);
  return (
    <div className="rounded-xl border border-info-border bg-surface-floating p-3 shadow-floating">
      <div className="flex items-center gap-2">
        <label className="flex h-control-lg min-w-0 flex-1 items-center gap-2 rounded-lg border border-border px-2.5 focus-within:border-focus-ring focus-within:ring-1 focus-within:ring-focus-ring">
          <Search className="size-4 shrink-0 text-fg-subtle" />
          <span className="sr-only">搜索条件</span>
          <input
            autoFocus
            className="min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-fg-subtle"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索条件，例如请求头、模型或 CIDR"
            value={query}
          />
        </label>
        <Button aria-label="关闭条件选择" iconOnly onClick={onClose} size="sm" type="button" variant="ghost">
          <X className="size-4" />
        </Button>
      </div>
      {visibleDefinitions.length ? (
        <div className="mt-3 grid gap-1 sm:grid-cols-2">
          {visibleDefinitions.map((definition) => {
            const group = conditionGroups.find((item) => item.id === definition.group)!;
            const optionClass =
              "flex min-h-14 items-center gap-3 rounded-lg px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus-ring";
            const optionContent = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block text-label font-medium">{definition.label}</span>
                  <span className="block truncate text-label text-fg-subtle">{definition.description}</span>
                </span>
                <span className="shrink-0 rounded-md bg-emphasis px-1.5 py-0.5 text-label text-fg-subtle">
                  {definition.kind === "traffic-label" ? "仅存量" : group.label}
                </span>
              </>
            );
            if (definition.kind === "traffic-label") {
              return (
                <Tooltip
                  className="max-w-[280px] whitespace-normal text-left leading-5"
                  content={trafficLabelDisabledReason}
                  key={definition.kind}
                  side="top"
                >
                  <div
                    aria-label={`流量标签不可用：${trafficLabelDisabledReason}`}
                    className={cn(optionClass, "cursor-not-allowed opacity-50")}
                    role="button"
                    tabIndex={0}
                    title={trafficLabelDisabledReason}
                  >
                    {optionContent}
                  </div>
                </Tooltip>
              );
            }
            return (
              <button
                className={cn(optionClass, "hover:bg-surface-raised")}
                key={definition.kind}
                onClick={() => onAdd(definition.kind)}
                type="button"
              >
                {optionContent}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="py-6 text-center text-label text-fg-subtle">没有找到匹配的条件</p>
      )}
    </div>
  );
}
export function ActionParameters({ action, onChange }: { action: ActionItem; onChange: (next: ActionItem) => void }) {
  const options = useRoutingOptions();
  if (action.type === "拒绝本次调用") {
    return (
      <ValueControl
        ariaLabel="原因代码"
        onChange={(primary) => onChange({ ...action, primary })}
        placeholder="例如 policy_access_denied"
        value={action.primary ?? ""}
      />
    );
  }
  if (action.type === "转发到") {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        <ValueControl
          ariaLabel="转发目标"
          onChange={(primary) => onChange({ ...action, primary })}
          options={options.models}
          placeholder="请选择网关模型"
          value={action.primary ?? ""}
        />
        <ValueControl
          ariaLabel="分流策略"
          onChange={(secondary) => onChange({ ...action, secondary })}
          options={["weightedHash", "weightedRoundRobin"]}
          placeholder="请选择分流策略"
          value={action.secondary ?? ""}
        />
      </div>
    );
  }
  if (action.type === "内容检测（护栏）") {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        <ValueControl
          ariaLabel="Shield 输入策略"
          onChange={(primary) => onChange({ ...action, primary })}
          options={options.guardrails}
          placeholder="请选择Shield 输入策略"
          value={action.primary ?? ""}
        />
        <ValueControl
          ariaLabel="命中后的处理"
          onChange={(secondary) => onChange({ ...action, secondary })}
          options={[...guardActions]}
          placeholder="请选择处理方式"
          value={action.secondary ?? ""}
        />
      </div>
    );
  }
  if (action.type === "应用限额") {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        <ValueControl
          ariaLabel="限额策略"
          onChange={(primary) => onChange({ ...action, primary })}
          options={options.limits}
          placeholder="请选择限额策略"
          value={action.primary ?? ""}
        />
        <ValueControl
          ariaLabel="超限处理"
          onChange={(secondary) => onChange({ ...action, secondary })}
          options={["拒绝（429）"]}
          placeholder="请选择超限处理"
          value={action.secondary ?? ""}
        />
      </div>
    );
  }
  if (action.type === "改写请求头" || action.type === "改写响应头") {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        <ValueControl
          ariaLabel="Header 名称"
          onChange={(primary) => onChange({ ...action, primary })}
          placeholder="Header 名称"
          value={action.primary ?? ""}
        />
        <ValueControl
          ariaLabel="Header 值"
          onChange={(secondary) => onChange({ ...action, secondary })}
          placeholder="填写新的值"
          value={action.secondary ?? ""}
        />
      </div>
    );
  }
  if (["改写请求字段", "改写请求正文", "改写响应字段"].includes(action.type)) {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        <ValueControl
          ariaLabel="改写操作"
          onChange={(primary) => onChange({ ...action, primary })}
          options={
            action.type === "改写响应字段"
              ? ["add", "set", "remove", "copy", "move", "project"]
              : ["add", "set", "remove", "copy", "move", "cast"]
          }
          placeholder="选择操作"
          value={action.primary ?? ""}
        />
        <ValueControl
          ariaLabel="JSON 指针"
          onChange={(secondary) => onChange({ ...action, secondary })}
          placeholder="例如 /metadata/region"
          value={action.secondary ?? ""}
        />
      </div>
    );
  }
  if (action.type === "改写失败时")
    return (
      <ValueControl
        ariaLabel="改写失败处理"
        onChange={(primary) => onChange({ ...action, primary })}
        options={["reject", "passthrough"]}
        placeholder="请选择失败处理"
        value={action.primary ?? ""}
      />
    );
  if (action.type === "挂载插件")
    return (
      <ValueControl
        ariaLabel="插件绑定 ID"
        onChange={(primary) => onChange({ ...action, primary })}
        placeholder="例如 plugin-binding-audit"
        value={action.primary ?? ""}
      />
    );
  if (action.type === "状态码映射")
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        <ValueControl
          ariaLabel="上游状态码"
          onChange={(primary) => onChange({ ...action, primary })}
          placeholder="例如 502,503,504"
          value={action.primary ?? ""}
        />
        <ValueControl
          ariaLabel="返回状态码"
          onChange={(secondary) => onChange({ ...action, secondary })}
          placeholder="例如 503"
          value={action.secondary ?? ""}
        />
      </div>
    );
  if (action.type === "镜像复制")
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        <ValueControl
          ariaLabel="镜像目标端点"
          onChange={(primary) => onChange({ ...action, primary })}
          options={[...capabilityIds]}
          placeholder="请选择能力端点"
          value={action.primary ?? ""}
        />
        <ValueControl
          ariaLabel="采样比例"
          onChange={(secondary) => onChange({ ...action, secondary })}
          placeholder="1–100%"
          value={action.secondary ?? ""}
        />
      </div>
    );
  if (action.type === "跳过意图识别")
    return (
      <p className="text-label text-fg-subtle">
        保存为 intentRecognition = disabled；仅允许路径、模型名和模型服务条件。
      </p>
    );
  if (action.type === "失败姿态")
    return (
      <ValueControl
        ariaLabel="失败姿态"
        onChange={(primary) => onChange({ ...action, primary })}
        options={["deny", "allow"]}
        placeholder="请选择失败姿态"
        value={action.primary ?? ""}
      />
    );
  return (
    <ValueControl
      ariaLabel="上游失败条件"
      onChange={(primary) => onChange({ ...action, primary })}
      options={["上游状态码 500、502、503、504", "响应体指针 /error/code 等于 timeout"]}
      placeholder="请选择失败判定条件"
      value={action.primary ?? ""}
    />
  );
}
