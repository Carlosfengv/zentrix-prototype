import type { NextConfig } from "next";
import { resolveIconAliases } from "./scripts/resolve-icon-aliases.mjs";

const iconAliases = resolveIconAliases();
const devPort = process.env.PORT ?? "3050";
const config: NextConfig = {
  distDir: process.env.NODE_ENV === "development" ? `.next-dev/${devPort}` : ".next",
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  turbopack: { root: process.cwd(), resolveAlias: iconAliases },
  webpack(configuration) {
    Object.assign(configuration.resolve.alias, iconAliases);
    return configuration;
  },
  images: { localPatterns: [{ pathname: "/**" }] },
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  experimental: { cpus: 2, webpackMemoryOptimizations: true },
  async redirects() { return [{ source: "/zentrix-workspace", destination: "/workspace", permanent: false }]; },
};
export default config;
