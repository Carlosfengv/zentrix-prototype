"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PersonalSettings, personalSettingsDefaultPreferences, type PersonalSettingsProps, type PersonalSettingsApiKey, type PersonalSettingsCredential, type PersonalSettingsModelService, type PersonalSettingsPreferences } from "@/components/blocks/personal-settings-01";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { useThemeContext } from "@/providers/theme";
import { mockRequest } from "@/lib/api/client";
import { mockKey, useMockCollection, useMockMutation, useMockScope } from "@/lib/api/hooks";
import { resolveScopeGrant } from "./workspace-scope";

export function WorkspacePersonalSettings(props: Omit<PersonalSettingsProps, "data" | "actions">) {
  const { theme, setTheme } = useThemeContext();
  const [view, setView] = useState(props.view ?? props.defaultView ?? "keys");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const scope = useMockScope(), client = useQueryClient();
  const keys = useMockCollection<PersonalSettingsApiKey>("connect/api-keys", { enabled: view === "keys" });
  const services = useMockCollection<PersonalSettingsModelService>("connect/model-services", { enabled: view === "models" });
  const credentials = useMockCollection<PersonalSettingsCredential>("connect/credentials", { enabled: view === "credentials" });
  const mutation = useMockMutation<PersonalSettingsApiKey>("connect/api-keys");
  const preferences = useQuery({ queryKey: mockKey(scope, "account/preferences"), queryFn: ({ signal }) => mockRequest<Partial<PersonalSettingsPreferences>>("account/preferences", { scope, signal }) });
  const canManageKeys = resolveScopeGrant("connect", scope)?.permissions.includes("manage_keys");
  const failure = view === "keys" ? keys.error : view === "models" ? services.error : view === "credentials" ? credentials.error : preferences.error;
  return <>
    <PersonalSettings {...props} view={view} onViewChange={(next) => { setView(next); props.onViewChange?.(next); }}
      data={{ apiKeys: keys.data ?? [], modelServices: services.data ?? [], credentials: credentials.data ?? [], preferences: { ...personalSettingsDefaultPreferences, ...preferences.data, theme } }}
      loading={{ keys: view === "keys" && keys.isPending, models: view === "models" && services.isPending, credentials: view === "credentials" && credentials.isPending }}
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
          if (next.theme === "light" || next.theme === "dark" || next.theme === "system") setTheme(next.theme);
        },
      }}
    />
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
