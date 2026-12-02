import { randomUUID } from "node:crypto";
import { z } from "zod";
import { memberIdForAccount } from "../mock/accounts";
import { getRecord, inTransaction, listRecords, removeRecord, saveRecord, type MockRecord } from "../repositories/database";
import { ApiError } from "./api-error";

const name = z.string().trim().min(1).max(80);
const idSchema = z.string().min(1).max(160);
const memberInput = z.object({
  id: idSchema.optional(),
  name: name.optional(),
  email: z.email().trim().toLowerCase().optional(),
  departmentId: idSchema.optional(),
  functionGroup: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(40).optional(),
  status: z.enum(["active", "invited", "suspended", "departed"]).optional(),
});
const departmentInput = z.object({
  id: idSchema.optional(), name,
  parentId: idSchema.optional(),
});

type Department = MockRecord & { name: string; children?: Department[] };
type FoundDepartment = { department: Department; root: Department; siblings: Department[]; path: string[] };

function findDepartment(tree: Department[], id: string, parentPath: string[] = [], root?: Department): FoundDepartment | undefined {
  for (const department of tree) {
    const path = [...parentPath, department.name];
    if (department.id === id) return { department, root: root ?? department, siblings: tree, path };
    const found = findDepartment(department.children ?? [], id, path, root ?? department);
    if (found) return found;
  }
}

function duplicate(field: string) {
  return new ApiError(409, "ALREADY_EXISTS", field);
}

function requireDepartment(tree: Department[], id: string): FoundDepartment {
  const found = findDepartment(tree, id);
  if (!found) throw new ApiError(404, "NOT_FOUND", "当前租户没有该部门。");
  return found;
}

export function getDirectoryDepartment(scope: string, id: string) {
  return requireDepartment(listRecords(scope, "departments") as Department[], id).department;
}

export function changeDirectory(
  scope: string, tenantLabel: string, accountId: string, collection: "members" | "departments",
  method: string, id: string | undefined, body: unknown,
) {
  return inTransaction(() => {
    const departments = listRecords(scope, "departments") as Department[];
    if (collection === "members") {
      const input = method === "DELETE" ? {} : memberInput.parse(body);
      const recordId = idSchema.parse(id ?? input.id ?? randomUUID());
      const previous = getRecord(scope, "members", recordId);
      if (method === "POST" && previous) throw duplicate("该成员已存在。");
      if (method !== "POST" && !previous) throw new ApiError(404, "NOT_FOUND", "当前租户没有该成员。");
      if (recordId === memberIdForAccount(accountId) && (method === "DELETE" || input.status === "suspended" || input.status === "departed" || input.status === "invited")) {
        throw new ApiError(403, "SELF_SUSPENSION", "请选择其他管理员处理当前账号的成员资格。");
      }
      if (method === "DELETE") {
        removeRecord(scope, "members", recordId);
        return { id: recordId, deleted: true };
      }
      const member = {
        ...previous, ...input, id: recordId,
        name: name.parse(input.name ?? previous?.name),
        email: z.email().parse(input.email ?? previous?.email).toLowerCase(),
        status: input.status ?? previous?.status ?? "invited",
        functionGroup: input.functionGroup ?? previous?.functionGroup ?? "—",
        departmentId: idSchema.parse(input.departmentId ?? previous?.departmentId),
      };
      if (listRecords(scope, "members").some(row => row.id !== recordId && String(row.email).toLowerCase() === member.email)) {
        throw duplicate("该邮箱已在当前租户的成员列表中。");
      }
      const departmentPath = requireDepartment(departments, member.departmentId).path;
      return saveRecord(scope, "members", { ...member, departmentPath });
    }

    if (method === "DELETE") {
      const { department, root, siblings } = requireDepartment(departments, idSchema.parse(id));
      if (department.children?.length || listRecords(scope, "members").some(row => row.departmentId === department.id)) {
        throw new ApiError(409, "DEPARTMENT_IN_USE", "请先调整该部门的子部门和成员。");
      }
      if (root === department) removeRecord(scope, "departments", department.id);
      else {
        siblings.splice(siblings.indexOf(department), 1);
        saveRecord(scope, "departments", root);
      }
      return { id: department.id, deleted: true };
    }

    const input = departmentInput.parse(body);
    if (method === "POST") {
      const recordId = idSchema.parse(id ?? input.id ?? randomUUID());
      if (findDepartment(departments, recordId)) throw duplicate("该部门已存在。");
      const parent = input.parentId ? requireDepartment(departments, input.parentId) : undefined;
      const siblings = parent ? parent.department.children ??= [] : departments;
      if (input.name === tenantLabel || siblings.some(department => department.name === input.name)) throw duplicate("同一级已存在该名称。");
      const department = { id: recordId, name: input.name, status: "active" };
      if (parent) {
        siblings.push(department);
        saveRecord(scope, "departments", parent.root);
      } else saveRecord(scope, "departments", department);
      return department;
    }

    const { department, root, siblings } = requireDepartment(departments, idSchema.parse(id));
    if (input.name === tenantLabel || siblings.some(other => other.id !== department.id && other.name === input.name)) throw duplicate("同一级已存在该名称。");
    department.name = input.name;
    saveRecord(scope, "departments", root);
    for (const member of listRecords(scope, "members")) {
      const path = findDepartment(departments, String(member.departmentId))?.path;
      if (path && JSON.stringify(path) !== JSON.stringify(member.departmentPath)) saveRecord(scope, "members", { ...member, departmentPath: path });
    }
    return department;
  });
}
