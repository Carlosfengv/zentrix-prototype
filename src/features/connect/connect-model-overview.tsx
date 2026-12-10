"use client";

import { displayValue } from "@/lib/display-value";
import { useId, useState, type ReactNode } from "react";
import type { FaqRecord } from "@/components/blocks/model-detail-02";
import { AccordionContent, AccordionGroup, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Markdown } from "@/components/ui/markdown";
import { MetricCard } from "@/components/ui/metric-card";
import { PageSubnav, PageSubnavItem, PageSubnavList } from "@/components/ui/page-layout";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ConnectModelRecord, OpenRouterModelReference } from "@/lib/api/connect-models";
import { connectModelUsd, formatConnectModelModalities, formatConnectModelPrice } from "./connect-model-labels";

const sections = [
  ["overview", "概览"],
  ["specifications", "技术规格"],
  ["pricing", "参考价"],
  ["faq", "常见问题"],
] as const;

type Section = (typeof sections)[number][0];

export function ConnectModelOverview({ model, description }: { model: ConnectModelRecord; description: string }) {
  const instanceId = useId();
  const [activeSection, setActiveSection] = useState<Section>("overview");
  const headingId = (section: Section) => `${instanceId}-${section}`;

  function goToSection(section: Section) {
    const heading = document.getElementById(headingId(section));
    if (!heading) return;
    setActiveSection(section);
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start", inline: "nearest" });
  }

  return <div role="region" aria-label="模型详情" className="@container min-w-0 space-y-8 pb-2">
    <PageSubnav aria-label="模型详情目录" className="sticky -top-3 z-raised overflow-x-auto bg-surface-floating px-0 py-1.5 xl:top-0">
      <PageSubnavList className="w-max min-w-max" activeValue={activeSection}>
        {sections.map(([id, label]) => <PageSubnavItem key={id} value={id} href={`#${headingId(id)}`} onClick={event => {
          event.preventDefault();
          goToSection(id);
        }}>{label}</PageSubnavItem>)}
      </PageSubnavList>
    </PageSubnav>

    <OverviewSection title="模型概览" headingId={headingId("overview")}>
      <Card className="border-hairline border-border bg-surface-floating py-4">
        <CardContent className="space-y-3 px-3 sm:px-5">
          <Markdown text={description.trim() ? description : "暂无模型详情。"} codeVariant="plain" footnoteLabel="脚注"
            className="wrap-anywhere text-fg-muted" />
          {!model.openRouter && <p className="text-label text-fg-muted">原型目录样例</p>}
        </CardContent>
      </Card>
    </OverviewSection>

    <OverviewSection title="技术规格" headingId={headingId("specifications")}>
      <ModelSpecifications model={model} />
    </OverviewSection>

    <OverviewSection title="调用参考价" headingId={headingId("pricing")}>
      <ModelPricing price={model.openRouter?.textPricePerMillion} />
    </OverviewSection>

    <OverviewSection title="常见问题" headingId={headingId("faq")}>
      <ModelFaqs model={model} />
    </OverviewSection>

    <Button size="sm" type="button" variant="tertiary" onClick={() => goToSection("overview")}>返回顶部</Button>
  </div>;
}

function OverviewSection({ title, headingId, children }: { title: string; headingId: string; children: ReactNode }) {
  return <section aria-labelledby={headingId} className="space-y-4">
    <h2 id={headingId} tabIndex={-1} className="scroll-mt-14 text-heading font-semibold text-fg-default">{title}</h2>
    {children}
  </section>;
}

function ModelSpecifications({ model }: { model: ConnectModelRecord }) {
  const reference = model.openRouter;
  const embedding = model.typeLabel === "Embedding";
  const outputUnit = embedding ? "维" : "Token";

  return <div className="grid gap-3 @sm:grid-cols-2 @4xl:grid-cols-4">
    <MetricCard className="self-stretch" label="上下文窗口" value={displayValue(model.context)} unit={reference ? "Token" : undefined} />
    {model.maxOutput && <MetricCard className="self-stretch" label={embedding ? "向量维度" : "最大输出"}
      value={model.maxOutput} unit={reference ? outputUnit : undefined} />}
    {reference && <>
      <MetricCard className="self-stretch" label="输入模态" value={formatConnectModelModalities(reference.inputModalities)}
        valueClassName="whitespace-normal wrap-anywhere text-body" />
      <MetricCard className="self-stretch" label="输出模态" value={formatConnectModelModalities(reference.outputModalities)}
        valueClassName="whitespace-normal wrap-anywhere text-body" />
    </>}
  </div>;
}

