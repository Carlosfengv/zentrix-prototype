"use client";

import { useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DetailList, DetailListItem, DetailListLabel, DetailListSection, DetailListSectionLabel, DetailListSeparator, DetailListValue } from "@/components/ui/detail-list";
import { InlineNotice } from "@/components/ui/inline-notice";
import { MetricCard } from "@/components/ui/metric-card";
import { PageBody } from "@/components/ui/page-layout";
import { ResourceDetailLayout } from "@/components/ui/resource-detail-layout";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TabItem, TabPanel, Tabs, TabsList } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { connectModelProvidersPath, type ProviderDetail, type ProviderRef } from "@/lib/api/connect-model-providers";
import type { ConnectModelTarget } from "@/lib/api/connect-models";
import { useMockMutation, useMockRecord, useMockScope } from "@/lib/api/hooks";
import { displayValue, EMPTY_VALUE } from "@/lib/display-value";
import { WorkspaceLoadState } from "../../workspace/zentrix-workspace-views";
import { connectModelProvidersPage } from "../../workspace/workspace-products";
import { WorkspaceRecordHeader } from "../../workspace/workspace-record-header";
import { formatTokens, number } from "../connect-request-log-data";
import { balanceLabels, providerDate, ProviderHealth, ProviderLogo, providerMoney, ProviderStateSwitch, verdictLabels } from "./provider-display";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <DetailListItem><DetailListLabel>{label}</DetailListLabel><DetailListValue className="wrap-anywhere">{children}</DetailListValue></DetailListItem>;
}

function ProviderProperties({ provider: p }: { provider: ProviderDetail }) {
  return <DetailList aria-label="供应商配置与状态">
    <DetailListSection>
      <DetailListSectionLabel>接入配置</DetailListSectionLabel>
      <Fact label="供应商类型"><code>{p.providerType}</code></Fact>
      <Fact label="服务地址"><code>{p.config.base_url}</code></Fact>
      <Fact label="接口协议">{p.wireProtocol === "anthropicMessages" ? "Anthropic Messages" : "OpenAI Chat Completions"}</Fact>
      <Fact label="鉴权方式">{p.authMode === "account_pool" ? "账号池" : "无鉴权"}</Fact>
      {p.authMode !== "none" && <Fact label="密钥传递方式">{p.authScheme === "xApiKey" ? "x-api-key" : "Bearer Token"}</Fact>}
      <Fact label="启用"><ProviderStateSwitch provider={p} /></Fact>
    </DetailListSection>
    <DetailListSeparator />
    <DetailListSection>
      <DetailListSectionLabel>运行信息</DetailListSectionLabel>
      <Fact label="最近探活">{providerDate(p.health.lastCheckedAt)}</Fact>
      <Fact label="探活延迟">{p.blocker || p.health.latencyMs == null ? EMPTY_VALUE : `${p.health.latencyMs} ms`}</Fact>
      {p.balance && <Fact label="上游余额">{providerMoney(p.balance.remainingMicro, p.balance.currency)} · {balanceLabels[p.balance.state]}</Fact>}
      <Fact label="本月 Token">{number.format(p.tokenUsage)}</Fact>
      <Fact label="本月费用">{providerMoney(p.monthToDateCostMicro)}</Fact>
      <Fact label="创建时间">{providerDate(p.createdAt)}</Fact>
      <Fact label="配置更新时间">{providerDate(p.updatedAt)}</Fact>
    </DetailListSection>
  </DetailList>;
}

function DetailTable({ label, headings, rows, empty }: {
  label: string; headings: string[]; rows: { id: string; cells: ReactNode[] }[]; empty: string;
}) {
  return <Table aria-label={label} variant="bordered" size="sm">
    <TableHeader><TableRow>{headings.map(heading => <TableHead key={heading} scope="col" className="whitespace-nowrap">{heading}</TableHead>)}</TableRow></TableHeader>
    <TableBody>{rows.length ? rows.map(({ id, cells }, index) => <TableRow key={id} index={index}>
      {cells.map((cell, i) => <TableCell key={headings[i]}>{cell}</TableCell>)}
    </TableRow>) : <TableRow><TableCell colSpan={headings.length} className="py-8 text-center text-fg-muted">{empty}</TableCell></TableRow>}</TableBody>
  </Table>;
}

