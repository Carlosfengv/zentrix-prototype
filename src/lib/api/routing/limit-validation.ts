import type { GlobalLimit } from "./traffic-types";

export type LimitIssue = {
  nodeId: string;
  message: string;
};
export function validateLimit(value: GlobalLimit): LimitIssue[] {
  const issues: LimitIssue[] = [];
  if (!value.name.trim() || value.name.trim().length > 120)
    issues.push({ nodeId: "start", message: "请填写 1–120 个字符的限额名称" });
  if (
    [...value.windows, ...(value.temporaryEnabled ? value.temporaryWindows : [])].some(
      (item) =>
        !Number.isSafeInteger(item.count) || !Number.isSafeInteger(item.burst) || item.count < 1 || item.burst < 1,
    )
  )
    issues.push({ nodeId: "windows", message: "窗口频次和突发请求数必须为正整数" });
  if (!value.conditions.length) issues.push({ nodeId: "scope", message: "至少添加一个计数对象条件" });
  else if (value.conditions.some((condition) => !condition.value.trim()))
    issues.push({ nodeId: "scope", message: "请填写每个计数对象条件的匹配值" });
  if (!value.windows.length) issues.push({ nodeId: "windows", message: "至少添加一个限额时间窗口" });
  else if (value.windows.length > 3) issues.push({ nodeId: "windows", message: "限速最多配置 3 个时间桶" });
  else if (new Set(value.windows.map((windowItem) => windowItem.unit)).size !== value.windows.length)
    issues.push({ nodeId: "windows", message: "每秒、每分钟、每小时各只能配置一个时间桶" });
  const start = Date.parse(value.temporaryStart),
    end = Date.parse(value.temporaryEnd);
  if (value.temporaryEnabled && (!Number.isFinite(start) || !Number.isFinite(end)))
    issues.push({ nodeId: "windows", message: "请填写临时阈值的开始和结束时间" });
  else if (value.temporaryEnabled && end <= start)
    issues.push({ nodeId: "windows", message: "临时阈值结束时间应晚于开始时间" });
  else if (value.temporaryEnabled && end - start > 30 * 24 * 60 * 60 * 1000)
    issues.push({ nodeId: "windows", message: "临时抬高最长只能持续 30 天" });
  else if (
    value.temporaryEnabled &&
    (value.windows.length !== value.temporaryWindows.length ||
      value.windows.some((base) => !value.temporaryWindows.some((item) => item.unit === base.unit)))
  )
    issues.push({ nodeId: "windows", message: "请为每个限额窗口配置临时阈值" });
  else if (
    value.temporaryEnabled &&
    value.temporaryWindows.some((item) => {
      const base = value.windows.find((windowItem) => windowItem.unit === item.unit);
      return base && (item.count < base.count || item.burst < base.burst);
    })
  )
    issues.push({ nodeId: "windows", message: "临时阈值只能抬高，不能低于基线额度" });
  if (
    value.action === "queue" &&
    (value.queueSize < 1 || value.queueSize > 512 || value.queueWaitMs < 100 || value.queueWaitMs > 30000)
  )
    issues.push({ nodeId: "action", message: "队列容量须为 1–512，最长等待须为 100–30000 毫秒" });
  if (value.action === "reply" && !value.replyContent.trim())
    issues.push({ nodeId: "action", message: "请填写超限后的固定答复内容" });
  if (value.action === "reply" && (!value.reasonCode.trim() || value.reasonCode.length > 64))
    issues.push({ nodeId: "action", message: "固定答复需要 1–64 字节的原因代码" });
  return issues;
}
