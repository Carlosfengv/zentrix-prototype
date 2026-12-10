"use client";

import { displayValue } from "@/lib/display-value";
import { useMemo, useRef, useState } from "react";
import { Menu } from "@base-ui/react/menu";
import { modelCatalogItems } from "@/components/blocks/resource-catalog-01";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardGroup, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyActions, EmptyDescription, EmptyHeader, EmptyIllustration, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { useIcon } from "@/lib/icon-context";
import { Elevated } from "@/lib/elevated";
import { usePortalContainer } from "@/lib/portal-container-context";
import { toast } from "@/components/ui/toast";
import { modelProviderIcons, modelTypeIcons } from "./connect-model-icons";
import { connectModelDescription, connectModelSummary, connectModelTypeLabels } from "./connect-model-labels";
import { CopyTabIcon, RefreshTabIcon as ReloadIcon } from "../workspace/workspace-tab-icons";
import { useMockCollection } from "@/lib/api/hooks";
import { connectModelsEndpoint, type ConnectModelCatalogItem } from "@/lib/api/connect-models";
import { WorkspaceLoadState } from "../workspace/zentrix-workspace-views";
import { ConnectWorkspacePicker, useConnectGrantedResources } from "./connect-resource-access";
const emptyModels: readonly ConnectModelCatalogItem[] = [];
const modelTypes = [...new Set(modelCatalogItems.map((item) => item.typeLabel))];
const typeOptions = [{ value: "all", label: "全部类型" }, ...modelTypes.map((value) => ({ value, label: connectModelTypeLabels[value] ?? value }))];
const providers = [...new Set(modelCatalogItems.map((item) => item.provider))].toSorted((a, b) => a.localeCompare(b));

type ModelAction = (item: ConnectModelCatalogItem, records: readonly ConnectModelCatalogItem[]) => void;
type ModelMenuAction = (item: ConnectModelCatalogItem, x: number, y: number, trigger: HTMLElement | null) => void;

function ModelCard({ item, index, onOpen, onOpenNewTab, onMenu }: {
  item: ConnectModelCatalogItem; index?: number; onOpen: (item: ConnectModelCatalogItem) => void; onOpenNewTab: (item: ConnectModelCatalogItem) => void; onMenu: ModelMenuAction;
}) {
  const ProviderIcon = modelProviderIcons[item.provider as keyof typeof modelProviderIcons];
  const description = connectModelSummary(connectModelDescription(item));
  return (
    <Card index={index} role="listitem" aria-label={item.name} label={`查看 ${item.name} 详情`} onClick={() => onOpen(item)}
      onClickCapture={(event) => {
        if (event.metaKey || event.ctrlKey) { event.preventDefault(); event.stopPropagation(); onOpenNewTab(item); }
      }}
      onMouseDown={(event) => { if (event.button === 1) event.preventDefault(); }}
      onAuxClick={(event) => { if (event.button === 1) { event.preventDefault(); onOpenNewTab(item); } }}
      onContextMenu={(event) => { event.preventDefault(); onMenu(item, event.clientX, event.clientY, event.currentTarget.querySelector("button")); }}
      onKeyDown={(event) => {
        if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
        event.preventDefault();
        const bounds = event.currentTarget.getBoundingClientRect();
        onMenu(item, bounds.left, bounds.bottom, event.currentTarget.querySelector("button"));
      }}
      className="bg-card pb-0 transition duration-fast ease-out hover:border-border hover:bg-hover hover:shadow-control motion-reduce:transition-none">
      <CardContent className="flex items-start gap-2 px-4 pt-4">
        <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-hover">
          {ProviderIcon && <ProviderIcon size={24} />}
        </span>
        <CardHeader className="flex min-w-0 flex-1 flex-col gap-0 p-0">
          <CardTitle className="truncate" title={item.name}>{item.name}</CardTitle>
          <p className="mt-1 text-label text-fg-muted">{item.vendor || item.provider} · {connectModelTypeLabels[item.typeLabel] ?? item.typeLabel}</p>
          <CardDescription title={description} className="mt-1 line-clamp-3 text-label text-fg-subtle">
            {description}
          </CardDescription>
        </CardHeader>
      </CardContent>
      <div aria-hidden className="mx-4 mt-3 border-t border-border-subtle" />
      <CardFooter className="mt-auto flex-wrap justify-between gap-2 px-4 py-3 text-label text-fg-muted tabular-nums">
        <span>上下文：{displayValue(item.context)}</span>
        <span>{item.typeLabel === "Embedding" ? "向量维度" : "最大输出"}：{displayValue(item.maxOutput)}</span>
        {item.access && <span className="basis-full">适用空间 {item.access.workspaces.map(({ label }) => label).join("、")}</span>}
      </CardFooter>
    </Card>
  );
}

