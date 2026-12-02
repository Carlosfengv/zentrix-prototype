"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PersonalSettings, personalSettingsDefaultPreferences, type PersonalSettingsProps, type PersonalSettingsApiKey, type PersonalSettingsCredential, type PersonalSettingsModelService, type PersonalSettingsPreferences, type PersonalSettingsProfile, type PersonalSettingsView } from "@/components/blocks/personal-settings-01";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NavItem, NavItemContent, NavItemLabel, NavItemTrigger } from "@/components/ui/nav-item";
import { NavMenu } from "@/components/ui/nav-menu";
import { PageDescription } from "@/components/ui/page-layout";
import { toast } from "@/components/ui/toast";
import { useThemeContext } from "@/providers/theme";
import { isTheme, themeOptions } from "@/providers/theme-preferences";
import { mockRequest } from "@/lib/api/client";
import { mockKey, useMockCollection, useMockMutation, useMockRecord, useMockScope } from "@/lib/api/hooks";
import type { MockAccount } from "./workspace-scope";
import { WorkspaceSurface } from "./zentrix-workspace-views";

const views = [
  ["models", "模型服务"], ["keys", "API 密钥"], ["credentials", "凭证管理"], ["profile", "个人资料"],
  ["preferences", "偏好设置"], ["usage", "使用情况"], ["modelUsage", "模型用量"], ["callLogs", "调用日志"],
] as const;
const worksViews = [
  ["publishing", "发布与分享"],
  ["personalIm", "个人 IM"],
  ["devicePairing", "设备配对"],
] as const;
type WorkspaceSettingsView = PersonalSettingsView | (typeof worksViews)[number][0];
const resourceViews: readonly PersonalSettingsView[] = ["models", "keys", "credentials"];
const accountScope = { tenantId: "", workspaceId: "" };

