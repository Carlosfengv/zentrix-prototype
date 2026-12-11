import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import LoginPage from "@/app/login/page";
import { mockAccounts } from "@/server/mock/accounts";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "preview.example" }) }));
vi.mock("@/server/services/mock-session", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/server/services/mock-session")>(),
  loginAccounts: () => mockAccounts.map(account => ({ ...account, available: true })),
}));

afterEach(() => vi.unstubAllEnvs());

it("shows the Mock account picker on a password-protected hosted login page", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("MOCK_AUTH_ENABLED", "1");
  vi.stubEnv("MOCK_LOGIN_PASSWORD", "private-test-password");
  vi.stubEnv("MOCK_PUBLIC_DEMO", "1");
  const page = await LoginPage({ searchParams: Promise.resolve({}) });
  expect(renderToStaticMarkup(page)).toContain('aria-label="Mock 调试"');
  expect(page.props.canPrefillPassword).toBe(false);
});

it("enables the login form and explains account selection on the hosted public demo", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("MOCK_AUTH_ENABLED", "1");
  vi.stubEnv("MOCK_LOGIN_PASSWORD", undefined);
  vi.stubEnv("MOCK_PUBLIC_DEMO", undefined);
  const page = await LoginPage({ searchParams: Promise.resolve({}) });
  expect(page.props.canPrefillPassword).toBe(true);
  expect(page.props.disabledReason).toBeUndefined();
  expect(renderToStaticMarkup(page)).toContain("从「Mock」选择演示账号");
});

it("honors a hosted deployment's explicit opt-out from public login", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("MOCK_AUTH_ENABLED", "1");
  vi.stubEnv("MOCK_LOGIN_PASSWORD", undefined);
  vi.stubEnv("MOCK_PUBLIC_DEMO", "0");
  const page = await LoginPage({ searchParams: Promise.resolve({}) });
  expect(page.props.canPrefillPassword).toBe(false);
  expect(page.props.disabledReason).toBeTruthy();
});

it("hides the picker when mock login is explicitly disabled", async () => {
  vi.stubEnv("MOCK_AUTH_ENABLED", "0");
  const page = await LoginPage({ searchParams: Promise.resolve({}) });
  expect(renderToStaticMarkup(page)).not.toContain('aria-label="Mock 调试"');
});
