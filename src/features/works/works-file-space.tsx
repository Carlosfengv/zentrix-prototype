"use client";

import { displayValue } from "@/lib/display-value";
import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileItemVisual, FileManager, type FileManagerColumn, type FileManagerSort, type FileManagerView } from "@/components/blocks/file-manager-01";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { PageAside } from "@/components/ui/page-layout";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { MockScopeProvider, mockKey, useMockRecord, useMockScope } from "@/lib/api/hooks";
import { changeWorksFiles, readWorksFile, uploadWorksFiles, worksFilesPath, type WorksFile, type WorksFileCommand, type WorksFileSpace } from "@/lib/api/works-files";
import { defaultIcons, useIcons } from "@/lib/icon-context";
import { cn } from "@/lib/utils";
import { WorkspaceLoadState, WorkspaceSurface } from "../workspace/zentrix-workspace-views";
import type { WorksSessionSummary } from "./use-works-session";
import { WorksAgentAvatar } from "./works-agent-avatar";
import { WorksFileContextMenu, WorksFileMenu, WorksFileOperationDialog, type FileContextMenu, type FileMenuAction, type FileOperation } from "./works-file-actions";
import { buildWorksFileItems, fileTypeFilters, formatWorksFileSize, formatWorksFileTime, worksFileTrail, worksFileType, worksFileViews, type WorksFileItem, type WorksFileView } from "./works-file-display";
import { downloadWorkspaceFile, WorksFileDetailsPanel, WorksFileDownloadIcon, worksFilePreviewMode, type WorksFileDetailTab } from "./works-file-preview";
import { fileItemSelector, handleWorksFileBrowseKey, useWorksFileListHeader, WorksFileSelectAll, WorksFileSelectionCheckbox, worksFileItemId } from "./works-file-selection";
import { worksTabIcons } from "./works-tab-icons";

const emptySpace: WorksFileSpace = { entries: [], agents: [] };
const defaultSort: FileManagerSort = { field: "modifiedAt", direction: "desc" };
const minDetailWidth = 320;
const directoryColumnWidth = 240;
const detailDividerWidth = 1;
const detailWidthsStorageKey = "zentrix-prototype.works-file-detail-widths";
const columnStyles = "[&_[role=group]]:min-w-0 [&_[role=group]+.absolute]:pointer-events-none";
const columnDetailsStyles = "[&_[role=group]>aside]:min-w-[min(100%,20rem)] [&_[role=group]>aside]:flex-1 [&_[role=group]>aside]:overflow-hidden [&_[role=group]>aside]:p-0";
const listStyles = [
  "[&_[role=row][aria-expanded]>[role=gridcell]>[role=button]]:text-inherit",
  "[&_[role=row][aria-expanded]:focus-visible>[role=gridcell]:first-child>span.truncate]:text-inherit",
  "[&_[role=treegrid]>div:first-child]:relative",
  "[&_[role=treegrid]>div:first-child>button:first-child]:pl-7",
  "[&_[role=row]>[role=gridcell]:first-child]:pl-7",
  "[&_[role=row]:focus-visible:not(:has([data-works-file-detail-active]))]:bg-hover",
  "[&_[role=row]:focus-visible]:text-fg-default",
  "[&_[role=row]:has([data-works-file-detail-active])]:bg-brand/10",
  "[&_[role=row]:is(:hover,:focus-visible)_[data-works-file-checkbox]]:pointer-events-auto",
  "[&_[role=row]:is(:hover,:focus-visible)_[data-works-file-checkbox]]:opacity-100",
].join(" ");
const gridStyles = [
  "[&_[role=gridcell]]:gap-1",
  "[&_[role=gridcell]>span:first-child]:h-13",
  "[&_[role=gridcell]>span:last-child]:shrink-0",
  "[&_[role=gridcell]>span:last-child]:font-normal",
  "[&_[role=gridcell]>span:last-child]:wrap-anywhere",
  "[&_button[role=gridcell]:has([data-works-file-detail-active])]:bg-brand/10",
].join(" ");
const sortOptions = [
  ["modifiedAt:desc", "最近更新"], ["modifiedAt:asc", "最早更新"], ["name:asc", "名称升序"], ["name:desc", "名称降序"],
  ["size:desc", "大小降序"], ["size:asc", "大小升序"],
] as const;
const emptyLabels: Record<WorksFileView, string> = {
  shared: "此文件夹为空。", agent: "此位置暂无智能体文件。", artifact: "当前工作空间暂无会话产物。",
  starred: "暂无加星标的文件。", trash: "回收站为空。",
};

function readDetailWidths(): Record<string, number> {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(detailWidthsStorageKey) ?? "null");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).filter(([, width]) =>
      typeof width === "number" && Number.isFinite(width) && width >= minDetailWidth));
  } catch {
    return {};
  }
}

