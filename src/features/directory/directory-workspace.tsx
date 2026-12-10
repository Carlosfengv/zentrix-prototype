"use client";

import { displayValue } from "@/lib/display-value";
import { useMemo, useState } from "react";
import { useMockCollection, useMockMutation, useMockRecord, useMockScope } from "@/lib/api/hooks";
import {
  MemberDepartment,
  type MemberDepartmentDepartment,
  type MemberDepartmentMember,
  type MemberDepartmentView,
} from "@/components/blocks/member-department-01";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { OrganizationNode } from "@/components/ui/member-tree";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { WorkspaceLoadState, WorkspaceRecordDetail, WorkspaceSurface } from "../workspace/zentrix-workspace-views";
import { directoryMembersPage } from "../workspace/workspace-products";

const directoryScope = { workspaceId: "" };
const rootValue = "tenant-root";
type DepartmentOption = { id: string; path: readonly string[] };

function departmentOptions(departments: readonly MemberDepartmentDepartment[], parents: readonly string[] = []): DepartmentOption[] {
  return departments.flatMap(({ id, name, children }) => {
    const path = [...parents, name];
    return [{ id, path }, ...departmentOptions(children ?? [], path)];
  });
}

function departmentNode(department: MemberDepartmentDepartment): OrganizationNode {
  return {
    key: department.id, label: department.name, type: "department", departmentId: department.id,
    children: department.children?.map(departmentNode),
  };
}

function DepartmentField({ label, value, onChange, options, allowRoot = false }: {
  label: string; value: string; onChange: (value: string) => void; options: readonly DepartmentOption[]; allowRoot?: boolean;
}) {
  return <div className="grid gap-1.5 text-body">
    <span>{label}</span>
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="w-full" />
      <SelectContent>
        {allowRoot && <SelectItem value={rootValue}>租户根节点</SelectItem>}
        {options.map(({ id, path }) => <SelectItem key={id} value={id}>{path.join(" / ")}</SelectItem>)}
      </SelectContent>
    </Select>
  </div>;
}

export function DirectoryOrganization({ title, view, tenantLabel, onMemberOpen }: {
  title: string; view: MemberDepartmentView; tenantLabel: string; onMemberOpen: (member: MemberDepartmentMember) => void;
}) {
  const members = useMockCollection<MemberDepartmentMember>("directory/members", { scope: directoryScope });
  const departments = useMockCollection<MemberDepartmentDepartment>("directory/departments", { scope: directoryScope });
  const memberMutation = useMockMutation<MemberDepartmentMember>("directory/members", { scope: directoryScope });
  const departmentMutation = useMockMutation<MemberDepartmentDepartment>("directory/departments", { scope: directoryScope });
  const [dialog, setDialog] = useState<"member" | "department" | "rename" | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [selectedDepartment, setSelectedDepartment] = useState<string>();
  const [departmentId, setDepartmentId] = useState("");
  const [error, setError] = useState("");
  const options = useMemo(() => departmentOptions(departments.data ?? []), [departments.data]);
  const rows = useMemo(() => (members.data ?? []).map((member) => member.avatarUrl?.startsWith("/figma/")
    ? { ...member, avatarUrl: undefined }
    : member), [members.data]);
  const selected = options.find(({ id }) => id === selectedDepartment) ?? options[0];
  const tree = useMemo<readonly OrganizationNode[]>(() => [
    { key: rootValue, label: tenantLabel, type: "department", departmentId: rootValue, children: (departments.data ?? []).map(departmentNode) },
  ], [departments.data, tenantLabel]);
  const pending = memberMutation.isPending || departmentMutation.isPending;

  function openDialog(kind: "member" | "department" | "rename") {
    setName(kind === "rename" ? selected?.path.at(-1) ?? "" : "");
    setEmail("");
    setDepartmentId(kind === "department" ? rootValue : selected?.id ?? "");
    setError("");
    setDialog(kind);
  }

  async function save() {
    setError("");
    try {
      if (dialog === "member") await memberMutation.mutateAsync({ data: { name, email, departmentId } });
      if (dialog === "department") await departmentMutation.mutateAsync({ data: { name, parentId: departmentId === rootValue ? undefined : departmentId } });
      if (dialog === "rename") await departmentMutation.mutateAsync({ method: "PATCH", id: departmentId, data: { name } });
      setDialog(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败，请重试。");
    }
  }

  const loadError = members.error ?? departments.error;
  const loading = members.isPending || departments.isPending;
  return <WorkspaceSurface title={title} actions={view === "departments" && !loadError && !loading && <>
    <Button variant="tertiary" size="sm" onClick={() => openDialog("department")}>新建部门</Button>
    {selected && <Button variant="tertiary" size="sm" onClick={() => openDialog("rename")}>重命名部门</Button>}
  </>}>
    {loadError || (view === "departments" && loading) ? <WorkspaceLoadState error={loadError} onRetry={() => { void members.refetch(); void departments.refetch(); }} /> :
      <MemberDepartment members={rows} departments={tree} departmentDirectory={departments.data ?? []}
        isLoading={loading} view={view} showViewNavigation={false} labels={{ departmentTab: "组织架构" }}
        onMemberOpen={onMemberOpen} onDepartmentSelect={(id) => setSelectedDepartment(id ?? undefined)}
        onDepartmentOpen={({ id }) => setSelectedDepartment(id)}
        onCreateMember={!loading && options.length ? () => openDialog("member") : undefined}
        onCreateDepartment={!loading ? () => openDialog("department") : undefined} />}
    <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open && !pending) setDialog(null); }}>
      <DialogContent closeButtonLabel="关闭" size="sm">
        <DialogHeader><DialogTitle>{dialog === "member" ? "新增成员" : dialog === "rename" ? "重命名部门" : "新建部门"}</DialogTitle></DialogHeader>
        <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <div className="grid gap-3 px-4">
            <label className="grid gap-1.5 text-body">{dialog === "member" ? "姓名" : "部门名称"}
              <Input required maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            {dialog === "member" && <>
              <label className="grid gap-1.5 text-body">邮箱<Input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
              <DepartmentField label="所属部门" value={departmentId} onChange={setDepartmentId} options={options} />
            </>}
            {dialog === "department" && <DepartmentField label="上级部门" value={departmentId} onChange={setDepartmentId} options={options} allowRoot />}
            {error && <p role="alert" className="text-body text-fg-danger">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="tertiary" disabled={pending} onClick={() => setDialog(null)}>取消</Button>
            <Button type="submit" loading={pending}>保存</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </WorkspaceSurface>;
}

