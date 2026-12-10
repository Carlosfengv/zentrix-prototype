"use client";

import { useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ResourceListItemIcon } from "@/components/blocks/resource-list-table-01";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DetailList, DetailListItem, DetailListLabel, DetailListValue } from "@/components/ui/detail-list";
import { PageBody, PageDescription } from "@/components/ui/page-layout";
import { ResourceDetailLayout } from "@/components/ui/resource-detail-layout";
import { Switch } from "@/components/ui/switch";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { mockRequest, type MockScope } from "@/lib/api/client";
import { mockKey, useMockCollection, useMockScope } from "@/lib/api/hooks";
import { skillCatalogPaths, skillResourcePath, type ConnectSkillChange, type SkillCatalogArea, type SkillCatalogEntry, type SkillResource } from "@/lib/api/skills";
import { worksAgentPath } from "@/lib/api/works-agents";
import { isWorksAgentInformationPath, worksAgentInformationPath } from "@/lib/api/works-agent-information";
import { ConnectDistributionPanel } from "../connect/connect-distribution-editor";
import { ConnectResourceScope } from "../connect/connect-resource-access";
import { WorksCapabilityCallHistory } from "../works/works-capability-call-history";
import { WorkspaceRecordHeader } from "../workspace/workspace-record-header";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";
import { skillScopeLabel, toSkillListItem, type SkillRecordTarget } from "./skill-catalog";
import { SkillAgentPicker } from "./skill-dialogs";

const ResourceFiles = dynamic(() => import("../workspace/resource-files").then((module) => module.ResourceFiles), {
  loading: () => <PageDescription role="status" className="mt-0">正在加载技能文件…</PageDescription>,
});
const dateFormat = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeZone: "Asia/Shanghai" });
const skillTypeLabels = { prompt: "提示词" } satisfies Record<SkillCatalogEntry["skillType"], string>;
type SkillChange = ConnectSkillChange | { agentId: string };

function SkillFact({ label, value }: { label: string; value: ReactNode }) {
  return <DetailListItem><DetailListLabel>{label}</DetailListLabel><DetailListValue>{value}</DetailListValue></DetailListItem>;
}

function SkillDetailContent({ area, skill, header, workspaceLabel, workspaceIds, saving, readOnly, onManage, onBind, onUse }: {
  area: SkillCatalogArea;
  skill: SkillResource;
  header: ReactNode;
  workspaceLabel?: string;
  workspaceIds?: readonly string[];
  saving: boolean;
  readOnly: boolean;
  onManage?: (change: ConnectSkillChange) => Promise<boolean>;
  onBind?: (agentId: string) => Promise<boolean>;
  onUse?: () => void;
}) {
  const [tab, setTab] = useState("overview");
  const overview = tab === "overview";
  const isConnect = area === "connect";
  const showScope = isConnect && Boolean(onManage || skill.access);
  const statusLabel = skill.effectiveEnabled ? "可用" : skill.installed ? "已发布" : "未发布";
  const hasScripts = skill.files?.some(({ path }) => path.startsWith("scripts/"));
  const boundAgentNames = skill.bindingTargets?.filter(({ bound }) => bound).map(({ name }) => name).join("、");

  return <Tabs value={tab} onValueChange={setTab} variant="pill" className="h-full min-h-0 min-w-0 flex-1">
    <ResourceDetailLayout
      embedded
      contentHeader={header}
      leading={<ResourceListItemIcon resource={toSkillListItem(skill)} size="lg" />}
      title={skill.name}
      status={isConnect && <Badge size="sm" variant="strong" status={skill.installed || skill.effectiveEnabled ? "info" : "neutral"}>{statusLabel}</Badge>}
      actions={onUse ? <Button size="sm" onClick={onUse}>在 Works 使用</Button>
        : onBind && Boolean(skill.bindingTargets?.length) && <SkillAgentPicker targets={skill.bindingTargets ?? []} saving={saving} onBind={onBind} />}
      aside={overview && <DetailList aria-label="技能属性">
        <SkillFact label="分类" value={skill.categoryMeta.raw} />
        <SkillFact label="技能类型" value={`${skillTypeLabels[skill.skillType]}${hasScripts ? " · 含脚本" : ""}`} />
        <SkillFact label="版本" value={`v${skill.skillVersion}`} />
        <SkillFact label="来源" value={skill.source === "upload" ? "本地导入" : skill.source} />
        <SkillFact label="添加时间" value={dateFormat.format(new Date(skill.createdAt))} />
        <SkillFact label="更新时间" value={dateFormat.format(new Date(skill.updatedAt))} />
        {onManage && <SkillFact label="部署次数" value={skill.installCount} />}
        {onManage && <SkillFact label="发布状态" value={<Switch
          label="发布技能" checked={skill.installed} disabled={saving || readOnly}
          onCheckedChange={(installed) => void onManage({ installed })}
        />} />}
        {showScope && <SkillFact label="可用范围" value={skillScopeLabel(skill)} />}
        {!isConnect && <SkillFact label="调用次数" value={skill.callCount ?? 0} />}
        {workspaceLabel && <SkillFact label="当前工作空间" value={workspaceLabel} />}
        {boundAgentNames && <SkillFact label="已添加到" value={boundAgentNames} />}
      </DetailList>}
      asideLabel="技能属性"
      asideSide="left"
      asideWidth="25rem"
      scrollMode={overview ? "columns" : "body"}
      tabs={<TabsList aria-label="技能详情" className="my-0 w-max">
        <TabItem value="overview" label="基本信息" />
        {skill.files && <TabItem value="files" label="技能文件" badge={skill.files.length} />}
        {showScope && <TabItem value="scope" label="可用范围" />}
        {!isConnect && <TabItem value="usage" label="调用情况" badge={skill.callCount ?? 0} />}
      </TabsList>}
    >
      <TabPanel value="overview">
        <h2 className="text-title font-semibold text-fg-default">技能介绍</h2>
        <PageDescription className="whitespace-pre-wrap">{skill.description}</PageDescription>
      </TabPanel>
      {skill.files && <TabPanel value="files"><ResourceFiles files={skill.files} directoryLabel="技能文件目录" emptyLabel="暂无技能文件。" /></TabPanel>}
      {showScope && <TabPanel value="scope" className="space-y-3">
        {onManage ? <>
          {!skill.installed && <PageDescription className="mt-0">发布后可编辑分发范围。</PageDescription>}
          <ConnectDistributionPanel title="已分发范围" workspaceIds={workspaceIds} saving={saving} readOnly={readOnly || !skill.installed}
            distribution={skill.distribution ?? { enabledForDistribution: false, reachesNobody: true, targets: [] }}
            onSave={(distributionTargets) => onManage({ distributionTargets })} />
        </> : skill.access && <ConnectResourceScope access={skill.access} />}
      </TabPanel>}
      {!isConnect && <TabPanel value="usage"><WorksCapabilityCallHistory records={skill.callRecords} /></TabPanel>}
    </ResourceDetailLayout>
  </Tabs>;
}