const blockerDetails = {
  providerDisabled: "供应商已停用。启用后可继续检查接入配置。",
  noEnabledModels: "当前没有已启用的上游模型，供应商暂时无法接收流量。",
  noUsableAccount: "账号池中没有可用账号，可在「账号」中查看原因。",
};

function UpstreamModels({ provider: p, onOpenModel }: { provider: ProviderDetail; onOpenModel?: (model: ConnectModelTarget) => void }) {
  return <div className="space-y-3">
    {p.blocker ? <InlineNotice variant="emphasized" tone="warning">{blockerDetails[p.blocker]}</InlineNotice> :
      p.health.latestFailure && <InlineNotice variant="emphasized" tone="danger">{p.health.latestFailure}</InlineNotice>}
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-body font-semibold">上游模型</h2>
      <span className="text-label text-fg-muted">{p.upstreamModels.filter(m => m.enabled).length} / {p.models.totalCount} 已启用</span>
    </div>
    <DetailTable label="上游模型" headings={["上游模型名", "关联模型", "状态"]} empty="尚未同步上游模型"
      rows={p.upstreamModels.map(({ modelName, enabled, linkedModel }) => ({
        id: modelName, cells: [
          <code key="upstream" className="whitespace-nowrap">{modelName}</code>,
          linkedModel && onOpenModel ? <Button key="linked" variant="link" size="sm" onClick={() => onOpenModel(linkedModel)}>{linkedModel.name}</Button> : linkedModel?.name ?? "未关联",
          <Badge key="state" size="sm" status={enabled ? "success" : "neutral"}>{enabled ? "已启用" : "未启用"}</Badge>,
        ],
      }))} />
  </div>;
}

function UsagePanel({ provider: p }: { provider: ProviderDetail }) {
  const used = p.upstreamModels.filter(model => model.usage.attempts > 0);
  const attempts = used.reduce((sum, model) => sum + model.usage.attempts, 0);
  return <div className="space-y-3">
    <div className="grid gap-2 sm:grid-cols-3">
      <MetricCard label="本月上游请求" value={number.format(attempts)} />
      <MetricCard label="本月 Token" value={formatTokens(p.tokenUsage)} />
      <MetricCard label="本月费用" value={providerMoney(p.monthToDateCostMicro)} />
    </div>
    <DetailTable label="本月各模型调用情况" headings={["上游模型", "请求数", "成功率", "Token", "费用"]} empty="本月暂无上游调用记录"
      rows={used.map(({ modelName, usage }) => ({ id: modelName, cells: [
        modelName, number.format(usage.attempts), `${(100 * usage.succeeded / usage.attempts).toFixed(1)}%`,
        number.format(usage.tokenUsage), providerMoney(usage.costMicro),
      ] }))} />
  </div>;
}

