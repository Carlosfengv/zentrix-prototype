"use client";

import dynamic from "next/dynamic";
import { memo, useMemo, type ReactNode } from "react";
import type { AiGatewaySessionItem } from "@/components/blocks/ai-gateway-session-list-01";
import type { MemberDepartmentMember } from "@/components/blocks/member-department-01";
import { PageDescription } from "@/components/ui/page-layout";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import type { ConnectModelTarget } from "@/lib/api/connect-models";
import type { ProviderRef } from "@/lib/api/connect-model-providers";
import type { RoutingTarget } from "@/lib/api/routing/catalog";
import type { WorksAgentSummary, WorksAgentTemplate } from "@/lib/api/works-agents";
import { GatewayRequestLog, TraceDetail, type OpenTrace } from "../eval/workspace-diagnostics";
import { ConnectRequestLog } from "../connect/connect-request-log";
import { DirectoryOrganization, DirectoryMemberDetail } from "../directory/directory-workspace";
import { OpsGatewayNodes, OpsOverview, OpsPlatformSecurity, OpsTenants } from "../ops/ops-workspace";
import { ShieldArsenal, ShieldAuditDetail, ShieldAuditList, ShieldPolicyDetail, ShieldPolicyList } from "../shield/shield-workspace";
import type { ShieldAuditEvent, ShieldPolicy } from "../shield/shield-data";
import { GatewayOverview, GatewaySessions, ProductOverview, SessionDetail, WorkspaceSurface } from "./zentrix-workspace-views";
import { WorkspaceTitleBar } from "./workspace-title-bar";
import type { WorkspaceIconName } from "./workspace-icons";
import {
  connectApiKeysPage,
  connectAssetsPage,
  connectChannelsPage,
  connectMcpPage,
  connectModelProvidersPage,
  connectModelsPage,
  connectRequestLog,
  connectRoutingPage,
  directoryMembersPage,
  evalReportsPage,
  evalSessionsPage,
  evalTracePage,
  productPages,
  shieldAuditPage,
  shieldPoliciesPage,
  worksAgentsPage,
  worksCapabilitiesPage,
  worksPersonaTemplatesPage,
  worksScheduledTasksPage,
  workspaceProducts,
  type WorkspaceArea,
  type WorkspacePage,
  type WorkspaceProduct,
} from "./workspace-products";
import {
  accessibleTenants,
  canImpersonateTenant,
  canManageTenantAgents,
  canReadDiagnostics,
  hasPlatformDomain,
  hasWorkspacePermission,
  type WorkspaceAccess,
  type WorkspaceScope,
} from "./workspace-scope";
import type { WorkspaceTrace } from "../eval/workspace-trace-data";
import type { EvalReportQueryParams } from "@/lib/api/eval-reports";
import type { WorkspaceSlots } from "./workspace-slots";
import { WorksAgentDetail } from "../works/works-agent-detail";
import type { WorksFirstTurn, WorksSessionSummary } from "../works/use-works-session";
import type { McpRecordTarget } from "../connect/use-mcp-resource";
import type { WorksApplicationTarget } from "../works/works-application-detail";
import type { SkillRecordTarget } from "../skills/skill-catalog";
import type { WorksTaskTarget } from "../works/works-scheduled-tasks";
import type { WorksTaskRunTarget } from "../works/works-scheduled-task-display";

export type WorkspaceView = {
  id: string;
  label: string;
  icon: WorkspaceIconName;
  product: WorkspaceArea | null;
  session?: AiGatewaySessionItem;
  trace?: WorkspaceTrace;
  record?: WorkspaceRecord;
  worksSession?: WorksSessionSummary;
  worksSessionModel?: WorksFirstTurn["model"];
};

