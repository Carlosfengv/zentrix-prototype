"use client";

import dynamic from "next/dynamic";
import { memo, type ReactNode } from "react";
import type { AiGatewaySessionItem } from "@/components/blocks/ai-gateway-session-list-01";
import type { MemberDepartmentMember } from "@/components/blocks/member-department-01";
import type { ResourceCatalogItem } from "@/components/blocks/resource-catalog-01";
import { PageDescription } from "@/components/ui/page-layout";
import { GatewayRequestLog, TraceDetail, type OpenTrace } from "../eval/workspace-diagnostics";
import { DirectoryOrganization, DirectoryMemberDetail, type DirectoryDemo } from "../directory/directory-workspace";
import { ShieldAuditDetail, ShieldAuditList, ShieldPolicyDetail, ShieldPolicyList, type ShieldPolicyStates } from "../shield/shield-workspace";
import type { ShieldAuditEvent, ShieldPolicy } from "../shield/shield-data";
import { GatewayOverview, GatewaySessions, ProductOverview, SessionDetail, WorkspaceSurface } from "./zentrix-workspace-views";
import { WorkspaceTitleBar } from "./workspace-title-bar";
import type { WorkspaceIconName } from "./workspace-icons";
import { connectApiKeysPage, connectMcpPage, connectModelsPage, connectRequestLog, workspaceProducts, type WorkspaceArea, type WorkspacePage } from "./workspace-products";
import type { WorkspaceScope } from "./workspace-scope";
import type { WorkspaceTrace } from "../eval/workspace-trace-data";
import type { WorkspaceSlots } from "./workspace-slots";
import { WorksAgentDetail } from "../works/works-agent-detail";
import type { WorksSessionSummary } from "../works/use-works-session";
import type { McpRecordTarget } from "../connect/use-mcp-resource";

export type WorkspaceView = {
  id: string;
  label: string;
  icon: WorkspaceIconName;
  product: WorkspaceArea | null;
  session?: AiGatewaySessionItem;
  trace?: WorkspaceTrace;
  record?: WorkspaceRecord;
  worksSession?: WorksSessionSummary;
};

export type WorkspaceRecord =
  | { kind: "policy"; value: ShieldPolicy }
  | { kind: "audit"; value: ShieldAuditEvent }
  | { kind: "member"; value: MemberDepartmentMember }
  | { kind: "model"; value: ResourceCatalogItem; records?: readonly ResourceCatalogItem[] }
  | { kind: "mcp"; target: McpRecordTarget };

export type OpenWorkspaceRecord = (record: WorkspaceRecord, target?: "current-tab" | "new-tab") => void;

export type ShieldWorkspace = {
  states: ShieldPolicyStates;
  auditChanges: readonly ShieldAuditEvent[];
  onPolicyChange: (policy: ShieldPolicy, enabled: boolean) => void;
};

const ConnectModelCatalog = dynamic(() => import("../connect/connect-model-catalog").then(({ ConnectModelCatalog }) => ConnectModelCatalog));
const ConnectModelDetail = dynamic(() => import("../connect/connect-model-detail").then(({ ConnectModelDetail }) => ConnectModelDetail));
const ConnectMcpDetail = dynamic(() => import("../connect/connect-mcp-detail").then(({ ConnectMcpDetail }) => ConnectMcpDetail));
const PersonalSettings = dynamic(() => import("./workspace-personal-settings").then(({ WorkspacePersonalSettings }) => WorkspacePersonalSettings));
const McpAssets = dynamic(() => import("../connect/mcp-catalog").then(({ McpCatalog }) => McpCatalog));
const renderSettingsHeader = (title: string) => <WorkspaceTitleBar title={title} />;
const settingsLabels = { views: { models: { description: "" }, keys: { description: "" } } };