const memberStatuses: Record<MemberDepartmentMember["status"], string> = { active: "正常", invited: "待激活", suspended: "已停用", departed: "已离职" };

export function DirectoryMemberDetail({ id, name, onBack }: { id: string; name: string; onBack: () => void }) {
  const record = useMockRecord<MemberDepartmentMember>(`directory/members/${encodeURIComponent(id)}`, directoryScope);
  const departments = useMockCollection<MemberDepartmentDepartment>("directory/departments", { scope: directoryScope });
  const mutation = useMockMutation<MemberDepartmentMember>("directory/members", { scope: directoryScope });
  const { accountId } = useMockScope();
  const [dialog, setDialog] = useState<"edit" | "move" | "status" | null>(null);
  const [draft, setDraft] = useState({ name: "", email: "", functionGroup: "", phone: "", departmentId: "" });
  const [error, setError] = useState("");
  const options = useMemo(() => departmentOptions(departments.data ?? []), [departments.data]);
  const member = record.data;
  const breadcrumb = { label: directoryMembersPage.label, onBack };
  if (!member || record.error) return <WorkspaceSurface title={name} breadcrumb={breadcrumb}>
    <WorkspaceLoadState error={record.error} onRetry={() => void record.refetch()} loadingLabel="正在加载成员…" />
  </WorkspaceSurface>;

  const nextStatus = member.status === "suspended" ? "active" : "suspended";
  const statusAction = nextStatus === "active" ? "恢复成员" : "停用成员";
  const canChangeStatus = id !== `account-${accountId}` && (member.status === "active" || member.status === "suspended");

  function open(next: typeof dialog) {
    if (!member) return;
    setDraft({ name: member.name, email: member.email, departmentId: member.departmentId, functionGroup: displayValue(member.functionGroup, ""), phone: member.phone ?? "" });
    setError("");
    setDialog(next);
  }

  async function save() {
    const { name, email, functionGroup, phone, departmentId } = draft;
    const data = dialog === "edit" ? { name, email, functionGroup, phone } : dialog === "move" ? { departmentId } : { status: nextStatus };
    setError("");
    try {
      await mutation.mutateAsync({ method: "PATCH", id, data });
      setDialog(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败，请重试。");
    }
  }

  return <WorkspaceRecordDetail title={member.name} description="成员详情" breadcrumb={breadcrumb} fields={[
    ["邮箱", member.email], ["所属部门", member.departmentPath.join(" / ")], ["职能组", member.functionGroup],
    ["手机号", member.phone], ["账号状态", memberStatuses[member.status]],
  ]}>
    <div className="mt-4 flex flex-wrap gap-2">
      <Button variant="tertiary" onClick={() => open("edit")}>编辑信息</Button>
      <Button variant="tertiary" onClick={() => open("move")}>调整部门</Button>
      {canChangeStatus && <Button variant="tertiary" onClick={() => open("status")}>{statusAction}</Button>}
    </div>
    <Dialog open={dialog !== null} onOpenChange={(opened) => { if (!opened && !mutation.isPending) setDialog(null); }}>
      <DialogContent closeButtonLabel="关闭" size="sm">
        <DialogHeader><DialogTitle>{dialog === "edit" ? "编辑信息" : dialog === "move" ? "调整部门" : statusAction}</DialogTitle></DialogHeader>
        <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <div className="grid gap-3 px-4">
            {dialog === "edit" && ([
              ["name", "姓名"], ["email", "邮箱"], ["functionGroup", "职能组"], ["phone", "手机号"],
            ] as const).map(([field, label]) => <label key={field} className="grid gap-1.5 text-body">{label}
              <Input type={field === "email" ? "email" : field === "phone" ? "tel" : "text"} required={field === "name" || field === "email"}
                value={draft[field]} onChange={(event) => setDraft((current) => ({ ...current, [field]: event.target.value }))} />
            </label>)}
            {dialog === "move" && (departments.isPending || departments.error ?
              <WorkspaceLoadState error={departments.error} onRetry={() => void departments.refetch()} /> :
              <DepartmentField label="所属部门" value={draft.departmentId} options={options} onChange={(departmentId) => setDraft((current) => ({ ...current, departmentId }))} />)}
            {dialog === "status" && <p className="text-body text-fg-muted">{nextStatus === "active" ? "恢复该成员在本租户的访问。" : "停用后，该成员将失去本租户的访问权限。"}</p>}
            {error && <p role="alert" className="text-body text-fg-danger">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="tertiary" disabled={mutation.isPending} onClick={() => setDialog(null)}>取消</Button>
            <Button type="submit" loading={mutation.isPending} disabled={dialog === "move" && !departments.isSuccess}>{dialog === "status" ? statusAction : "保存"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </WorkspaceRecordDetail>;
}
