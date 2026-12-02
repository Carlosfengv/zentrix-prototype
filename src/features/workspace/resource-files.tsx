"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { CodeBlock } from "@/components/ui/code-block";
import { PageAside, PageColumns, PageDescription, PagePrimary } from "@/components/ui/page-layout";
import { useIcon } from "@/lib/icon-context";

type ResourceFile = { path: string; content: string };
type FileFolder = { folders: Map<string, FileFolder>; files: ResourceFile[] };

function createFolder(): FileFolder {
  return { folders: new Map(), files: [] };
}

function groupFiles(files: readonly ResourceFile[]) {
  const root = createFolder();
  for (const file of files) {
    let parent = root;
    const segments = file.path.split("/");
    for (const name of segments.slice(0, -1)) {
      let folder = parent.folders.get(name);
      if (!folder) {
        folder = createFolder();
        parent.folders.set(name, folder);
      }
      parent = folder;
    }
    parent.files.push(file);
  }
  return root;
}

function FileDirectory({ folder, selectedPath, onSelect }: {
  folder: FileFolder;
  selectedPath: string;
  onSelect: (path: string) => void;
}) {
  const FileIcon = useIcon("file-text");
  const FolderIcon = useIcon("folder");
  const Chevron = useIcon("chevron-right");

  return <ul className="space-y-0.5">
    {folder.files.map(({ path }) => <li key={path}>
      <Button type="button" size="sm" variant="ghost" leadingIcon={FileIcon} active={path === selectedPath}
        aria-pressed={path === selectedPath} title={path} className="w-full justify-start text-left" labelClassName="truncate"
        onClick={() => onSelect(path)}>{path.slice(path.lastIndexOf("/") + 1)}</Button>
    </li>)}
    {Array.from(folder.folders, ([name, subfolder]) => <li key={name}>
      <details open className="group/folder">
        <summary className="flex min-h-control-sm cursor-pointer list-none items-center gap-1.5 rounded-lg px-1.5 text-label font-medium text-fg-default outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-focus-ring [&::-webkit-details-marker]:hidden">
          <Chevron aria-hidden className="size-3.5 shrink-0 text-fg-muted group-open/folder:rotate-90" />
          <FolderIcon aria-hidden className="size-3.5 shrink-0 text-fg-muted" />
          <span className="truncate" title={name}>{name}</span>
        </summary>
        <div className="ml-3 border-l-hairline border-border pl-2">
          <FileDirectory folder={subfolder} selectedPath={selectedPath} onSelect={onSelect} />
        </div>
      </details>
    </li>)}
  </ul>;
}

const codeMessages = {
  copy: "复制文件内容", copied: "已复制", copyFailed: "复制失败",
  wrap: "自动换行", scroll: "横向滚动", highlightLoading: "正在加载语法高亮…",
  highlightFailed: "语法高亮不可用", highlightRetry: "重试",
};

export function ResourceFiles({ files, directoryLabel, emptyLabel }: { files: readonly ResourceFile[]; directoryLabel: string; emptyLabel: string }) {
  const [selectedPath, setSelectedPath] = useState("SKILL.md");
  const folder = useMemo(() => groupFiles(files), [files]);
  const selected = files.find(({ path }) => path === selectedPath) ?? files[0];
  if (!selected) return <PageDescription className="mt-0">{emptyLabel}</PageDescription>;

  const preview = <section aria-label={`${selected.path} 文件预览`}>
    <CodeBlock key={selected.path} file={{ name: selected.path, contents: selected.content }} options={{ overflow: "wrap" }} messages={codeMessages} />
  </section>;
  if (files.length === 1) return preview;

  return <PageColumns asideSide="left" asideWidth="14rem" className="gap-3">
    <PageAside aria-label={directoryLabel} className="rounded-lg border-hairline border-border p-2">
      <FileDirectory folder={folder} selectedPath={selected.path} onSelect={setSelectedPath} />
    </PageAside>
    <PagePrimary>{preview}</PagePrimary>
  </PageColumns>;
}
