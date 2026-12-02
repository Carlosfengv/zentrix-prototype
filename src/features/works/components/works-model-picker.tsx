"use client";

import { useRef, useState, type FormEvent } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Command, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { SortableCollection } from "@/components/ui/sortable-collection";
import type { WorksPromptModel } from "@/lib/api/works-models";
import { useIcons } from "@/lib/icon-context";
import { getModelProviderIcon } from "../../connect/connect-model-icons";
import type { WorksModelSelection } from "../use-works-model-selection";

const emptyWorkspaceModels = "当前工作空间暂无可用的对话模型，请联系工作空间管理员。";
const managerListClass = "flex h-[min(16rem,35dvh)] min-w-0 flex-col rounded-xl border border-border-subtle bg-surface-raised sm:h-[min(26rem,52dvh)]";

function filterModels(models: readonly WorksPromptModel[], search: string) {
  const term = search.trim().toLocaleLowerCase();
  return term ? models.filter(model => `${model.vendor} ${model.name}`.toLocaleLowerCase().includes(term)) : models;
}

function ModelIcon({ model }: { model: WorksPromptModel }) {
  const Icon = getModelProviderIcon(model.vendor);
  return <Avatar size="sm" shape="rounded" aria-hidden="true">
    <AvatarFallback>{Icon ? <Icon size={16} /> : model.name.slice(0, 1)}</AvatarFallback>
  </Avatar>;
}

function ManagedModelLabel({ model, current }: { model: WorksPromptModel; current: boolean }) {
  const subtitle = current ? `${model.vendor} · 当前使用` : model.vendor;
  return <span className="flex min-w-0 flex-1 items-center gap-2">
    <ModelIcon model={model} />
    <span className="min-w-0">
      <span className="block truncate text-body font-medium text-fg-default" title={model.name}>{model.name}</span>
      <span className="block truncate text-label text-fg-muted" title={subtitle}>{subtitle}</span>
    </span>
  </span>;
}

function ModelListStatus({ selection, empty }: { selection: WorksModelSelection; empty: string }) {
  if (selection.error) return <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-body text-fg-muted">
    <span role="alert">模型加载失败。</span>
    <Button type="button" size="xs" variant="tertiary" onClick={selection.refresh}>重试</Button>
  </div>;
  return <p role="status" className="px-3 py-3 text-body text-fg-muted">
    {selection.pending ? "正在加载模型…" : selection.models.length ? empty : emptyWorkspaceModels}
  </p>;
}

export function WorksModelNotice({ selection }: { selection: WorksModelSelection }) {
  if (selection.error) return <div className="flex flex-wrap items-center gap-2 px-1 text-label text-fg-muted">
    <span role="alert">模型加载失败。</span><Button type="button" size="xs" variant="tertiary" onClick={selection.refresh}>重试</Button>
  </div>;
  if (selection.pending) return null;
  const text = !selection.models.length ? emptyWorkspaceModels : selection.unavailable ? "当前模型已不可用，请重新选择。" : "";
  return text ? <p role="status" className="px-1 text-label text-fg-muted">{text}</p> : null;
}

