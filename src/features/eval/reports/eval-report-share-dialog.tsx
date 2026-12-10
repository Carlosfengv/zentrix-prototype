"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InlineNotice, InlineNoticeContent } from "@/components/ui/inline-notice";
import { InputCopy } from "@/components/ui/input-copy";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import {
  useShareEvalReport,
  type EvalReport,
  type EvalReportShareAudience,
  type EvalReportShareMode,
} from "@/lib/api/eval-reports";

export function EvalReportShareDialog({
  report,
  open,
  onOpenChange,
  onExportMarkdown,
}: {
  report: EvalReport;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onExportMarkdown: () => void;
}) {
  const shareMutation = useShareEvalReport(report.id);
  const [enabled, setEnabled] = useState(report.share.enabled);
  const [audience, setAudience] = useState<EvalReportShareAudience>(
    report.share.enabled ? report.share.audience : "workspaces",
  );
  const [mode, setMode] = useState<EvalReportShareMode>(report.share.mode);
  const [workspaceIds, setWorkspaceIds] = useState<string[]>(
    report.share.workspaceIds.length > 0
      ? report.share.workspaceIds
      : report.allowedWorkspaces.slice(0, 1).map(({ id }) => id),
  );
  const [snapshotRevisionId, setSnapshotRevisionId] = useState<string>(
    report.share.snapshotRevisionId ?? report.activeRevisionId ?? report.revisions.at(-1)?.id ?? "",
  );

  useEffect(() => {
    if (!open) return;
    setEnabled(report.share.enabled);
    setAudience(report.share.enabled && report.share.audience !== "private" ? report.share.audience : "workspaces");
    setMode(report.share.mode);
    setWorkspaceIds(
      report.share.workspaceIds.length > 0
        ? report.share.workspaceIds
        : report.allowedWorkspaces.slice(0, 1).map(({ id }) => id),
    );
    setSnapshotRevisionId(report.share.snapshotRevisionId ?? report.activeRevisionId ?? report.revisions.at(-1)?.id ?? "");
  }, [open, report]);

  const shareUrl = typeof window !== "undefined"
    ? `${window.location.origin}/workspace?evalReport=${encodeURIComponent(report.id)}`
    : `/workspace?evalReport=${encodeURIComponent(report.id)}`;

  const toggleWorkspace = (id: string, checked: boolean) => {
    setWorkspaceIds((prev) => checked ? [...new Set([...prev, id])] : prev.filter((item) => item !== id));
  };

  const handleSave = async () => {
    try {
      await shareMutation.mutateAsync({
        enabled,
        mode,
        audience: enabled ? audience : "private",
        workspaceIds: enabled && audience === "workspaces" ? workspaceIds : [],
        snapshotRevisionId: snapshotRevisionId || undefined,
      });
      toast.success(enabled ? "已更新报表分享配置。" : "已关闭内部共享，仅本人可见。");
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存分享设置失败。");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>分享与导出报表</DialogTitle>
          <DialogDescription>
            在当前租户权限边界内分享「{report.title}」，或导出为离线 Markdown 报告。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-raised/50 p-3">
            <div>
              <div className="text-body font-medium text-fg-default">开启租户内分享</div>
              <div className="text-label text-fg-muted">关闭时仅您本人（及平台超管）可查看此报表</div>
            </div>
            <Switch
              label={<span className="sr-only">开启租户内分享</span>}
              checked={enabled}
              disabled={!report.canShare}
              onCheckedChange={(checked) => setEnabled(Boolean(checked))}
            />
          </div>

          {enabled && (
            <>
              <div className="space-y-2">
                <label className="block text-label font-medium text-fg-default">可见范围</label>
                <Select
                  size="sm"
                  value={audience}
                  disabled={!report.canShare}
                  onValueChange={(value) => setAudience((value || "workspaces") as EvalReportShareAudience)}
                >
                  <SelectTrigger aria-label="可见范围" className="w-full" />
                  <SelectContent>
                    <SelectItem value="workspaces">指定工作空间成员</SelectItem>
                    {report.canShareTenant && <SelectItem value="tenant">本租户所有有权成员</SelectItem>}
                  </SelectContent>
                </Select>
                {!report.canShareTenant && (
                  <p className="text-label text-fg-subtle">普通成员仅可分享给本人获授的工作空间，不支持全租户广播。</p>
                )}
              </div>

              {audience === "workspaces" && (
                <div className="space-y-2">
                  <div className="text-label font-medium text-fg-default">选择可查看的工作空间</div>
                  <div className="flex flex-wrap gap-3 rounded-lg border border-border p-3">
                    {report.allowedWorkspaces.map((ws) => (
                      <label key={ws.id} className="inline-flex cursor-pointer items-center gap-2 text-body">
                        <Checkbox
                          checked={workspaceIds.includes(ws.id)}
                          disabled={!report.canShare}
                          onCheckedChange={(checked) => toggleWorkspace(ws.id, Boolean(checked))}
                        />
                        <span>{ws.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label className="block text-label font-medium text-fg-default">数据权限模式</label>
                <Select
                  size="sm"
                  value={mode}
                  disabled={!report.canShare}
                  onValueChange={(value) => setMode((value || "snapshot") as EvalReportShareMode)}
                >
                  <SelectTrigger aria-label="数据权限模式" className="w-full" />
                  <SelectContent>
                    <SelectItem value="snapshot">静态快照（冻结聚合数值，推荐汇报）</SelectItem>
                    <SelectItem value="live">动态权限（按查看者权限实时重算）</SelectItem>
                  </SelectContent>
                </Select>
                <InlineNotice>
                  <InlineNoticeContent>
                    {mode === "snapshot"
                      ? "静态快照仅冻结该版本的 Markdown 与聚合图表指标，不包含任何原始请求明细或 Prompt 文本。"
                      : "动态权限视图在接收人打开时，按接收人自身的数据权限重新聚合计算；无权空间数据自动过滤。"}
                  </InlineNoticeContent>
                </InlineNotice>
              </div>

              {mode === "snapshot" && report.revisions.length > 0 && (
                <div className="space-y-2">
                  <label className="block text-label font-medium text-fg-default">锁定快照版本</label>
                  <Select
                    size="sm"
                    value={snapshotRevisionId}
                    disabled={!report.canShare}
                    onValueChange={(value) => setSnapshotRevisionId(value || "")}
                  >
                    <SelectTrigger aria-label="锁定快照版本" className="w-full" />
                    <SelectContent>
                      {[...report.revisions].reverse().map((rev) => (
                        <SelectItem key={rev.id} value={rev.id}>
                          v{rev.version} · {rev.summary}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-label font-medium text-fg-default">租户内访问链接</span>
                  <Badge size="sm" status="info">需登录鉴权</Badge>
                </div>
                <InputCopy value={shareUrl} aria-label="报表分享链接" />
              </div>
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t-hairline border-border pt-3">
            <span className="text-label text-fg-muted">离线交付</span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="tertiary" type="button" onClick={onExportMarkdown}>
                导出 Markdown (.md)
              </Button>
              <Button size="sm" variant="ghost" type="button" onClick={() => window.print()}>
                打印 / PDF
              </Button>
            </div>
          </div>
        </div>

        <DialogFooter>
          <DialogClose render={<Button variant="ghost" type="button">取消</Button>} />
          {report.canShare && (
            <Button
              variant="primary"
              type="button"
              disabled={shareMutation.isPending}
              onClick={() => void handleSave()}
            >
              {shareMutation.isPending ? "保存中…" : "保存分享设置"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
