"use client";

import { displayValue } from "@/lib/display-value";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useEffect, useState } from "react";
import { Download05Icon } from "@hugeicons/core-free-icons";
import { useQuery } from "@tanstack/react-query";
import { FileItemVisual } from "@/components/blocks/file-manager-01";
import { Button } from "@/components/ui/button";
import { DetailList, DetailListItem, DetailListLabel, DetailListValue } from "@/components/ui/detail-list";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Markdown } from "@/components/ui/markdown";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { mockKey, useMockScope } from "@/lib/api/hooks";
import { readWorksFile, type WorksFile, worksFilesPath } from "@/lib/api/works-files";
import { createHugeIcon } from "@/lib/huge-icon";
import { useIcons } from "@/lib/icon-context";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";
import { formatWorksFileSize, formatWorksFileTime, worksFileType, type WorksFileItem } from "./works-file-display";

const CodeBlock = dynamic(() => import("@/components/ui/code-block").then(({ CodeBlock }) => CodeBlock));
const WorksFilePdf = dynamic(() => import("./works-file-pdf").then((module) => module.WorksFilePdf), {
  loading: () => <p role="status" className="text-body text-fg-muted">正在加载 PDF…</p>,
});
const maxTextPreviewBytes = 256 * 1024;
const markdownComponents = { img: ({ alt }: { alt?: string }) => <span>{alt || "图片"}</span> };
export const WorksFileDownloadIcon = createHugeIcon(Download05Icon);

export function downloadWorkspaceFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function worksFilePreviewMode(entry: WorksFile) {
  if (entry.kind !== "file" || entry.trashedAt) return undefined;
  if (entry.mimeType === "application/pdf") return "pdf";
  if (entry.mimeType && /^(image\/(png|jpeg|gif|webp|svg\+xml|avif|bmp))$/.test(entry.mimeType)) return "image";
  if (/\.md$/i.test(entry.name)) return "markdown";
  if (/\.(csv|tsv)$/i.test(entry.name)) return "table";
  if (entry.mimeType?.startsWith("text/") || worksFileType(entry) === "code") return "text";
}

function readPreviewRows(text: string, separator: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = text.startsWith("\ufeff") ? 1 : 0; i < text.length && rows.length < 81; i++) {
    const char = text[i];
    if (char === '"' && (quoted || !value)) {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (char === "\n" || char === "\r" || char === separator)) {
      row.push(value);
      value = "";
      if (char !== separator) {
        rows.push(row);
        row = [];
        if (char === "\r" && text[i + 1] === "\n") i++;
      }
    } else value += char;
  }
  if (value || row.length) rows.push([...row, value]);
  return rows;
}

function DelimitedFilePreview({ content, filename }: { content: string; filename: string }) {
  const [header, ...rows] = readPreviewRows(content, /\.tsv$/i.test(filename) ? "\t" : ",");
  if (!header) return <p className="text-body text-fg-muted">此表格为空。</p>;
  const columns = header.slice(0, 20);
  return <div className="min-w-0 overflow-x-auto">
    <Table aria-label="表格预览">
      <TableHeader><TableRow>{columns.map((title, index) => <TableHead key={index}>{title || `列 ${index + 1}`}</TableHead>)}</TableRow></TableHeader>
      <TableBody>{rows.map((row, index) => <TableRow key={index}>
        {columns.map((_, column) => <TableCell key={column} className="max-w-60 whitespace-normal break-words">{row[column] ?? ""}</TableCell>)}
      </TableRow>)}</TableBody>
    </Table>
    {(rows.length >= 80 || header.length > 20) && <p className="mt-3 text-label text-fg-muted">预览显示前 80 行和前 20 列。</p>}
  </div>;
}

function FileImagePreview({ file }: { file: File }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  if (!url) return null;
  return <div className="relative size-full min-h-64">
    <Image alt={file.name} src={url} unoptimized fill className="object-contain" />
  </div>;
}

export function FilePreviewContent({ entry, mode }: { entry: WorksFile; mode: NonNullable<ReturnType<typeof worksFilePreviewMode>> }) {
  const scope = useMockScope();
  const query = useQuery({
    queryKey: [...mockKey(scope, `${worksFilesPath}/${entry.id}/content`), entry.modifiedAt],
    queryFn: async ({ signal }) => {
      const file = await readWorksFile(scope, entry, signal);
      const text = mode === "markdown" || mode === "table" || mode === "text" ? await file.slice(0, maxTextPreviewBytes).text() : undefined;
      return { file, text };
    },
  });
  const { file, text } = query.data ?? {};

  return <section aria-label="文件内容" className="flex h-full min-h-0 min-w-0 flex-col overflow-auto p-4">
    {query.isPending || query.error ? <WorkspaceLoadState error={query.error} loadingLabel="正在加载文件…" onRetry={() => void query.refetch()} />
      : file && mode === "image" ? <FileImagePreview key={entry.id} file={file} />
      : file && mode === "pdf" ? <WorksFilePdf key={`${entry.id}:${entry.modifiedAt}`} file={file} />
      : mode === "markdown" && text !== undefined ? <Markdown text={text} components={markdownComponents} codeVariant="plain" />
      : mode === "table" && text !== undefined ? <DelimitedFilePreview filename={entry.name} content={text} />
      : text !== undefined ? <CodeBlock file={{ name: entry.name, contents: text }} options={{ overflow: "wrap" }} /> : null}
    {file && text !== undefined && file.size > maxTextPreviewBytes && <p className="mt-3 text-label text-fg-muted">预览显示前 256 KB。完整内容可下载查看。</p>}
  </section>;
}

