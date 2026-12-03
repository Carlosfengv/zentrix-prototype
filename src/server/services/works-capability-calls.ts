import type { WorksCapabilityCallRecord, WorksCapabilityCallSummary } from "@/lib/api/works-capability-calls";
import type { MockRecord } from "../repositories/database";

function* sessionCapabilityCalls(session: MockRecord) {
  if (!Array.isArray(session.tools)) return;
  for (const [index, tool] of session.tools.entries()) {
    if (tool?.kind !== "tool" || typeof tool.name !== "string") continue;
    const separator = tool.name.indexOf(".");
    if (separator <= 0 || separator === tool.name.length - 1) continue;
    // Session tools use app-id.tool-name and skill.skill-id namespaces.
    const key = tool.name.startsWith("skill.") ? tool.name : tool.name.slice(0, separator);
    const time = typeof tool.time === "number" ? new Date(tool.time) : undefined;
    const calledAt = time && !Number.isNaN(time.getTime()) ? time.toISOString() : undefined;
    const status: WorksCapabilityCallRecord["status"] = ["running", "success", "error"].includes(tool.status) ? tool.status : undefined;
    const id = `${session.id}:${typeof tool.id === "string" ? tool.id : index}`;
    yield { key, id, toolName: tool.name.slice(separator + 1), calledAt, status };
  }
}

export function readCapabilityCalls(sessions: readonly MockRecord[]) {
  const calls = new Map<string, WorksCapabilityCallSummary>();
  for (const session of sessions) {
    for (const { key, calledAt } of sessionCapabilityCalls(session)) {
      const summary = calls.get(key) ?? { callCount: 0 };
      summary.callCount++;
      if (calledAt && (!summary.lastCalledAt || Date.parse(calledAt) > Date.parse(summary.lastCalledAt))) summary.lastCalledAt = calledAt;
      calls.set(key, summary);
    }
  }
  return calls;
}

export function readCapabilityCallRecords(
  sessions: readonly (MockRecord & { agentId: string })[],
  capabilityKey: string,
  agentNames: ReadonlyMap<string, string>,
) {
  const records: WorksCapabilityCallRecord[] = [];
  for (const session of sessions) {
    const agentName = agentNames.get(session.agentId);
    if (agentName === undefined) continue;
    const sessionTitle = typeof session.title === "string" ? session.title : "新会话";
    for (const { key, ...call } of sessionCapabilityCalls(session)) {
      if (key === capabilityKey) records.push({ ...call, agentName, sessionTitle });
    }
  }
  const callTime = ({ calledAt }: WorksCapabilityCallRecord) => calledAt ? Date.parse(calledAt) : Number.MIN_SAFE_INTEGER;
  return records.sort((left, right) => callTime(right) - callTime(left));
}
