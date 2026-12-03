export type WorksCapabilityCallSummary = {
  callCount: number;
  lastCalledAt?: string;
};

export type WorksCapabilityCallRecord = {
  id: string;
  agentName: string;
  sessionTitle: string;
  toolName: string;
  calledAt?: string;
  status?: "running" | "success" | "error";
};
