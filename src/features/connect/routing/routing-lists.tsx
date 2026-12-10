"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTablePagination, useDataTable } from "@/components/ui/data-table";
import { DropdownMenu, DropdownTrigger, DropdownContent } from "@/components/ui/dropdown";
import { Empty, EmptyActions, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { MenuItem } from "@/components/ui/menu-item";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  maxRoutingRules,
  routingActionOptions,
  type RoutingLimit,
  type RoutingRule,
  type RoutingTarget,
} from "@/lib/api/routing/catalog";
import { useIcon } from "@/lib/icon-context";
import { useRoutingOptions } from "./routing-options";

export type RoutingAction = "enable" | "disable" | "delete";
type ListProps = {
  disabled: boolean;
  onOpen: (record: RoutingTarget, newTab?: boolean) => void;
  onAction: (action: RoutingAction, ids: string[]) => void;
};

function RecordName({ record, onOpen }: { record: RoutingTarget; onOpen: ListProps["onOpen"] }) {
  return (
    <button
      type="button"
      className="max-w-full cursor-pointer truncate rounded-sm text-left font-medium text-fg-brand underline decoration-current/35 underline-offset-2 hover:decoration-current focus-visible:outline-focus-ring"
      aria-label={`查看${record.name}详情`}
      title={record.name}
      onClick={(event) => onOpen(record, event.metaKey || event.ctrlKey)}
    >
      {record.name}
    </button>
  );
}

function RowActions({
  record,
  disabled,
  onOpen,
  onAction,
  onMove,
  first,
  last,
}: ListProps & {
  record: RoutingTarget;
  onMove?: (direction: -1 | 1) => void;
  first?: boolean;
  last?: boolean;
}) {
  const More = useIcon("ellipsis");
  return (
    <DropdownMenu>
      <DropdownTrigger
        render={
          <Button iconOnly size="sm" variant="tertiary" aria-label={`${record.name} 更多操作`}>
            <More />
          </Button>
        }
      />
      <DropdownContent align="end">
        <MenuItem index={0} label="在新标签中打开" onSelect={() => onOpen(record, true)} />
        {onMove && <MenuItem index={1} label="上移" disabled={disabled || first} onSelect={() => onMove(-1)} />}
        {onMove && <MenuItem index={2} label="下移" disabled={disabled || last} onSelect={() => onMove(1)} />}
        <MenuItem
          index={onMove ? 3 : 1}
          label={onMove ? "删除规则" : "删除限额"}
          disabled={disabled}
          className="text-fg-danger"
          onSelect={() => onAction("delete", [record.id])}
        />
      </DropdownContent>
    </DropdownMenu>
  );
}

function RuleMatch({ rule }: { rule: RoutingRule }) {
  return (
    <div className="flex min-w-0 items-center gap-2 text-label">
      <span className="max-w-[60%] truncate rounded-md bg-surface-raised px-2 py-1" title={rule.matcher}>
        {rule.matcher}
      </span>
      <span aria-hidden className="text-fg-subtle">
        →
      </span>
      <span className="truncate" title={rule.actions.join(" → ")}>
        {rule.actions[0]}
      </span>
    </div>
  );
}

function Status({
  record,
  disabled,
  onAction,
}: Pick<ListProps, "disabled" | "onAction"> & {
  record: RoutingTarget & { enabled: boolean };
}) {
  return (
    <Switch
      label={`启用${record.name}`}
      labelVisibility="sr-only"
      checked={record.enabled}
      disabled={disabled}
      onCheckedChange={(checked) => onAction(checked ? "enable" : "disable", [record.id])}
    />
  );
}