export const WorkspaceFeaturePage = memo(function WorkspaceFeaturePage({ tab, product, scope, directory, shield, slots, extensionSettings, productManagement, onRecordOpen, onPageOpen, onSessionOpen, onTraceOpen, sourceLabel, onReturn, onDetailClose }: {
  tab: Omit<WorkspaceView, "product">;
  product: WorkspaceArea | null;
  scope?: WorkspaceScope;
  directory: DirectoryDemo;
  shield: ShieldWorkspace;
  slots: WorkspaceSlots;
  extensionSettings: ReactNode;
  productManagement: ReactNode;
  onRecordOpen: OpenWorkspaceRecord;
  onPageOpen: (page: WorkspacePage, product: WorkspaceArea) => void;
  onSessionOpen: (session: AiGatewaySessionItem) => void;
  onTraceOpen?: OpenTrace;
  sourceLabel?: string;
  onReturn?: () => void;
  onDetailClose?: () => void;
}) {
  if (tab.session) return <SessionDetail session={tab.session} />;
  if (tab.trace) {
    return <TraceDetail trace={tab.trace} sourceLabel={sourceLabel} onReturn={onReturn} />;
  }
  const record = tab.record;
  if (record?.kind === "model") return <ConnectModelDetail key={record.value.id} model={record.value} records={record.records}
    onBack={() => onPageOpen(connectModelsPage, "connect")} onClose={onDetailClose}
    onNavigate={(value) => onRecordOpen({ ...record, value }, "current-tab")}
    onApiKeyOpen={() => onPageOpen(connectApiKeysPage, "connect")} />;
  if (record?.kind === "mcp") return <ConnectMcpDetail key={record.target.id} target={record.target}
    onBack={() => onPageOpen(connectMcpPage, "connect")} onClose={onDetailClose}
    onNavigate={(target) => onRecordOpen({ kind: "mcp", target }, "current-tab")} />;
  if (record?.kind === "policy") return <ShieldPolicyDetail policy={record.value} enabled={shield.states[record.value.id] ?? record.value.enabled} onChange={shield.onPolicyChange} onReturn={onReturn} />;
  if (record?.kind === "audit") return <ShieldAuditDetail event={record.value} onReturn={onReturn} />;
  if (record?.kind === "member") return <DirectoryMemberDetail member={record.value} onReturn={onReturn} />;
  if (tab.worksSession) {
    return <WorksAgentDetail
      sessionId={tab.worksSession.id}
      extensions={slots["zenova.agent.detail_tabs"]}
      onTraceOpen={onTraceOpen}
      onEvalOpen={() => onPageOpen(workspaceProducts.eval.overview, "eval")}
      onReturn={onReturn}
    />;
  }

  switch (tab.id) {
    case "works-overview":
      return <WorkspaceSurface title={workspaceProducts.works.label}>
        <PageDescription className="mt-0">此功能尚未接入 Web 预览。</PageDescription>
      </WorkspaceSurface>;
    case "personal-settings":
      return <PersonalSettings defaultView="profile" embedded lockedNavigation enabledViews={["models", "keys", "credentials", "profile", "preferences", "usage", "modelUsage", "callLogs"]} labels={settingsLabels} renderContentHeader={renderSettingsHeader} />;
    case "personal-usage":
      return <PersonalSettings defaultView="usage" embedded lockedNavigation enabledViews={["profile", "preferences", "usage", "modelUsage", "callLogs"]} renderContentHeader={renderSettingsHeader} />;
    case "connect-overview":
      return <GatewayOverview onRequestLogOpen={() => onPageOpen(connectRequestLog, "connect")} />;
    case "connect-requests":
    case "gateway-requests":
      return <GatewayRequestLog title={tab.label} onTraceOpen={onTraceOpen} endpoint={tab.id === "gateway-requests" ? "eval/requests" : "connect/requests"} />;
    case "model-services":
      return <PersonalSettings defaultView="models" embedded showNavigation={false} labels={settingsLabels} renderContentHeader={renderSettingsHeader} />;
    case "connect-models":
      return <WorkspaceSurface title={tab.label}><ConnectModelCatalog
        onOpen={(value, records) => onRecordOpen({ kind: "model", value, records }, "current-tab")}
        onOpenNewTab={(value, records) => onRecordOpen({ kind: "model", value, records }, "new-tab")} />
      </WorkspaceSurface>;
    case "connect-keys":
      return <PersonalSettings defaultView="keys" embedded showNavigation={false} labels={{ views: { keys: { title: tab.label, description: "" } } }} renderContentHeader={renderSettingsHeader} />;
    case "sessions":
      return <GatewaySessions onSessionOpen={onSessionOpen} />;
    case "mcp":
      return <WorkspaceSurface title={tab.label}><McpAssets onOpen={(target) => onRecordOpen({ kind: "mcp", target }, "current-tab")} /></WorkspaceSurface>;
    case "organization":
    case "members":
      return <DirectoryOrganization title={tab.label} view={tab.id === "organization" ? "departments" : "members"} directory={directory} onMemberOpen={(value) => onRecordOpen({ kind: "member", value })} />;
    case "shield-policies":
    case "shield-input":
    case "shield-interaction":
    case "shield-output":
      return <ShieldPolicyList
        title={tab.label}
        phase={tab.id === "shield-input" ? "输入" : tab.id === "shield-interaction" ? "工具调用" : tab.id === "shield-output" ? "输出" : undefined}
        states={shield.states}
        onOpen={(value) => onRecordOpen({ kind: "policy", value })}
      />;
    case "shield-audit":
      return <ShieldAuditList changes={shield.auditChanges} onOpen={(value) => onRecordOpen({ kind: "audit", value })} />;
    case "market-products":
      return productManagement;
    case "market-plugins":
      return <WorkspaceSurface title={tab.label} actions={extensionSettings} />;
    case "model-providers":
    case "routing":
    case "eval-overview":
    case "eval-models":
    case "agent-trace":
    case "directory-overview":
    case "market-apps":
      break;
    default:
      if (product && tab.id === workspaceProducts[product].overview.id) {
        return <ProductOverview product={product} scope={scope} onPageOpen={(page) => onPageOpen(page, product)} extensions={product === "market" ? extensionSettings : undefined} />;
      }
  }

  return <WorkspaceSurface title={tab.label}>
    <PageDescription className="mt-0">此功能尚未接入 Web 预览。</PageDescription>
  </WorkspaceSurface>;
});
