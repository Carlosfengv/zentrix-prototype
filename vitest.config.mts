import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { resolveIconAliases } from "./scripts/resolve-icon-aliases.mjs";
export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)), ...resolveIconAliases() } },
  test: { include: ["tests/**/*.test.{ts,tsx}"], maxWorkers: 2 },
});
