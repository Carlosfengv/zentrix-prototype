import { createRequire } from "node:module";

const requireFromProject = createRequire(new URL("../package.json", import.meta.url));
const proIcons = "@hugeicons-pro/core-bulk-rounded";
const freeIcons = "@hugeicons/core-free-icons";

/** @returns {Record<string, string>} */
export function resolveIconAliases() {
  try {
    requireFromProject.resolve(proIcons);
    return {};
  } catch (error) {
    if (error.code !== "MODULE_NOT_FOUND") throw error;
    // Webpack and Vitest match the package prefix. Turbopack needs an explicit subpath pattern.
    return { [proIcons]: freeIcons, [`${proIcons}/*`]: `${freeIcons}/*` };
  }
}
