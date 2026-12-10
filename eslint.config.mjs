import { readFileSync } from "node:fs";
import { FlatCompat } from "@eslint/eslintrc";
const compat = new FlatCompat({ baseDirectory: import.meta.dirname });
// Registry sources are versioned third-party dependencies. Check application adapters here;
// the Registry receipt, typecheck, build and rendered-control checks cover installed sources.
const receipt = JSON.parse(readFileSync(new URL("./.zeron/install-state.json", import.meta.url), "utf8"));
const managed = [...new Set(receipt.installations.flatMap((entry) => entry.files))];
export default [
  { ignores: [".next/**", ".next-dev/**", ".zeron/**", "output/**", ...managed] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    files: ["src/features/**/*.{ts,tsx}", "src/server/services/**/*.ts"],
    rules: {
      "no-restricted-syntax": ["error", {
        selector: ":matches(Literal, JSXText)[value=/^\\s*[—–―－]\\s*$/]",
        message: "Use displayValue or EMPTY_VALUE from @/lib/display-value for missing data.",
      }],
    },
  },
];