/** Model catalog content adapted from resource-catalog-01 for the existing workspace surface. */
export function ConnectModelCatalog({ canManage, onOpen, onOpenNewTab }: { canManage: boolean; onOpen: ModelAction; onOpenNewTab: ModelAction }) {
  const SearchIcon = useIcon("search");
  const inventory = useMockCollection<ConnectModelCatalogItem>(connectModelsEndpoint, { enabled: canManage });
  const grants = useConnectGrantedResources(!canManage);
  const modelQuery = canManage ? inventory : grants;
  const models = (canManage ? inventory.data : grants.data?.models) ?? emptyModels;
  const workspaces = canManage ? undefined : grants.data?.workspaces;
  const [query, setQuery] = useState("");
  const [modelType, setModelType] = useState("all");
  const [provider, setProvider] = useState("all");
  const [workspace, setWorkspace] = useState("all");
  const [menu, setMenu] = useState<{ item: ConnectModelCatalogItem; x: number; y: number } | null>(null);
  const menuTrigger = useRef<HTMLElement | null>(null);
  const menuActionChosen = useRef(false);
  const portal = usePortalContainer();
  const menuPosition = useMemo(() => ({ getBoundingClientRect: () => DOMRect.fromRect({ x: menu?.x ?? 0, y: menu?.y ?? 0 }) }), [menu?.x, menu?.y]);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const workspaceId = workspaces?.some(({ id }) => id === workspace) ? workspace : "all";
  const hasConditions = Boolean(query) || modelType !== "all" || provider !== "all" || workspaceId !== "all";
  const visibleModels = useMemo(() => models.filter((item) => (
    (modelType === "all" || item.typeLabel === modelType)
    && (provider === "all" || item.provider === provider)
    && (workspaceId === "all" || item.access?.workspaces.some(({ id }) => id === workspaceId))
    && (!normalizedQuery || `${item.name} ${item.modelId} ${item.provider} ${item.vendor ?? ""} ${item.description} ${connectModelDescription(item)} ${connectModelTypeLabels[item.typeLabel]}`.toLocaleLowerCase().includes(normalizedQuery))
  )), [models, modelType, provider, workspaceId, normalizedQuery]);

  function resetConditions() {
    setQuery("");
    setModelType("all");
    setProvider("all");
    setWorkspace("all");
  }

  async function refreshModels() {
    const result = await modelQuery.refetch();
    if (result.error) toast.error(result.error.message);
    else toast.success("模型列表已刷新");
  }

  if (modelQuery.isPending || modelQuery.isError) {
    return <WorkspaceLoadState error={modelQuery.error} loadingLabel="正在加载模型…" onRetry={() => void modelQuery.refetch()} />;
  }
  const noGrants = !canManage && models.length === 0;
  return (
    <div className="@container space-y-4">
      <div role="search" aria-label="筛选模型" className="flex flex-wrap items-center gap-2">
        <div className="w-full min-w-0 @3xl:w-auto @3xl:flex-1">
          <InputGroup>
            <InputGroupAddon><SearchIcon aria-hidden size={16} /></InputGroupAddon>
            <InputGroupInput aria-label="搜索模型" placeholder="搜索模型名称、ID 或厂商…" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
          </InputGroup>
        </div>
        <div className="w-full min-w-0 @xl:w-auto @xl:flex-1 @3xl:w-40 @3xl:flex-none">
          <Select value={modelType} onValueChange={setModelType}>
            <SelectTrigger aria-label="模型类型" />
            <SelectContent>
              {typeOptions.map(({ value, label: text }) => {
                const TypeIcon = modelTypeIcons[value as keyof typeof modelTypeIcons] ?? modelTypeIcons.all;
                const label = <span className="flex min-w-0 items-center gap-2">
                  <TypeIcon aria-hidden size={16} className="shrink-0" />
                  <span className="truncate">{text}</span>
                </span>;
                return <SelectItem key={value} value={value} label={label} textValue={text}>{label}</SelectItem>;
              })}
            </SelectContent>
          </Select>
        </div>
        <div className="w-full min-w-0 @xl:w-auto @xl:flex-1 @3xl:w-48 @3xl:flex-none">
          <Select value={provider} onValueChange={setProvider}>
            <SelectTrigger aria-label="模型厂商" />
            <SelectContent>
              <SelectItem value="all">全部厂商</SelectItem>
              {providers.map((name) => {
                const ProviderIcon = modelProviderIcons[name];
                const label = <span className="flex min-w-0 items-center gap-2">
                  <span aria-hidden className="flex shrink-0"><ProviderIcon size={16} /></span>
                  <span className="truncate">{name}</span>
                </span>;
                return <SelectItem key={name} value={name} label={label} textValue={name}>{label}</SelectItem>;
              })}
            </SelectContent>
          </Select>
        </div>
        {workspaces && workspaces.length > 1 && <ConnectWorkspacePicker value={workspaceId} options={workspaces} onChange={setWorkspace} all />}
        <Button leadingIcon={ReloadIcon} onClick={hasConditions ? resetConditions : refreshModels} variant="ghost">
          {hasConditions ? "重置" : "刷新"}
        </Button>
      </div>
      <div className="flex items-center justify-between gap-3 text-label text-fg-muted">
        <span role="status">{visibleModels.length} 个模型</span>
      </div>
      {visibleModels.length > 0 ? (
        <CardGroup role="list" aria-label="模型列表" columns={3} border="outlined" separated proximityHover={false}
          style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 320px), 1fr))" }}>
          {visibleModels.map((item) => <ModelCard key={item.id} item={item} onOpen={(value) => onOpen(value, visibleModels)} onOpenNewTab={(value) => onOpenNewTab(value, visibleModels)}
            onMenu={(value, x, y, trigger) => { menuTrigger.current = trigger; menuActionChosen.current = false; setMenu({ item: value, x, y }); }} />)}
        </CardGroup>
      ) : (
        <Empty reason={normalizedQuery ? "no-results" : "no-filter-results"} scope="section" announce>
          <EmptyMedia><EmptyIllustration variant={normalizedQuery ? "search" : "filter"} /></EmptyMedia>
          <EmptyHeader>
            <EmptyTitle>{noGrants ? "暂无已分发模型" : "没有匹配的模型"}</EmptyTitle>
            <EmptyDescription>{noGrants ? "请联系租户管理员为你分发模型。" : "尝试调整筛选条件，或重置筛选查看全部结果。"}</EmptyDescription>
          </EmptyHeader>
          {hasConditions && <EmptyActions><Button leadingIcon={ReloadIcon} onClick={resetConditions} variant="secondary">重置筛选</Button></EmptyActions>}
        </Empty>
      )}
      <Menu.Root open={menu !== null} modal={false} onOpenChange={(open) => { if (!open) setMenu(null); }}>
        <Menu.Portal container={portal ?? undefined}>
          <Menu.Positioner anchor={menuPosition} positionMethod="fixed" side="bottom" align="start" className="z-popover">
            <Menu.Popup aria-label="模型操作" finalFocus={() => menuActionChosen.current ? false : menuTrigger.current?.isConnected ? menuTrigger.current : false}
              render={<Elevated className="min-w-44 rounded-xl p-1 outline-none" />}>
              <Menu.Item className="flex h-control-md cursor-pointer items-center gap-2 rounded-lg px-2 text-body text-fg-default outline-none data-highlighted:bg-hover"
                onClick={() => { if (menu) { menuActionChosen.current = true; onOpenNewTab(menu.item, visibleModels); setMenu(null); } }}>
                <CopyTabIcon aria-hidden size={16} className="shrink-0" />在新标签中打开
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  );
}