function saveDetailWidth(key: string, width: number) {
  try {
    window.localStorage.setItem(detailWidthsStorageKey, JSON.stringify({ ...readDetailWidths(), [key]: width }));
  } catch {
    // The resizable group retains the width for this page even without storage.
  }
}

function reportError(error: unknown) {
  toast.error(error instanceof Error ? error.message : "文件操作失败，请重试。");
}

function FileSpaceTrail({ label, trail, onFolderOpen }: { label: string; trail: WorksFileItem[]; onFolderOpen: (id: string | null) => void }) {
  return <Breadcrumb aria-label="文件夹路径" className="min-w-0 flex-1">
    <BreadcrumbList>
      <BreadcrumbItem>{trail.length ? <BreadcrumbLink render={<button type="button" onClick={() => onFolderOpen(null)} />}>{label}</BreadcrumbLink>
        : <BreadcrumbPage>{label}</BreadcrumbPage>}</BreadcrumbItem>
      {trail.map(({ id, name }, index) => <Fragment key={id}>
        <BreadcrumbSeparator />
        <BreadcrumbItem>{index === trail.length - 1 ? <BreadcrumbPage title={name}>{name}</BreadcrumbPage>
          : <BreadcrumbLink className="truncate" title={name} render={<button type="button" onClick={() => onFolderOpen(id)} />}>{name}</BreadcrumbLink>}</BreadcrumbItem>
      </Fragment>)}
    </BreadcrumbList>
  </Breadcrumb>;
}

type FileMutation = WorksFileCommand | { action: "upload"; folderId: string | null; files: File[] };

type FileSpaceProps = {
  canWrite: boolean;
  onOpenSession: (session: WorksSessionSummary) => void;
  onUseFiles: (agentId: string, files: File[]) => Promise<void>;
};

export function WorksFileSpacePage(props: FileSpaceProps) {
  return <WorksFileBrowser fileSpace={props} />;
}

export function WorksAgentFolder({ agentId, workspaceId }: { agentId: string; workspaceId: string }) {
  return <MockScopeProvider value={{ workspaceId }}>
    <WorksFileBrowser key={agentId} agentId={agentId} />
  </MockScopeProvider>;
}