export function WorksModelPicker({ selection, open, onOpenChange }: {
  selection: WorksModelSelection;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { "chevron-down": Chevron, check: Check, settings: Settings } = useIcons();
  const trigger = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [highlightedId, setHighlightedId] = useState<string>();
  const [managing, setManaging] = useState(false);
  const options = filterModels(selection.quickModels, open ? search : "");
  const activeId = options.find(model => model.id === (highlightedId ?? selection.selected?.id))?.id ?? options[0]?.id ?? "";

  function changeOpen(next: boolean) {
    setSearch("");
    setHighlightedId(undefined);
    onOpenChange(next);
  }

  return <>
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger ref={trigger} render={<Button type="button" variant="secondary" size="lg" contentSized active={open} className="max-w-full" />}>
        <span className="flex min-w-0 items-center gap-2">
          {selection.selected && <ModelIcon model={selection.selected} />}
          <span className="max-w-[min(13rem,40vw)] truncate">{selection.selectedName ?? "选择模型"}</span>
          <Chevron aria-hidden size={16} className="shrink-0 text-fg-subtle" />
        </span>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} initialFocus={searchInput} finalFocus={managing ? false : trigger}
        surfaceShadow="overlay" className="flex max-h-[var(--available-height)] w-[min(22.5rem,calc(100vw-2rem))] flex-col overflow-visible p-0">
        <PopoverTitle className="sr-only">选择模型</PopoverTitle>
        <Command label="搜索模型或厂商" value={activeId} onValueChange={setHighlightedId} shouldFilter={false} loop vimBindings={false}
          className="h-auto min-h-0 bg-transparent">
          <CommandInput ref={searchInput} value={search} onValueChange={value => { setSearch(value); setHighlightedId(undefined); }} placeholder="搜索模型或厂商" />
          <CommandList label="快捷模型" className="max-h-72 min-h-0 p-1">
            {selection.pending || selection.error || !options.length ? <ModelListStatus selection={selection}
              empty={selection.quickModels.length ? "没有匹配的模型。" : "还没有加入快捷菜单的模型。"} /> : options.map(model => (
              <CommandItem key={model.id} value={model.id} aria-current={selection.selected?.id === model.id || undefined}
                onSelect={() => { selection.select(model); changeOpen(false); }}>
                <ModelIcon model={model} />
                <span className="min-w-0 flex-1 truncate" title={model.name}>{model.name}</span>
                <span className="max-w-24 truncate text-label text-fg-muted" title={model.vendor}>{model.vendor}</span>
                {selection.selected?.id === model.id && <Check aria-hidden className="size-4" />}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
        <div className="shrink-0 border-t border-border p-1.5">
          <Button type="button" variant="ghost" size="sm" leadingIcon={Settings} className="w-full justify-start" onClick={() => {
            changeOpen(false);
            setManaging(true);
            selection.refresh();
          }}>管理模型</Button>
        </div>
      </PopoverContent>
    </Popover>
    {managing && <WorksModelManager selection={selection} onClose={() => {
      setManaging(false);
      requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
    }} />}
  </>;
}

function WorksModelManager({ selection, onClose }: { selection: WorksModelSelection; onClose: () => void }) {
  const { search: Search, "arrow-right": ArrowRight, "arrow-left": ArrowLeft } = useIcons();
  const searchInput = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  const [search, setSearch] = useState("");
  const [draftIds, setDraftIds] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const savedIds = selection.quickModels.map(model => model.id);
  const modelsById = new Map(selection.models.map(model => [model.id, model]));
  const selectedModels = (draftIds ?? savedIds).flatMap(id => {
    const model = modelsById.get(id);
    return model ? [model] : [];
  });
  const selectedIds = selectedModels.map(model => model.id);
  const selectedIdsSet = new Set(selectedIds);
  const availableModels = selection.models.filter(model => !selectedIdsSet.has(model.id));
  const filteredModels = filterModels(availableModels, search);
  const dirty = selectedIds.length !== savedIds.length || selectedIds.some((id, index) => id !== savedIds[index]);
  const editingDisabled = saving || selection.pending || selection.error;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current || !dirty || selection.pending || selection.error) return;
    savingRef.current = true;
    setSaving(true);
    setError("");
    try {
      await selection.saveVisibleModels(selectedIds);
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : "保存失败，请重试。");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return <Dialog open onOpenChange={next => { if (!next && !savingRef.current) onClose(); }}>
    <DialogContent closeButtonLabel="关闭模型管理" closeButtonDisabled={saving} initialFocus={searchInput}
      size="lg" className="flex max-h-[calc(100dvh-2rem)] max-w-[52rem] flex-col">
      <DialogHeader className="shrink-0 pr-6">
        <DialogTitle>管理模型</DialogTitle>
        <DialogDescription>{selection.workspaceLabel && <>「{selection.workspaceLabel}」的</>}快捷模型菜单按已选列表的顺序展示。</DialogDescription>
      </DialogHeader>
      <form className="flex min-h-0 flex-col" onSubmit={save}>
        <div className="grid min-h-0 gap-3 overflow-y-auto overscroll-contain sm:grid-cols-2">
          <section aria-label="Connect 可用模型" className={managerListClass}>
            <header className="flex shrink-0 items-center justify-between gap-2 px-3 pb-2 pt-3">
              <h3 className="text-body font-semibold">Connect 可用模型</h3>
              <span className="shrink-0 text-label text-fg-muted">{availableModels.length} 个</span>
            </header>
            <div className="shrink-0 px-3 pb-2">
              <InputGroup>
                <InputGroupAddon><Search aria-hidden /></InputGroupAddon>
                <InputGroupInput ref={searchInput} aria-label="搜索可用模型" placeholder="搜索模型或厂商" value={search}
                  onChange={event => setSearch(event.target.value)} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />
              </InputGroup>
            </div>
            {selection.pending || selection.error || !filteredModels.length ? <ModelListStatus selection={selection}
              empty={availableModels.length ? "没有匹配的模型。" : "所有可用模型均已添加。"} /> : (
              <ul className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain px-2 pb-2">
                {filteredModels.map(model => <li key={model.id} className="flex items-center gap-2 rounded-lg border border-border-subtle bg-surface-floating p-2">
                  <ManagedModelLabel model={model} current={selection.selected?.id === model.id} />
                  <Button type="button" iconOnly size="xs" variant="tertiary" aria-label={`添加 ${model.name}`} title="添加到已选模型"
                    disabled={editingDisabled} onClick={() => setDraftIds([...selectedIds, model.id])}>
                    <ArrowRight aria-hidden className="rotate-90 sm:rotate-0" />
                  </Button>
                </li>)}
              </ul>
            )}
          </section>
          <section aria-label="已选模型" className={managerListClass}>
            <header className="flex shrink-0 items-center justify-between gap-2 px-3 pb-2 pt-3">
              <h3 className="text-body font-semibold">已选模型</h3>
              <span className="shrink-0 text-label text-fg-muted">{selectedModels.length} 个</span>
            </header>
            {selectedModels.length > 1 && <p className="shrink-0 px-3 pb-2 text-label text-fg-muted">拖动调整顺序</p>}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
              <SortableCollection className="border-0 bg-transparent p-0.5"
                items={selectedModels.map(model => ({
                  id: model.id, title: model.name, model, removable: false,
                  draggable: !editingDisabled && selectedModels.length > 1,
                }))}
                onItemsChange={items => setDraftIds(items.map(item => item.id))}
                reorderLabel={title => `调整 ${title} 的顺序`}
                renderContent={({ model }) => <ManagedModelLabel model={model} current={selection.selected?.id === model.id} />}
                renderActions={({ model }) => <Button type="button" iconOnly size="xs" variant="tertiary" aria-label={`移除 ${model.name}`}
                  title="移回可用模型" disabled={editingDisabled} onClick={() => setDraftIds(selectedIds.filter(id => id !== model.id))}>
                  <ArrowLeft aria-hidden className="rotate-90 sm:rotate-0" />
                </Button>}
                emptyState="从 Connect 列表添加模型。" />
            </div>
          </section>
        </div>
        {error && <p role="alert" className="mt-3 shrink-0 text-label text-fg-danger">{error}</p>}
        <DialogFooter className="mt-4 shrink-0">
          <Button type="button" variant="tertiary" disabled={saving} onClick={onClose}>取消</Button>
          <Button type="submit" loading={saving} disabled={!dirty || editingDisabled}>保存</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
