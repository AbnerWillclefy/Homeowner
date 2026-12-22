/** The part of a read's state this rule looks at: `useDayPlan().state` and `useCurrentInsight()` fit. */
type ReadKind = { kind: "loading" | "failed" | "ready" };

export interface TodayReads {
  dayPlan: ReadKind;
  insight: ReadKind;
  /** Read only when the plan has no Task; ready when nobody asked. */
  chores: ReadKind;
}

/**
 * Whether Today's Day Plan and weekly insight reads, and the Chores when they are asked for, have answered, with data or a failure. A failure is settled: the
 * plan's section shows its own alert in place, and a failed insight shows nothing (the card is optional). Today shows
 * its skeleton until this is true, then everything in one swap, so nothing arrives after another and nothing is
 * pushed down.
 */
export function todayLoaded({ dayPlan, insight, chores }: TodayReads): boolean {
  return dayPlan.kind !== "loading" && insight.kind !== "loading" && chores.kind !== "loading";
}
