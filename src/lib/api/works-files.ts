import { mockRequest, mockResponse, type MockScope } from "./client";
import type { WorksAgentSummary } from "./works-agents";

export const worksFilesPath = "works/files";
export const maxWorksFileBytes = 10 * 1024 * 1024;
export const maxWorksUploadFiles = 10;
export const maxWorksUploadBytes = 20 * 1024 * 1024;

export type WorksFileOrigin = {
  agentId: string;
  agentName: string;
  path: string;
  session?: { id: string; title: string; agentId: string };
};

export type WorksFile = {
  id: string;
  parentId: string | null;
  name: string;
  kind: "file" | "folder";
  space: "shared" | "agent" | "artifact";
  mimeType?: string;
  size?: number;
  createdAt: string;
  modifiedAt: string;
  createdBy?: string;
  origin?: WorksFileOrigin;
  trashedAt?: string;
  path: string;
  starred: boolean;
};

export type WorksFileSpace = {
  entries: WorksFile[];
  agents: Pick<WorksAgentSummary, "id" | "name" | "status">[];
};

export type WorksFileCommand =
  | { action: "createFolder"; name: string; parentId: string | null }
  | { action: "rename"; id: string; name: string }
  | { action: "move"; ids: string[]; parentId: string | null }
  | { action: "trash" | "restore"; ids: string[] }
  | { action: "star"; id: string; starred: boolean }
  | { action: "archive"; id: string; parentId: string | null };

const mimeTypes: Readonly<Record<string, string | undefined>> = {
  md: "text/markdown", txt: "text/plain", csv: "text/csv", tsv: "text/tab-separated-values",
  json: "application/json", pdf: "application/pdf", png: "image/png", jpeg: "image/jpeg", jpg: "image/jpeg",
  gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", html: "text/html", xml: "application/xml",
};

export function worksFileMimeType(name: string, fallback = "application/octet-stream") {
  const extension = name.includes(".") ? name.split(".").at(-1)?.toLowerCase() : undefined;
  return (extension && mimeTypes[extension]) || fallback;
}

export function changeWorksFiles(scope: MockScope, command: WorksFileCommand) {
  return mockRequest<{ ids: string[] }>(worksFilesPath, { scope, method: "POST", body: command });
}

export function uploadWorksFiles(scope: MockScope, folderId: string | null, files: readonly File[]) {
  const form = new FormData();
  if (folderId) form.append("parentId", folderId);
  for (const file of files) form.append("file", file);
  return mockRequest<{ ids: string[] }>(worksFilesPath, { scope, method: "POST", body: form });
}

export async function readWorksFile(scope: MockScope, entry: WorksFile, signal?: AbortSignal) {
  const response = await mockResponse(`${worksFilesPath}/${encodeURIComponent(entry.id)}/content`, { scope, signal });
  return new File([await response.blob()], entry.name, { type: entry.mimeType, lastModified: Date.parse(entry.modifiedAt) });
}
