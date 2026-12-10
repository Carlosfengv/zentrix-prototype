"use client";

import { useQuery } from "@tanstack/react-query";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { mockRequest } from "@/lib/api/client";
import { connectMyResourcesPath, type ConnectMyResources, type ConnectResourceAccess, type ConnectWorkspaceOption } from "@/lib/api/connect-resources";
import { mockKey, useMockScope } from "@/lib/api/hooks";

const dateTime = new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "short" });

export function useConnectGrantedResources(enabled = true) {
  const scope = useMockScope();
  return useQuery({
    queryKey: mockKey(scope, connectMyResourcesPath),
    queryFn: ({ signal }) => mockRequest<ConnectMyResources>(connectMyResourcesPath, { scope, signal }),
    enabled,
  });
}

export function ConnectWorkspacePicker({ value, options, onChange, all = false, disabled = false }: {
  value: string;
  options: readonly ConnectWorkspaceOption[];
  onChange: (value: string) => void;
  all?: boolean;
  disabled?: boolean;
}) {
  return <Select size="sm" value={value} onValueChange={onChange} disabled={disabled}>
    <SelectTrigger aria-label="工作空间" className="w-auto min-w-36 max-w-full" placeholder="选择工作空间" />
    <SelectContent>
      {all && <SelectItem value="all">全部工作空间</SelectItem>}
      {options.map(({ id, label }) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
    </SelectContent>
  </Select>;
}

export function formatConnectResourceAccess(access: ConnectResourceAccess) {
  return {
    workspaces: access.workspaces.map(({ label }) => label).join("、"),
    sources: access.sources.map(({ name, target }) => {
      const expiry = target.effectiveUntil ? `（至 ${dateTime.format(new Date(target.effectiveUntil))}）` : "";
      return `${name} · ${target.displayName}${expiry}`;
    }).join("、"),
  };
}

export function ConnectResourceScope({ access }: { access: ConnectResourceAccess }) {
  const { workspaces, sources } = formatConnectResourceAccess(access);
  return <div className="min-w-0 space-y-1.5 rounded-lg border border-border-subtle bg-surface-base px-4 py-3 text-label text-fg-muted">
    <div className="flex flex-wrap gap-x-2 gap-y-1">
      <span className="font-medium text-fg-default">可用工作空间</span>
      <span>{workspaces}</span>
    </div>
    <div className="flex flex-wrap gap-x-2 gap-y-1">
      <span className="font-medium text-fg-default">授权来源</span>
      <span>{sources}</span>
    </div>
  </div>;
}