export function ConnectProviderDetail({ target, records, onNavigate, onBack, onClose, onOpenModel }: {
  target: ProviderRef; records: readonly ProviderRef[]; onNavigate: (record: ProviderRef) => void;
  onBack: () => void; onClose?: () => void; onOpenModel?: (model: ConnectModelTarget) => void;
}) {
  const path = `${connectModelProvidersPath}/${encodeURIComponent(target.id)}`;
  const query = useMockRecord<ProviderDetail>(path);
  const probe = useMockMutation<ProviderDetail>(`${path}/probe`);
  const readOnly = useMockScope().scenario === "readonly";
  const [tab, setTab] = useState("basic");
  const p = query.data;
  const header = <WorkspaceRecordHeader record={p ?? target} records={query.isError ? [] : records} recordLabel="供应商"
    listLabel={connectModelProvidersPage.label} onBack={onBack} onClose={onClose} onNavigate={onNavigate} />;
  if (query.isError || !p) return <div className="flex h-full min-h-0 flex-col">{header}<PageBody className="max-w-none p-4">
    <WorkspaceLoadState error={query.error} loadingLabel="正在加载供应商详情…" onRetry={() => void query.refetch()} />
  </PageBody></div>;

  function testConnection() {
    probe.mutate({}, { onSuccess: updated => {
      setTab("availability");
      const latest = updated.probes[0];
      if (latest.result === "success") toast.success("模拟连接测试通过");
      else toast(latest.conclusion ?? "模拟连接测试已完成");
    } });
  }

  return <Tabs value={tab} onValueChange={setTab} variant="pill" className="h-full min-h-0 min-w-0 flex-1">
    <ResourceDetailLayout embedded contentHeader={header} title={p.name} description={p.description}
      leading={<ProviderLogo type={p.providerType} />} status={<ProviderHealth provider={p} />}
      actions={<Button variant="tertiary" size="sm" disabled={readOnly || probe.isPending} loading={probe.isPending} onClick={testConnection}>模拟测试连接</Button>}
      tabs={<TabsList aria-label="供应商详情" className="my-0 w-max max-w-none">
        <TabItem value="basic" label="基本信息" />
        {p.authMode === "account_pool" && <TabItem value="accounts" label="账号" />}
        <TabItem value="usage" label="调用情况" />
        <TabItem value="attestation" label="模型真伪" />
        <TabItem value="availability" label="可用性探查" />
        <TabItem value="benchmark" label="性能测试" />
        <TabItem value="audit" label="操作审计" />
      </TabsList>}
      aside={tab === "basic" && <ProviderProperties provider={p} />} asideLabel="供应商属性" asideSide="left" asideWidth="21rem"
      scrollMode={tab === "basic" ? "columns" : "body"}>
      <TabPanel value="basic"><UpstreamModels provider={p} onOpenModel={onOpenModel} /></TabPanel>
      {p.authMode === "account_pool" && <TabPanel value="accounts">
        <DetailTable label="上游账号" headings={["账号", "密钥掩码", "状态", "并发上限", "异常原因"]} empty="账号池中暂无账号"
          rows={p.accounts.map(a => ({ id: a.id, cells: [
            a.accountLabel, <code key="mask" className="whitespace-nowrap">{a.maskedKey}</code>,
            <Badge key="state" size="sm" status={a.status === "error" ? "danger" : a.cooldownReasonLabel ? "warning" : a.status === "active" ? "success" : "neutral"}>
              {a.cooldownReasonLabel ? "冷却中" : { active: "可用", error: "异常", disabled: "已停用" }[a.status]}
            </Badge>, a.concurrencyLimit ?? "不限", displayValue(a.errorReasonLabel ?? a.cooldownReasonLabel),
          ] }))} />
      </TabPanel>}
      <TabPanel value="usage"><UsagePanel provider={p} /></TabPanel>
      <TabPanel value="attestation">
        <DetailTable label="模型真伪核验" headings={["上游模型", "核验结论", "最近核验"]} empty="暂无已启用模型可供核验"
          rows={p.upstreamModels.filter(m => m.enabled).map(({ modelName, attestation }) => ({ id: modelName, cells: [
            modelName, <Badge key="verdict" size="sm" status={attestation.verdict === "pending" ? "neutral" : "success"}>{verdictLabels[attestation.verdict]}</Badge>,
            providerDate(attestation.lastRunAt),
          ] }))} />
      </TabPanel>
      <TabPanel value="availability">
        <DetailTable label="可用性探查记录" headings={["检查时间", "网关节点", "检查项", "结果", "延迟", "原因"]} empty="暂无探查记录，可使用「模拟测试连接」进行检查。"
          rows={p.probes.map(item => ({ id: item.id, cells: [
            providerDate(item.checkedAt), item.nodeName, item.interfaceLabel,
            <Badge key="result" size="sm" status={item.result === "success" ? "success" : item.result === "failed" ? "danger" : "neutral"}>
              {{ success: "成功", failed: "失败", skipped: "已跳过" }[item.result]}</Badge>,
            item.latencyMs == null ? EMPTY_VALUE : `${item.latencyMs} ms`, displayValue(item.conclusion),
          ] }))} />
      </TabPanel>
      <TabPanel value="benchmark">
        <DetailTable label="性能测试记录" headings={["测试模型", "并发阶梯", "状态", "完成请求", "测试时间"]} empty="暂无性能测试记录"
          rows={p.benchmarks.map(run => ({ id: run.id, cells: [
            run.modelName, run.concurrencyLevels.join(" / "), <Badge key="result" size="sm" status={run.status === "succeeded" ? "success" : "danger"}>{run.status === "succeeded" ? "已完成" : "失败"}</Badge>,
            `${run.completedRequests} / ${run.totalRequests}`, providerDate(run.createdAt),
          ] }))} />
      </TabPanel>
      <TabPanel value="audit">
        <DetailTable label="供应商操作审计" headings={["操作时间", "操作人", "操作"]} empty="暂无操作记录"
          rows={p.audit.map(item => ({ id: item.id, cells: [providerDate(item.timestamp), item.actor, item.action] }))} />
      </TabPanel>
    </ResourceDetailLayout>
  </Tabs>;
}
