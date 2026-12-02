"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useIcon } from "@/lib/icon-context";
import { workspaceProducts, type WorkspaceProduct } from "./workspace-products";
import { canEnableExtension, workspaceExtensions, type ExtensionId, type ExtensionOverrides, type WorkspaceExtension } from "./workspace-slots";

export function WorkspaceExtensionSettings({ products, overrides, onChange }: {
  products: readonly WorkspaceProduct[];
  overrides: ExtensionOverrides;
  onChange: (id: ExtensionId, enabled: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [conflict, setConflict] = useState<WorkspaceExtension | null>(null);
  const SettingsIcon = useIcon("settings");

  function handleToggle(extension: WorkspaceExtension, checked: boolean) {
    if (!checked && "referencedBy" in extension && extension.referencedBy && extension.referencedBy.length > 0) {
      setConflict(extension);
      return;
    }
    onChange(extension.id, checked);
  }

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger render={<Button leadingIcon={SettingsIcon} size="sm" variant="tertiary">组件管理</Button>} />
        <DialogContent closeButtonLabel="关闭组件管理">
          <DialogHeader>
            <DialogTitle>组件与插槽管理</DialogTitle>
            <DialogDescription>配置本次 Web 预览中启用的跨产品 UI 插槽与扩展组件。</DialogDescription>
          </DialogHeader>
          <div className="divide-y divide-border-subtle px-4 pb-4">
            {workspaceExtensions.map((extension) => {
              const available = canEnableExtension(extension, products);
              return (
                <div key={extension.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="text-body font-medium">{extension.label}</p>
                    <p className="mt-1 text-label text-fg-muted">
                      {!available && "requires" in extension ? `需要开通 ${workspaceProducts[extension.requires].label}` : extension.description}
                    </p>
                  </div>
                  <Switch
                    label={<span className="sr-only">{extension.label}</span>}
                    checked={available && (overrides[extension.id] ?? true)}
                    disabled={!available}
                    onCheckedChange={(checked) => handleToggle(extension, checked)}
                  />
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={conflict !== null} onOpenChange={(next) => { if (!next) setConflict(null); }}>
        {conflict && (
          <DialogContent closeButtonLabel="关闭冲突确认" size="sm">
            <DialogHeader>
              <DialogTitle>检测到已发布规则引用</DialogTitle>
              <DialogDescription>
                「{conflict.label}」正被以下已发布策略引用：{"referencedBy" in conflict && conflict.referencedBy?.join("、")}。停用后画布节点选择器将收起，并提示替换已有引用。
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="tertiary" onClick={() => setConflict(null)}>取消</Button>
              <Button onClick={() => { onChange(conflict.id, false); setConflict(null); }}>确认替换并停用</Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