export type WorksFileDetailTab = "preview" | "details";

export function WorksFileDetailsPanel({ item, folder, tab, onTabChange, onClose, focusClose, onDownload, onArchive, onSend, onOpenSession }: {
  item?: WorksFileItem;
  folder?: { path: string; folders: number; files: number };
  tab: WorksFileDetailTab;
  onTabChange: (tab: WorksFileDetailTab) => void;
  onClose: () => void;
  focusClose?: boolean;
  onDownload?: () => void;
  onArchive?: () => void;
  onSend?: () => void;
  onOpenSession?: () => void;
}) {
  const { "arrow-right": Arrow, x: Close } = useIcons();
  const entry = item?.data;
  const mode = entry ? worksFilePreviewMode(entry) : undefined;
  const path = folder?.path ?? item?.path;
  const modifiedAt = entry?.modifiedAt ?? item?.modifiedAt;
  const details = item ? [
    ["位置", displayValue(path)],
    ...(folder ? [["类型", "文件夹"], ["内容", `${folder.folders} 个文件夹，${folder.files} 个文件`]] : [["大小", formatWorksFileSize(item.size)]]),
    ...(modifiedAt ? [["更新时间", formatWorksFileTime(modifiedAt)]] : []),
    ...(entry?.trashedAt ? [["删除时间", formatWorksFileTime(entry.trashedAt)]] : []),
    ...(entry?.createdBy ? [["创建者", entry.createdBy]] : []),
    ...(entry?.origin ? [["来源智能体", entry.origin.agentName]] : []),
    ...(entry?.origin && entry.space === "shared" ? [["来源路径", entry.origin.path]] : []),
    ...(entry?.origin?.session ? [["来源会话", entry.origin.session.title]] : []),
  ] : [];
  const information = <section aria-label={folder ? "文件夹信息" : "文件信息"} className="min-h-0 flex-1 overflow-y-auto p-4">
    {!mode && onDownload && <p className="mb-3 text-label text-fg-muted">此文件可下载后查看。</p>}
    <DetailList>
      {details.map(([label, value]) => <DetailListItem key={label} className="gap-2">
        <DetailListLabel>{label}</DetailListLabel><DetailListValue className="break-all">{value}</DetailListValue>
      </DetailListItem>)}
    </DetailList>
    {onOpenSession && <Button size="sm" variant="tertiary" trailingIcon={Arrow} className="mt-3" onClick={onOpenSession}>打开来源会话</Button>}
  </section>;

  return <div className="flex size-full min-h-0 min-w-0 flex-col bg-surface-floating">
    <header className="flex shrink-0 items-center gap-2.5 border-b border-border px-4 py-2">
      {item && <FileItemVisual item={item} view="list" pending={false} selected={false} />}
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-body font-medium" title={item?.name}>{item?.name ?? "文件详情"}</h2>
        {path && <p className="truncate text-label text-fg-muted" title={path}>{path}</p>}
      </div>
      {onDownload && <Tooltip content="下载文件" side="bottom">
        <Button type="button" size="sm" variant="ghost" iconOnly aria-label="下载文件" onClick={onDownload}>
          <WorksFileDownloadIcon aria-hidden />
        </Button>
      </Tooltip>}
      <Tooltip content="关闭文件详情" side="bottom">
        <Button type="button" size="sm" variant="ghost" iconOnly autoFocus={focusClose} aria-label="关闭文件详情" onClick={onClose}>
          <Close aria-hidden />
        </Button>
      </Tooltip>
    </header>
    {mode && entry ? <Tabs value={tab} onValueChange={(value) => onTabChange(value === "details" ? "details" : "preview")} variant="underline" color="default"
      className="flex min-h-0 flex-1 flex-col">
      <TabsList aria-label="文件详情页签" className="mx-0 mb-0 mt-0 shrink-0 self-stretch px-2">
        <TabItem value="preview" label="预览" />
        <TabItem value="details" label="详情" />
      </TabsList>
      <TabPanel value="preview" className="min-h-0 flex-1 overflow-hidden"><FilePreviewContent entry={entry} mode={mode} /></TabPanel>
      <TabPanel value="details" className="flex min-h-0 flex-1 flex-col overflow-hidden">{information}</TabPanel>
    </Tabs> : item ? information : <div className="grid min-h-0 flex-1 place-items-center p-4">
      <Empty scope="inline" density="compact" reason="first-use"><EmptyHeader><EmptyDescription>选择单个文件或文件夹查看详情。</EmptyDescription></EmptyHeader></Empty>
    </div>}
    {(onArchive || onSend) && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border px-4 py-2">
        {onArchive && <Button size="sm" variant="tertiary" onClick={onArchive}>保存到共享网盘</Button>}
        {onSend && <Button size="sm" onClick={onSend}>用智能体处理</Button>}
    </div>}
  </div>;
}
