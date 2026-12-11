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
  const page = await LoginPage({ searchParams: Promise.resolve({}) });
  expect(renderToStaticMarkup(page)).toContain('aria-label="Mock 调试"');
  expect(page.props.canPrefillPassword).toBe(false);
});

it("shows the picker on the hosted test site before a login password is configured", async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("MOCK_AUTH_ENABLED", "1");
  vi.stubEnv("MOCK_LOGIN_PASSWORD", undefined);
  const page = await LoginPage({ searchParams: Promise.resolve({}) });
  expect(renderToStaticMarkup(page)).toContain('aria-label="Mock 调试"');
});

it("hides the picker when mock login is explicitly disabled", async () => {
  vi.stubEnv("MOCK_AUTH_ENABLED", "0");
  const page = await LoginPage({ searchParams: Promise.resolve({}) });
  expect(renderToStaticMarkup(page)).not.toContain('aria-label="Mock 调试"');
});
