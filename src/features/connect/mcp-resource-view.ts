import type { ResourceListItem } from "@/components/blocks/resource-list-table-01";
import { defaultIcons, type IconName } from "@/lib/icon-context";
import type { McpResource } from "@/lib/api/mcp";

export function toMcpListItem(resource: McpResource): ResourceListItem {
  const { id, name, description, status, version, type, category, categoryId, visibility, iconName } = resource;
  return {
    id, name, description, status, version, type, category, categoryId, visibility,
    iconName: iconName && Object.hasOwn(defaultIcons, iconName) ? iconName as IconName : undefined,
    brandIcon: resource.brandIcon as ResourceListItem["brandIcon"],
  };
}
