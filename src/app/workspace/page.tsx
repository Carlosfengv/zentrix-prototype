import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { WorkspaceEntry } from "@/features/workspace/workspace-entry";
import { mockPagePath, mockSessionCookie } from "@/lib/api/session";
import { mockLoginEnabled } from "@/server/services/mock-session";

export default async function WorkspacePage({ searchParams }: {
  searchParams: Promise<{ deployment?: string | string[] }>;
}) {
  const { deployment } = await searchParams;
  const mode = deployment === "private" ? "private" : "saas";
  if (!mockLoginEnabled() || !(await cookies()).has(mockSessionCookie)) redirect(mockPagePath("login", mode));
  return <WorkspaceEntry key={mode} deployment={mode} />;
}
