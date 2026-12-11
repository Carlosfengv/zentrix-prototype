import { headers } from "next/headers";
import { WorkspaceLogin } from "@/features/workspace/workspace-login";
import { mockLoginPassword, mockLoginPrefillEnabled } from "@/server/mock/local-config";
import { loginAccounts, mockLoginEnabled } from "@/server/services/mock-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ deployment?: string | string[] }> }) {
  const [{ deployment }, requestHeaders] = await Promise.all([searchParams, headers()]);
  const mode = deployment === "private" ? "private" : "saas";
  const loginEnabled = mockLoginEnabled();
  const canPrefillPassword = mockLoginPrefillEnabled(requestHeaders.get("host"));
  const disabledReason = !loginEnabled ? "当前环境的登录已关闭。" :
    !mockLoginPassword() && !canPrefillPassword ? "当前环境尚未配置登录密码。" : undefined;
  return <WorkspaceLogin deployment={mode} disabledReason={disabledReason} debugAccounts={loginEnabled ? loginAccounts() : []}
    canPrefillPassword={canPrefillPassword} />;
}
