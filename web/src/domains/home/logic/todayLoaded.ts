/** The part of a read's state this rule looks at: `useDayPlan().state` fits. */
type ReadKind = { kind: "loading" | "failed" | "ready" };

export interface TodayReads {
  dayPlan: ReadKind;
}

/**
 * Whether Today's Day Plan read has answered, with data or a failure. A failure is settled: its section shows its
 * own alert in place. Today shows its skeleton until this is true, then everything in one swap, so nothing arrives
 * after another and nothing is pushed down. The Streak is not part of it: it lives in Today's header tools, which
 * holds its box while the Streak loads.
 */
export function todayLoaded({ dayPlan }: TodayReads): boolean {
  return dayPlan.kind !== "loading";
}
