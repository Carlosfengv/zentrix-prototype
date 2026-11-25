"use client";

import { Fragment } from "react";
import { Button } from "@/components/ui/button";
import { DropdownContent, DropdownLabel, DropdownMenu, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { MenuItem } from "@/components/ui/menu-item";
import { SidebarIdentityAvatar, SidebarIdentityRow } from "@/components/ui/sidebar-identity-row";
import { useIcon } from "@/lib/icon-context";
import type { accessibleTenants, WorkspaceScope, WorkspaceScopeMode } from "./workspace-scope";

export type ProductScopeSwitcherProps = {
  tenants: ReturnType<typeof accessibleTenants>;
  scope: WorkspaceScope;
  mode?: Exclude<WorkspaceScopeMode, "none">;
  variant?: "sidebar" | "compact";
  onScopeChange: (scope: WorkspaceScope) => void;
};

export function ProductScopeSwitcher({ tenants, scope, mode = "workspace", variant = "sidebar", onScopeChange }: ProductScopeSwitcherProps) {
  const ChevronDown = useIcon("chevron-down");
  const tenant = tenants.find(({ id }) => id === scope.tenantId);
  const workspace = tenant?.workspaces.find(({ id }) => id === scope.workspaceId) ?? tenant?.workspaces[0];
  if (!tenant || !workspace) return null;

  if (mode === "tenant") {
    const checkedIndex = tenants.findIndex(({ id }) => id === tenant.id);
    const ariaLabel = `切换租户，当前：${tenant.label}（${tenant.planLabel}）`;
    return (
      <div className={variant === "sidebar" ? "flex border-b border-border-subtle pb-2" : "flex shrink-0"}>
        <DropdownMenu>
          <DropdownTrigger render={
            variant === "compact"
              ? <Button size="sm" variant="tertiary" aria-label={ariaLabel} trailingIcon={ChevronDown} labelClassName="truncate" className="max-w-52">
                  {tenant.label}
                </Button>
              : <SidebarIdentityRow as="button" aria-label={ariaLabel}
                  primary={tenant.label} description={tenant.planLabel} trailingPlacement="edge"
                  leading={<SidebarIdentityAvatar tone="brand" className="rounded-lg" aria-hidden>{tenant.monogram}</SidebarIdentityAvatar>}
                  trailing={<ChevronDown size={16} aria-hidden />}
                />
          } />
          <DropdownContent align="start" aria-label="切换租户" checkedIndex={checkedIndex >= 0 ? checkedIndex : undefined} className={variant === "sidebar" ? "w-[var(--anchor-width)] min-w-52" : "min-w-56"}>
            {tenants.map((item, index) => (
              <MenuItem key={item.id} index={index} label={`${item.label} · ${item.planLabel}`} checked={index === checkedIndex}
                onSelect={() => onScopeChange({ tenantId: item.id, workspaceId: item.workspaces[0]?.id ?? "" })} />
            ))}
          </DropdownContent>
        </DropdownMenu>
      </div>
    );
  }

  let nextIndex = 0;
  const groups = tenants.map((group) => ({
    ...group,
    workspaces: group.workspaces.map((item) => ({ ...item, index: nextIndex++ })),
  }));
  const checkedIndex = groups.find(({ id }) => id === tenant.id)?.workspaces.find(({ id }) => id === workspace.id)?.index;
  const ariaLabel = `切换 Workspace，当前：${workspace.label}，${tenant.label}（${workspace.roleLabel}）`;

  return (
    <div className={variant === "sidebar" ? "flex border-b border-border-subtle pb-2" : "flex shrink-0"}>
      <DropdownMenu>
        <DropdownTrigger render={
          variant === "compact"
            ? <Button size="sm" variant="tertiary" aria-label={ariaLabel} trailingIcon={ChevronDown} labelClassName="truncate" className="max-w-60">
                {`${workspace.label} · ${tenant.label}`}
              </Button>
            : <SidebarIdentityRow as="button" aria-label={ariaLabel}
                primary={workspace.label} description={`${tenant.label} · ${workspace.roleLabel}`} trailingPlacement="edge"
                leading={<SidebarIdentityAvatar tone="brand" className="rounded-lg" aria-hidden>{workspace.monogram}</SidebarIdentityAvatar>}
                trailing={<ChevronDown size={16} aria-hidden />}
              />
        } />
        <DropdownContent align="start" aria-label="切换 Workspace" checkedIndex={checkedIndex} className={variant === "sidebar" ? "w-[var(--anchor-width)] min-w-56" : "min-w-60"}>
          {groups.map((group, groupIndex) => (
            <Fragment key={group.id}>
              {groupIndex > 0 && <DropdownSeparator />}
              <DropdownLabel>{group.label} · {group.planLabel}</DropdownLabel>
              {group.workspaces.map((item) => (
                <MenuItem key={item.id} index={item.index} label={`${item.label} · ${item.roleLabel}`} checked={item.index === checkedIndex}
                  onSelect={() => onScopeChange({ tenantId: group.id, workspaceId: item.id })} />
              ))}
            </Fragment>
          ))}
        </DropdownContent>
      </DropdownMenu>
    </div>
  );
}
