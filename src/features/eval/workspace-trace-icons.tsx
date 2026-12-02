"use client";

import ClaudeColor from "@lobehub/icons/es/Claude/components/Color";
import Image from "next/image";
import type { AgentMessageTraceSpan } from "@/components/blocks/agent-message-trace-01";
import { ResourceListItemIcon } from "@/components/blocks/resource-list-table-01";
import feishuLogo from "@/components/blocks/resource-detail-page-01/feishu.svg";
import { useMockCollection, useMockRecord } from "@/lib/api/hooks";
import type { WorksModel } from "@/lib/api/works";
import { worksApplicationsPath, type WorksApplication } from "@/lib/api/works-applications";
import { worksModelsPath, type WorksModelOptions } from "@/lib/api/works-models";
import { getModelProviderIcon } from "../connect/connect-model-icons";
import { toMcpListItem } from "../connect/mcp-resource-view";

function readString(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function spanModel(span: AgentMessageTraceSpan): WorksModel | undefined {
  if (span.kind === "chat") {
    return { model: span.model, provider: span.provider, modelId: readString(span.attributes?.["model.id"]) };
  }
  if (span.kind !== "tool" || span.operation !== "gateway.route" || !span.output || typeof span.output !== "object") return;
  const output = span.output as Record<string, unknown>;
  return { model: readString(output.model), provider: readString(output.provider), modelId: readString(output.modelId) };
}

function mcpApplicationId(span: AgentMessageTraceSpan) {
  if (span.kind !== "tool") return;
  const operation = !span.operation || span.operation === "execute_tool" ? span.toolName ?? span.name : span.operation;
  const separator = operation.lastIndexOf(".");
  if (separator <= 0) return;
  const id = operation.slice(0, separator);
  return id === "gateway" || id === "skill" ? undefined : id;
}

function modelBrandIcon(vendor?: string) {
  return vendor === "Anthropic" ? ClaudeColor : getModelProviderIcon(vendor);
}

export function useSessionTraceSpanIcon(spans: readonly AgentMessageTraceSpan[]) {
  const { data: modelOptions } = useMockRecord<WorksModelOptions>(worksModelsPath);
  const { data: applications } = useMockCollection<WorksApplication>(worksApplicationsPath, {
    enabled: spans.some(span => mcpApplicationId(span) !== undefined),
  });

  return function renderSpanIcon(span: AgentMessageTraceSpan) {
    const model = spanModel(span);
    if (model) {
      const configured = modelOptions?.models.find(item => model.modelId
        ? item.id === model.modelId
        : item.name === model.model && item.provider === model.provider);
      const Logo = modelBrandIcon(configured?.vendor) ?? modelBrandIcon(model.provider);
      return Logo && <Logo size={20} aria-hidden />;
    }

    const appId = mcpApplicationId(span);
    const application = appId && applications?.find(app => app.id === appId);
    if (!application) return;
    if (application.id === "feishu-suite" && application.brandIcon === "bytedance") {
      return <Image alt="" src={typeof feishuLogo === "string" ? feishuLogo : feishuLogo.src}
        width={20} height={16} unoptimized />;
    }
    const resource = toMcpListItem(application);
    return resource.brandIcon || resource.iconName ? <ResourceListItemIcon resource={resource} /> : undefined;
  };
}
