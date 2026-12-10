import { EMPTY_VALUE } from "@/lib/display-value";
import type { FileManagerItem } from "@/components/blocks/file-manager-01";
import type { WorksFile, WorksFileSpace } from "@/lib/api/works-files";

export const worksFileViews = [
  { id: "shared", label: "共享网盘", icon: "folder" },
  { id: "agent", label: "智能体文件", icon: "chip" },
  { id: "artifact", label: "会话产物", icon: "file-text" },
  { id: "starred", label: "已加星标", icon: "star" },
  { id: "trash", label: "回收站", icon: "trash" },
] as const;
export type WorksFileView = (typeof worksFileViews)[number]["id"];
export type WorksFileItem = FileManagerItem<WorksFile>;

export const fileTypeFilters = [
  { id: "all", label: "全部类型" }, { id: "folder", label: "文件夹" }, { id: "document", label: "文档" },
  { id: "sheet", label: "表格" }, { id: "image", label: "图片" }, { id: "code", label: "代码与数据" }, { id: "other", label: "其他文件" },
] as const;

const dateTime = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
export const formatWorksFileTime = (time?: string | Date) => {
  const date = time ? new Date(time) : undefined;
  return date && Number.isFinite(date.getTime()) ? dateTime.format(date) : EMPTY_VALUE;
};

export function formatWorksFileSize(bytes?: number) {
  if (bytes === undefined) return EMPTY_VALUE;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function worksFileType({ kind, name, mimeType }: WorksFileItem): (typeof fileTypeFilters)[number]["id"] {
  if (kind === "folder") return "folder";
  if (mimeType?.startsWith("image/")) return "image";
  if (/\.(csv|tsv|xlsx?|ods)$/i.test(name)) return "sheet";
  if (/\.(md|txt|docx?|pdf|rtf|odt|pptx?)$/i.test(name)) return "document";
  if (/\.(json|ya?ml|[cm]?js|tsx?|py|sql|xml|html?|css|go|rs|sh)$/i.test(name)) return "code";
  return "other";
}

const toItem = (file: WorksFile, parentId = file.parentId): WorksFileItem => ({
  id: file.id, kind: file.kind, name: file.name, parentId, path: file.path,
  mimeType: file.mimeType, size: file.size, modifiedAt: file.modifiedAt, createdAt: file.createdAt, data: file,
});

export function buildWorksFileItems(data: WorksFileSpace, view: WorksFileView, agentId?: string): WorksFileItem[] {
  if (view === "agent") {
    const items: WorksFileItem[] = [];
    const folders = new Set<string>();
    if (!agentId) {
      for (const agent of data.agents) items.push({ id: `agent-root:${agent.id}`, name: agent.name, kind: "folder", parentId: null });
    }
    for (const file of data.entries) {
      if (file.space !== "agent" || !file.origin || (agentId && file.origin.agentId !== agentId)) continue;
      const root = `agent-root:${file.origin.agentId}`;
      let parent = agentId ? null : root;
      const path = file.path.split("/").filter(Boolean).slice(0, -1);
      for (const name of path) {
        const id = `${parent ?? root}/${name}`;
        if (!folders.has(id)) items.push({ id, kind: "folder", name, parentId: parent });
        folders.add(id);
        parent = id;
      }
      items.push(toItem(file, parent));
    }
    return items;
  }
  if (view === "shared") return data.entries.filter((file) => file.space === "shared" && !file.trashedAt).map((file) => toItem(file));
  if (view === "trash") return data.entries.filter((file) => file.trashedAt).map((file) => ({ ...toItem(file, null), modifiedAt: file.trashedAt }));
  return data.entries.filter((file) => view === "starred" ? file.starred && !file.trashedAt : file.space === "artifact")
    .map((file) => toItem(file, null));
}

export function worksFileTrail(items: ReadonlyMap<string, WorksFileItem>, folderId: string | null) {
  const trail: WorksFileItem[] = [];
  let id = folderId;
  while (id) {
    const folder = items.get(id);
    if (!folder || trail.includes(folder)) break;
    trail.unshift(folder);
    id = folder.parentId;
  }
  return trail;
}