export type WorkspaceRecord =
  | { kind: "routing-rule"; value: RoutingTarget }
  | { kind: "routing-limit"; value: RoutingTarget }
  | { kind: "policy"; value: ShieldPolicy }
  | { kind: "audit"; value: ShieldAuditEvent }
  | { kind: "member"; value: MemberDepartmentMember }
  | { kind: "agent"; value: WorksAgentSummary }
  | { kind: "scheduled-task"; value: WorksTaskTarget }
  | { kind: "scheduled-task-run"; value: WorksTaskRunTarget }
  | { kind: "persona-template"; value: Pick<WorksAgentTemplate, "id" | "name"> }
  | { kind: "works-application"; value: WorksApplicationTarget }
  | { kind: "connect-skill"; value: SkillRecordTarget }
  | { kind: "works-skill"; value: SkillRecordTarget; scope?: WorkspaceScope }
  | { kind: "model"; value: ConnectModelTarget; records?: readonly ConnectModelTarget[] }
  | { kind: "model-provider"; value: ProviderRef; records: readonly ProviderRef[] }
  | { kind: "mcp"; target: McpRecordTarget }
  | { kind: "eval-report"; value: { id: string; name: string; initialFilter?: Partial<EvalReportQueryParams> } };

export type OpenWorkspaceRecord = (record: WorkspaceRecord, target?: "current-tab" | "new-tab") => void;

const ConnectModelCatalog = dynamic(() => import("../connect/connect-model-catalog").then(({ ConnectModelCatalog }) => ConnectModelCatalog));
const ConnectModelProviders = dynamic(() => import("../connect/model-providers/provider-list").then(({ ConnectModelProviders }) => ConnectModelProviders));
const ConnectProviderDetail = dynamic(() => import("../connect/model-providers/provider-detail").then(({ ConnectProviderDetail }) => ConnectProviderDetail));
const ConnectModelDetail = dynamic(() => import("../connect/connect-model-detail").then(({ ConnectModelDetail }) => ConnectModelDetail));
const ConnectMcpDetail = dynamic(() => import("../connect/connect-mcp-detail").then(({ ConnectMcpDetail }) => ConnectMcpDetail));
const ConnectPersonalCredentials = dynamic(() => import("../connect/connect-credentials").then(({ ConnectPersonalCredentials }) => ConnectPersonalCredentials));
const ConnectCredentialReview = dynamic(() => import("../connect/connect-credentials").then(({ ConnectCredentialReviewPanel }) => ConnectCredentialReviewPanel));
const ConnectPlayground = dynamic(() => import("../connect/connect-demo-call").then(({ ConnectPlayground }) => ConnectPlayground));
const ConnectModelGroups = dynamic(() => import("../connect/connect-model-groups").then(({ ConnectModelGroups }) => ConnectModelGroups));
const ConnectEnterpriseChannels = dynamic(() => import("../connect/connect-enterprise-channels").then(({ ConnectEnterpriseChannels }) => ConnectEnterpriseChannels));
const ConnectRouting = dynamic(() => import("../connect/connect-routing").then(({ ConnectRouting }) => ConnectRouting));
const PersonalSettings = dynamic(() => import("./workspace-personal-settings").then(({ WorkspacePersonalSettings }) => WorkspacePersonalSettings));
const McpAssets = dynamic(() => import("../connect/mcp-catalog").then(({ McpCatalog }) => McpCatalog));
const WorksAgentCatalog = dynamic(() => import("../works/works-agent-catalog").then((module) => module.WorksAgentCatalog));
const WorksEnterpriseChannels = dynamic(() => import("../works/works-enterprise-channels").then(({ WorksEnterpriseChannels }) => WorksEnterpriseChannels));
const WorksAgentProfile = dynamic(() => import("../works/works-agent-profile").then((module) => module.WorksAgentProfile));
const WorksScheduledTasks = dynamic(() => import("../works/works-scheduled-tasks").then((module) => module.WorksScheduledTasks));
const WorksScheduledTaskDetail = dynamic(() => import("../works/works-scheduled-task-detail").then((module) => module.WorksScheduledTaskDetail));
const WorksScheduledTaskRunDetail = dynamic(() => import("../works/works-scheduled-task-run").then((module) => module.WorksScheduledTaskRunDetail));
const WorksConversationStart = dynamic(() => import("../works/works-conversation-start").then((module) => module.WorksConversationStart));
const WorksFileSpacePage = dynamic(() => import("../works/works-file-space").then((module) => module.WorksFileSpacePage));
const WorksPersonaTemplateCatalog = dynamic(() => import("../works/works-persona-templates").then((module) => module.WorksPersonaTemplateCatalog));
const WorksPersonaTemplateDetail = dynamic(() => import("../works/works-persona-templates").then((module) => module.WorksPersonaTemplateDetail));
const WorksApplicationCatalog = dynamic(() => import("../works/works-application-catalog").then((module) => module.WorksApplicationCatalog));
const WorksApplicationDetail = dynamic(() => import("../works/works-application-detail").then((module) => module.WorksApplicationDetail));
const SkillCatalog = dynamic(() => import("../skills/skill-catalog").then((module) => module.SkillCatalog));
const SkillDetail = dynamic(() => import("../skills/skill-detail").then((module) => module.SkillDetail));
const EvalReportsHub = dynamic(() => import("../eval/reports/eval-reports-hub").then((module) => module.EvalReportsHub));
const EvalReportStudio = dynamic(() => import("../eval/reports/eval-report-studio").then((module) => module.EvalReportStudio));
const renderSettingsHeader = (title: string) => <WorkspaceTitleBar title={title} />;
const settingsLabels = { views: { models: { description: "" }, keys: { description: "" } } };