export function RuleList({
  rules,
  onOrder,
  ...props
}: ListProps & {
  rules: RoutingRule[];
  onOrder: (ids: string[]) => void;
}) {
  const Search = useIcon("search");
  const options = useRoutingOptions();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [checked, setChecked] = useState<string[]>([]);
  const [dragged, setDragged] = useState<string | null>(null);
  const term = query.trim().toLocaleLowerCase();
  const visible = rules.filter((rule) => {
    if (filter !== "all" && rule.enabled !== (filter === "enabled")) return false;
    if (!term) return true;
    const matches = (value?: string) => value?.toLocaleLowerCase().includes(term);
    return (
      [rule.name, rule.id, rule.matcher].some(matches) ||
      rule.workflow?.actions.some((action) => {
        const target = routingActionOptions(action.type, options)?.find((option) => option.value === action.primary);
        return matches(action.primary) || matches(target?.label);
      })
    );
  });
  const selected = visible.filter((rule) => checked.includes(rule.id)).map((rule) => rule.id);
  const selectAll = (
    <Checkbox
      aria-label="选择全部规则"
      checked={visible.length > 0 && selected.length === visible.length}
      indeterminate={selected.length > 0 && selected.length < visible.length}
      onCheckedChange={(value) => setChecked(value ? visible.map((row) => row.id) : [])}
    />
  );
  function move(from: number, to: number) {
    if (props.disabled || from < 0 || to < 0 || to >= visible.length || from === to) return;
    const ids = visible.map((rule) => rule.id);
    const included = new Set(ids);
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    let i = 0;
    onOrder(rules.map((rule) => (included.has(rule.id) ? ids[i++] : rule.id)));
  }
  function cells(rule: RoutingRule, index: number) {
    return {
      check: (
        <Checkbox
          aria-label={`选择${rule.name}`}
          checked={checked.includes(rule.id)}
          onCheckedChange={(value) =>
            setChecked((old) => (value ? [...old, rule.id] : old.filter((id) => id !== rule.id)))
          }
        />
      ),
      status: <Status record={rule} {...props} />,
      name: <RecordName record={rule} onOpen={props.onOpen} />,
      actions: (
        <RowActions
          record={rule}
          {...props}
          first={index === 0}
          last={index === visible.length - 1}
          onMove={(by) => move(index, index + by)}
        />
      ),
    };
  }
  return (
    <div className="@container">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <InputGroup className="w-full @sm:w-72">
          <InputGroupAddon>
            <Search aria-hidden className="size-4" />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="搜索规则"
            placeholder="按规则名、规则 ID 或目标模型搜索"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setChecked([]);
            }}
          />
        </InputGroup>
        <Select
          size="md"
          value={filter}
          onValueChange={(value) => {
            setFilter(value);
            setChecked([]);
          }}
        >
          <SelectTrigger aria-label="筛选规则状态" className="w-32" />
          <SelectContent>
            <SelectItem value="all">全部状态</SelectItem>
            <SelectItem value="enabled">已启用</SelectItem>
            <SelectItem value="disabled">已停用</SelectItem>
          </SelectContent>
        </Select>
        <span className="ml-auto whitespace-nowrap text-label tabular-nums text-fg-muted">
          {visible.length} / {maxRoutingRules} 条
        </span>
        {selected.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="tertiary"
              disabled={props.disabled}
              onClick={() => props.onAction("enable", selected)}
            >
              启用所选
            </Button>
            <Button
              size="sm"
              variant="tertiary"
              disabled={props.disabled}
              onClick={() => props.onAction("disable", selected)}
            >
              停用所选
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={props.disabled}
              onClick={() => props.onAction("delete", selected)}
            >
              删除所选
            </Button>
          </div>
        )}
      </div>
      {visible.length ? (
        <>
          <div className="hidden @2xl:block">
            <Table variant="bordered" aria-label="规则清单">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">
                    <div className="pl-5">{selectAll}</div>
                  </TableHead>
                  <TableHead className="w-20">优先级</TableHead>
                  <TableHead className="w-20">状态</TableHead>
                  <TableHead>规则名称</TableHead>
                  <TableHead>匹配条件与动作</TableHead>
                  <TableHead className="w-16">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((rule, index) => {
                  const row = cells(rule, index);
                  return (
                    <TableRow
                      index={index}
                      key={rule.id}
                      draggable={!props.disabled}
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", rule.id);
                        setDragged(rule.id);
                      }}
                      onDragOver={(event) => {
                        if (dragged) event.preventDefault();
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        move(
                          visible.findIndex((r) => r.id === dragged),
                          index,
                        );
                        setDragged(null);
                      }}
                      onDragEnd={() => setDragged(null)}
                    >
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span
                            aria-hidden
                            title={props.disabled ? undefined : "拖动调整优先级"}
                            className={`grid w-3 shrink-0 grid-cols-2 place-items-center gap-y-0.5 text-fg-subtle ${props.disabled ? "invisible" : "cursor-grab"}`}
                          >
                            {Array.from({ length: 6 }, (_, dot) => (
                              <span key={dot} className="size-0.5 rounded-full bg-current" />
                            ))}
                          </span>
                          {row.check}
                        </div>
                      </TableCell>
                      <TableCell className="tabular-nums">{rule.priority}</TableCell>
                      <TableCell>{row.status}</TableCell>
                      <TableCell className="max-w-64">{row.name}</TableCell>
                      <TableCell className="max-w-72">
                        <RuleMatch rule={rule} />
                      </TableCell>
                      <TableCell>{row.actions}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <div className="divide-y divide-border rounded-xl border border-border bg-surface-floating @2xl:hidden">
            <div className="flex items-center gap-2 px-3 py-2 text-label text-fg-muted">{selectAll}选择全部</div>
            {visible.map((rule, index) => {
              const row = cells(rule, index);
              return (
                <article key={rule.id} className="space-y-2 p-3">
                  <div className="flex items-center gap-2">
                    {row.check}
                    <span aria-label={`优先级 ${rule.priority}`} className="text-label tabular-nums">
                      {rule.priority}
                    </span>
                    {row.status}
                    <div className="min-w-0 flex-1">{row.name}</div>
                    {row.actions}
                  </div>
                  <RuleMatch rule={rule} />
                </article>
              );
            })}
          </div>
        </>
      ) : (
        <Empty reason={rules.length ? "no-results" : "first-use"}>
          <EmptyHeader>
            <EmptyTitle>{rules.length ? "没有找到符合条件的规则" : "还没有流量规则"}</EmptyTitle>
          </EmptyHeader>
          {rules.length > 0 && (
            <EmptyActions>
              <Button
                variant="tertiary"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                }}
              >
                清除筛选
              </Button>
            </EmptyActions>
          )}
        </Empty>
      )}
    </div>
  );
}

