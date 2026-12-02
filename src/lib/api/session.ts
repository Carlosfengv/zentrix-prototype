import type { WorkspaceDeployment, WorkspaceProduct } from "@/features/workspace/workspace-products";
import type { MockLoginAccount, WorkspaceAccess } from "@/features/workspace/workspace-scope";

export const mockSessionCookie = "zentrix_mock_session";

export type MockBootstrap = {
  access: WorkspaceAccess;
  sessionId: string;
  accounts: readonly MockLoginAccount[];
  trials: WorkspaceProduct[];
};

export function mockPagePath(page: "login" | "workspace", deployment: WorkspaceDeployment) {
  return `/${page}${deployment === "private" ? "?deployment=private" : ""}`;
}
