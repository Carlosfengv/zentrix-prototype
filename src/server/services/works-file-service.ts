import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { createChatWorkspaceDemoResources } from "@/components/blocks/chat-workspace-01/chat-workspace-demo-data";
import type { WorkspaceAccess, WorkspaceScope } from "@/features/workspace/workspace-scope";
import {
  maxWorksFileBytes, maxWorksUploadBytes, maxWorksUploadFiles, worksFileMimeType,
  type WorksFile, type WorksFileOrigin, type WorksFileSpace,
} from "@/lib/api/works-files";
import { agentInformationFixtures } from "../mock/agent-information";
import type { StoredWorksFile } from "../mock/works-files";
import { getRecord, inTransaction, listRecords, saveRecord } from "../repositories/database";
import { ApiError } from "./api-error";
import { isVisibleWorksSession, listReadableWorksAgents } from "./works-agent-service";

const fileId = z.string().min(1).max(160);
const fileIds = z.array(fileId).min(1).max(250);
const parentId = fileId.nullable();
const fileName = z.string().trim().min(1).max(180).normalize()
  .refine((name) => name !== "." && name !== ".." && !/[\\/]/.test(name) && Array.from(name).every((char) => char >= " " && char !== "\u007f"));
const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("createFolder"), name: fileName, parentId }),
  z.object({ action: z.literal("rename"), id: fileId, name: fileName }),
  z.object({ action: z.literal("move"), ids: fileIds, parentId }),
  z.object({ action: z.literal("trash"), ids: fileIds }),
  z.object({ action: z.literal("restore"), ids: fileIds }),
  z.object({ action: z.literal("star"), id: fileId, starred: z.boolean() }),
  z.object({ action: z.literal("archive"), id: fileId, parentId }),
]);

const themeFiles = createChatWorkspaceDemoResources("zh-CN").flatMap((resource) =>
  "content" in resource && typeof resource.content === "string" && resource.path ? [{ path: resource.path, content: resource.content }] : []);
type FileContent = { path: string; content: string };
type GeneratedFile = { entry: WorksFile; content: string };

export function generatedWorksFileId(space: "agent" | "artifact", sourceId: string, path: string) {
  return `${space}-${createHash("sha256").update(`${sourceId}\0${path}`).digest("hex").slice(0, 24)}`;
}

function generatedFile(space: "agent" | "artifact", sourceId: string, origin: WorksFileOrigin, file: FileContent, modifiedAt: string, starred: Set<string>): GeneratedFile {
  const id = generatedWorksFileId(space, sourceId, file.path);
  const name = file.path.split("/").at(-1) || file.path;
  return {
    entry: { id, parentId: null, space, kind: "file", name, path: `/${file.path.replace(/^\//, "")}`, origin, starred: starred.has(id),
      mimeType: worksFileMimeType(name, "text/plain"), size: Buffer.byteLength(file.content), createdAt: modifiedAt, modifiedAt },
    content: Buffer.from(file.content).toString("base64"),
  };
}

function agentSources(storageScope: string, access: WorkspaceAccess, scope: WorkspaceScope, starred: Set<string>) {
  const agents = listReadableWorksAgents(access, scope);
  const byAgentId = new Map(agents.map((agent) => [agent.id, agent]));
  const sessions = listRecords(storageScope, "sessions").filter((record) => isVisibleWorksSession(record, byAgentId, access.account.id));
  const sessionIds = new Set(sessions.map(({ id }) => id));
  const files = agents.flatMap((agent) => (agentInformationFixtures[agent.id]?.files ?? []).map((file) => generatedFile(
    "agent", agent.id, { agentId: agent.id, agentName: agent.name, path: file.path }, file, agent.createdAt, starred,
  )));

  for (const session of sessions) {
    const agent = byAgentId.get(String(session.agentId))!;
    const title = typeof session.title === "string" ? session.title : "会话";
    const modifiedAt = typeof session.updatedAt === "string" ? session.updatedAt : agent.createdAt;
    const attachments = Array.isArray(session.files) ? session.files as FileContent[] : session.id === "works-theme" ? themeFiles : [];
    for (const file of attachments) {
      if (typeof file?.content !== "string" || typeof file.path !== "string" || !file.path) continue;
      const origin = { agentId: agent.id, agentName: agent.name, path: file.path, session: { id: session.id, title, agentId: agent.id } };
      files.push(generatedFile("artifact", session.id, origin, file, modifiedAt, starred));
    }
  }
  return {
    agents: agents.map(({ id, name, status }) => ({ id, name, status })),
    files: new Map(files.map((file) => [file.entry.id, file])),
    canReadOrigin: (origin: WorksFileOrigin) => byAgentId.has(origin.agentId) && (!origin.session || sessionIds.has(origin.session.id)),
  };
}

