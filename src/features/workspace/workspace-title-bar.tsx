"use client";

import { createContext, useContext, type ReactNode } from "react";
import { PageContentHeader, PageTitle } from "@/components/ui/page-layout";

const WorkspaceTitleLeadingContext = createContext<{ full: ReactNode; compact: ReactNode } | null>(null);
const WorkspaceActivePanelContext = createContext<boolean>(true);

export const WorkspaceTitleLeadingProvider = WorkspaceTitleLeadingContext.Provider;
export const WorkspaceActivePanelProvider = WorkspaceActivePanelContext.Provider;

export function WorkspaceTitleBar({ title, actions, navigation, compactLeading = false }: { title: string; actions?: ReactNode; navigation?: ReactNode; compactLeading?: boolean }) {
  const controls = useContext(WorkspaceTitleLeadingContext);
  const leading = compactLeading ? controls?.compact : controls?.full;
  const isActivePanel = useContext(WorkspaceActivePanelContext);

  return (
    <PageContentHeader className="flex-nowrap gap-2 border-b-hairline px-4 py-2">
      {isActivePanel && leading}
      {navigation ? <div className="min-w-0 flex-1">{navigation}</div> : <PageTitle className="min-w-0 flex-1 truncate text-body font-medium" title={title}>{title}</PageTitle>}
      <div className="flex min-h-control-md shrink-0 items-center gap-1">{actions}</div>
    </PageContentHeader>
  );
}
