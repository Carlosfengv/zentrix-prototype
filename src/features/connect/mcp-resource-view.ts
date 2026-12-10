import { displayValue } from "@/lib/display-value";
import type { ResourceListItem } from "@/components/blocks/resource-list-table-01";
import { defaultIcons, type IconName } from "@/lib/icon-context";
import type { McpCatalogEntry } from "@/lib/api/mcp";

export function toMcpListItem(resource: McpCatalogEntry): ResourceListItem {
  const { id, name, description, published, type, category, categoryId } = resource;
  return {
    id, name, description, status: published ? "enabled" : "draft", type, category, categoryId, visibility: mcpVisibilityLabel(resource),
    ...mcpListIconProps(resource),
  };
}

export function mcpListIconProps({ iconName, brandIcon }: Pick<McpCatalogEntry, "iconName" | "brandIcon">): Pick<ResourceListItem, "iconName" | "brandIcon"> {
  return {
    iconName: iconName && Object.hasOwn(defaultIcons, iconName) ? iconName as IconName : undefined,
    brandIcon: brandIcon as ResourceListItem["brandIcon"],
  };
}

export function mcpVisibilityLabel({ distribution, visibility }: Pick<McpCatalogEntry, "distribution" | "visibility">) {
  if (!distribution) return displayValue(visibility);
  if (!distribution.enabledForDistribution || distribution.reachesNobody) return "未分发";
  const effectiveTargets = distribution.targets.filter((target) => target.status === "effective");
  if (effectiveTargets.length) return effectiveTargets.map((target) => target.displayName).join("、");
  return distribution.targets.some((target) => target.status === "preparing") ? "待生效" : "未生效";
}
