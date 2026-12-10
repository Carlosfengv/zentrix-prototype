/** Plain-text placeholder for a missing detail or table value. */
export const EMPTY_VALUE = "-";

export function displayValue<T>(value: T | null | undefined, fallback: string = EMPTY_VALUE): NonNullable<T> | string {
  if (value == null) return fallback;
  if (typeof value === "string") {
    const text = value.trim();
    // Earlier mock records used a standalone em dash for missing text.
    if (!text || text === "\u2014") return fallback;
  }
  return value;
}