export function WorkspacePersonalSettings({ accountIdentity, canManageKeys = false, canReadLogs = false, showWorksSettings = false, ...props }:
  Omit<PersonalSettingsProps, "data" | "actions"> & {
    accountIdentity: MockAccount;
    canManageKeys?: boolean;
    canReadLogs?: boolean;
    showWorksSettings?: boolean;
  }) {
  const { theme, setTheme } = useThemeContext();
  const [selected, setView] = useState<WorkspaceSettingsView>(props.view ?? props.defaultView ?? "profile");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const allowed = views.filter(([id]) => (!props.enabledViews || props.enabledViews.includes(id)) &&
    (id !== "callLogs" || canReadLogs) && (!resourceViews.includes(id) || canManageKeys));
  const allowedWorksViews = showWorksSettings ? worksViews : [];
  const worksView = allowedWorksViews.find(([id]) => id === selected);
  const view = allowed.find(([id]) => id === selected)?.[0] ?? allowed[0]?.[0] ?? "profile";
  const activeView = worksView?.[0] ?? view;
  const scope = useMockScope(accountScope), client = useQueryClient();
  const keys = useMockCollection<PersonalSettingsApiKey>("connect/api-keys", { enabled: activeView === "keys" });
  const services = useMockCollection<PersonalSettingsModelService>("connect/model-services", { enabled: activeView === "models" });
  const credentials = useMockCollection<PersonalSettingsCredential>("connect/credentials", { enabled: activeView === "credentials" });
  const mutation = useMockMutation<PersonalSettingsApiKey>("connect/api-keys");
  const preferences = useMockRecord<Partial<PersonalSettingsPreferences>>("account/preferences", accountScope);
  const profile = useMockRecord<PersonalSettingsProfile>("account/profile", accountScope);
  const failure = view === "keys" ? keys.error : view === "models" ? services.error : view === "credentials" ? credentials.error :
    view === "profile" ? profile.error : preferences.error;

  function selectView(id: WorkspaceSettingsView) {
    setView(id);
    const blockView = allowed.find(([key]) => key === id);
    if (blockView) props.onViewChange?.(blockView[0]);
  }

  return <>
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      {props.showNavigation !== false && <NavMenu activeValue={activeView} aria-label="个人设置导航" keyboardNavigation="roving"
        className="flex max-h-[35svh] shrink-0 flex-wrap gap-1 overflow-auto border-b border-border-subtle p-2 lg:max-h-none lg:w-40 lg:flex-col lg:flex-nowrap lg:border-r lg:border-b-0">
        {[...allowed, ...allowedWorksViews].map(([id, label]) => <NavItem key={id} value={id}>
          <NavItemTrigger type="button" onClick={() => selectView(id)}>
            <NavItemContent><NavItemLabel>{label}</NavItemLabel></NavItemContent>
          </NavItemTrigger>
        </NavItem>)}
      </NavMenu>}
      <div className="min-h-0 min-w-0 flex-1">
        {worksView ? (
          <WorkspaceSurface title={worksView[1]}>
            <PageDescription className="mt-0">此功能尚未接入 Web 预览。</PageDescription>
          </WorkspaceSurface>
        ) : (
          <PersonalSettings {...props} view={view} showNavigation={false} themeOptions={themeOptions}
            data={{ profile: profile.data ?? accountIdentity, apiKeys: keys.data ?? [], modelServices: services.data ?? [], credentials: credentials.data ?? [],
              preferences: { ...personalSettingsDefaultPreferences, ...preferences.data, theme } }}
            loading={{ profile: profile.isPending, preferences: preferences.isPending, keys: view === "keys" && keys.isPending, models: view === "models" && services.isPending, credentials: view === "credentials" && credentials.isPending }}
            operationState={{ error: failure?.message, pending: mutation.isPending ? ["api-key:create", ...(mutation.variables?.id ? [`api-key:${mutation.variables.id}`] : [])] : [] }}
            actions={{
              ...(canManageKeys ? {
                onCreateApiKey: () => { setName(""); setCreating(true); },
                onApiKeyAction: async (key, action) => { await mutation.mutateAsync({ method: "PATCH", id: key.id, data: action === "revoke" ? { status: "需要重新获取" } : { status: "正常", value: `zx_mock_••••••••${crypto.randomUUID().slice(0, 4)}` } }); },
                onCopyApiKey: async (key) => {
                  try { await navigator.clipboard.writeText(key.value); toast.success("已复制 API 密钥"); }
                  catch { toast.error("复制失败，请在支持剪贴板的连接中重试。"); }
                },
              } : {}),
              onPreferencesChange: async (next) => {
                await mockRequest("account/preferences", { scope, method: "PATCH", body: next });
                client.setQueryData(mockKey(scope, "account/preferences"), next);
                if (next.theme !== theme && isTheme(next.theme)) setTheme(next.theme);
              },
            }}
          />
        )}
      </div>
    </div>
    <Dialog open={creating} onOpenChange={setCreating}>
      <DialogContent>
        <DialogHeader><DialogTitle>创建 API 密钥</DialogTitle><DialogDescription>为这个 Workspace 添加一个用于原型验证的访问密钥。</DialogDescription></DialogHeader>
        <Input aria-label="密钥名称" placeholder="输入密钥名称" value={name} onChange={(event) => setName(event.target.value)} />
        {mutation.error && <p role="alert" className="text-body text-fg-danger">{mutation.error.message}</p>}
        <DialogFooter><Button variant="tertiary" onClick={() => setCreating(false)}>取消</Button><Button disabled={!name.trim() || mutation.isPending} onClick={async () => {
          try { await mutation.mutateAsync({ data: { name: name.trim(), value: `zx_mock_••••••••${crypto.randomUUID().slice(0, 4)}`, status: "正常", createdAt: new Date().toISOString().slice(0, 10), lastUsed: "尚未使用" } }); setCreating(false); } catch { /* The mutation exposes the error in this dialog. */ }
        }}>创建</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
