// The headline rules, fixed in code: they are not editable from the UI. "Above" means strictly greater, and every
// comparison is on integers (`part * 100 > whole * 20`) so float rounding can never flip a boundary case.

export type StatusState = "ok" | "warn" | "bad" | "neutral";

export interface Status {
  state: StatusState;
  label: string;
}

/** Fewest proposed Tasks before its rates are judged. */
export const MIN_PROPOSED = 20;

/** Month-to-date spend against the monthly limit: warn above 80%, bad above 100%, neutral with no limit. */
export function monthStatus(costMicros: number, limitMicros: number | null): Status {
  if (limitMicros === null || limitMicros <= 0) return { state: "neutral", label: "No limit set" };
  if (costMicros > limitMicros) return { state: "bad", label: "Over the limit" };
  if (costMicros * 100 > limitMicros * 80) return { state: "warn", label: "Near the limit" };
  return { state: "ok", label: "Within the limit" };
}
