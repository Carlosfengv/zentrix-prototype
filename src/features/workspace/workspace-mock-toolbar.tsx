"use client";

import { useState, type ReactNode, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { SidebarIdentityAvatar } from "@/components/ui/sidebar-identity-row";
import { mockScenarios, type MockScenario } from "@/lib/api/client";
import { useIcon } from "@/lib/icon-context";
import { accountRoleLabels, type MockAccount, type MockLoginAccount, type TenantGrant, type WorkspaceScope } from "./workspace-scope";
import { ProductScopeSwitcher } from "./product-scope-switcher";
import { WorkspaceMockPopover } from "./workspace-mock-popover";

const scenarioLabels: Record<MockScenario, string> = {
  normal: "正常",
  empty: "空列表",
  slow: "慢响应",
  error: "请求失败",
  readonly: "只读",
};

export function WorkspaceMockToolbar({ account, accounts, scope, tenants, directory, aboveComposer, boundsRef, viewKey, scenario, open, pending, onOpenChange, onScopeChange, onScenarioChange, onSwitch, onEnableProducts, onReset, taskControls }: {
  account: MockAccount;
  accounts: readonly MockLoginAccount[];
  scope: WorkspaceScope;
  tenants: readonly TenantGrant[];
  directory: boolean;
  aboveComposer: boolean;
  boundsRef: RefObject<HTMLDivElement | null>;
  viewKey: string;
  scenario: MockScenario;
  open: boolean;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onScopeChange: (scope: WorkspaceScope) => void;
  onScenarioChange: (scenario: MockScenario) => void;
  onSwitch: (accountId: string) => Promise<void>;
  onEnableProducts?: () => void;
  onReset?: () => Promise<void>;
  taskControls?: ReactNode;
}) {
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState("");
  const Check = useIcon("check");

  return <>
    <WorkspaceMockPopover open={open} onOpenChange={onOpenChange} aboveComposer={aboveComposer} boundsRef={boundsRef} viewKey={viewKey} pending={pending}>
      <div className="mb-3 flex items-center gap-2.5">
        <SidebarIdentityAvatar tone="brand" aria-hidden>{account.avatarLabel}</SidebarIdentityAvatar>
        <div>
          <p className="text-body font-semibold">{account.displayName}</p>
          <p className="text-label text-fg-muted">{accountRoleLabels[account.role]}</p>
        </div>
      </div>
      <div className="grid gap-3 overflow-y-auto [max-height:min(65dvh,25rem)]">
        <div className="grid gap-1 border-t border-border-subtle pt-2.5">
          <p className="text-label text-fg-muted">切换账号</p>
          {accounts.map((other) => <Button key={other.id} variant="ghost" size="sm" disabled={pending || !other.available}
            className="w-full justify-start" labelClassName="text-left"
            active={other.id === account.id} trailingIcon={other.id === account.id ? Check : undefined}
            onClick={() => {
              if (other.id === account.id) return;
              setError("");
              void onSwitch(other.id).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "切换失败，请重试。"));
            }}>
            {other.displayName}{other.available ? "" : " · 已停用"}
          </Button>)}
        </div>
        <div className="grid gap-1.5 border-t border-border-subtle pt-2.5">
          <p className="text-label text-fg-muted">{tenants.length === 0 ? "平台作用域" : directory ? "租户" : "租户与 Workspace"}</p>
          <ProductScopeSwitcher tenants={tenants} scope={scope} onScopeChange={onScopeChange} mode={tenants.length === 0 ? "platform" : directory ? "tenant" : "workspace"} variant="compact" />
          <Select value={scenario} onValueChange={(value) => {
            const next = mockScenarios.find((item) => item === value);
            if (next) onScenarioChange(next);
          }} disabled={pending} size="sm">
            <SelectTrigger aria-label="数据场景" className="w-full" />
            <SelectContent>{mockScenarios.map((value) => <SelectItem key={value} value={value}>{scenarioLabels[value]}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {taskControls}
        {(onEnableProducts || onReset) && <div className="flex flex-wrap gap-2 border-t border-border-subtle pt-2.5">
          {onEnableProducts && <Button type="button" size="sm" variant="tertiary" disabled={pending} onClick={onEnableProducts}>开启全产品试用</Button>}
          {onReset && <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => { setError(""); onOpenChange(false); setConfirmReset(true); }}>重置数据</Button>}
        </div>}
        {error && <p role="alert" className="text-label text-fg-danger">{error}</p>}
      </div>
    </WorkspaceMockPopover>
    <Dialog open={confirmReset} onOpenChange={(next) => { if (!pending) setConfirmReset(next); }}>
      <DialogContent size="sm" closeButtonLabel="关闭">
        <DialogHeader>
          <DialogTitle>重置演示数据</DialogTitle>
          <DialogDescription>当前演示数据库中所有租户的修改将被清除，并恢复初始数据。</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="px-4 text-body text-fg-danger">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="tertiary" disabled={pending} onClick={() => setConfirmReset(false)}>取消</Button>
          <Button type="button" tone="warning" loading={pending} onClick={() => void onReset?.().catch((cause: unknown) => {
            setError(cause instanceof Error ? cause.message : "重置失败，请重试。");
          })}>确认重置</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