const limitColumns = [{ accessorKey: "name" }];

export function LimitList({ limits, ...props }: ListProps & { limits: RoutingLimit[] }) {
  const [filter, setFilter] = useState("all");
  const visible = useMemo(() => limits.filter((limit) => filter === "all" || limit.enabled), [limits, filter]);
  const { table } = useDataTable({ data: visible, columns: limitColumns, getRowId: (limit) => limit.id });
  return (
    <div className="@container">
      <div className="mb-3">
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger aria-label="筛选全局限额" className="w-36" />
          <SelectContent>
            <SelectItem value="all">全部限额</SelectItem>
            <SelectItem value="enabled">仅已生效</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {visible.length ? (
        <Table variant="bordered" aria-label="全局限额">
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">状态</TableHead>
              <TableHead>全局限额</TableHead>
              <TableHead className="hidden @lg:table-cell">来源</TableHead>
              <TableHead className="w-16">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map(({ original: limit }, index) => (
              <TableRow key={limit.id} index={index}>
                <TableCell>
                  <Status record={limit} {...props} />
                </TableCell>
                <TableCell className="max-w-72">
                  <RecordName record={limit} onOpen={props.onOpen} />
                  <p className="mt-1 break-words text-label text-fg-muted">
                    {limit.conditions.map((item) => `${item.field} ${item.operator} ${item.value}`).join("、")} →{" "}
                    {limit.action === "reject"
                      ? "超限时拒绝"
                      : limit.action === "queue"
                        ? "超限时排队"
                        : "返回固定答复"}
                  </p>
                  {limit.windows.map((window) => (
                    <p className="text-label text-fg-subtle" key={window.id}>
                      每{window.unit} {window.count} 次 · 突发 {window.burst} 次
                    </p>
                  ))}
                </TableCell>
                <TableCell className="hidden @lg:table-cell">租户策略</TableCell>
                <TableCell>
                  <RowActions record={limit} {...props} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <Empty reason={limits.length ? "no-results" : "first-use"}>
          <EmptyHeader>
            <EmptyTitle>{limits.length ? "没有已启用的限额" : "还没有全局限额"}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      )}
      {visible.length > 0 && (
        <DataTablePagination
          table={table}
          className="mt-3 sm:justify-center"
          pageSizeOptions={[10, 20, 50]}
          labels={{
            rowsPerPage: "每页行数",
            firstPage: "第一页",
            previousPage: "上一页",
            nextPage: "下一页",
            lastPage: "最后一页",
            pageSummary: (page, total) => `第 ${page} / ${total} 页`,
          }}
        />
      )}
    </div>
  );
}
