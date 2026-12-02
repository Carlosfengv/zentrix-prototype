"use client";

import { Button } from "@/components/ui/button";
import { MockScopeProvider } from "@/lib/api/hooks";
import { mockPagePath } from "@/lib/api/session";
import { useProductRuntime } from "./use-product-runtime";
import { ZentrixWorkspace } from "./zentrix-workspace";
import type { WorkspaceDeployment } from "./workspace-products";

export function WorkspaceEntry({ deployment }: { deployment: WorkspaceDeployment }) {
  return <MockScopeProvider value={{ deployment }}><WorkspaceSession deployment={deployment} /></MockScopeProvider>;
}

function WorkspaceSession({ deployment }: { deployment: WorkspaceDeployment }) {
  const runtime = useProductRuntime();
  const { data, error, refetch } = runtime.bootstrap;
  if (!data || error) {
    return <main className="grid min-h-dvh place-items-center bg-surface-base p-6 text-fg-default">
      {error ? <div className="grid justify-items-center gap-3">
        <p role="alert">{error.message}</p>
        <div className="flex items-center gap-2">
          <Button variant="tertiary" onClick={() => void refetch()}>重试</Button>
          <Button variant="ghost" onClick={() => window.location.replace(mockPagePath("login", deployment))}>选择账号</Button>
        </div>
      </div> : <p role="status" className="text-body text-fg-muted">正在恢复演示会话…</p>}
    </main>;
  }
  return <MockScopeProvider value={{ ...data.access.defaultScope, accountId: data.access.account.id, sessionId: data.sessionId }}>
    <ZentrixWorkspace key={data.sessionId} deployment={deployment} runtime={runtime} access={data.access} accounts={data.accounts} />
  </MockScopeProvider>;
}