function WorksFileBrowser({ fileSpace, agentId }: { fileSpace: FileSpaceProps; agentId?: never } | { fileSpace?: never; agentId: string }) {
  const icons = useIcons();
  const Search = icons.search;
  const Star = icons.star;
  const Upload = icons.upload;
  const Close = icons.x;
  const scope = useMockScope();
  const query = useMockRecord<WorksFileSpace>(worksFilesPath);
  const client = useQueryClient();
  const data = query.data ?? emptySpace;
  const editable = Boolean(fileSpace?.canWrite) && scope.scenario !== "readonly";
  const canSend = editable && data.agents.some((agent) => agent.status === "running");
  const [spaceView, setSpaceView] = useState<WorksFileView>("shared");
  const view = agentId ? "agent" : spaceView;
  const [layout, setLayout] = useState<FileManagerView>();
  const [folderId, setFolderId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState(() => new Set<string>());
  const [columnSelectionIds, setColumnSelectionIds] = useState<string[]>([]);
  const [activeItemId, setActiveItemId] = useState<string>();
  const [hoveredGridItem, setHoveredGridItem] = useState<string>();
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const [agent, setAgent] = useState("all");
  const [sort, setSort] = useState<FileManagerSort>(defaultSort);
  const [panelTab, setPanelTab] = useState<WorksFileDetailTab>();
  const [operation, setOperation] = useState<FileOperation>();
  const [contextMenu, setContextMenu] = useState<FileContextMenu>();
  const [dragging, setDragging] = useState(false);
  const [width, setWidth] = useState(1000);
  const [listWidth, setListWidth] = useState(1000);
  const [restoredDetailWidths, setRestoredDetailWidths] = useState<Record<string, number>>({});
  const fileLayoutId = useId();
  const area = useRef<HTMLDivElement>(null);
  const fileList = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => setRestoredDetailWidths(readDetailWidths()), []);

  useEffect(() => {
    const node = area.current;
    const list = fileList.current;
    if (!node || !list) return;
    const update = () => {
      if (node.clientWidth) setWidth(node.clientWidth);
      if (list.clientWidth) setListWidth(list.clientWidth);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  const items = useMemo(() => buildWorksFileItems(data, view, agentId), [data, view, agentId]);
  const index = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const folders = useMemo(() => data.entries.filter((item) => item.space === "shared" && item.kind === "folder" && !item.trashedAt)
    .sort((left, right) => left.path.localeCompare(right.path, "zh-CN")), [data.entries]);
  const currentFolderId = folderId && index.has(folderId) ? folderId : null;
  const term = search.trim().toLowerCase();
  const filtering = Boolean(term || type !== "all" || view === "artifact" && agent !== "all");
  const shown = useMemo(() => filtering ? items.filter((item) => {
    const file = item.data;
    return (type === "all" || worksFileType(item) === type) && (agent === "all" || file?.origin?.agentId === agent) &&
      (!term || `${item.name} ${item.path ?? ""} ${file?.origin?.agentName ?? ""} ${file?.origin?.session?.title ?? ""}`.toLowerCase().includes(term));
  }).map((item) => ({ ...item, parentId: null })) : items, [agent, filtering, items, term, type]);
  const shownIndex = useMemo(() => new Map(shown.map((item) => [item.id, item])), [shown]);
  const listRoot = filtering ? null : currentFolderId;
  const visibleCount = shown.filter((item) => item.parentId === listRoot).length;
  const layoutMode = layout ?? (width < 400 ? "icon" : "list");
  const { header: listHeader, expanded } = useWorksFileListHeader(fileList, layoutMode === "list" && !query.isPending && !query.error, view);
  const listSelectableIds = useMemo(() => {
    if (layoutMode !== "list") return [];
    return shown.filter((item) => {
      if (item.disabled) return false;
      let parentId = item.parentId;
      while (parentId !== listRoot) {
        const parent = parentId ? shownIndex.get(parentId) : undefined;
        if (!parent || !expanded.has(parent.id)) return false;
        parentId = parent.parentId;
      }
      return true;
    }).map(({ id }) => id);
  }, [expanded, layoutMode, listRoot, shown, shownIndex]);
  const checkedListCount = listSelectableIds.filter((id) => checkedIds.has(id)).length;
  const selectedIds = layoutMode === "column" ? columnSelectionIds : [...checkedIds];
  const selected = selectedIds.flatMap((id) => shownIndex.get(id) ?? []);
  const selectedFiles = selected.flatMap((item) => item.data ?? []);
  const title = agentId ? "智能体工作目录" : worksFileViews.find(({ id }) => id === view)?.label ?? "共享网盘";
  const wide = width >= 640;
  const keepDetailsOpen = layoutMode !== "column" && wide;
  const openPreviewOnClick = layoutMode !== "icon" || !wide;
  const browseColumns = layoutMode === "column" && !filtering && (view === "shared" || view === "agent");
  const singleSelection = selected.length === 1 ? selected[0] : undefined;
  const folderInView = !filtering && currentFolderId ? index.get(currentFolderId) : undefined;
  const activeItem = activeItemId ? shownIndex.get(activeItemId) : undefined;
  const detailSelection = layoutMode === "column" ? (singleSelection?.kind === "file" ? singleSelection : undefined) : activeItem ?? folderInView;
  const detailItem = panelTab ? detailSelection : undefined;
  const detailEntry = detailItem?.kind === "file" ? detailItem.data : undefined;
  const detailsFileId = detailEntry?.id;
  const showDetails = Boolean(panelTab && (detailItem || keepDetailsOpen));
  const resizableDetails = wide && showDetails;
  const inlineColumnDetails = layoutMode === "column" && !wide && showDetails;
  const detailsOnly = layoutMode !== "column" && !wide && showDetails;
  const folderTrail = worksFileTrail(index, currentFolderId);
  const directoryColumns = filtering ? 1 : folderTrail.length + 1;
  const detailWidthKey = layoutMode === "column" ? `column-${directoryColumns}` : "sidebar";
  const detailPanelId = `${fileLayoutId}-details-${detailWidthKey}`;
  const minBrowserWidth = layoutMode === "column" ? directoryColumnWidth : 312;
  const availableWidth = width - detailDividerWidth;
  const defaultDetailWidth = layoutMode === "column" ? Math.max(minDetailWidth, availableWidth - directoryColumns * directoryColumnWidth)
    : Math.min(704, Math.max(minDetailWidth, width * 0.44));
  const initialDetailWidth = Math.min(availableWidth - minBrowserWidth, restoredDetailWidths[detailWidthKey] ?? defaultDetailWidth);
  const canOrganize = editable && (view === "shared" || view === "starred");
  const canUpload = editable && view === "shared" && !query.isPending && !query.error;

  useLayoutEffect(() => {
    if (layoutMode !== "column" || contextMenu) return;
    const strip = fileList.current?.querySelector<HTMLElement>('[data-slot="file-manager"] [role="group"]');
    const pane = strip?.querySelector<HTMLElement>(inlineColumnDetails ? ":scope > aside" : ":scope > section:last-of-type");
    if (!strip || !pane) return;
    const viewport = strip.getBoundingClientRect();
    const column = pane.getBoundingClientRect();
    const left = column.left - viewport.left;
    const visibleWidth = Math.min(column.width, strip.clientWidth);
    if (left < 0) strip.scrollLeft += left;
    else if (left + visibleWidth > strip.clientWidth) strip.scrollLeft += left + visibleWidth - strip.clientWidth;
  }, [contextMenu, currentFolderId, detailsFileId, filtering, inlineColumnDetails, layoutMode, listWidth, width]);

  const { mutateAsync, isPending: saving, variables } = useMutation({
    mutationFn: (action: FileMutation) => action.action === "upload"
      ? uploadWorksFiles(scope, action.folderId, action.files) : changeWorksFiles(scope, action),
    onSuccess: () => client.invalidateQueries({ queryKey: mockKey(scope, worksFilesPath), exact: true }),
  });

  function clearSelection() {
    setCheckedIds(new Set());
    setColumnSelectionIds([]);
  }

  function setItemsChecked(ids: string[], checked: boolean) {
    setCheckedIds((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function trackGridHover(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "touch" || !(event.target instanceof Element)) return;
    const checkbox = event.target.closest<HTMLElement>("[data-works-file-checkbox]");
    const icon = event.target.closest('button[role="gridcell"]')?.querySelector<HTMLElement>("[data-works-file-item]");
    setHoveredGridItem(checkbox?.dataset.worksFileCheckbox ?? icon?.dataset.worksFileItem);
  }

  function closeFilePanel() {
    const id = detailSelection?.id;
    setPanelTab(undefined);
    if (!id) return;
    requestAnimationFrame(() => {
      const item = Array.from(fileList.current?.querySelectorAll<HTMLElement>("[data-works-file-item]") ?? [])
        .find((node) => node.dataset.worksFileItem === id);
      item?.closest<HTMLElement>(fileItemSelector)?.focus({ preventScroll: true });
    });
  }

  function goTo(nextView: WorksFileView, nextFolder: string | null = null) {
    if (fileSpace) setSpaceView(nextView);
    setFolderId(nextFolder);
    setSearch("");
    setType("all");
    setAgent("all");
    clearSelection();
    setActiveItemId(undefined);
    setContextMenu(undefined);
    setDragging(false);
  }

  function selectColumnItems(ids: string[], entries: WorksFileItem[], tab: WorksFileDetailTab | null = "preview") {
    setColumnSelectionIds(ids);
    const item = entries.length === 1 ? entries[0] : undefined;
    setActiveItemId(item?.id);
    if (item?.kind === "file" && item.data && tab) setPanelTab(tab);
    if (!browseColumns || !item) return;
    const nextFolderId = item.kind === "folder" ? item.id : item.parentId;
    if (nextFolderId !== currentFolderId) {
      setFolderId(nextFolderId);
      setCheckedIds(new Set());
    }
  }

  function showFileItem(item: WorksFileItem, tab: WorksFileDetailTab | null) {
    if (layoutMode === "column") {
      selectColumnItems([item.id], [item], tab);
      return;
    }
    setActiveItemId(item.id);
    if (item.kind === "file" && item.data && tab) setPanelTab(tab);
  }

  function browseItem(event: MouseEvent<HTMLDivElement>) {
    if (!(event.target instanceof Element)) return;
    const row = event.target.closest(fileItemSelector);
    if (!row || !event.currentTarget.contains(row)) return;
    const id = worksFileItemId(row);
    const item = id ? shownIndex.get(id) : undefined;
    if (item && !item.disabled) showFileItem(item, openPreviewOnClick ? "preview" : null);
  }

  function openItem(item: WorksFileItem) {
    if (item.disabled) return;
    if (item.kind === "file" || browseColumns) showFileItem(item, "preview");
    else if (view !== "trash") goTo(view === "starred" ? "shared" : view, item.id);
  }

  async function change(command: WorksFileCommand, message: string) {
    await mutateAsync(command);
    toast.success(message);
    if ("ids" in command) {
      setItemsChecked(command.ids, false);
      setColumnSelectionIds((current) => current.filter((id) => !command.ids.includes(id)));
      setActiveItemId((current) => current && command.ids.includes(current) ? undefined : current);
    }
  }

  const quickChange = (command: WorksFileCommand, message: string) => { void change(command, message).catch(reportError); };

  async function upload(files: File[]) {
    if (!canUpload || saving || !files.length) return;
    try {
      await mutateAsync({ action: "upload", folderId: currentFolderId, files });
      toast.success(`已上传 ${files.length} 个文件`);
    } catch (error) { reportError(error); }
  }

  function onDragOver(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    if (!canUpload || saving) {
      event.dataTransfer.dropEffect = "none";
      return;
    }
    event.dataTransfer.dropEffect = "copy";
    setDragging(true);
  }

  function download(entry: WorksFile) {
    void readWorksFile(scope, entry).then(downloadWorkspaceFile).catch(reportError);
  }

  function openOrigin(entry: WorksFile) {
    if (!entry.origin?.session) return;
    fileSpace?.onOpenSession(entry.origin.session);
  }

  function startOperation(next: FileOperation) {
    setOperation(next);
  }

  async function submitOperation(value: string | null) {
    if (!operation || !fileSpace) return;
    switch (operation.kind) {
      case "create":
        await change({ action: "createFolder", name: value!, parentId: operation.parentId }, "已新建文件夹");
        break;
      case "rename":
        await change({ action: "rename", name: value!, id: operation.entry.id }, "已重命名");
        break;
      case "move":
        await change({ action: "move", ids: operation.entries.map(({ id }) => id), parentId: value }, "已移动所选文件");
        break;
      case "archive":
        await change({ action: "archive", id: operation.entry.id, parentId: value }, "副本已保存到共享网盘");
        break;
      case "send": {
        const file = await readWorksFile(scope, operation.entry);
        await fileSpace.onUseFiles(value!, [file]);
        break;
      }
    }
  }

  function actionsFor(item: WorksFileItem): FileMenuAction[] {
    const file = item.data;
    const actions: FileMenuAction[] = [];
    if (item.kind === "file" && file) {
      if (worksFilePreviewMode(file)) actions.push({ label: "预览", icon: icons["file-text"], run: () => openItem(item) });
      actions.push({ label: "查看详情", icon: icons.info, run: () => showFileItem(item, "details") });
    }
    if (view === "trash") {
      if (editable && file) actions.push({ label: "恢复", icon: icons["rotate-ccw"], run: () => quickChange({ action: "restore", ids: [file.id] }, "已恢复文件") });
      return actions;
    }
    if (item.kind === "folder") actions.push({ label: "打开文件夹", icon: icons.folder, run: () => openItem(item) });
    if (!file) return actions;
    if (item.kind === "file") {
      actions.push({ label: "下载", icon: WorksFileDownloadIcon, run: () => download(file) });
      if (file.origin?.session) actions.push({ label: "打开来源会话", icon: icons["message-circle"], run: () => openOrigin(file) });
      if (canSend) actions.push({ label: "用智能体处理", icon: icons.chip, run: () => startOperation({ kind: "send", entry: file }) });
      if (editable && file.space !== "shared") actions.push({ label: "保存到共享网盘", icon: icons.folder, run: () => startOperation({ kind: "archive", entry: file }) });
    }
    if (editable) actions.push({ label: file.starred ? "取消星标" : "加星标", icon: Star,
      run: () => quickChange({ action: "star", id: file.id, starred: !file.starred }, file.starred ? "已取消星标" : "已加星标") });
    if (canOrganize && file.space === "shared") actions.push(
      { label: "重命名", icon: icons.pencil, run: () => startOperation({ kind: "rename", entry: file }) },
      { label: "移动到文件夹", icon: icons["corner-down-right"], run: () => startOperation({ kind: "move", entries: [file] }) },
      { label: "移入回收站", icon: icons.trash, danger: true, run: () => quickChange({ action: "trash", ids: [file.id] }, "已移入回收站") },
    );
    return actions;
  }

  const batchActions: FileMenuAction[] = [];
  if (selectedFiles.length && editable && view === "trash") batchActions.push({
    label: "恢复所选", icon: icons["rotate-ccw"],
    run: () => quickChange({ action: "restore", ids: selectedFiles.map(({ id }) => id) }, "已恢复所选文件"),
  });
  if (selected.length > 1 && selected.length === selectedFiles.length && canOrganize && selectedFiles.every((file) => file.space === "shared")) batchActions.push(
    { label: "移动所选", icon: icons["corner-down-right"], run: () => startOperation({ kind: "move", entries: selectedFiles }) },
    { label: "移入回收站", icon: icons.trash, danger: true,
      run: () => quickChange({ action: "trash", ids: selectedFiles.map(({ id }) => id) }, "已移入回收站") },
  );

  function showContextMenu(event: MouseEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>) {
    if (saving || !(event.target instanceof Element)) return;
    const target = event.target.closest<HTMLElement>(fileItemSelector);
    if (!target || !event.currentTarget.contains(target)) return;
    const id = worksFileItemId(target);
    const item = id ? shownIndex.get(id) : undefined;
    if (!item) return;
    const useBatch = selected.length > 1 && selectedIds.includes(item.id) && batchActions.length > 0;
    const actions = useBatch ? batchActions : actionsFor(item);
    if (!actions.length) return;
    event.preventDefault();
    if (layoutMode === "column" && !useBatch && singleSelection?.id !== item.id) {
      if (item.kind === "file") selectColumnItems([item.id], [item], null);
      else setColumnSelectionIds([item.id]);
    }
    const bounds = target.getBoundingClientRect();
    const position = "clientX" in event ? { x: event.clientX, y: event.clientY } : { x: bounds.left + 12, y: bounds.bottom };
    setContextMenu({ ...position, target, actions });
  }

  const columns: FileManagerColumn<WorksFile>[] = [{ id: "name", label: "名称", sortable: true, value: (item) => item.name }];
  if (listWidth >= 700) columns.push({
    id: "source", label: view === "artifact" ? "来源" : filtering || view === "starred" || view === "trash" ? "位置" : "创建者",
    sortable: false, width: "minmax(9rem,1fr)", value: ({ data: file }) => {
      const source = file?.origin;
      const label = view === "artifact" ? [source?.agentName, source?.session?.title].filter(Boolean).join(" · ")
        : filtering || view === "starred" || view === "trash" ? file?.path : file?.createdBy ?? source?.agentName;
      return <span className="inline-flex max-w-full items-center gap-2" title={label}>
        {file?.starred && view !== "trash" && <Star size={14} className="shrink-0" aria-label="已加星标" />}
        <span className="truncate">{displayValue(label)}</span>
      </span>;
    },
  });
  if (listWidth >= 520) columns.push({ id: "modifiedAt", label: view === "trash" ? "删除时间" : "更新时间", sortable: true, width: "9rem", value: (item) => formatWorksFileTime(item.modifiedAt) });
  if (listWidth >= 700) columns.push({ id: "size", label: "大小", sortable: true, width: "5rem", value: (item) => formatWorksFileSize(item.size) });
  columns.push({ id: "actions", label: "操作", sortable: false, width: "3rem", value: (item) => <WorksFileMenu label={`${item.name} 更多操作`} actions={actionsFor(item)}
    disabled={saving} triggerClassName="text-inherit hover:text-inherit" /> });

  let folderDetails;
  if (detailItem?.kind === "folder") {
    const children = view === "agent" ? items.filter(({ parentId }) => parentId === detailItem.id) : data.entries.filter(({ parentId, trashedAt }) =>
      parentId === detailItem.id && Boolean(trashedAt) === Boolean(detailItem.data?.trashedAt));
    const folders = children.filter(({ kind }) => kind === "folder").length;
    folderDetails = {
      path: detailItem.path ?? `/${worksFileTrail(index, detailItem.id).map(({ name }) => name).join("/")}`,
      folders,
      files: children.length - folders,
    };
  }
  const fileDetails = panelTab && showDetails ?
    <WorksFileDetailsPanel key={detailItem?.id ?? "empty"} item={detailItem} folder={folderDetails} tab={panelTab}
      onTabChange={setPanelTab} onClose={closeFilePanel} focusClose={detailsOnly}
      onDownload={detailEntry && !detailEntry.trashedAt ? () => download(detailEntry) : undefined}
      onArchive={editable && detailEntry && !detailEntry.trashedAt && detailEntry.space !== "shared" ? () => startOperation({ kind: "archive", entry: detailEntry }) : undefined}
      onSend={canSend && detailEntry && !detailEntry.trashedAt ? () => startOperation({ kind: "send", entry: detailEntry }) : undefined}
      onOpenSession={detailEntry?.origin?.session ? () => openOrigin(detailEntry) : undefined} /> : undefined;
  const showFolderInfo = singleSelection?.kind === "folder" && !browseColumns;

  const content = <>
    <div className="shrink-0 border-b border-border px-3 py-2.5 sm:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <InputGroup size="md" className="min-w-0 flex-1 basis-42 @min-[640px]/files:max-w-68">
          <InputGroupAddon><Search aria-hidden size={16} /></InputGroupAddon>
          <InputGroupInput aria-label="搜索文件" placeholder={`搜索${title}`} value={search} onChange={(event) => { setSearch(event.target.value); clearSelection(); }} />
        </InputGroup>
        <Select size="md" value={type} onValueChange={(value) => { setType(value); clearSelection(); }}>
          <SelectTrigger aria-label="按文件类型筛选" className="min-w-28 @min-[640px]/files:min-w-40" />
          <SelectContent>{fileTypeFilters.map(({ id, label }) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent>
        </Select>
        {view === "artifact" && <Select size="md" value={agent} onValueChange={(value) => { setAgent(value); clearSelection(); }}>
          <SelectTrigger aria-label="筛选产物智能体" className="min-w-28 max-w-42 @min-[640px]/files:min-w-40" />
          <SelectContent><SelectItem value="all">全部智能体</SelectItem>
            {data.agents.map(({ id, name }) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
        </Select>}
        <Select size="md" value={`${sort.field}:${sort.direction}`} onValueChange={(value) => {
          const [field, direction] = value.split(":") as [string, FileManagerSort["direction"]];
          setSort({ field, direction });
        }}>
          <SelectTrigger aria-label="排序文件" className="min-w-28 @min-[640px]/files:min-w-40" />
          <SelectContent>{sortOptions.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
        </Select>
        <Tabs value={layoutMode} onValueChange={(value) => {
          if (value === "column") setColumnSelectionIds(activeItem ? [activeItem.id] : []);
          setLayout(value as FileManagerView);
        }} variant="segment" color="neutral" className="ml-auto shrink-0">
          <TabsList aria-label="文件布局" labelVisibility="active" className="mx-0 my-0">
            <TabItem value="list" label="列表" icon={defaultIcons.list} />
            <TabItem value="icon" label="网格" icon={defaultIcons.grid} />
            <TabItem value="column" label="分栏" icon={defaultIcons["layout-columns"]} />
          </TabsList>
        </Tabs>
      </div>
    </div>
    <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-2 border-b border-border px-3 py-1.5 sm:px-4">
      {selected.length === 0 ? <>
        <FileSpaceTrail label={title} trail={folderTrail} onFolderOpen={(id) => goTo(view, id)} />
        {!query.isPending && !query.error && <span className="shrink-0 whitespace-nowrap text-right text-label text-fg-muted">{filtering ? `找到 ${visibleCount} 项` : `${visibleCount} 项`}</span>}
      </> : <>
        <span role="status" className="pr-2 text-label text-fg-muted">已选 {selected.length} 项</span>
        {selected.length === 1 && view !== "trash" && (
          <WorksFileMenu label="所选文件更多操作" actions={actionsFor(selected[0])} disabled={saving} />
        )}
        {batchActions.map(({ label, icon, run }) => <Button key={label} size="xs" variant="tertiary" leadingIcon={view === "trash" ? icon : undefined}
          disabled={saving} onClick={run}>{label}</Button>)}
        <Tooltip content="清除选择" side="bottom">
          <Button type="button" size="xs" variant="ghost" iconOnly aria-label="清除选择" onClick={clearSelection}><Close aria-hidden /></Button>
        </Tooltip>
      </>}
    </div>
    <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
      <ResizablePanelGroup orientation="horizontal" className="min-h-0 flex-1" onLayoutChanged={(sizes, { isUserInteraction }) => {
        const detailShare = sizes[detailPanelId];
        if (isUserInteraction && resizableDetails && detailShare > 0) {
          saveDetailWidth(detailWidthKey, Math.max(minDetailWidth, Math.round(availableWidth * detailShare / 100)));
        }
      }}>
        <ResizablePanel id={`${fileLayoutId}-files`} minSize={resizableDetails ? minBrowserWidth : undefined}
          className="flex" style={{ overflow: "hidden" }}>
          <div ref={fileList} className={cn("relative min-h-0 min-w-0 flex-1 overflow-hidden", detailsOnly && "invisible")} inert={detailsOnly || undefined}
            onClick={layoutMode === "column" ? undefined : browseItem}
            onKeyDownCapture={layoutMode === "column" ? undefined : (event) => handleWorksFileBrowseKey(event, (id) => {
              const item = shownIndex.get(id);
              if (item) openItem(item);
            })}
            onPointerOver={layoutMode === "icon" ? trackGridHover : undefined}
            onPointerLeave={layoutMode === "icon" ? () => setHoveredGridItem(undefined) : undefined}
            onContextMenu={showContextMenu} onKeyDown={(event) => {
              if (event.key === "ContextMenu" || event.shiftKey && event.key === "F10") showContextMenu(event);
            }} onDragOver={onDragOver} onDragLeave={(event) => {
              if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
            }} onDrop={(event) => {
              if (!event.dataTransfer.files.length) return;
              event.preventDefault();
              setDragging(false);
              if (!canUpload) return;
              void upload(Array.from(event.dataTransfer.files));
            }}>
            <FileManager key={view} items={shown} columns={columns} showToolbar={false} view={layoutMode} currentFolderId={listRoot}
              className={cn(layoutMode === "list" && listStyles, layoutMode === "icon" && gridStyles, layoutMode === "column" && columnStyles,
                layoutMode === "column" && (inlineColumnDetails ? columnDetailsStyles : !showFolderInfo && "[&_[role=group]>aside]:hidden"))}
              selectionMode={layoutMode === "column" ? "multiple" : "none"} selectedIds={layoutMode === "column" ? columnSelectionIds : []}
              onSelectionChange={layoutMode === "column" ? selectColumnItems : undefined} sort={sort} onSortChange={setSort}
              onOpen={openItem} loading={query.isPending} error={query.error?.message} renderErrorState={() => <div className="p-4"><WorkspaceLoadState error={query.error} onRetry={() => void query.refetch()} /></div>}
              labels={{ files: `${title}文件列表`, root: title, name: "名称", size: "大小", details: inlineColumnDetails ? "文件详情" : "文件信息", modified: "更新时间", loading: "正在加载文件…",
                emptyFolder: filtering ? "没有匹配的文件。" : emptyLabels[view] }}
              renderIcon={(item, state) => <span className="contents" data-works-file-item={item.id}
                data-works-file-detail-active={state.view !== "column" && item.id === detailItem?.id ? true : undefined}
                title={state.view === "icon" ? item.name : undefined}>
                {item.id.startsWith("agent-root:") && !item.parentId ? <WorksAgentAvatar name={item.name} size={state.view === "icon" ? "lg" : "sm"} />
                  : <FileItemVisual item={item} {...state} pending={false} />}
                {state.view !== "column" && <WorksFileSelectionCheckbox id={item.id} name={item.name} view={state.view} checked={checkedIds.has(item.id)}
                  revealed={selected.length > 0 || (state.view === "icon" && hoveredGridItem === item.id)} disabled={item.disabled}
                  onCheckedChange={(checked) => setItemsChecked([item.id], checked)} />}
              </span>}
              renderDetails={(item) => inlineColumnDetails ? fileDetails : <div className="space-y-2 text-body"><p className="break-words font-medium">{item.name}</p>
                <p className="break-all text-label text-fg-muted">{item.path ?? "文件夹"}</p>
              </div>}
            />
            {layoutMode === "list" && listHeader && <WorksFileSelectAll header={listHeader} disabled={listSelectableIds.length === 0}
              checked={checkedListCount === 0 ? false : checkedListCount === listSelectableIds.length ? true : "indeterminate"}
              onCheckedChange={(checked) => setItemsChecked(listSelectableIds, checked)} />}
            {dragging && <div className="pointer-events-none absolute inset-2 z-action grid place-items-center rounded-xl border-2 border-dashed border-focus-ring bg-surface-floating/90" role="status">
              <span className="flex items-center gap-2 text-title font-medium"><Upload aria-hidden /> 松开以上传到当前文件夹</span>
            </div>}
          </div>
        </ResizablePanel>
        {resizableDetails && <>
          <ResizableHandle aria-label="调整文件详情宽度" withHandle />
          <ResizablePanel key={detailPanelId} id={detailPanelId} defaultSize={initialDetailWidth} minSize={minDetailWidth}
            groupResizeBehavior="preserve-pixel-size" style={{ overflow: "hidden" }}>
            <PageAside aria-label="文件详情" className="h-full overflow-hidden">{fileDetails}</PageAside>
          </ResizablePanel>
        </>}
      </ResizablePanelGroup>
      {detailsOnly && <PageAside aria-label="文件详情" className="absolute inset-0 z-raised overflow-hidden bg-surface-floating">
        {fileDetails}
      </PageAside>}
    </div>
  </>;
  const browser = <>
    <div ref={area} className="@container/files flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      {fileSpace ? <Tabs value={view} onValueChange={(value) => goTo(value as WorksFileView)} className="flex min-h-0 min-w-0 flex-1 flex-col" variant="pill" color="default">
        <div className="flex min-w-0 shrink-0 border-b border-border px-3 py-1.5 sm:px-4">
          <TabsList aria-label="文件空间视图" className="w-max min-w-0 max-w-full overflow-x-auto scrollbar-hide">
            {worksFileViews.map(({ id, label, icon }) => <TabItem key={id} value={id} label={label} icon={worksTabIcons[icon]} className="shrink-0" />)}
          </TabsList>
        </div>
        <TabPanel value={view} className="flex min-h-0 min-w-0 flex-1 flex-col">{content}</TabPanel>
      </Tabs> : content}
    </div>
    {contextMenu && <WorksFileContextMenu menu={contextMenu} onClose={() => setContextMenu(undefined)} />}
    {operation && <WorksFileOperationDialog key={operation.kind} operation={operation} folders={folders} agents={data.agents} onSubmit={submitOperation} onClose={() => setOperation(undefined)} />}
  </>;

  return fileSpace ? <WorkspaceSurface title="文件空间" bodyClassName="flex flex-col overflow-hidden p-0" actions={canUpload && <div className="flex items-center gap-2">
    <input ref={fileInput} type="file" multiple className="hidden" aria-label="选择上传文件" onChange={(event) => {
      const files = Array.from(event.currentTarget.files ?? []);
      event.currentTarget.value = "";
      void upload(files);
    }} />
    <Button type="button" size="sm" variant="tertiary" leadingIcon={icons.plus} disabled={saving}
      onClick={() => startOperation({ kind: "create", parentId: currentFolderId })}>新建文件夹</Button>
    <Button type="button" size="sm" leadingIcon={Upload} loading={saving && variables?.action === "upload"} disabled={saving} onClick={() => fileInput.current?.click()}>上传文件</Button>
  </div>}>
    {browser}
  </WorkspaceSurface> : browser;
}
