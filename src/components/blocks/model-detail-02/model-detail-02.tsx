"use client";
import { useContext, useEffect, useId, useMemo, useRef, useState, type ComponentPropsWithoutRef, type MouseEvent, type ReactNode, } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import AzureColor from "@lobehub/icons/es/Azure/components/Color";
import CodexMono from "@lobehub/icons/es/Codex/components/Mono";
import CursorMono from "@lobehub/icons/es/Cursor/components/Mono";
import HermesAgentMono from "@lobehub/icons/es/HermesAgent/components/Mono";
import OpenAIMono from "@lobehub/icons/es/OpenAI/components/Mono";
import PiMono from "@lobehub/icons/es/Pi/components/Mono";
import { curveLinear, curveMonotoneX } from "@visx/curve";
import { Area, AreaChart } from "@/components/ui/area-chart";
import { Bar, BarChart, BarXAxis } from "@/components/ui/bar-chart";
import { Line, LineChart } from "@/components/ui/line-chart";
import { Grid, XAxis, YAxis, ChartTooltip, TooltipContent } from "@/components/ui/chart-core";
import { AccordionContent, AccordionGroup, AccordionItem, AccordionTrigger, } from "@/components/ui/accordion";
import { AppShell, AppShellHeader, AppShellMain } from "@/components/ui/app-shell";
import { Badge } from "@/components/ui/badge";
import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator, } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardGroup, CardHeader, CardTitle, } from "@/components/ui/card";
import { ChartDataTable, ChartLegend, chartColor, chartSeriesColor, createChartNumberFormatter, type ChartColorIndex } from "@/components/ui/chart-primitives";
import { Container, ContainerBody, ContainerHeader } from "@/components/ui/container";
import { DataTable, useDataTable } from "@/components/ui/data-table";
import { InfoItem, InfoItemContent, InfoItemDescription, InfoItemGroup, InfoItemLeading, InfoItemTitle, InfoItemTrailing, InfoItemValue, } from "@/components/ui/info-item";
import { MetricCard } from "@/components/ui/metric-card";
import { NavItem, NavItemContent, NavItemLabel, NavItemTrigger, } from "@/components/ui/nav-item";
import { NavMenu } from "@/components/ui/nav-menu";
import { PageActions, PageAside, PageBody, PageColumns, PageContent, PageLayout, PagePrimary, PageSubnav, PageSubnavItem, PageSubnavList, } from "@/components/ui/page-layout";
import { Select, SelectContent, SelectItem, SelectTrigger, } from "@/components/ui/select";
import { TabItem, Tabs, TabsList } from "@/components/ui/tabs";
import { TopNav, TopNavActions, TopNavBrand, TopNavNavigation, } from "@/components/ui/top-nav";
import { Tooltip, TooltipProvider } from "@/components/ui/tooltip";
import { useIcon, type IconComponent } from "@/lib/icon-context";
import { cn } from "@/lib/utils";
import { AvailabilityMonitor } from "./model-availability";
import { ModelDetailScope, ModelSection, ModelHeading, scopedId, createModelDetailText, useModelDetailText, type ProviderIconRenderer } from "./model-detail-02-context";
import { defaultModelAnalyticsDetail, type ChartPoint, type ModelAnalyticsDetailData, type PerformanceChart, type PriceProviderRecord, type ProviderRecord, } from "./model-detail-02-data";
// Known providers retain distinct slots across pricing and performance views.
const providerColorIndices: Partial<Record<string, ChartColorIndex>> = {
    openai: 5, "openai-flex": 3, "openai-fast": 1, azure: 2, "azure-us": 4,
};
function providerSeriesColor(id: string) {
    return chartSeriesColor(id, { colorIndex: providerColorIndices[id] });
}
function ModalityIcon({ icon: Icon, label, className, }: {
    icon: IconComponent;
    label: string;
    className: string;
}) {
    return (<Tooltip content={label} side="top">
      <span aria-label={label} className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-lg outline-none focus-visible:ring-1 focus-visible:ring-focus-ring", className)} role="img" tabIndex={0}>
        <Icon size={18} strokeWidth={1.5}/>
      </span>
    </Tooltip>);
}
function ModalitiesValue() {
    const t = useModelDetailText();
    const FileIcon = useIcon("file");
    const ImageIcon = useIcon("image");
    const TextIcon = useIcon("type");
    const ArrowRightIcon = useIcon("arrow-right");
    return (<TooltipProvider>
      <span aria-label={t("Files, images, and text input to text output")} className="inline-flex items-center gap-2">
        <ModalityIcon className="bg-warning-surface text-fg-warning" icon={FileIcon} label={t("Files input")}/>
        <ModalityIcon className="bg-success-surface text-fg-success" icon={ImageIcon} label={t("Images input")}/>
        <ModalityIcon className="bg-info-surface text-fg-info" icon={TextIcon} label={t("Text input")}/>
        <span aria-hidden className="inline-flex text-fg-muted">
          <ArrowRightIcon size={16} strokeWidth={1.5}/>
        </span>
        <ModalityIcon className="bg-info-surface text-fg-info" icon={TextIcon} label={t("Text output")}/>
      </span>
    </TooltipProvider>);
}
const sectionItems = [
    ["providers", "Providers"],
    ["pricing", "Pricing"],
    ["performance", "Performance"],
    ["uptime", "Uptime"],
    ["benchmarks", "Benchmarks"],
    ["apps", "Apps"],
    ["activity", "Activity"],
    ["faq", "FAQ"],
] as const;
type SectionId = (typeof sectionItems)[number][0];
type PricingSource = "effective" | "listed";
type PricingMetric = "input" | "output";
type PricingRange = "3d" | "1w" | "1m" | "3m" | "1y" | "all";
const activityChartConfig = {
    prompt: { label: "Prompt", color: chartColor(1) },
    completion: { label: "Completion", color: chartColor(2) },
    reasoning: { label: "Reasoning", color: chartColor(3) },
};
const appChartConfig = {
    hermes: { label: "Hermes Agent", color: chartColor(1) },
    codex: { label: "Codex", color: chartColor(2) },
    other: { label: "Other apps", color: chartColor(3) },
};
export interface ModelDetail02Props extends Omit<ComponentPropsWithoutRef<"div">, "children"> {
    data?: ModelAnalyticsDetailData;
    /** Reuses the host shell and lets PageBody own scrolling. */
    embedded?: boolean;
    /** Overrides user-facing text while retaining the standalone English defaults. */
    labels?: Readonly<Record<string, string>>;
    locale?: string;
    /** Supplies the workspace title bar, including breadcrumb navigation. */
    renderContentHeader?: (title: string) => ReactNode;
    /** Supplies matching model/provider artwork for a product integration. */
    renderProviderIcon?: ProviderIconRenderer;
    defaultSection?: SectionId;
    onOpenPlayground?: () => void;
    onRequestApiKey?: () => void;
    onProviderSelect?: (providerId: string) => void;
    onNavigate?: (href: string) => void;
}
function money(value: number, maximumFractionDigits = 3) {
    return Number.isFinite(value) ? `$${value.toLocaleString("en-US", { maximumFractionDigits })}` : "—";
}
function percent(value: number) {
    return `${value.toFixed(2).replace(/\.00$/, "")}%`;
}
function compactNumber(value: number) {
    if (!Number.isFinite(value))
        return "—";
    return new Intl.NumberFormat("en-US", {
        maximumFractionDigits: 2,
        notation: "compact",
    }).format(value);
}
function followLink(event: MouseEvent<HTMLAnchorElement>, href: string, onNavigate?: (href: string) => void) {
    if (!onNavigate)
        return;
    event.preventDefault();
    onNavigate(href);
}
const applicationNavigation = [
    { href: "#home", label: "首页" },
    { href: "#models", label: "模型服务" },
    { href: "#mcp", label: "MCP 广场" },
] as const;
function ModelDetailTopNav({ onNavigate }: {
    onNavigate?: (href: string) => void;
}) {
    return (<AppShellHeader className="static bg-surface-base">
      <TopNav className="px-3" navigationAlign="center">
        <TopNavBrand className="gap-3 text-fg-default">
          <strong className="text-heading font-bold leading-none">Zentrix</strong>
          <span className="hidden text-body font-medium @[38rem]:inline">能力中心</span>
        </TopNavBrand>
        <TopNavNavigation className="overflow-hidden max-sm:hidden">
          <NavMenu activeValue="#models" aria-label="能力中心导航" as="div" className="w-full" keyboardNavigation="roving" orientation="horizontal" variant="underline">
            {applicationNavigation.map((item) => (<NavItem className="shrink-0" key={item.href} value={item.href}>
                <NavItemTrigger href={item.href} onClick={(event) => followLink(event, item.href, onNavigate)}>
                  <NavItemContent>
                    <NavItemLabel>{item.label}</NavItemLabel>
                  </NavItemContent>
                </NavItemTrigger>
              </NavItem>))}
          </NavMenu>
        </TopNavNavigation>
        <TopNavActions>
          <Button size="sm" type="button" variant="neutral">
            登录
          </Button>
        </TopNavActions>
      </TopNav>
    </AppShellHeader>);
}
function SectionHeader({ description, title, }: {
    description?: string;
    title: string;
}) {
    const t = useModelDetailText();
    return (<header>
      <h2 className="text-heading font-semibold text-fg-default">{t(title)}</h2>
      {description ? (<p className="mt-1 max-w-prose text-body text-fg-muted">
          {t(description)}
        </p>) : null}
    </header>);
}
function SectionNavigation({ activeSection, onSectionChange, orientation, }: {
    activeSection: SectionId;
    onSectionChange: (section: SectionId) => void;
    orientation: "desktop" | "mobile";
}) {
    const t = useModelDetailText();
    const { prefix } = useContext(ModelDetailScope);
    if (orientation === "mobile") {
        return (<PageSubnav aria-label={t("Model page sections")} className="overflow-x-auto">
        <PageSubnavList activeValue={activeSection} className="min-w-max w-max [&>_[data-slot=nav-item]]:shrink-0">
          {sectionItems.map(([id, label]) => (<PageSubnavItem href={`#${scopedId(prefix, id)}`} key={id} onClick={(event) => {
                    event.preventDefault();
                    onSectionChange(id);
                }} value={id}>
              {t(label)}
            </PageSubnavItem>))}
        </PageSubnavList>
      </PageSubnav>);
    }
    return (<nav aria-label={t("Model page sections")} className="grid gap-1 p-3">
      {sectionItems.map(([id, label]) => (<Button active={activeSection === id} asChild className="w-full justify-start text-left" key={id} variant="ghost">
          <a href={`#${scopedId(prefix, id)}`} onClick={(event) => {
                event.preventDefault();
                onSectionChange(id);
            }}>
            {t(label)}
          </a>
        </Button>))}
    </nav>);
}
function EmptyState({ children }: {
    children: string;
}) {
    return <p className="py-8 text-center text-body text-fg-muted">{children}</p>;
}
function ProviderLogo({ name }: {
    name: string;
}) {
    const { renderProviderIcon } = useContext(ModelDetailScope);
    const customIcon = renderProviderIcon?.(name, 16);
    if (customIcon)
        return <>{customIcon}</>;
    const Logo = name.startsWith("Azure") ? AzureColor : OpenAIMono;
    return <Logo aria-hidden className="shrink-0" size={16}/>;
}
/* eslint-disable shadcn/no-raw-colors -- The embedded OMP mark keeps its audited brand artwork colors. */
function OmpLogo() {
    const gradientId = useId();
    return (<svg aria-hidden className="size-4 shrink-0" viewBox="0 0 64 64">
      <defs>
        <linearGradient id={gradientId} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#ed4abf"/>
          <stop offset=".5" stopColor="#9b4dff"/>
          <stop offset="1" stopColor="#5ad8e6"/>
        </linearGradient>
      </defs>
      <rect fill="#0f0a14" height="64" rx="12" width="64"/>
      <path d="M14 16h36v8H40v32h-8V24h-6v22h-8V24h-4z" fill={`url(#${gradientId})`}/>
    </svg>);
}
/* eslint-enable shadcn/no-raw-colors */
function AppLogo({ id }: {
    id: string;
}) {
    const FallbackIcon = useIcon("rocket");
    if (id === "hermes-agent")
        return <HermesAgentMono aria-hidden className="shrink-0" size={16}/>;
    if (id === "codex")
        return <CodexMono aria-hidden className="shrink-0" size={16}/>;
    if (id === "cursor")
        return <CursorMono aria-hidden className="shrink-0" size={16}/>;
    if (id === "omp")
        return <OmpLogo />;
    if (id === "pi")
        return <PiMono aria-hidden className="shrink-0" size={16}/>;
    return <FallbackIcon aria-hidden className="shrink-0" size={16} strokeWidth={1.5}/>;
}
function ProvidersSection({ data, onProviderSelect, }: {
    data: ModelAnalyticsDetailData;
    onProviderSelect?: (providerId: string) => void;
}) {
    const t = useModelDetailText();
    const [routingMode, setRoutingMode] = useState("standard");
    const [sortBy, setSortBy] = useState("default");
    const rows = useMemo(() => {
        const result = [...data.providers];
        if (routingMode === "nitro")
            result.sort((a, b) => b.throughput - a.throughput);
        if (routingMode === "exacto")
            result.sort((a, b) => a.latencySeconds - b.latencySeconds);
        if (sortBy === "price")
            result.sort((a, b) => a.inputPrice - b.inputPrice);
        if (sortBy === "uptime")
            result.sort((a, b) => b.uptime - a.uptime);
        return result;
    }, [data.providers, routingMode, sortBy]);
    const columns = useMemo<ColumnDef<ProviderRecord, unknown>[]>(() => [
        {
            accessorKey: "name",
            cell: ({ row }) => (<div className="flex items-center gap-2">
            <Button onClick={() => onProviderSelect?.(row.original.id)} size="sm" variant="ghost">
              <span className="inline-flex items-center gap-2">
                <ProviderLogo name={row.original.name}/>
                {row.original.name}
              </span>
            </Button>
            <Badge size="sm" variant="dot">{t(row.original.privacy)}</Badge>
          </div>),
            header: t("Provider"),
        },
        {
            accessorKey: "inputPrice",
            cell: ({ row }) => <span className="tabular-nums">{money(row.original.inputPrice)}</span>,
            header: t("Input /M"),
        },
        {
            accessorKey: "outputPrice",
            cell: ({ row }) => <span className="tabular-nums">{money(row.original.outputPrice)}</span>,
            header: t("Output /M"),
        },
        {
            accessorKey: "cacheReadPrice",
            cell: ({ row }) => <span className="tabular-nums">{money(row.original.cacheReadPrice)}</span>,
            header: t("Cache read /M"),
        },
        {
            accessorKey: "latencySeconds",
            cell: ({ row }) => <span className="tabular-nums">{row.original.latencySeconds.toFixed(2)} {t("s")}</span>,
            header: t("Latency"),
        },
        {
            accessorKey: "throughput",
            cell: ({ row }) => <span className="tabular-nums">{row.original.throughput} {t("tok/s")}</span>,
            header: t("Throughput"),
        },
        {
            accessorKey: "uptime",
            cell: ({ row }) => <span className="tabular-nums">{percent(row.original.uptime)}</span>,
            header: t("Uptime"),
        },
    ], [onProviderSelect, t]);
    const { table } = useDataTable({
        columns,
        data: rows,
        getRowId: (provider) => provider.id,
        initialState: { pagination: { pageIndex: 0, pageSize: 10 } },
    });
    return (<ModelSection className="scroll-mt-4 space-y-4" data-model-section id="providers">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SectionHeader description={t("OpenRouter routes requests across providers based on your preferences and provider health.")} title={t("Providers")}/>
        <div className="flex flex-wrap gap-2">
          <Select onValueChange={setRoutingMode} value={routingMode}>
            <SelectTrigger aria-label={t("Routing mode")}/>
            <SelectContent>
              <SelectItem value="standard">{t("Standard routing")}</SelectItem>
              <SelectItem value="nitro">{t("Nitro: fastest first")}</SelectItem>
              <SelectItem value="exacto">{t("Exacto: lowest latency first")}</SelectItem>
            </SelectContent>
          </Select>
          <Select onValueChange={setSortBy} value={sortBy}>
            <SelectTrigger aria-label={t("Sort providers")}/>
            <SelectContent>
              <SelectItem value="default">{t("Default order")}</SelectItem>
              <SelectItem value="price">{t("Lowest input price")}</SelectItem>
              <SelectItem value="uptime">{t("Highest uptime")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <DataTable paginationProps={{ labels: {
                rowsPerPage: t("Rows per page"), firstPage: t("Go to first page"), lastPage: t("Go to last page"), nextPage: t("Go to next page"), previousPage: t("Go to previous page"),
                pageSummary: (page, total) => t("Page {page} of {total}", { page, total }),
                selectedRows: (selected, total) => t("{selected} of {total} row(s) selected.", { selected, total }),
            } }} className="[&_table]:min-w-[880px]" emptyMessage={t("No providers are available.")} onRowActivate={onProviderSelect ? (row) => onProviderSelect(row.original.id) : undefined} table={table}/>
    </ModelSection>);
}
function pricingSeries(data: ModelAnalyticsDetailData, source: PricingSource, metric: PricingMetric) {
    const key = `${source}${metric[0]?.toUpperCase()}${metric.slice(1)}` as "effectiveInput" | "effectiveOutput" | "listedInput" | "listedOutput";
    return data.pricing[key];
}
function trimRange(data: readonly ChartPoint[], range: PricingRange) {
    if (range === "3d")
        return data.slice(-3);
    return data;
}
function PricingSection({ data }: {
    data: ModelAnalyticsDetailData;
}) {
    const t = useModelDetailText();
    const [source, setSource] = useState<PricingSource>("effective");
    const [metric, setMetric] = useState<PricingMetric>("input");
    const [range, setRange] = useState<PricingRange>("1w");
    const [visibleProviders, setVisibleProviders] = useState<Record<string, boolean>>(() => Object.fromEntries(data.pricing.providers.map((provider) => [provider.id, true])));
    const chartData = trimRange(pricingSeries(data, source, metric), range);
    return (<ModelSection className="scroll-mt-4 space-y-4" data-model-section id="pricing">
      <SectionHeader description={t("Historical prices paid through OpenRouter, including cache effects and each provider's token share.")} title={t("Pricing")}/>
      <div className="grid gap-3 sm:grid-cols-2">
        <MetricCard label={t("Weighted input price")} meta={t("Per 1M tokens")} value={money(data.pricing.weightedInput)}/>
        <MetricCard label={t("Weighted output price")} meta={t("Per 1M tokens")} value={money(data.pricing.weightedOutput)}/>
      </div>

      <CardGroup border="outlined" separated>
        <Card>
          <CardHeader>
            <CardTitle>{t("Price history")}</CardTitle>
            <CardDescription>{t("Compare effective or listed prices by token direction.")}</CardDescription>
          </CardHeader>
          <CardContent>
          <div className="flex flex-wrap justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <Tabs onValueChange={(value) => setSource(value as PricingSource)} value={source} variant="segment">
                <TabsList>
                  <TabItem label={t("Effective")} value="effective"/>
                  <TabItem label={t("Listed")} value="listed"/>
                </TabsList>
              </Tabs>
              <Tabs onValueChange={(value) => setMetric(value as PricingMetric)} value={metric} variant="segment">
                <TabsList>
                  <TabItem label={t("Input")} value="input"/>
                  <TabItem label={t("Output")} value="output"/>
                </TabsList>
              </Tabs>
            </div>
            <Tabs color="default" onValueChange={(value) => setRange(value as PricingRange)} value={range} variant="pill">
              <TabsList>
                {(["3d", "1w", "1m", "3m", "1y", "all"] as const).map((value) => (<TabItem key={value} label={t(value.toUpperCase())} value={value}/>))}
              </TabsList>
            </Tabs>
          </div>

          {chartData.length ? (<div className="mt-4 min-w-0" aria-label={t("Price history")}>
              <LineChart className="h-[320px]" aspectRatio="auto" data={chartData.map((point, index) => ({ ...point, chartPosition: index * 86400000 }))} xDataKey="chartPosition" margin={{ left: 56, right: 12, top: 12, bottom: 36 }} animationDuration={0} yDomainTween={false}>
                <Grid horizontal/><XAxis formatDate={(date) => chartData[Math.round(date.getTime() / 86400000)]?.date ?? ""}/><YAxis formatValue={(value) => money(value)}/>
                {data.pricing.providers.filter(provider => visibleProviders[provider.id] !== false).map(provider => <Line key={provider.id} dataKey={provider.id} stroke={providerSeriesColor(provider.id)} strokeWidth={2} curve={curveMonotoneX} fadeEdges={false} animate={false} showMarkers={chartData.length === 1}/>)}
                <ChartTooltip showDatePill={false} content={({ point }) => <TooltipContent title={String(point.date)} rows={data.pricing.providers.filter(provider => visibleProviders[provider.id] !== false).map(provider => ({ label: provider.name, color: providerSeriesColor(provider.id), value: typeof point[provider.id] === "number" ? money(point[provider.id] as number, 4) : "—" }))}/>}/>
              </LineChart>
              <ChartDataTable summary={t("View data")} caption={t("Price history ($ / 1M tokens)")} columns={[t("Date"), ...data.pricing.providers.map(provider => `${provider.name} ($ / 百万 Token)`)]} rows={chartData.map((point, index) => ({ id: String(index), label: point.date, values: data.pricing.providers.map(provider => typeof point[provider.id] === "number" ? money(point[provider.id] as number, 4) : "—") }))}/>
            </div>) : (<EmptyState>{t("No pricing history is available.")}</EmptyState>)}

          <ChartLegend aria-label={t("Price series")} className="mt-3 sm:grid-cols-2" items={data.pricing.providers.map((provider) => ({ id: provider.id, label: provider.name, color: providerSeriesColor(provider.id), pressed: visibleProviders[provider.id] !== false }))} onSelect={(id) => setVisibleProviders((current) => ({ ...current, [id]: current[id] === false }))}/>
          </CardContent>
        </Card>
      </CardGroup>

      <PricingProviderTable providers={data.pricing.providers}/>
    </ModelSection>);
}
function PricingProviderTable({ providers }: {
    providers: readonly PriceProviderRecord[];
}) {
    const t = useModelDetailText();
    const columns = useMemo<ColumnDef<PriceProviderRecord, unknown>[]>(() => [
        {
            accessorKey: "name",
            cell: ({ row }) => (<span className="flex items-center gap-2 font-medium text-fg-default">
            <ProviderLogo name={row.original.name}/>
            {row.original.name}
          </span>),
            header: t("Provider"),
        },
        {
            accessorKey: "effectiveInput",
            cell: ({ row }) => <span className="tabular-nums">{money(row.original.effectiveInput)}</span>,
            header: t("Effective input"),
        },
        {
            accessorKey: "effectiveOutput",
            cell: ({ row }) => <span className="tabular-nums">{money(row.original.effectiveOutput)}</span>,
            header: t("Effective output"),
        },
        {
            accessorKey: "listedInput",
            cell: ({ row }) => <span className="tabular-nums">{money(row.original.listedInput)}</span>,
            header: t("Listed input"),
        },
        {
            accessorKey: "listedOutput",
            cell: ({ row }) => <span className="tabular-nums">{money(row.original.listedOutput)}</span>,
            header: t("Listed output"),
        },
        {
            accessorKey: "cacheHitRate",
            cell: ({ row }) => <span className="tabular-nums">{percent(row.original.cacheHitRate)}</span>,
            header: t("Cache hit"),
        },
        {
            accessorKey: "tokenShare",
            cell: ({ row }) => <span className="tabular-nums">{percent(row.original.tokenShare)}</span>,
            header: t("1d token share"),
        },
    ], [t]);
    const data = useMemo(() => [...providers], [providers]);
    const { table } = useDataTable({
        columns,
        data,
        getRowId: (provider) => provider.id,
        initialState: { pagination: { pageIndex: 0, pageSize: 10 } },
    });
    return (<ModelSection className="space-y-3" aria-labelledby="provider-pricing-title">
      <ModelHeading as="h3" className="text-title font-semibold text-fg-default" id="provider-pricing-title">{t("Provider pricing")}</ModelHeading>
      <DataTable paginationProps={{ labels: {
                rowsPerPage: t("Rows per page"), firstPage: t("Go to first page"), lastPage: t("Go to last page"), nextPage: t("Go to next page"), previousPage: t("Go to previous page"),
                pageSummary: (page, total) => t("Page {page} of {total}", { page, total }),
                selectedRows: (selected, total) => t("{selected} of {total} row(s) selected.", { selected, total }),
            } }} className="[&_table]:min-w-[900px]" emptyMessage={t("No provider pricing is available.")} table={table}/>
    </ModelSection>);
}
function PerformanceCardView({ chart, period, }: {
    chart: PerformanceChart;
    period: string;
}) {
    const t = useModelDetailText();
    const chartData = period === "3d" ? chart.data.slice(-3) : chart.data;
    const performanceValue = createChartNumberFormatter("en-US", { maximumFractionDigits: 4 });
    const unit = chart.unit ?? "";
    return (<CardGroup border="outlined" separated>
      <Card>
        <CardHeader>
          <CardTitle>{chart.title}</CardTitle>
          <CardDescription>
            {chart.series.map((series) => `${series.label} ${series.average}`).join(" · ")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {chart.kind === "benchmark" ? (<InfoItemGroup>
              {chart.series.map((series) => (<InfoItem key={series.key} layout="inline">
                  <InfoItemContent>
                    <InfoItemTitle>{series.label}</InfoItemTitle>
                    <InfoItemDescription>GPQA Diamond</InfoItemDescription>
                  </InfoItemContent>
                  <InfoItemTrailing>
                    <InfoItemValue>{series.average}</InfoItemValue>
                  </InfoItemTrailing>
                </InfoItem>))}
            </InfoItemGroup>) : chartData.length ? (<div className="min-w-0" aria-label={chart.title}>
              <LineChart className="h-[220px]" aspectRatio="auto" data={chartData.map((point, index) => ({ ...point, chartPosition: index * 86400000 }))} xDataKey="chartPosition" margin={{ left: 48, right: 8, top: 12, bottom: 36 }} animationDuration={0} yDomainTween={false}>
                <Grid horizontal/><XAxis formatDate={(date) => chartData[Math.round(date.getTime() / 86400000)]?.date ?? ""}/><YAxis />
                {chart.series.map(series => <Line key={series.key} dataKey={series.key} stroke={providerSeriesColor(series.key)} strokeWidth={2} curve={curveMonotoneX} fadeEdges={false} animate={false} showMarkers={chartData.length === 1}/>)}
                <ChartTooltip showDatePill={false} content={({ point }) => <TooltipContent title={String(point.date)} rows={chart.series.map(series => ({ label: t(series.label), color: providerSeriesColor(series.key), value: typeof point[series.key] === "number" && Number.isFinite(point[series.key]) ? `${performanceValue(point[series.key])}${unit ? ` ${unit}` : ""}` : "—" }))}/>}/>
              </LineChart>
              <ChartDataTable summary={t("View data")} caption={`${chart.title}${unit ? ` (${unit})` : ""}`} columns={[t("Date"), ...chart.series.map(series => `${series.label}${unit ? ` (${unit})` : ""}`)]} rows={chartData.map((point, index) => ({ id: String(index), label: point.date, values: chart.series.map(series => typeof point[series.key] === "number" && Number.isFinite(point[series.key]) ? `${performanceValue(point[series.key])}${unit ? ` ${unit}` : ""}` : "—") }))}/>
            </div>) : (<EmptyState>{t("No performance history is available.")}</EmptyState>)}
        {chart.kind !== "benchmark" && <ChartLegend className="mt-3" items={chart.series.map((series) => ({ id: series.key, label: t(series.label), value: series.average, color: providerSeriesColor(series.key) }))}/>}
        </CardContent>
      </Card>
    </CardGroup>);
}
function PerformanceSection({ data }: {
    data: ModelAnalyticsDetailData;
}) {
    const t = useModelDetailText();
    const [location, setLocation] = useState("all");
    const [percentileValue, setPercentileValue] = useState("p50");
    const [period, setPeriod] = useState("1w");
    return (<ModelSection className="scroll-mt-4 space-y-4" data-model-section id="performance">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SectionHeader description={t("Provider performance measured from real traffic on OpenRouter.")} title={t("Performance")}/>
        <div className="flex flex-wrap gap-2">
          <Select onValueChange={setLocation} value={location}>
            <SelectTrigger aria-label={t("Performance location")}/>
            <SelectContent>
              <SelectItem value="all">{t("All locations")}</SelectItem>
              <SelectItem value="us">{t("United States")}</SelectItem>
            </SelectContent>
          </Select>
          <Select onValueChange={setPercentileValue} value={percentileValue}>
            <SelectTrigger aria-label={t("Performance percentile")}/>
            <SelectContent>
              <SelectItem value="p50">P50</SelectItem>
              <SelectItem value="p75">P75</SelectItem>
              <SelectItem value="p90">P90</SelectItem>
              <SelectItem value="p99">P99</SelectItem>
            </SelectContent>
          </Select>
          <Select onValueChange={setPeriod} value={period}>
            <SelectTrigger aria-label={t("Performance period")}/>
            <SelectContent>
              <SelectItem value="3d">{t("3 days")}</SelectItem>
              <SelectItem value="1w">{t("1 week")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <MetricCard label={t("Throughput")} meta={t("P50 best across providers")} unit={t("tok/s")} value={data.performance.throughput}/>
        <MetricCard label={t("Latency")} meta={t("P50 best provider")} unit={t("s")} value={data.performance.latencySeconds.toFixed(2)}/>
      </div>
      <div className="grid gap-3 xl:grid-cols-2">
        {data.performance.charts.map((chart) => (<PerformanceCardView chart={chart} key={chart.id} period={period}/>))}
      </div>
    </ModelSection>);
}
function BenchmarksSection({ data }: {
    data: ModelAnalyticsDetailData;
}) {
    const t = useModelDetailText();
    return (<ModelSection className="scroll-mt-4 space-y-4" data-model-section id="benchmarks">
      <SectionHeader description={t("Independent model evaluations from Artificial Analysis.")} title={t("Benchmarks")}/>
      <div className="grid gap-3 md:grid-cols-3">
        {data.benchmarkIndexes.map((benchmark) => (<MetricCard key={benchmark.id} label={benchmark.label} meta={t("Better than {percentile}% of models", { percentile: benchmark.percentile })} value={benchmark.value}/>))}
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        {data.benchmarkGroups.map((group) => (<Container key={group.id}>
            <ContainerHeader>
              <h3 className="text-body font-medium text-fg-default">{group.label}</h3>
            </ContainerHeader>
            <ContainerBody>
              <InfoItemGroup>
                {group.metrics.map((metric) => (<InfoItem key={metric.id}>
                    <InfoItemContent>
                      <InfoItemTitle>{metric.label}</InfoItemTitle>
                      <InfoItemDescription>{metric.description}</InfoItemDescription>
                    </InfoItemContent>
                    <InfoItemTrailing>
                      <InfoItemValue>{percent(metric.value)}</InfoItemValue>
                    </InfoItemTrailing>
                  </InfoItem>))}
              </InfoItemGroup>
            </ContainerBody>
          </Container>))}
      </div>
    </ModelSection>);
}
function AppsSection({ data }: {
    data: ModelAnalyticsDetailData;
}) {
    const t = useModelDetailText();
    return (<ModelSection className="scroll-mt-4 space-y-4" data-model-section id="apps">
      <SectionHeader description={t("Apps using GPT-6 Astra through OpenRouter, ranked by captured token volume.")} title={t("Apps")}/>
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(320px,.8fr)]">
        <InfoItemGroup>
          {data.apps.map((app) => (<InfoItem key={app.id}>
              <InfoItemLeading>{app.rank}</InfoItemLeading>
              <InfoItemContent>
                <InfoItemTitle>
                  <span className="inline-flex items-center gap-2">
                    <AppLogo id={app.id}/>
                    {app.name}
                  </span>
                </InfoItemTitle>
                <InfoItemDescription>{app.description}</InfoItemDescription>
              </InfoItemContent>
              <InfoItemTrailing>
                <InfoItemValue>{compactNumber(app.tokens)}</InfoItemValue>
              </InfoItemTrailing>
            </InfoItem>))}
        </InfoItemGroup>
        <Card>
          <CardHeader>
            <CardTitle>{t("App activity")}</CardTitle>
            <CardDescription>{t("Daily token volume, billions")}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="min-w-0" aria-label={t("App token activity")}>
              <BarChart className="h-[300px]" aspectRatio="auto" data={data.appActivity.map(point => ({ ...point }))} xDataKey="date" stacked margin={{ left: 40, right: 8, top: 12, bottom: 36 }} animationDuration={0}>
                <Grid horizontal/><BarXAxis /><YAxis />
                {Object.entries(appChartConfig).map(([key, series]) => <Bar key={key} dataKey={key} fill={series.color} lineCap="butt" animate={false}/>)}
                <ChartTooltip showDatePill={false} showDots={false} content={({ point }) => <TooltipContent title={String(point.date)} rows={Object.entries(appChartConfig).map(([key, series]) => ({ label: t(series.label), color: series.color, value: typeof point[key] === "number" && Number.isFinite(point[key]) ? `${(point[key] as number).toFixed(1)}B` : "—" }))}/>}/>
              </BarChart>
              <ChartDataTable summary={t("View data")} caption={t("App token activity (billions of tokens)")} columns={[t("Date"), t("Hermes Agent (B Tokens)"), t("Codex (B Tokens)"), t("Other apps (B Tokens)")]} rows={data.appActivity.map((point, index) => ({ id: String(index), label: point.date, values: ["hermes", "codex", "other"].map(key => typeof point[key] === "number" && Number.isFinite(point[key]) ? `${createChartNumberFormatter("en-US")(point[key])}B` : "—") }))}/>
            </div>
          </CardContent>
        </Card>
      </div>
    </ModelSection>);
}
function ActivitySection({ data }: {
    data: ModelAnalyticsDetailData;
}) {
    const t = useModelDetailText();
    const [metric, setMetric] = useState("tokens");
    const latest = data.activity[data.activity.length - 1];
    return (<ModelSection className="scroll-mt-4 space-y-4" data-model-section id="activity">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SectionHeader description={t("Daily prompt, completion, and reasoning tokens processed through OpenRouter.")} title={t("Activity")}/>
        <Select onValueChange={setMetric} value={metric}>
          <SelectTrigger aria-label={t("Activity metric")}/>
          <SelectContent>
            <SelectItem value="tokens">{t("Tokens")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        <MetricCard label={t("Prompt")} meta={t("Latest captured day")} value={compactNumber(latest?.prompt ?? NaN)}/>
        <MetricCard label={t("Completion")} meta={t("Latest captured day")} value={compactNumber(latest?.completion ?? NaN)}/>
        <MetricCard label={t("Reasoning")} meta={t("Latest captured day")} value={compactNumber(latest?.reasoning ?? NaN)}/>
      </div>
      <CardGroup border="outlined" separated>
        <Card>
          <CardHeader>
            <CardTitle>{t("Token activity")}</CardTitle>
          </CardHeader>
          <CardContent>
            {data.activity.length ? (<div className="min-w-0" aria-label={t("Daily token activity")}>
                <AreaChart className="h-[340px]" aspectRatio="auto" data={data.activity.map((point, index) => ({ ...point, chartPosition: index * 86400000 }))} xDataKey="chartPosition" margin={{ left: 56, right: 8, top: 12, bottom: 36 }} animationDuration={0} yDomainTween={false}>
                  <Grid horizontal/><XAxis formatDate={(date) => data.activity[Math.round(date.getTime() / 86400000)]?.date ?? ""}/><YAxis formatValue={compactNumber}/>
                  {Object.entries(activityChartConfig).map(([key, series]) => <Area key={key} dataKey={key} fill={series.color} stroke={series.color} fillOpacity={0.2} gradientToOpacity={0.2} stackId="tokens" curve={curveLinear} animate={false} showMarkers={data.activity.length === 1}/>)}
                  <ChartTooltip showDatePill={false} content={({ point }) => <TooltipContent title={String(point.date)} rows={Object.entries(activityChartConfig).map(([key, series]) => ({ label: t(series.label), color: series.color, value: typeof point[key] === "number" ? compactNumber(point[key] as number) : "—" }))}/>}/>
                </AreaChart>
                <ChartDataTable summary={t("View data")} caption={t("Daily token activity (Tokens)")} columns={[t("Date"), t("Prompt (Tokens)"), t("Completion (Tokens)"), t("Reasoning (Tokens)")]} rows={data.activity.map((point, index) => ({ id: String(index), label: point.date, values: (["prompt", "completion", "reasoning"] as const).map(key => createChartNumberFormatter("en-US")(point[key])) }))}/>
              </div>) : (<EmptyState>{t("No activity data is available.")}</EmptyState>)}
          </CardContent>
        </Card>
      </CardGroup>
    </ModelSection>);
}
function FaqSection({ data }: {
    data: ModelAnalyticsDetailData;
}) {
    const t = useModelDetailText();
    return (<ModelSection className="scroll-mt-4 space-y-4" data-model-section id="faq">
      <SectionHeader title={t("Frequently asked questions")}/>
      {data.faqs.length ? (<AccordionGroup className="w-full" collapsible type="single">
          {data.faqs.map((faq, index) => (<AccordionItem index={index} key={faq.id} value={faq.id}>
              <AccordionTrigger>{faq.question}</AccordionTrigger>
              <AccordionContent>
                <p>{faq.answer}</p>
              </AccordionContent>
            </AccordionItem>))}
        </AccordionGroup>) : (<EmptyState>{t("No frequently asked questions are available.")}</EmptyState>)}
    </ModelSection>);
}
/** A complete model analytics page composed from Zeron components and a captured OpenRouter data snapshot. */
export function ModelDetail02({ className, data = defaultModelAnalyticsDetail, embedded = false, labels, locale = "en-US", renderContentHeader, renderProviderIcon, defaultSection = "providers", onNavigate, onOpenPlayground, onProviderSelect, onRequestApiKey, ...props }: ModelDetail02Props) {
    const t = useMemo(() => createModelDetailText(labels), [labels]);
    const contentRef = useRef<HTMLDivElement>(null);
    const instanceId = useId();
    const detailScope = useMemo(() => ({ prefix: embedded ? instanceId : "", renderProviderIcon, locale, text: t }), [embedded, instanceId, renderProviderIcon, locale, t]);
    const [activeSection, setActiveSection] = useState<SectionId>(defaultSection);
    useEffect(() => {
        const root = contentRef.current;
        if (!root || typeof IntersectionObserver === "undefined")
            return;
        const observer = new IntersectionObserver((entries) => {
            const visible = entries
                .filter((entry) => entry.isIntersecting)
                .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
            const visibleSection = visible?.target.getAttribute("data-model-section");
            if (visibleSection)
                setActiveSection(visibleSection as SectionId);
        }, { root, rootMargin: "-12% 0px -68% 0px", threshold: [0, 0.1, 0.35] });
        const selectLastSectionAtBottom = () => {
            const remainingScroll = root.scrollHeight - root.scrollTop - root.clientHeight;
            if (remainingScroll <= 1) {
                setActiveSection(sectionItems[sectionItems.length - 1][0]);
            }
        };
        root.querySelectorAll<HTMLElement>("[data-model-section]").forEach((section) => observer.observe(section));
        root.addEventListener("scroll", selectLastSectionAtBottom, { passive: true });
        return () => {
            observer.disconnect();
            root.removeEventListener("scroll", selectLastSectionAtBottom);
        };
    }, [data]);
    const selectSection = (section: SectionId) => {
        setActiveSection(section);
        const root = contentRef.current;
        const target = root?.querySelector<HTMLElement>(`[data-model-section="${section}"]`);
        if (!root || !target)
            return;
        const scrollMarginTop = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
        const top = root.scrollTop +
            target.getBoundingClientRect().top -
            root.getBoundingClientRect().top -
            scrollMarginTop;
        if (embedded && window.matchMedia("(prefers-reduced-motion: reduce)").matches)
            root.scrollTo({ behavior: "auto", top });
        else
            root.scrollTo({ behavior: "smooth", top });
        if (!embedded)
            window.history.replaceState(null, "", `#${section}`);
    };
    const modelFacts = data.model.facts.map((fact) => (<MetricCard key={fact.label} label={fact.label} meta={fact.detail} unit={fact.unit} value={fact.presentation === "modalities" ? <ModalitiesValue /> : fact.value}/>));
    const content = <ModelDetailScope.Provider value={detailScope}>
          {!embedded && (<Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbPage>OpenRouter</BreadcrumbPage>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage>{data.model.name}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>)}

          <ModelSection aria-labelledby="model-detail-title" className={cn("rounded-2xl bg-muted p-3", !embedded && "mt-3")}>
            <div className="flex min-w-0 items-start gap-3 max-sm:flex-col">
              <div aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-floating text-fg-default">
                {renderProviderIcon?.(data.model.provider, 24) ?? <OpenAIMono size={24}/>}
              </div>
              <div className="min-w-0">
                <ModelHeading className="text-title font-semibold text-fg-default" id="model-detail-title">
                  {data.model.name}
                </ModelHeading>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-label">
                  <div className="flex min-w-0 items-center gap-1">
                    <span className="shrink-0">{t("Model provider")}：</span>
                    <Badge size="sm">{data.model.provider}</Badge>
                  </div>
                  <div className="flex min-w-0 items-center gap-1 font-mono">
                    <span className="shrink-0">ID：</span>
                    <Badge className="min-w-0 overflow-hidden" size="sm" title={data.model.slug}>
                      {data.model.slug}
                    </Badge>
                  </div>
                </div>
                <p className="mt-3 text-label text-fg-muted">{data.model.description}</p>
                <PageActions className="mt-3">
                  <Button onClick={onRequestApiKey} type="button">{t("Get API key")}</Button>
                  <Button onClick={onOpenPlayground} type="button" variant="tertiary">{t("Open in Playground")}</Button>
                </PageActions>
              </div>
            </div>

          </ModelSection>

          <PageColumns asideSide="left" asideWidth="200px" className="mt-5 gap-5" columnsAt="lg">
            <PageAside aria-label={t("Model page sections")} className="lg:self-stretch">
              <div className="lg:sticky lg:top-3">
                <div className="lg:hidden">
                  <SectionNavigation activeSection={activeSection} onSectionChange={selectSection} orientation="mobile"/>
                </div>
                <Card className="hidden lg:block">
                  <SectionNavigation activeSection={activeSection} onSectionChange={selectSection} orientation="desktop"/>
                </Card>
              </div>
            </PageAside>

            <PagePrimary className={cn("space-y-10", embedded && "@container mx-auto w-full max-w-[960px]")}>
              {embedded ? <div className="grid grid-cols-1 gap-3 @md:grid-cols-2 @4xl:grid-cols-4">{modelFacts}</div>
            : <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{modelFacts}</div>}

              <ProvidersSection data={data} onProviderSelect={onProviderSelect}/>
              <PricingSection data={data}/>
              <PerformanceSection data={data}/>
              <ModelSection data-model-section id="uptime"><AvailabilityMonitor availability={data.uptime.availability} className="scroll-mt-4 max-w-none" contained={false} locale={locale} directAvailability={data.uptime.directAvailability} endpointsHref={null} learnMoreHref={null} rangeLabel={data.uptime.rangeLabel} routedAvailability={data.uptime.routedAvailability} uptime={data.uptime.uptime}/></ModelSection>
              <BenchmarksSection data={data}/>
              <AppsSection data={data}/>
              <ActivitySection data={data}/>
              <FaqSection data={data}/>

              <div className="flex justify-end">
                <Button onClick={() => contentRef.current?.scrollTo({ behavior: "smooth", top: 0 })} variant="tertiary">
                  {t("Back to top")}</Button>
              </div>
            </PagePrimary>
          </PageColumns>
            </ModelDetailScope.Provider>;
    if (embedded) {
        return <div className={cn("flex h-full min-h-0 min-w-0 flex-col", className)} {...props}>
      {renderContentHeader?.(data.model.name)}
      <PageBody className="max-w-none p-4" ref={contentRef}>{content}</PageBody>
    </div>;
    }
    return (<AppShell className={cn("h-full min-h-0 overflow-hidden bg-surface-base", className)} layout="stacked" {...props}>
      <ModelDetailTopNav onNavigate={onNavigate}/>
      <AppShellMain className="min-h-0 overflow-hidden" landmark={false}>
        <PageLayout className="h-full bg-surface-base pt-0" size="full">
          <PageContent className="overflow-y-auto overscroll-contain" ref={contentRef}>
            <PageBody className="max-w-[1320px] flex-none overflow-visible px-3 py-3 sm:px-5">
              {content}
            </PageBody>
          </PageContent>
        </PageLayout>
      </AppShellMain>
    </AppShell>);
}
