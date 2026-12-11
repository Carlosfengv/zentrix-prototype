"use client";

import GithubIcon from "@hugeicons/core-free-icons/GithubIcon";
import { HugeiconsIcon } from "@hugeicons/react";
import Image from "next/image";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { AuthLayout, AuthLayoutBody, AuthLayoutContent, AuthLayoutFooter, AuthLayoutHeader } from "@/components/ui/auth-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { InlineNotice, InlineNoticeContent } from "@/components/ui/inline-notice";
import { Input } from "@/components/ui/input";
import { SidebarIdentityAvatar } from "@/components/ui/sidebar-identity-row";
import { defaultMockScope, mockRequest } from "@/lib/api/client";
import { mockPagePath } from "@/lib/api/session";
import { useIcon } from "@/lib/icon-context";
import { WorkspaceMockPopover } from "./workspace-mock-popover";
import type { WorkspaceDeployment } from "./workspace-products";
import { accountRoleLabels, type MockLoginAccount } from "./workspace-scope";

type Credentials = { email: FormDataEntryValue | null; password: FormDataEntryValue | null };
type LoginSource = "password" | "mock";
type LoginAction = { source: "password"; credentials: Credentials } | { source: "mock"; account: MockLoginAccount };

// Credential form adapted from Zeron's login-01 template.
export function WorkspaceLogin({ deployment, disabledReason, debugAccounts, canPrefillPassword }: {
  deployment: WorkspaceDeployment;
  disabledReason?: string;
  debugAccounts: readonly MockLoginAccount[];
  canPrefillPassword: boolean;
}) {
  const emailInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const requestPending = useRef(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [pending, setPending] = useState<{ source: LoginSource; accountId?: string } | null>(null);
  const [error, setError] = useState<{ source: LoginSource; message: string } | null>(null);
  const formError = disabledReason || (error?.source === "password" ? error.message : undefined);
  const disabled = Boolean(disabledReason || pending);
  const Lock = useIcon("lock");
  const Chat = useIcon("message-circle");
  const alternateLogins = [
    { label: "OAuth", icon: <Lock size={15} aria-hidden /> },
    { label: "钉钉", icon: <Chat size={15} aria-hidden /> },
    { label: "GitHub", icon: <HugeiconsIcon icon={GithubIcon} size={15} aria-hidden /> },
  ];

  async function runAction(action: LoginAction) {
    if (requestPending.current) return;
    requestPending.current = true;
    setPending({ source: action.source, accountId: action.source === "mock" ? action.account.id : undefined });
    setError(null);
    const scope = { ...defaultMockScope, deployment };
    try {
      if (action.source === "mock") {
        const credentials = canPrefillPassword
          ? await mockRequest<{ email: string; password: string }>("auth/mock-credentials", {
            method: "POST", body: { accountId: action.account.id }, scope,
          })
          : { email: action.account.email, password: "" };
        if (emailInput.current && passwordInput.current) {
          emailInput.current.value = credentials.email;
          passwordInput.current.value = credentials.password;
        }
        setDebugOpen(false);
      } else {
        await mockRequest("auth/login", { method: "POST", body: action.credentials, scope });
        window.location.replace(mockPagePath("workspace", deployment));
        return;
      }
    } catch (cause) {
      const fallback = action.source === "mock" ? "填入演示账号失败，请重试。" : "登录失败，请重试。";
      setError({ source: action.source, message: cause instanceof Error ? cause.message : fallback });
    }
    requestPending.current = false;
    setPending(null);
  }

  function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const form = new FormData(event.currentTarget);
    void runAction({ source: "password", credentials: { email: form.get("email"), password: form.get("password") } });
  }

  return (
    <AuthLayout aria-busy={Boolean(pending) || undefined}>
      <AuthLayoutContent size="sm">
        <AuthLayoutHeader>
          <Link href={mockPagePath("workspace", deployment)} aria-label="Zentrix 工作台"
            className="inline-flex items-center gap-2 rounded-sm text-body font-semibold text-fg-default outline-none focus-visible:ring-1 focus-visible:ring-focus-ring">
            <Image src="/zentrix-workspace/logos/zentrix-brand.svg" alt="" width={28} height={28} priority unoptimized />
            Zentrix
          </Link>
        </AuthLayoutHeader>
        <AuthLayoutBody>
          <Card className="w-full border-hairline border-border">
            <CardHeader className="items-center text-center">
              <h1 id="login-title" className="text-title font-semibold text-fg-default">登录工作台</h1>
              {canPrefillPassword && !disabledReason && <p className="text-label text-fg-muted">从「Mock」选择演示账号，再点击「登录」。</p>}
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <form className="flex flex-col gap-5" method="post" onSubmit={login} aria-labelledby="login-title">
                <Field name="email">
                  <FieldLabel htmlFor="login-email">邮箱</FieldLabel>
                  <Input ref={emailInput} id="login-email" name="email" type="email" autoComplete="username" autoCapitalize="none"
                    placeholder="name@example.com" required disabled={disabled} size="lg" />
                </Field>
                <Field name="password">
                  <FieldLabel htmlFor="login-password">密码</FieldLabel>
                  <Input ref={passwordInput} id="login-password" name="password" type="password" autoComplete="current-password"
                    required disabled={disabled} maxLength={1024} size="lg" />
                </Field>
                {formError && <InlineNotice role="alert" tone="danger" variant="emphasized">
                  <InlineNoticeContent>{formError}</InlineNoticeContent>
                </InlineNotice>}
                <Button className="w-full" type="submit" variant="neutral" size="lg" loading={pending?.source === "password"} disabled={disabled}>登录</Button>
              </form>
              <section aria-labelledby="alternate-login-title" className="grid gap-2.5 border-t border-border-subtle pt-3">
                <div className="flex items-baseline justify-between gap-2 text-label">
                  <h2 id="alternate-login-title" className="font-medium text-fg-default">其他登录方式</h2>
                  <span className="text-fg-muted">暂未接入</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {alternateLogins.map(({ label, icon }) => (
                    <Button key={label} type="button" size="sm" variant="tertiary" disabled
                      className="min-w-0 disabled:text-fg-muted disabled:opacity-100" labelClassName="flex items-center gap-1.5">
                      {icon}{label}
                    </Button>
                  ))}
                </div>
              </section>
            </CardContent>
          </Card>
        </AuthLayoutBody>
        {deployment === "private" && <AuthLayoutFooter>私有化部署</AuthLayoutFooter>}
      </AuthLayoutContent>
      {debugAccounts.length > 0 && (
        <WorkspaceMockPopover open={debugOpen} onOpenChange={setDebugOpen} pending={Boolean(pending)}>
          <h2 className="mb-2 px-2 text-body font-semibold">选择演示账号</h2>
          {!canPrefillPassword && <p className="mb-2 px-2 text-label text-fg-muted">选择账号后，请输入此环境的登录密码。</p>}
          <div className="grid gap-0.5 overflow-y-auto [max-height:min(65dvh,20rem)]">
            {debugAccounts.map(account => (
              <Button key={account.id} type="button" variant="ghost" size="lg" contentSized
                className="min-h-12 w-full px-2 py-1.5 focus-visible:ring-inset" contentClassName="w-full" labelClassName="w-full"
                disabled={Boolean(pending) || !account.available} loading={pending?.accountId === account.id}
                onClick={() => void runAction({ source: "mock", account })}>
                <span className="flex items-center gap-2.5 text-left">
                  <SidebarIdentityAvatar tone="brand" aria-hidden>{account.avatarLabel}</SidebarIdentityAvatar>
                  <span className="grid min-w-0">
                    <span className="truncate text-body font-medium text-fg-default">{account.displayName}</span>
                    <span className="truncate text-label text-fg-muted">
                      {[accountRoleLabels[account.role], account.tenantLabel, !account.available && "已停用"].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                </span>
              </Button>
            ))}
          </div>
          {error?.source === "mock" && <p role="alert" className="px-2 pt-2 text-label text-fg-danger">{error.message}</p>}
        </WorkspaceMockPopover>
      )}
    </AuthLayout>
  );
}
