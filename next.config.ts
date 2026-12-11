import { randomBytes } from "node:crypto";
import type { NextConfig } from "next";
import { resolveIconAliases } from "./scripts/resolve-icon-aliases.mjs";

const iconAliases = resolveIconAliases();
const devPort = process.env.PORT ?? "3050";
const config: NextConfig = {
  distDir: process.env.NODE_ENV === "development" ? `.next-dev/${devPort}` : ".next",
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  turbopack: { root: process.cwd(), resolveAlias: iconAliases },
  webpack(configuration, { dev, nextRuntime, webpack }) {
    Object.assign(configuration.resolve.alias, iconAliases);
    if (!dev && nextRuntime === "nodejs" && process.env.VERCEL === "1") {
      // Hosted instances share the server bundle but have separate SQLite files.
      configuration.plugins.push(new webpack.DefinePlugin({
        "process.env.MOCK_BUILD_SESSION_SECRET": JSON.stringify(randomBytes(32).toString("base64url")),
      }));
    }
    return configuration;
  },
  images: { localPatterns: [{ pathname: "/**" }] },
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  experimental: { cpus: 2, webpackMemoryOptimizations: true },
  async redirects() { return [{ source: "/zentrix-workspace", destination: "/workspace", permanent: false }]; },
};
export default config;
