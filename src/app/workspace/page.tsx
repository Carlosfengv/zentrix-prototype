import { ZentrixWorkspace } from "@/features/workspace/zentrix-workspace";
import { MockScopeProvider } from "@/lib/api/hooks";

export default async function WorkspacePage({ searchParams }: {
  searchParams: Promise<{ deployment?: string | string[] }>;
}) {
  const { deployment } = await searchParams;
  const mode = deployment === "private" ? "private" : "saas";
  return <MockScopeProvider value={{ deployment: mode }}><ZentrixWorkspace key={mode} deployment={mode} /></MockScopeProvider>;
}
