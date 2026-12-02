import type { McpCatalogEntry, McpResource } from "./mcp";

export const worksApplicationsPath = "works/apps";
export const worksApplicationPath = (id: string) => `${worksApplicationsPath}/${encodeURIComponent(id)}`;

export type WorksApplication = McpCatalogEntry;
export type WorksApplicationDetails = McpResource;
