"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useIcon } from "@/lib/icon-context";
import { workspaceProducts, type WorkspaceProduct } from "./workspace-products";
import { canEnableExtension, workspaceExtensions, type ExtensionId, type ExtensionOverrides } from "./workspace-slots";

export function WorkspaceExtensionSettings({ products, overrides, onChange }: {
  products: readonly WorkspaceProduct[];
  overrides: ExtensionOverrides;
  onChange: (id: ExtensionId, enabled: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const SettingsIcon = useIcon("settings");
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button leadingIcon={SettingsIcon} size="sm" variant="tertiary">组件管理</Button>} />
      <DialogContent closeButtonLabel="关闭组件管理">
        <DialogHeader>
          <DialogTitle>组件管理</DialogTitle>
          <DialogDescription>配置本次 Web 预览中启用的组件。</DialogDescription>
        </DialogHeader>
        <div className="divide-y divide-border-subtle px-4 pb-4">
          {workspaceExtensions.map((extension) => {
            const available = canEnableExtension(extension, products);
            return (
              <div key={extension.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-body font-medium">{extension.label}</p>
                  <p className="mt-1 text-label text-fg-muted">{!available && "requires" in extension ? `需要开通 ${workspaceProducts[extension.requires].label}` : extension.description}</p>
                </div>
                <Switch
                  label={<span className="sr-only">{extension.label}</span>}
                  checked={available && (overrides[extension.id] ?? true)}
                  disabled={!available}
                  onCheckedChange={(checked) => onChange(extension.id, checked)}
                />
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