export function SkillDetail({ area, target, listLabel, workspaceLabel, workspaceIds, canManage, onBack, onClose, onNavigate, onUseInWorks }: {
  area: SkillCatalogArea;
  target: SkillRecordTarget;
  listLabel: string;
  workspaceLabel?: string;
  workspaceIds?: readonly string[];
  canManage?: boolean;
  onBack: () => void;
  onClose?: () => void;
  onNavigate: (target: SkillRecordTarget) => void;
  onUseInWorks?: (workspaceId: string) => void;
}) {
  const scope = useMockScope();
  const client = useQueryClient();
  const list = useMockCollection<SkillCatalogEntry>(skillCatalogPaths[area]);
  const path = skillResourcePath(area, target.id);
  const query = useQuery({
    queryKey: mockKey(scope, path),
    queryFn: ({ signal }) => mockRequest<SkillResource>(path, { scope, signal }),
    staleTime: 0,
  });
  const records = useMemo(() => {
    const byId = new Map(list.data?.map((item) => [item.id, item]));
    return target.recordIds.flatMap((id) => byId.get(id) ?? []);
  }, [list.data, target.recordIds]);

  const { mutateAsync, isPending } = useMutation({
    scope: { id: JSON.stringify(mockKey(scope, path)) },
    mutationFn: (input: { scope: MockScope; change: SkillChange }) => mockRequest<SkillResource>(path, {
      scope: input.scope, method: "PATCH", body: input.change,
    }),
    onSuccess: async (skill, input) => {
      const detailKey = mockKey(input.scope, path);
      await client.cancelQueries({ queryKey: detailKey, exact: true });
      client.setQueryData(detailKey, skill);
      const changesBinding = "agentId" in input.change;
      const changedPaths = "agentId" in input.change ? [worksAgentPath(input.change.agentId), worksAgentInformationPath(input.change.agentId)] : [
        skillCatalogPaths.connect, skillCatalogPaths.works, skillResourcePath("works", skill.id),
      ];
      await client.invalidateQueries({
        queryKey: detailKey.slice(0, -3),
        predicate: ({ queryKey }) => changedPaths.some((changed) => queryKey.at(-1) === changed) || (!changesBinding && isWorksAgentInformationPath(queryKey.at(-1))),
      });
      toast.success("agentId" in input.change ? "已添加技能" : "设置已保存");
    },
    onError: (error) => toast.error(error.message),
  });

  async function save(change: SkillChange) {
    try {
      await mutateAsync({ scope, change });
      return true;
    } catch {
      return false;
    }
  }

  const checkingScope = query.isFetching && !query.isFetchedAfterMount;
  const skill = query.isError || checkingScope ? undefined : query.data;
  const header = <WorkspaceRecordHeader<{ id: string; name: string }>
    record={{ id: target.id, name: skill?.name ?? target.name }}
    records={skill && !list.isError ? records : []}
    listLabel={listLabel}
    recordLabel="技能"
    onBack={onBack}
    onClose={onClose}
    onNavigate={({ id, name }) => onNavigate({ ...target, id, name })}
  />;

  if (!skill) return <div className="flex h-full min-h-0 flex-col">
    {header}
    <PageBody className="max-w-none p-4">
      <WorkspaceLoadState error={query.error} loadingLabel="正在加载技能详情…" onRetry={() => void query.refetch()} />
    </PageBody>
  </div>;

  const readOnly = scope.scenario === "readonly";
  const nextWorkspace = skill.access?.workspaces.find(({ id }) => id === scope.workspaceId) ?? skill.access?.workspaces[0];
  return <SkillDetailContent area={area} skill={skill} header={header} workspaceLabel={workspaceLabel} workspaceIds={workspaceIds}
    saving={isPending} readOnly={readOnly} onManage={canManage ? save : undefined}
    onBind={area === "works" && !readOnly ? (agentId) => save({ agentId }) : undefined}
    onUse={nextWorkspace && onUseInWorks ? () => onUseInWorks(nextWorkspace.id) : undefined} />;
}
