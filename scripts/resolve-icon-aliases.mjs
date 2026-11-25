import { createRequire } from "node:module";

const requireFromProject = createRequire(new URL("../package.json", import.meta.url));

export function resolveIconAliases() {
  try {
    requireFromProject.resolve("@hugeicons-pro/core-bulk-rounded/PinIcon");
    return {};
  } catch (error) {
    if (error.code !== "MODULE_NOT_FOUND") throw error;
    return Object.fromEntries([
      "ArrowReloadHorizontalIcon", "Copy01Icon", "PinIcon", "PinOffIcon", "SwatchBookIcon",
      "BubbleChatIcon", "DashboardSquare01Icon", "Image01Icon", "Mic01Icon", "Sorting05Icon",
      "VectorSquareIcon", "Video01Icon", "ViewIcon",
    ].map(name => [`@hugeicons-pro/core-bulk-rounded/${name}`, `@hugeicons/core-free-icons/${name}`]));
  }
}
