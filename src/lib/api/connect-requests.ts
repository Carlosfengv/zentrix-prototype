import type { GatewayRequest } from "@/features/eval/workspace-trace-data";

export const connectRequestsPath = "connect/requests";
export const connectMyRequestsPath = "connect/my-requests";

export type RequestLogStatus = "success" | "failed" | "degraded" | "cancelled";

export type RequestLogCall = {
  id: string;
  timestamp: number;
  kind: "model" | "mcp";
  target: string;
  modelId?: string;
  requestedModel?: string;
  service?: string;
  summary: string;
  status: RequestLogStatus;
  httpStatus?: number;
  durationMs?: number;
  ttftMs?: number;
  tokens?: number;
  costUsd?: number;
  errorCode?: string;
  errorMessage?: string;
};

export type ConnectRequestLogEntry = GatewayRequest & {
  title: string;
  startedAt: number;
  traceId?: string;
  billingAttribution?: string;
  callerName?: string;
  credentialName?: string;
  inputMessage?: string;
  outputMessage?: string;
  calls: readonly RequestLogCall[];
};
