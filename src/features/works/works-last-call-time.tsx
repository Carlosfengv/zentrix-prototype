"use client";

import { EMPTY_VALUE } from "@/lib/display-value";
import { useEffect, useState } from "react";

const relativeTime = new Intl.RelativeTimeFormat("zh-CN", { numeric: "always", style: "short" });
const exactTime = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Shanghai" });
const seconds = { unit: "second", milliseconds: 1_000 } as const;
const largerUnits = [
  { unit: "day", milliseconds: 86_400_000 },
  { unit: "hour", milliseconds: 3_600_000 },
  { unit: "minute", milliseconds: 60_000 },
] as const;

function relativeCallTime(timestamp: number) {
  const elapsed = Math.max(0, Date.now() - timestamp);
  const { unit, milliseconds } = largerUnits.find((item) => elapsed >= item.milliseconds) ?? seconds;
  const count = Math.floor(elapsed / milliseconds);
  return {
    label: count === 0 ? "刚刚" : relativeTime.format(-count, unit),
    refreshIn: milliseconds - elapsed % milliseconds,
  };
}

export function WorksLastCallTime({ value }: { value?: string }) {
  const timestamp = Date.parse(value ?? "");
  const hasTimestamp = Number.isFinite(timestamp);
  const [label, setLabel] = useState(() => hasTimestamp ? relativeCallTime(timestamp).label : EMPTY_VALUE);

  useEffect(() => {
    if (!hasTimestamp) return;
    let timer: number;
    function refresh() {
      const { label, refreshIn } = relativeCallTime(timestamp);
      setLabel(label);
      timer = window.setTimeout(refresh, refreshIn);
    }
    refresh();
    return () => window.clearTimeout(timer);
  }, [hasTimestamp, timestamp]);

  if (!hasTimestamp) return EMPTY_VALUE;
  return <time dateTime={value} title={exactTime.format(timestamp)} className="whitespace-nowrap tabular-nums">{label}</time>;
}
