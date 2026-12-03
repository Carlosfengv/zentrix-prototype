"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownContent, DropdownMenu, DropdownTrigger } from "@/components/ui/dropdown";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MenuItem } from "@/components/ui/menu-item";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Tooltip } from "@/components/ui/tooltip";
import type { WorksFile, WorksFileSpace } from "@/lib/api/works-files";
import { useIcon, type IconComponent } from "@/lib/icon-context";

export type FileOperation =
  | { kind: "create"; parentId: string | null }
  | { kind: "rename" | "archive" | "send"; entry: WorksFile }
  | { kind: "move"; entries: WorksFile[] };

export type FileMenuAction = { label: string; icon: IconComponent; run: () => void; danger?: boolean };

function FileMenuItems({ actions }: { actions: FileMenuAction[] }) {
  return actions.map(({ label, icon, run, danger }, index) => <MenuItem key={label} index={index} label={label} icon={icon} onSelect={run}
    className={danger ? "[&_svg]:text-fg-danger [&_[data-label]>span]:text-fg-danger" : undefined} />);
}

export function WorksFileMenu({ label, actions, disabled, triggerClassName }: {
  label: string;
  actions: FileMenuAction[];
  disabled?: boolean;
  triggerClassName?: string;
}) {
  const More = useIcon("ellipsis");
  if (!actions.length) return null;
  return <DropdownMenu>
    <Tooltip content="更多操作" side="bottom">
      <DropdownTrigger render={<Button type="button" size="xs" variant="ghost" iconOnly aria-label={label}
        className={triggerClassName} disabled={disabled} onClick={(event) => event.stopPropagation()}><More aria-hidden /></Button>} />
    </Tooltip>
    <DropdownContent align="end" className="w-44" onClick={(event) => event.stopPropagation()}>
      <FileMenuItems actions={actions} />
    </DropdownContent>
  </DropdownMenu>;
}

export type FileContextMenu = { x: number; y: number; target: HTMLElement; actions: FileMenuAction[] };

export function WorksFileContextMenu({ menu, onClose }: { menu: FileContextMenu; onClose: () => void }) {
  return <DropdownMenu open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DropdownTrigger render={<button type="button" aria-hidden tabIndex={-1} className="pointer-events-none fixed size-px opacity-0"
      style={{ left: menu.x, top: menu.y }} />} />
    <DropdownContent className="w-44"
      finalFocus={(type) => type === "keyboard" && menu.target.isConnected ? menu.target : false}>
      <FileMenuItems actions={menu.actions} />
    </DropdownContent>
  </DropdownMenu>;
}

const rootFolder = "__root";
const dialogLabels = {
  create: { heading: "新建文件夹", submit: "新建", description: "在当前目录创建文件夹。", field: "文件夹名称" },
  rename: { heading: "重命名", submit: "保存", description: "同一文件夹内的名称须唯一。", field: "名称" },
  move: { heading: "移动到文件夹", submit: "移动", description: "选择所选文件或文件夹的新位置。", field: "目标文件夹" },
  archive: { heading: "保存到共享网盘", submit: "保存副本", description: "选择文件副本在共享网盘中的位置。", field: "目标文件夹" },
  send: { heading: "用智能体处理", submit: "进入新会话", description: "文件会作为附件带入新会话。你可以补充提示词后发送。", field: "智能体" },
};

export function WorksFileOperationDialog({ operation, folders, agents, onSubmit, onClose }: {
  operation: FileOperation;
  folders: readonly WorksFile[];
  agents: WorksFileSpace["agents"];
  onSubmit: (value: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const { kind } = operation;
  const labels = dialogLabels[kind];
  const textInput = kind === "create" || kind === "rename";
  const nameId = useId();
  const running = agents.filter((agent) => agent.status === "running");
  const destinations = folders.filter((folder) => kind !== "move" || operation.entries.every((entry) =>
    entry.kind !== "folder" || folder.id !== entry.id && !folder.path.startsWith(`${entry.path}/`)));
  const [value, setValue] = useState(() => {
    if (kind === "create") return "";
    if (kind === "rename") return operation.entry.name;
    if (kind === "send") return running.find(({ id }) => id === operation.entry.origin?.agentId)?.id ?? running[0]?.id ?? "";
    return rootFolder;
  });
  const [pending, setPending] = useState(false);
  const locked = useRef(false);
  const [error, setError] = useState("");
  const valid = textInput ? Boolean(value.trim()) : kind === "send" ? running.some(({ id }) => id === value)
    : value === rootFolder || destinations.some(({ id }) => id === value);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || locked.current) return;
    locked.current = true;
    setPending(true);
    setError("");
    try {
      await onSubmit(!textInput && value === rootFolder ? null : value.trim());
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : "操作失败，请重试。");
      locked.current = false;
      setPending(false);
    }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !locked.current) onClose(); }}>
    <DialogContent closeButtonLabel="关闭文件操作" closeButtonDisabled={pending}>
      <form onSubmit={(event) => void submit(event)}>
        <DialogHeader>
          <DialogTitle>{labels.heading}</DialogTitle>
          <DialogDescription>{labels.description}</DialogDescription>
        </DialogHeader>
        <Field className="mt-4">
          <FieldLabel htmlFor={nameId}>{labels.field}</FieldLabel>
          {textInput ? <Input id={nameId} autoFocus value={value} maxLength={180} disabled={pending} onChange={(event) => setValue(event.target.value)} />
            : <Select value={value} onValueChange={setValue} disabled={pending}>
              <SelectTrigger id={nameId} aria-label={labels.field} placeholder={kind === "send" ? "暂无可用智能体" : "请选择文件夹"} className="w-full" />
              <SelectContent>
                {kind === "send" ? running.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>) : <>
                  <SelectItem value={rootFolder}>共享网盘</SelectItem>
                  {destinations.map(({ id, path }) => <SelectItem key={id} value={id}>{path}</SelectItem>)}
                </>}
              </SelectContent>
            </Select>}
        </Field>
        {error && <p className="mt-3 text-body text-fg-danger" role="alert">{error}</p>}
        <DialogFooter className="mt-5">
          <Button type="button" variant="tertiary" disabled={pending} onClick={onClose}>取消</Button>
          <Button type="submit" disabled={!valid} loading={pending}>{labels.submit}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