function ancestors(files: Map<string, StoredWorksFile>, parentId: string | null) {
  const ordered: StoredWorksFile[] = [];
  let id = parentId;
  while (id !== null) {
    const parent = files.get(id);
    if (!parent || ordered.includes(parent)) break;
    ordered.push(parent);
    id = parent.parentId;
  }
  return ordered;
}

function isActive(files: Map<string, StoredWorksFile>, file: StoredWorksFile) {
  return !file.trashedAt && ancestors(files, file.parentId).every((parent) => !parent.trashedAt);
}

function notFound(): never {
  throw new ApiError(404, "FILE_NOT_FOUND", "文件或目录已不存在。");
}

function loadFileSpace(storageScope: string, access: WorkspaceAccess, scope: WorkspaceScope) {
  const shared = new Map((listRecords(storageScope, "worksFiles") as StoredWorksFile[]).map((file) => [file.id, file]));
  const favorites = getRecord(storageScope, "worksFileStars", access.account.id)?.fileIds;
  const starred = new Set<string>(Array.isArray(favorites) ? favorites : []);
  const sources = agentSources(storageScope, access, scope, starred);

  function sharedEntry(file: StoredWorksFile): WorksFile {
    const path = [...ancestors(shared, file.parentId).reverse().map(({ name }) => name), file.name].join("/");
    const origin = file.origin && sources.canReadOrigin(file.origin) ? file.origin : undefined;
    return { ...file, origin, path: `/${path}`, space: "shared", starred: starred.has(file.id) };
  }

  function getLiveShared(id: string) {
    const file = shared.get(id);
    if (!file || !isActive(shared, file)) return notFound();
    return file;
  }

  function savingParent(id: string | null) {
    if (!id) return null;
    if (getLiveShared(id).kind !== "folder") throw new ApiError(409, "NOT_A_FOLDER", "请选择一个文件夹。");
    return id;
  }

  function assertNameAvailable(name: string, folderId: string | null, exceptId?: string) {
    if ([...shared.values()].some((file) => file.parentId === folderId && file.id !== exceptId && !file.trashedAt && file.name.toLowerCase() === name.toLowerCase())) {
      throw new ApiError(409, "FILE_NAME_CONFLICT", `此位置已有「${name}」。请改名或选择其他文件夹。`);
    }
  }

  function save(file: StoredWorksFile, content?: string) {
    saveRecord(storageScope, "worksFiles", file);
    if (content !== undefined) saveRecord(storageScope, "worksFileContents", { id: file.id, content });
    shared.set(file.id, file);
    return file.id;
  }

  function contentFor(id: string) {
    const generated = sources.files.get(id);
    if (generated) return generated.content;
    if (getLiveShared(id).kind !== "file") return notFound();
    const content = getRecord(storageScope, "worksFileContents", id)?.content;
    return typeof content === "string" ? content : notFound();
  }

  return { shared, sources, starred, sharedEntry, getLiveShared, savingParent, assertNameAvailable, save, contentFor };
}

async function parseUpload(request: Request) {
  if (Number(request.headers.get("content-length")) > maxWorksUploadBytes + 128 * 1024) {
    throw new ApiError(413, "UPLOAD_TOO_LARGE", "每次上传的文件总大小不能超过 20 MB。");
  }
  const form = await request.formData().catch(() => { throw new ApiError(400, "INVALID_UPLOAD", "无法读取上传文件。"); });
  const folderId = parentId.parse(form.get("parentId"));
  const files = form.getAll("file").filter((item) => typeof item !== "string");
  if (!files.length || files.length > maxWorksUploadFiles) throw new ApiError(400, "INVALID_UPLOAD", "每次请选择 1～10 个文件。");
  if (files.some((file) => file.size > maxWorksFileBytes) || files.reduce((total, file) => total + file.size, 0) > maxWorksUploadBytes) {
    throw new ApiError(413, "UPLOAD_TOO_LARGE", "单个文件最多 10 MB，每次上传合计最多 20 MB。");
  }
  return {
    folderId,
    files: await Promise.all(files.map(async (file) => ({
      name: fileName.parse(file.name), size: file.size, mimeType: worksFileMimeType(file.name, file.type || undefined),
      content: Buffer.from(await file.arrayBuffer()).toString("base64"),
    }))),
  };
}

