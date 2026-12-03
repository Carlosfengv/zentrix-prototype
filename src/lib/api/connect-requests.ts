import type { GatewayRequest } from "@/features/eval/workspace-trace-data";

export const connectRequestsPath = "connect/requests";

export type RequestLogStatus = "success" | "failed" | "degraded" | "cancelled";

export type RequestLogCall = {
  id: string;
  timestamp: number;
  kind: "model" | "mcp";
  target: string;
  requestedModel?: string;
  service?: string;
  summary: string;
  status: RequestLogStatus;
  durationMs?: number;
  tokens?: number;
  costUsd?: number;
};

export type ConnectRequestLogEntry = GatewayRequest & {
  title: string;
  startedAt: number;
  traceId?: string;
  billingAttribution?: string;
  calls: readonly RequestLogCall[];
};