export const WorkspaceFeaturePage = memo(function WorkspaceFeaturePage({
  tab,
  product,
  scope,
  access,
  licensed,
  slots,
  impersonatingTenantId,
  extensionSettings,
  productManagement,
  onRecordOpen,
  onPageOpen,
  onSessionOpen,
  onWorksAgentChat,
  onWorksChatAgentSelect,
  onWorksChatFilesApplied,
  onWorksFirstMessage,
  onWorksAgentUpdated,
  onWorksSessionOpen,
  onOpenMock,
  selectedWorksAgentId,
  worksChatAgentId,
  worksChatFiles,
  onTraceOpen,
  onTraceDetailOpen,
  onImpersonateTenant,
  sourceLabel,
  onReturn,
  onDetailClose,
}: {
  tab: Omit<WorkspaceView, "product">;
  product: WorkspaceArea | null;
  scope?: WorkspaceScope;
  access: WorkspaceAccess;
  licensed: readonly WorkspaceProduct[];
  slots: WorkspaceSlots;
  impersonatingTenantId?: string;
  extensionSettings: ReactNode;
  productManagement: ReactNode;
  onRecordOpen: OpenWorkspaceRecord;
  onPageOpen: (page: WorkspacePage, product: WorkspaceArea) => void;
  onSessionOpen: (session: AiGatewaySessionItem) => void;
  onWorksAgentChat: (agentId: string, workspaceId?: string, files?: File[]) => Promise<void>;
  onWorksChatAgentSelect: (agentId?: string) => void;
  onWorksChatFilesApplied: (files: File[]) => void;
  onWorksFirstMessage: (agentId: string, turn: WorksFirstTurn) => Promise<boolean>;
  onWorksAgentUpdated: (agent: WorksAgentSummary) => void;
  onWorksSessionOpen: (session: WorksSessionSummary, originScope?: WorkspaceScope) => void;
  onOpenMock?: () => void;
  selectedWorksAgentId?: string;
  worksChatAgentId?: string;
  worksChatFiles?: File[];
  onTraceOpen?: OpenTrace;
  onTraceDetailOpen?: (trace: WorkspaceTrace) => void;
  onImpersonateTenant?: (tenantId: string) => Promise<void>;
  sourceLabel?: string;
  onReturn?: () => void;
  onDetailClose?: () => void;
}) {
  const diagnostics = canReadDiagnostics(access, scope, licensed);
  const canManageAgents = canManageTenantAgents(access, scope?.tenantId);
  const keys = licensed.includes("connect") && hasWorkspacePermission(access, "connect", scope, "manage_keys");
  const canManageModels = hasWorkspacePermission(access, "connect", scope, "manage_models");
  const canInvokeModels = hasWorkspacePermission(access, "connect", scope, "invoke_models");
  const canManageMcp = hasWorkspacePermission(access, "connect", scope, "manage_mcp");
  const canManageSkills = hasWorkspacePermission(access, "connect", scope, "manage_skills");
  const canViewTenantRequests = hasWorkspacePermission(access, "connect", scope, "view_connect_requests");
  const activeTenant = access.tenants.find(({ id }) => id === scope?.tenantId);
  const tenantLabel = activeTenant?.label;
  const workspaceLabel = activeTenant?.workspaces.find(({ id }) => id === scope?.workspaceId)?.label;
  const createWorksWorkspaceLabel = hasWorkspacePermission(access, "works", scope, "write") ? workspaceLabel : undefined;
  const tenantWorkspaces = useMemo(
    () => (activeTenant?.workspaces ?? []).map(({ id, label }) => ({ id, label })),
    [activeTenant],
  );
  const writableWorksWorkspaceIds = useMemo(
    () => (activeTenant?.workspaces ?? [])
      .filter(({ products, permissions }) => products.includes("works") && permissions.includes("read") && permissions.includes("write"))
      .map(({ id }) => id),
    [activeTenant],
  );

  if (tab.session) return <SessionDetail session={tab.session} onBack={onReturn ?? (() => onPageOpen(evalSessionsPage, "eval"))} />;
  if (tab.trace) {
    return <TraceDetail trace={tab.trace} sourceLabel={sourceLabel} onReturn={onReturn} onBack={() => onPageOpen(evalTracePage, "eval")} />;
  }
  const record = tab.record;
  if (tab.id === connectRoutingPage.id || record?.kind === "routing-rule" || record?.kind === "routing-limit") {
    const target = record?.kind === "routing-rule" || record?.kind === "routing-limit" ? record : undefined;
    return <ConnectRouting key={JSON.stringify([scope?.tenantId, target?.kind, target?.value.id])}
      record={target && { ...target.value, section: target.kind === "routing-rule" ? "rules" : "limits" }}
      guardrailEnabled={slots["flow.canvas.action_nodes"].includes("shield-guardrail")}
      onBack={onDetailClose ?? (() => onPageOpen(connectRoutingPage, "connect"))}
      onOpen={(section, { id, name }, newTab) => onRecordOpen({ kind: section === "rules" ? "routing-rule" : "routing-limit", value: { id, name } }, newTab ? "new-tab" : "current-tab")} />;
  }
  const openConnectUsage = () => onPageOpen(connectRequestLog, "connect");
  if (record?.kind === "model-provider") return <ConnectProviderDetail key={record.value.id} target={record.value} records={record.records}
    onBack={() => onPageOpen(connectModelProvidersPage, "connect")} onClose={onDetailClose}
    onNavigate={value => onRecordOpen({ ...record, value }, "current-tab")}
    onOpenModel={canManageModels ? value => onRecordOpen({ kind: "model", value }, "new-tab") : undefined} />;
  if (record?.kind === "model") return <ConnectModelDetail key={record.value.id} model={record.value} records={record.records}
    canManage={canManageModels}
    onBack={() => onPageOpen(connectModelsPage, "connect")} onClose={onDetailClose}
    onNavigate={(value) => onRecordOpen({ ...record, value }, "current-tab")}
    onOpenProvider={keys ? value => onRecordOpen({ kind: "model-provider", value, records: [value] }, "new-tab") : undefined}
    onOpenUsage={openConnectUsage}
    onApiKeyOpen={() => onPageOpen(connectApiKeysPage, "connect")} />;
  if (record?.kind === "mcp") return <ConnectMcpDetail key={record.target.id} target={record.target}
    canManage={canManageMcp}
    onBack={() => onPageOpen(connectMcpPage, "connect")} onClose={onDetailClose}
    onOpenUsage={openConnectUsage}
    onNavigate={(target) => onRecordOpen({ ...record, target }, "current-tab")} />;
  if (record?.kind === "policy") return <ShieldPolicyDetail id={record.value.id} name={record.value.name}
    onBack={onReturn ?? (() => onPageOpen(shieldPoliciesPage, "shield"))} />;
  if (record?.kind === "audit") return <ShieldAuditDetail id={record.value.id} summary={record.value.summary}
    onBack={onReturn ?? (() => onPageOpen(shieldAuditPage, "shield"))} />;
  if (record?.kind === "member") return <DirectoryMemberDetail id={record.value.id} name={record.value.name}
    onBack={onReturn ?? (() => onPageOpen(directoryMembersPage, "directory"))} />;
  if (record?.kind === "agent") return <WorksAgentProfile
    key={record.value.id}
    id={record.value.id}
    name={record.value.name}
    tenantWide={canManageAgents}
    onBack={() => onPageOpen(worksAgentsPage, "works")}
    conversationWorkspaceId={hasWorkspacePermission(access, "works", scope, "write") ? scope?.workspaceId : undefined}
    onStartConversation={onWorksAgentChat}
    onAgentUpdated={onWorksAgentUpdated}
    onOpenTask={scope?.workspaceId === record.value.workspaceId && hasWorkspacePermission(access, "works", scope, "read")
      ? (value) => onRecordOpen({ kind: "scheduled-task", value }) : undefined}
    onOpenSession={scope?.workspaceId === record.value.workspaceId
      ? (session) => onWorksSessionOpen({ ...session, agentId: record.value.id }) : undefined}
    onOpenCapability={scope?.workspaceId === record.value.workspaceId ? (kind, id, name) => onRecordOpen({
      kind: kind === "apps" ? "works-application" : "works-skill",
      value: { id, name, recordIds: [id] },
    }) : undefined}
  />;
  if (record?.kind === "scheduled-task") return <WorksScheduledTaskDetail
    key={record.value.id}
    target={record.value}
    backLabel={sourceLabel ?? worksScheduledTasksPage.label}
    onBack={onReturn ?? (() => onPageOpen(worksScheduledTasksPage, "works"))}
    onClose={onDetailClose}
    onNavigate={(value) => onRecordOpen({ kind: "scheduled-task", value }, "current-tab")}
    onOpenRun={(value) => onRecordOpen({ kind: "scheduled-task-run", value })}
    onOpenMock={onOpenMock}
    onOpenAgent={(value) => onRecordOpen({ kind: "agent", value })}
  />;
  if (record?.kind === "scheduled-task-run") return <WorksScheduledTaskRunDetail
    key={record.value.id}
    target={record.value}
    onBack={onReturn ?? (() => onRecordOpen({ kind: "scheduled-task", value: { id: record.value.taskId, name: record.value.taskName } }, "current-tab"))}
    onClose={onDetailClose}
    onNavigate={(value) => onRecordOpen({ kind: "scheduled-task-run", value }, "current-tab")}
    onOpenSession={onWorksSessionOpen}
    onOpenTrace={diagnostics ? onTraceDetailOpen : undefined}
  />;
  if (record?.kind === "works-application") return <WorksApplicationDetail
    target={record.value}
    onBack={() => onPageOpen(worksCapabilitiesPage, "works")}
    onClose={onDetailClose}
    onNavigate={(value) => onRecordOpen({ kind: "works-application", value }, "current-tab")}
  />;
  if (record?.kind === "connect-skill" || record?.kind === "works-skill") {
    const area = record.kind === "connect-skill" ? "connect" : "works";
    const page = area === "connect" ? connectAssetsPage : worksCapabilitiesPage;
    return <SkillDetail
      key={record.value.id}
      area={area}
      target={record.value}
      listLabel={page.label}
      workspaceLabel={area === "works" ? workspaceLabel : undefined}
      workspaceIds={area === "connect" && canManageSkills ? activeTenant?.workspaces.filter(({ products }) => products.includes("works")).map(({ id }) => id) : undefined}
      canManage={area === "connect" && canManageSkills}
      onBack={onDetailClose ?? (() => onPageOpen(page, area))}
      onClose={onDetailClose}
      onNavigate={(value) => onRecordOpen({ kind: record.kind, value }, "current-tab")}
      onUseInWorks={area === "connect" && scope && licensed.includes("works") ? (workspaceId) => onRecordOpen({
        kind: "works-skill",
        value: { ...record.value, recordIds: [record.value.id] },
        scope: { tenantId: scope.tenantId, workspaceId },
      }) : undefined}
    />;
  }
  if (record?.kind === "persona-template") return <WorksPersonaTemplateDetail
    key={record.value.id}
    id={record.value.id}
    name={record.value.name}
    tenantWide={canManageAgents}
    createWorkspaceLabel={createWorksWorkspaceLabel}
    onBack={onReturn ?? (() => onPageOpen(worksPersonaTemplatesPage, "works"))}
    onOpenAgents={() => onPageOpen(worksAgentsPage, "works")}
    onStartConversation={onWorksAgentChat}
  />;
  if (record?.kind === "eval-report") return <EvalReportStudio
    key={record.value.id}
    reportId={record.value.id}
    initialTitle={record.value.name}
    initialFilter={record.value.initialFilter}
    onBack={onReturn ?? (() => onPageOpen(evalReportsPage, "eval"))}
    onOpenReport={(value) => onRecordOpen({ kind: "eval-report", value }, "new-tab")}
    onTraceOpen={diagnostics ? onTraceOpen : undefined}
  />;
  if (tab.worksSession) {
    return <WorksAgentDetail
      sessionId={tab.worksSession.id}
      sessionTitle={tab.worksSession.title}
      initialModel={tab.worksSessionModel}
      extensions={diagnostics ? slots["zenova.agent.detail_tabs"] : slots["zenova.agent.detail_tabs"].filter((id) => id !== "agent-eval")}
      onTraceDetailOpen={diagnostics ? onTraceDetailOpen : undefined}
      showShieldScore={slots["flow.canvas.action_nodes"].includes("shield-guardrail")}
      onEvalOpen={diagnostics ? () => onPageOpen(workspaceProducts.eval.overview, "eval") : undefined}
      onBack={() => onPageOpen(worksAgentsPage, "works")}
      onReturn={onReturn}
    />;
  }

  switch (tab.id) {
    case "conversation":
      return <WorksConversationStart
        workspaceId={scope?.workspaceId}
        tenantWide={canManageAgents}
        selectedAgentId={worksChatAgentId}
        incomingFiles={worksChatFiles}
        onFilesApplied={onWorksChatFilesApplied}
        onSelectAgent={onWorksChatAgentSelect}
        onStart={onWorksFirstMessage}
        onOpenAgents={() => onPageOpen(worksAgentsPage, "works")}
        onOpenApplication={(value) => onRecordOpen({ kind: "works-application", value })}
      />;
    case "files":
      return <WorksFileSpacePage
        canWrite={hasWorkspacePermission(access, "works", scope, "write")}
        onOpenSession={onWorksSessionOpen}
        onUseFiles={(agentId, files) => onWorksAgentChat(agentId, scope?.workspaceId, files)}
      />;
    case "works-agents":
      return <WorksAgentCatalog
        tenantWide={canManageAgents}
        createWorkspaceLabel={createWorksWorkspaceLabel}
        selectedAgentId={selectedWorksAgentId}
        writableWorkspaceIds={writableWorksWorkspaceIds}
        onOpen={(value) => onRecordOpen({ kind: "agent", value })}
        onStartConversation={onWorksAgentChat}
      />;
    case "agent-tasks":
      return <WorksScheduledTasks onOpenTask={(value) => onRecordOpen({ kind: "scheduled-task", value })} />;
    case "works-persona-templates":
      return <WorksPersonaTemplateCatalog
        onOpen={({ id, name }) => onRecordOpen({ kind: "persona-template", value: { id, name } })}
      />;
    case "works-capabilities":
      return <WorksApplicationCatalog
        onOpen={(value) => onRecordOpen({ kind: "works-application", value }, "current-tab")}
        onSkillOpen={(value) => onRecordOpen({ kind: "works-skill", value }, "current-tab")}
      />;
    case "works-im-tools":
      return <WorksEnterpriseChannels
        key={scope ? scope.tenantId + "/" + scope.workspaceId : undefined}
        workspaceLabel={workspaceLabel}
        canWrite={hasWorkspacePermission(access, "works", scope, "write")}
        onOpenAgents={() => onPageOpen(worksAgentsPage, "works")}
        onManage={licensed.includes("connect") && hasWorkspacePermission(access, "connect", scope, "manage_agents")
          ? () => onPageOpen(connectChannelsPage, "connect") : undefined}
      />;
    case "works-overview":
      return <WorkspaceSurface title={workspaceProducts.works.label}>
        <PageDescription className="mt-0">此功能尚未接入 Web 预览。</PageDescription>
      </WorkspaceSurface>;
    case "personal-settings":
      return <PersonalSettings
        accountIdentity={access.account}
        canManageKeys={keys}
        canReadLogs={diagnostics}
        showWorksSettings={licensed.includes("works") && accessibleTenants(access, "works").length > 0}
        defaultView="profile"
        embedded
        labels={settingsLabels}
        renderContentHeader={renderSettingsHeader}
      />;
    case "personal-usage":
      return <PersonalSettings accountIdentity={access.account} canReadLogs={diagnostics} defaultView="usage" embedded enabledViews={["profile", "preferences", "usage", "modelUsage", "callLogs"]} renderContentHeader={renderSettingsHeader} />;
    case "connect-overview":
      return <GatewayOverview onRequestLogOpen={canViewTenantRequests ? () => onPageOpen(connectRequestLog, "connect") : undefined} />;
    case "connect-requests":
      return <ConnectRequestLog title={tab.label} canViewTenantRequests={canViewTenantRequests}
        workspaces={tenantWorkspaces} onTraceOpen={diagnostics ? onTraceOpen : undefined}
        onOpenReport={licensed.includes("eval") && hasWorkspacePermission(access, "eval", scope, "read")
          ? (value) => onRecordOpen({ kind: "eval-report", value }) : undefined} />;
    case "connect-enterprise-channels":
      return <ConnectEnterpriseChannels
        onOpenSession={scope && licensed.includes("works") ? (session, workspaceId) => onWorksSessionOpen(session, { tenantId: scope.tenantId, workspaceId }) : undefined}
        onOpenTrace={diagnostics && slots["global.context.slide_drawer"] ? onTraceOpen : undefined}
      />;
    case "gateway-requests":
      return <GatewayRequestLog
        title={tab.label}
        onTraceOpen={onTraceOpen}
        workspaces={tenantWorkspaces}
        onOpenReport={licensed.includes("eval") ? (value) => onRecordOpen({ kind: "eval-report", value }) : undefined}
      />;
    case "eval-reports":
      return <EvalReportsHub
        title={tab.label}
        onOpenReport={(value) => onRecordOpen({ kind: "eval-report", value })}
      />;
    case "model-providers":
      return <ConnectModelProviders key={scope?.tenantId} onOpen={(value, records) => onRecordOpen({ kind: "model-provider", value, records }, "current-tab")} />;
    case "connect-models":
      return (
        <WorkspaceSurface title={tab.label}>
          <Tabs defaultValue="catalog" color="default">
            <TabsList aria-label="模型中心视图" className="max-w-full overflow-x-auto scrollbar-hide">
              <TabItem value="catalog" label="模型目录" className="shrink-0" />
              {keys && <TabItem value="groups" label="模型分组" className="shrink-0" />}
              {canInvokeModels && <TabItem value="playground" label="Playground 调试台" className="shrink-0" />}
            </TabsList>
            <TabPanel value="catalog" className="mt-4">
              <ConnectModelCatalog canManage={canManageModels}
                onOpen={(value, records) => onRecordOpen({ kind: "model", value, records }, "current-tab")}
                onOpenNewTab={(value, records) => onRecordOpen({ kind: "model", value, records }, "new-tab")}
              />
            </TabPanel>
            {keys && (
              <TabPanel value="groups" className="mt-4">
                <ConnectModelGroups />
              </TabPanel>
            )}
            {canInvokeModels && <TabPanel value="playground" className="mt-4">
              <ConnectPlayground onOpenUsage={openConnectUsage} />
            </TabPanel>}
          </Tabs>
        </WorkspaceSurface>
      );
    case "connect-keys":
      return (
        <WorkspaceSurface title={tab.label}>
          <Tabs defaultValue="keys" color="default">
            <TabsList aria-label="密钥与凭据视图">
              <TabItem value="keys" label="API 密钥" />
              <TabItem value="mcp-connections" label="MCP 连接" />
              {keys && <>
                <TabItem value="tenant-keys" label="租户密钥" />
                <TabItem value="applications" label="申请与连接令牌" />
                <TabItem value="credentials" label="凭据保险箱" />
                <TabItem value="response-states" label="对话续接" />
              </>}
            </TabsList>
            <TabPanel value="keys" className="mt-4"><ConnectPersonalCredentials kind="models" /></TabPanel>
            <TabPanel value="mcp-connections" className="mt-4"><ConnectPersonalCredentials kind="mcp" /></TabPanel>
            {keys && <>
              <TabPanel value="tenant-keys" className="mt-4">
                <PersonalSettings accountIdentity={access.account} canManageKeys defaultView="keys" embedded showNavigation={false} labels={{ views: { keys: { title: "租户密钥", description: "" } } }} />
              </TabPanel>
              <TabPanel value="applications" className="mt-4"><ConnectCredentialReview /></TabPanel>
              <TabPanel value="credentials" className="mt-4">
                <PageDescription className="mt-0">上游模型密钥与下游业务系统凭据托管于网关侧保险箱，客户端配置零密钥暴露（演示占位）。</PageDescription>
              </TabPanel>
              <TabPanel value="response-states" className="mt-4">
                <PageDescription className="mt-0">Responses API 对话续接元数据列表、保留天数与配额策略（演示占位）。</PageDescription>
              </TabPanel>
            </>}
          </Tabs>
        </WorkspaceSurface>
      );
    case "mcp":
      return (
        <WorkspaceSurface title={tab.label}>
          <Tabs defaultValue="mcp-list" color="default">
            <TabsList aria-label={`${connectMcpPage.label}视图`}>
              <TabItem value="mcp-list" label="MCP 服务" />
              {canManageMcp && <>
                <TabItem value="http-api" label="API 服务（API-to-MCP）" />
                <TabItem value="registry" label="外部注册中心" />
              </>}
            </TabsList>
            <TabPanel value="mcp-list" className="mt-4">
              <McpAssets canManage={canManageMcp} onOpen={(target) => onRecordOpen({ kind: "mcp", target }, "current-tab")} />
            </TabPanel>
            {canManageMcp && <>
              <TabPanel value="http-api" className="mt-4">
                <PageDescription className="mt-0">导入存量 HTTP 业务系统 OpenAPI 规范，零侵入转化为标准 MCP 工具并受控分发（演示占位）。</PageDescription>
              </TabPanel>
              <TabPanel value="registry" className="mt-4">
                <PageDescription className="mt-0">对接外部 MCP 与技能市场注册源并定期同步（演示占位）。</PageDescription>
              </TabPanel>
            </>}
          </Tabs>
        </WorkspaceSurface>
      );
    case "connect-assets":
      return <WorkspaceSurface title={tab.label}>
        <SkillCatalog area="connect" onOpen={(value) => onRecordOpen({ kind: "connect-skill", value }, "current-tab")}
          workspaces={canManageSkills ? undefined : activeTenant?.workspaces.filter(({ products, permissions }) =>
            products.includes("works") && permissions.includes("read")) ?? []} />
      </WorkspaceSurface>;
    case "sessions":
      return <GatewaySessions onSessionOpen={onSessionOpen} />;
    case "organization":
      return tenantLabel ? (
        <DirectoryOrganization
          title={tab.label}
          view="members"
          tenantLabel={tenantLabel}
          onMemberOpen={(value) => onRecordOpen({ kind: "member", value })}
        />
      ) : null;
    case "shield-policies":
      return <ShieldPolicyList title={tab.label} onOpen={(value) => onRecordOpen({ kind: "policy", value })} />;
    case "shield-arsenal":
      return <ShieldArsenal />;
    case "shield-audit":
      return <ShieldAuditList onOpen={(value) => onRecordOpen({ kind: "audit", value })} />;
    case "ops-overview":
      return (
        <OpsOverview
          canViewTenants={hasPlatformDomain(access.account, "governance") || hasPlatformDomain(access.account, "operations")}
          canManageConfig={hasPlatformDomain(access.account, "config")}
          onNavigate={(pageId) => {
            const target = productPages("ops").find((page) => page.id === pageId);
            if (target) onPageOpen(target, "ops");
          }}
        />
      );
    case "ops-tenants":
      return (
        <OpsTenants
          canImpersonate={canImpersonateTenant(access)}
          impersonatingTenantId={impersonatingTenantId}
          onImpersonate={async (tenantId) => {
            if (onImpersonateTenant) await onImpersonateTenant(tenantId);
          }}
        />
      );
    case "ops-gateway":
      return <OpsGatewayNodes />;
    case "ops-security":
      return <OpsPlatformSecurity />;
    case "market-products":
      return productManagement;
    case "market-plugins":
      return (
        <WorkspaceSurface title={tab.label} actions={extensionSettings}>
          <PageDescription className="mt-0">
            管理跨产品 UI 插槽与扩展组件。停用已被路由策略引用的 Shield 护栏节点时将触发引用冲突确认。
          </PageDescription>
        </WorkspaceSurface>
      );
    default:
      if (product && tab.id === workspaceProducts[product].overview.id) {
        return <ProductOverview access={access} product={product} scope={scope} onPageOpen={(page) => onPageOpen(page, product)} extensions={product === "market" ? extensionSettings : undefined} />;
      }
  }

  return (
    <WorkspaceSurface title={tab.label}>
      <PageDescription className="mt-0">此功能尚未接入 Web 预览。</PageDescription>
    </WorkspaceSurface>
  );
});
