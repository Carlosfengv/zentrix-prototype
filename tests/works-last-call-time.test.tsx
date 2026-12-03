// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WorksLastCallTime } from "@/features/works/works-last-call-time";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("updates the latest call age across seconds, minutes, hours, and days", () => {
  const timestamp = "2026-12-03T01:12:05.000Z";
  vi.useFakeTimers();
  vi.setSystemTime(new Date(timestamp));
  const { unmount } = render(<WorksLastCallTime value={timestamp} />);
  const time = screen.getByText("刚刚");
  expect(time.getAttribute("datetime")).toBe(timestamp);
  expect(time.title).toBe("2026年12月3日 09:12:05");

  const advance = (milliseconds: number) => act(() => { vi.advanceTimersByTime(milliseconds); });
  advance(59_000);
  expect(time.textContent).toBe("59秒前");
  advance(1_000);
  expect(time.textContent).toBe("1分钟前");
  advance(3_540_000);
  expect(time.textContent).toBe("1小时前");
  advance(82_800_000);
  expect(time.textContent).toBe("1天前");

  unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it("shows a dash when there is no valid call time", () => {
  const { rerender } = render(<WorksLastCallTime />);
  expect(screen.getByText("—")).toBeTruthy();
  rerender(<WorksLastCallTime value="invalid" />);
  expect(screen.getByText("—")).toBeTruthy();
});
