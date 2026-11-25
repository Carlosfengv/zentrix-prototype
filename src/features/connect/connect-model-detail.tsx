"use client";

import { useCallback, useMemo } from "react";
import { ModelDetail02, defaultModelAnalyticsDetail, type ModelAnalyticsDetailData } from "@/components/blocks/model-detail-02";
import { modelCatalogItems, type ResourceCatalogItem } from "@/components/blocks/resource-catalog-01";
import { toast } from "@/components/ui/toast";
import { modelProviderIcons } from "./connect-model-icons";
import { connectModelDescription, connectModelDetailLabels } from "./connect-model-labels";
import { WorkspaceRecordHeader } from "../workspace/workspace-record-header";

function mockModelDetail(model: ResourceCatalogItem): ModelAnalyticsDetailData {
  const base = defaultModelAnalyticsDetail;
  const localizedPoints = (points: ModelAnalyticsDetailData["activity"] | ModelAnalyticsDetailData["pricing"]["effectiveInput"]) => points.map((point) => ({ ...point, date: point.date.replace(/^Sep (\d+)/, "9月$1日") }));
  const names: Record<string, string> = {
    openai: model.provider,
    "openai-flex": `${model.provider}（弹性）`,
    "openai-fast": `${model.provider}（高速）`,
    azure: `${model.provider}（亚太）`,
    "azure-us": `${model.provider}（美国）`,
  };
  return {
    ...base,
    model: {
      name: model.name,
      provider: model.provider,
      slug: `${model.provider.toLowerCase().replace(/[^a-z0-9]+/g, "-")}/${model.modelId ?? model.id}`,
      description: connectModelDescription(model.id),
      facts: [
        { label: "模型类型", value: connectModelDetailLabels[model.typeLabel] ?? model.typeLabel },
        { label: "输入 / 输出价格", value: "$10 / $50", unit: "每百万 Token" },
        { label: "上下文窗口", value: model.context ?? "—", detail: `最大输出：${model.maxOutput ?? "—"}` },
        { label: "上架日期", value: model.createdAt },
      ],
    },
    providers: base.providers.map((provider) => ({ ...provider, name: names[provider.id] ?? provider.name })),
    pricing: { ...base.pricing,
      effectiveInput: localizedPoints(base.pricing.effectiveInput), effectiveOutput: localizedPoints(base.pricing.effectiveOutput),
      listedInput: localizedPoints(base.pricing.listedInput), listedOutput: localizedPoints(base.pricing.listedOutput),
      providers: base.pricing.providers.map((provider) => ({ ...provider, name: names[provider.id] ?? provider.name })) },
    performance: { ...base.performance, charts: base.performance.charts.map((chart) => ({ ...chart, title: connectModelDetailLabels[chart.title] ?? chart.title, unit: chart.unit === "s" ? "秒" : chart.unit === "tok/s" ? "Token/秒" : chart.unit, data: chart.data.map((point) => ({ ...point, date: point.date.replace(/^Sep (\d+)/, "9月$1日") })), series: chart.series.map((series) => ({ ...series, label: names[series.key] ?? series.label, average: series.average.replace("tok/s", "Token/秒").replace(/ s$/, " 秒") })) })) },
    uptime: { ...base.uptime, rangeLabel: "9月5日 09:00 — 9月8日 09:00" },
    benchmarkIndexes: base.benchmarkIndexes.map((item) => ({ ...item, label: connectModelDetailLabels[item.label] ?? item.label })),
    benchmarkGroups: base.benchmarkGroups.map((group) => ({ ...group, label: connectModelDetailLabels[group.label] ?? group.label, metrics: group.metrics.map((metric) => ({ ...metric, label: connectModelDetailLabels[metric.label] ?? metric.label, description: "参考该项标准评测任务的表现，用于比较模型能力。" })) })),
    apps: base.apps.map((app) => ({ ...app, description: ({ "hermes-agent": "支持持续记忆、工具调用和定时任务的开源智能体。", codex: "协助完成代码编写、审查和交付的编程智能体。", cursor: "集成 AI 能力的代码编辑器。", omp: "支持工具调用与工作流编排的智能体应用。", pi: "可定制的个人编程智能体。" } as Record<string, string>)[app.id] ?? "通过网关调用模型的应用。" })),
    appActivity: base.appActivity.map((point) => ({ ...point, date: point.date.replace(/^Sep (\d+)/, "9月$1日") })),
    activity: base.activity.map((point) => ({ ...point, date: point.date.replace(/^Sep (\d+)/, "9月$1日") })),
    faqs: [
      { id: "what-is", question: `${model.name} 是什么模型？`, answer: connectModelDescription(model.id) },
      { id: "cost", question: `${model.name} 如何计费？`, answer: "当前展示的价格为每百万输入 Token 10 美元、每百万输出 Token 50 美元。价格分析中可查看不同供应商、缓存命中和路由方式对应的成本。" },
      { id: "context", question: `${model.name} 的上下文和最大输出是多少？`, answer: `目录中展示的上下文窗口为 ${model.context ?? "—"}，最大输出为 ${model.maxOutput ?? "—"}。` },
      { id: "tools", question: "如何使用工具调用和结构化输出？", answer: "在调用参数中配置 tools、tool_choice 或 response_format。可用参数取决于所选模型类型及供应商接口。" },
      { id: "modalities", question: "支持哪些输入和输出？", answer: `该模型的目录类型为「${connectModelDetailLabels[model.typeLabel] ?? model.typeLabel}」，可在接入配置中查看相应的输入、输出与调用参数。` },
      { id: "providers", question: `${model.name} 有哪些供应商路由？`, answer: `当前包含 ${model.provider} 的标准、弹性、高速及区域路由，可根据价格、延迟、吞吐量和可用性比较选择。` },
      { id: "released", question: "模型何时上架？", answer: `目录中记录的上架日期为 ${model.createdAt}。` },
    ],
  };
}

export function ConnectModelDetail({ model, records = modelCatalogItems, onBack, onClose, onNavigate, onApiKeyOpen }: {
  model: ResourceCatalogItem;
  records?: readonly ResourceCatalogItem[];
  onBack: () => void;
  onClose?: () => void;
  onNavigate: (model: ResourceCatalogItem) => void;
  onApiKeyOpen: () => void;
}) {
  const data = useMemo(() => mockModelDetail(model), [model]);
  const renderProviderIcon = useCallback((_name: string, size: number) => {
    const Icon = modelProviderIcons[model.provider as keyof typeof modelProviderIcons];
    return Icon ? <Icon aria-hidden size={size} /> : null;
  }, [model.provider]);

  return <ModelDetail02 embedded data={data} labels={connectModelDetailLabels} locale="zh-CN" renderProviderIcon={renderProviderIcon}
    renderContentHeader={() => <WorkspaceRecordHeader record={model} records={records} listLabel="模型" onBack={onBack} onClose={onClose} onNavigate={onNavigate} />}
    onOpenPlayground={() => toast.info("模型调试功能尚未接入 Web 预览。")}
    onRequestApiKey={onApiKeyOpen}
    onProviderSelect={(id) => toast.info(`${data.providers.find((provider) => provider.id === id)?.name ?? "供应商"} 路由详情尚未接入 Web 预览。`)} />;
}