function ModelPricing({ price }: { price: OpenRouterModelReference["textPricePerMillion"] }) {
  if (!price) return <p className="text-body text-fg-muted">暂无参考报价。</p>;

  return <div className="space-y-4">
    <div className={price.output === undefined ? "grid gap-3" : "grid gap-3 @sm:grid-cols-2"}>
      <MetricCard label="输入参考价" value={connectModelUsd.format(price.input)} meta="每百万文本 Token" />
      {price.output !== undefined && <MetricCard label="输出参考价" value={connectModelUsd.format(price.output)} meta="每百万文本 Token" />}
    </div>
    {!!price.tiers?.length && <div className="space-y-2">
      <h3 className="text-body font-semibold text-fg-default">长输入计价</h3>
      <Table aria-label="长输入计价档位" variant="bordered" size="sm">
        <TableHeader><TableRow>
          <TableHead scope="col">输入长度</TableHead>
          <TableHead scope="col">输入参考价</TableHead>
          <TableHead scope="col">输出参考价</TableHead>
        </TableRow></TableHeader>
        <TableBody>{price.tiers.map(tier => <TableRow key={tier.minInputTokens}>
          <TableCell>≥ {tier.minInputTokens.toLocaleString("en-US")} Token</TableCell>
          <TableCell className="tabular-nums">{connectModelUsd.format(tier.input)}</TableCell>
          <TableCell className="tabular-nums">{connectModelUsd.format(tier.output)}</TableCell>
        </TableRow>)}</TableBody>
      </Table>
    </div>}
  </div>;
}

function ModelFaqs({ model }: { model: ConnectModelRecord }) {
  const reference = model.openRouter;
  const faqs: FaqRecord[] = [];

  if (reference) {
    const input = formatConnectModelModalities(reference.inputModalities);
    const output = formatConnectModelModalities(reference.outputModalities);
    const price = formatConnectModelPrice(reference.textPricePerMillion);
    const featureAnswers = [];
    if (reference.capabilities.includes("工具调用")) featureAnswers.push("支持工具调用，可让模型按任务选择业务工具。");
    if (reference.capabilities.includes("结构化输出")) featureAnswers.push("支持结构化输出，可按约定格式返回数据。");
    faqs.push({ id: "modalities", question: "支持哪些输入和输出？", answer: `支持${input}输入，返回${output}。` });
    if (model.context) {
      const maxOutput = model.maxOutput
        ? model.typeLabel === "Embedding" ? `默认向量维度为 ${model.maxOutput}。` : `最大输出为 ${model.maxOutput} Token。`
        : "";
      faqs.push({ id: "context", question: "上下文窗口有多大？", answer: `上下文窗口为 ${model.context} Token。${maxOutput}` });
    }
    faqs.push({ id: "pricing", question: "模型如何计费？", answer: price ? `每百万文本 Token 的基础参考价为${price}。` : "暂无该模型的参考报价。" });
    if (featureAnswers.length) {
      faqs.push({ id: "features", question: "支持哪些扩展调用能力？", answer: featureAnswers.join("") });
    }
  }

  faqs.push({ id: "access", question: "如何通过 Connect 调用？", answer: "在「API 调用」页签查看网关地址、模型 ID 和请求示例。调用时使用获得授权的 API Key。" });

  return <AccordionGroup className="w-full" collapsible type="single">
    {faqs.map((faq, index) => <AccordionItem key={faq.id} index={index} value={faq.id}>
      <AccordionTrigger>{faq.question}</AccordionTrigger>
      <AccordionContent><p>{faq.answer}</p></AccordionContent>
    </AccordionItem>)}
  </AccordionGroup>;
}
