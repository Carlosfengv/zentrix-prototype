"use client";

import { Button } from "@/components/ui/button";
import { useIcon } from "@/lib/icon-context";
import { WorkspaceTitleBar } from "./workspace-title-bar";

/** Record browsing stays within the selection and ordering captured by its list. */
export function WorkspaceRecordHeader<T extends { id: string; name: string }>({ record, records, listLabel, recordLabel = listLabel, onBack, onClose = onBack, onNavigate }: {
  record: T;
  records: readonly T[];
  listLabel: string;
  recordLabel?: string;
  onBack: () => void;
  onClose?: () => void;
  onNavigate: (record: T) => void;
}) {
  const PreviousIcon = useIcon("chevron-left");
  const NextIcon = useIcon("chevron-right");
  const CloseIcon = useIcon("x");
  const index = records.findIndex(({ id }) => id === record.id);
  const previous = index > 0 ? records[index - 1] : undefined;
  const next = index >= 0 ? records[index + 1] : undefined;

  return <WorkspaceTitleBar title={record.name} breadcrumb={{ label: listLabel, onBack }} actions={
    <div role="group" aria-label={`${recordLabel}记录导航`} className="flex shrink-0 items-center gap-1">
      {index >= 0 && <span className="mr-1 hidden text-label tabular-nums text-fg-muted sm:inline">{index + 1} / {records.length}</span>}
      <Button aria-label={`上一个${recordLabel}`} title={`上一个${recordLabel}`} disabled={!previous} iconOnly onClick={() => previous && onNavigate(previous)} size="sm" variant="tertiary"><PreviousIcon aria-hidden /></Button>
      <Button aria-label={`下一个${recordLabel}`} title={`下一个${recordLabel}`} disabled={!next} iconOnly onClick={() => next && onNavigate(next)} size="sm" variant="tertiary"><NextIcon aria-hidden /></Button>
      <Button aria-label="关闭详情" title="关闭详情" iconOnly onClick={onClose} size="sm" variant="tertiary"><CloseIcon aria-hidden /></Button>
    </div>
  } />;
}