export async function handleWorksFiles(request: Request, storageScope: string, access: WorkspaceAccess, scope: WorkspaceScope, parts: string[]) {
  const openSpace = () => loadFileSpace(storageScope, access, scope);
  if (request.method === "GET") {
    if (parts.length === 2 && parts[1] === "content") {
      const bytes = Uint8Array.from(Buffer.from(openSpace().contentFor(fileId.parse(parts[0])), "base64"));
      return new Response(bytes, { headers: { "Content-Type": "application/octet-stream", "Content-Disposition": "attachment", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" } });
    }
    if (parts.length) return notFound();
    if (new URL(request.url).searchParams.get("scenario") === "empty") return { entries: [], agents: [] } satisfies WorksFileSpace;
    const { shared, sharedEntry, sources } = openSpace();
    const entries = [...shared.values()].filter((file) => file.trashedAt || isActive(shared, file)).map(sharedEntry);
    return { entries: [...entries, ...Array.from(sources.files.values(), ({ entry }) => entry)], agents: sources.agents } satisfies WorksFileSpace;
  }
  if (parts.length || request.method !== "POST") throw new ApiError(405, "METHOD_NOT_ALLOWED", "文件空间不支持此操作。");

  const now = new Date().toISOString();
  const creator = { createdAt: now, modifiedAt: now, createdBy: access.account.displayName };
  if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
    const { folderId, files } = await parseUpload(request);
    return inTransaction(() => {
      const { savingParent, assertNameAvailable, save } = openSpace();
      const parent = savingParent(folderId);
      const ids = files.map(({ content, ...file }) => {
        assertNameAvailable(file.name, parent);
        return save({ ...file, ...creator, id: randomUUID(), kind: "file", parentId: parent }, content);
      });
      return { ids };
    });
  }

  const command = commandSchema.parse(await request.json());
  return inTransaction(() => {
    const { shared, sources, starred, getLiveShared, savingParent, assertNameAvailable, save } = openSpace();
    switch (command.action) {
      case "createFolder": {
        const parent = savingParent(command.parentId);
        assertNameAvailable(command.name, parent);
        return { ids: [save({ ...creator, id: randomUUID(), kind: "folder", name: command.name, parentId: parent })] };
      }
      case "rename": {
        const file = getLiveShared(command.id);
        assertNameAvailable(command.name, file.parentId, file.id);
        return { ids: [save({ ...file, name: command.name, modifiedAt: now })] };
      }
      case "move":
      case "trash": {
        const selection = new Set(command.ids);
        const roots = [...selection].map(getLiveShared).filter((file) => !ancestors(shared, file.parentId).some((parent) => selection.has(parent.id)));
        if (command.action === "trash") return { ids: roots.map((file) => save({ ...file, trashedAt: now })) };
        const parent = savingParent(command.parentId);
        const destination = parent ? [parent, ...ancestors(shared, shared.get(parent)!.parentId).map(({ id }) => id)] : [];
        if (destination.some((id) => selection.has(id))) throw new ApiError(409, "INVALID_DESTINATION", "无法移动到选中的文件夹或其子文件夹。");
        return { ids: roots.map((file) => {
          assertNameAvailable(file.name, parent, file.id);
          return save({ ...file, parentId: parent, modifiedAt: now });
        }) };
      }
      case "restore": {
        const files = [...new Set(command.ids)].map((id) => {
          const file = shared.get(id);
          if (!file?.trashedAt) return notFound();
          return file;
        }).sort((left, right) => ancestors(shared, left.parentId).length - ancestors(shared, right.parentId).length);
        return { ids: files.map((file) => {
          const oldParent = file.parentId === null ? undefined : shared.get(file.parentId);
          const parent = oldParent && isActive(shared, oldParent) ? oldParent.id : null;
          assertNameAvailable(file.name, parent, file.id);
          return save({ ...file, parentId: parent, trashedAt: undefined });
        }) };
      }
      case "star": {
        if (!sources.files.has(command.id)) getLiveShared(command.id);
        if (command.starred) starred.add(command.id); else starred.delete(command.id);
        saveRecord(storageScope, "worksFileStars", { id: access.account.id, fileIds: [...starred] });
        return { ids: [command.id] };
      }
      case "archive": {
        const generated = sources.files.get(command.id);
        if (!generated) return notFound();
        const parent = savingParent(command.parentId);
        const { name, origin, size, mimeType } = generated.entry;
        assertNameAvailable(name, parent);
        return { ids: [save({ ...creator, id: randomUUID(), kind: "file", name, origin, size, mimeType, parentId: parent }, generated.content)] };
      }
    }
  });
}
