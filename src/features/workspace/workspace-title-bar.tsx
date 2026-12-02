"use client";

import { createContext, useContext, type ReactNode } from "react";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { PageContentHeader, PageTitle } from "@/components/ui/page-layout";

const WorkspaceTitleLeadingContext = createContext<{ full: ReactNode; compact: ReactNode } | null>(null);
const WorkspaceActivePanelContext = createContext<boolean>(true);

export const WorkspaceTitleLeadingProvider = WorkspaceTitleLeadingContext.Provider;
export const WorkspaceActivePanelProvider = WorkspaceActivePanelContext.Provider;

export type WorkspaceBreadcrumb = { label: string; onBack: () => void };

export function WorkspaceTitleBar({ title, actions, breadcrumb }: { title: string; actions?: ReactNode; breadcrumb?: WorkspaceBreadcrumb }) {
  const controls = useContext(WorkspaceTitleLeadingContext);
  const leading = breadcrumb ? controls?.compact : controls?.full;
  const isActivePanel = useContext(WorkspaceActivePanelContext);

  return (
    <PageContentHeader className="min-h-[calc(var(--control-height-md)+--spacing(4)+var(--border-width-hairline))] flex-nowrap gap-2 border-b-hairline px-4 py-2">
      {isActivePanel && leading}
      {breadcrumb ? <Breadcrumb aria-label={`${breadcrumb.label}面包屑`} className="min-w-0 flex-1">
        <BreadcrumbList className="min-w-0 flex-nowrap">
          <BreadcrumbItem className="max-w-[45%] shrink-0">
            <BreadcrumbLink className="truncate" href="#" title={breadcrumb.label} onClick={(event) => { event.preventDefault(); breadcrumb.onBack(); }}>{breadcrumb.label}</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator>/</BreadcrumbSeparator>
          <BreadcrumbItem><BreadcrumbPage title={title}>{title}</BreadcrumbPage></BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb> : <PageTitle className="min-w-0 flex-1 truncate text-body font-medium" title={title}>{title}</PageTitle>}
      {actions && <div className="flex min-h-control-md shrink-0 items-center gap-1">{actions}</div>}
    </PageContentHeader>
  );
}
