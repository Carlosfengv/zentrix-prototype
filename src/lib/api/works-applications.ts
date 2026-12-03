import type { McpCatalogEntry, McpResource } from "./mcp";
import type { WorksCapabilityCallRecord, WorksCapabilityCallSummary } from "./works-capability-calls";

export const worksApplicationsPath = "works/apps";
export const worksApplicationPath = (id: string) => `${worksApplicationsPath}/${encodeURIComponent(id)}`;

export type WorksApplication = McpCatalogEntry & WorksCapabilityCallSummary;
export type WorksApplicationDetails = McpResource & { callRecords: WorksCapabilityCallRecord[] };
