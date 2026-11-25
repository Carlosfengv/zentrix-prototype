"use client";

import { useMemo, useState } from "react";
import { useMockCollection, useMockMutation } from "@/lib/api/hooks";
import type { WorkspaceScope } from "../workspace/workspace-scope";
import {
  defaultMemberDepartmentTree,
  MemberDepartment,
  type MemberDepartmentDepartment,
  type MemberDepartmentMember,
  type MemberDepartmentView,
} from "@/components/blocks/member-department-01";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { OrganizationNode } from "@/components/ui/member-tree";
import { PageDescription } from "@/components/ui/page-layout";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { WorkspaceRecordDetail, WorkspaceSurface } from "../workspace/zentrix-workspace-views";

const [organization] = defaultMemberDepartmentTree;

function departmentOptions(departments: readonly MemberDepartmentDepartment[], parents: readonly string[] = []): { id: string; path: readonly string[] }[] {
  return departments.flatMap(({ id, name, children }) => {
    const path = [...parents, name];
    return [{ id, path }, ...departmentOptions(children ?? [], path)];
  });
}

export function useDirectoryDemo(enabled = true, scope?: WorkspaceScope) {
  const membersQuery = useMockCollection<MemberDepartmentMember>("directory/members", { enabled, scope });
  const departmentsQuery = useMockCollection<MemberDepartmentDepartment>("directory/departments", { enabled, scope });
  const memberMutation = useMockMutation<MemberDepartmentMember>("directory/members", { scope });
  const departmentMutation = useMockMutation<MemberDepartmentDepartment>("directory/departments", { scope });
  const members = membersQuery.data ?? [];
  const departments = useMemo(() => departmentsQuery.data ?? [], [departmentsQuery.data]);
  const tree = useMemo<readonly OrganizationNode[]>(() => {
    const toNode = (department: MemberDepartmentDepartment): OrganizationNode => ({
      key: department.id, label: department.name, type: "department", departmentId: department.id,
      children: department.children?.map(toNode),
    });
    return [{ ...organization, children: departments.map(toNode) }];
  }, [departments]);
  return { members, departments, tree,
    addDepartment: (department: MemberDepartmentDepartment) => departmentMutation.mutateAsync({ data: department }),
    addMember: (member: MemberDepartmentMember) => memberMutation.mutateAsync({ data: member }),
    loading: membersQuery.isPending || departmentsQuery.isPending,
    error: membersQuery.error ?? departmentsQuery.error,
  };
}

export type DirectoryDemo = ReturnType<typeof useDirectoryDemo>;

export function DirectoryOrganization({ title, view, directory, onMemberOpen }: {
  title: string; view: MemberDepartmentView; directory: DirectoryDemo; onMemberOpen: (member: MemberDepartmentMember) => void;
}) {
  const { members, departments, tree, addDepartment, addMember } = directory;
  const [dialog, setDialog] = useState<"member" | "department" | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [departmentId, setDepartmentId] = useState("platform");
  const [memberDepartment, setMemberDepartment] = useState<string | null>(null);
  const [openDepartment, setOpenDepartment] = useState<string | null>(departments[0]?.id ?? null);
  const [error, setError] = useState("");
  const options = useMemo(() => departmentOptions(departments), [departments]);

  function openDialog(kind: "member" | "department") {
    setName("");
    setEmail("");
    const selectedDepartment = view === "members" ? memberDepartment : openDepartment;
    setDepartmentId(options.find(({ id }) => id === selectedDepartment)?.id ?? "platform");
    setError("");
    setDialog(kind);
  }

  async function save() {
    try {
    const displayName = name.trim();
    if (!displayName) return;
    if (dialog === "department") {
      if (displayName === organization.label || options.some((item) => item.path.at(-1) === displayName)) {
        setError("已存在同名部门。");
        return;
      }
      await addDepartment({ id: crypto.randomUUID(), name: displayName, status: "active" });
    } else {
      const address = email.trim().toLowerCase();
      const department = options.find((item) => item.id === departmentId);
      if (!department || !address) return;
      if (members.some((member) => member.email.toLowerCase() === address)) {
        setError("该邮箱已在成员列表中。");
        return;
      }
      const member: MemberDepartmentMember = {
        id: crypto.randomUUID(), name: displayName, email: address, departmentId,
        departmentPath: department.path, functionGroup: "—", status: "invited",
      };
      await addMember(member);
    }
    setDialog(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "保存失败，请重试。"); }
  }

  return (
    <WorkspaceSurface title={title}>
      <div className="flex h-full min-h-0 flex-col gap-3">
        <PageDescription className="mt-0 shrink-0">查看部门层级和成员状态，维护本次预览的组织目录。</PageDescription>
        <div className="min-h-0 flex-1">
          <MemberDepartment
            members={members}
            departments={tree}
            departmentDirectory={departments}
            view={view}
            showViewNavigation={false}
            labels={{ departmentTab: "组织架构" }}
            onMemberOpen={onMemberOpen}
            onDepartmentSelect={setMemberDepartment}
            onDepartmentOpen={({ id }) => setOpenDepartment(id)}
            onCreateMember={() => openDialog("member")}
            onCreateDepartment={() => openDialog("department")}
          />
        </div>
      </div>
      <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open) setDialog(null); }}>
        <DialogContent closeButtonLabel="关闭" size="sm">
          <DialogHeader>
            <DialogTitle>{dialog === "department" ? "新建部门" : "新增成员"}</DialogTitle>
            <DialogDescription>记录仅保存在本次 Web 预览中。</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => { event.preventDefault(); save(); }}>
            <div className="grid gap-3 px-4">
              <label className="grid gap-1 text-body">{dialog === "department" ? "部门名称" : "姓名"}<Input required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} /></label>
              {dialog === "member" && <>
                <label className="grid gap-1 text-body">邮箱<Input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
                <div className="grid gap-1 text-body">
                  <span>所属部门</span>
                  <Select value={departmentId} onValueChange={setDepartmentId}>
                    <SelectTrigger aria-label="所属部门" />
                    <SelectContent>{options.map(({ id, path }) => <SelectItem key={id} value={id}>{path.join(" / ")}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </>}
              {error && <p role="alert" className="text-body text-fg-danger">{error}</p>}
            </div>
            <DialogFooter>
              <Button type="button" variant="tertiary" onClick={() => setDialog(null)}>取消</Button>
              <Button type="submit">保存</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </WorkspaceSurface>
  );
}

const memberStatuses: Record<MemberDepartmentMember["status"], string> = { active: "正常", invited: "待激活", suspended: "已停用", departed: "已离职" };

export function DirectoryMemberDetail({ member, onReturn }: { member: MemberDepartmentMember; onReturn?: () => void }) {
  return <WorkspaceRecordDetail title={member.name} description="成员详情 · 示例" sourceLabel="组织与成员" onReturn={onReturn} fields={[
    ["邮箱", member.email], ["所属部门", member.departmentPath.join(" / ")], ["职能组", member.functionGroup],
    ["手机号", member.phone ?? "—"], ["账号状态", memberStatuses[member.status]],
  ]} />;
}
