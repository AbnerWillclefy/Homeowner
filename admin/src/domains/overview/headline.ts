import { rateDelta, type DeltaResult, type Ratio } from "../../shared/delta";
import { MIN_PROPOSED } from "../../shared/thresholds";
import type { Outcome, WorthCounts } from "./worth";

// The page divides: /admin/worth sends counts only. Every division here guards a zero denominator, so no figure is
// NaN or infinite.

/** Whether the range has `MIN_PROPOSED` proposed Tasks, the least that makes its rates worth showing. */
export function hasEnoughData(arm: Outcome): boolean {
  return arm.proposed >= MIN_PROPOSED;
}

/** The Outcome rates as parts, for the delta and the sparkline. */
export const completionRatio = (arm: Outcome): Ratio => ({ part: arm.completed, whole: arm.proposed });
export const refuseRatio = (arm: Outcome): Ratio => ({ part: arm.refused, whole: arm.proposed });

/** Day Plan explanations written by the LLM over all explanations. */
export function explanationShare(e: { llm: number; template: number }): Ratio {
  return { part: e.llm, whole: e.llm + e.template };
}

/** A ratio as a whole percent; null when the denominator is 0, so a sparkline breaks instead of showing 0. */
export function percentOf(ratio: Ratio): number | null {
  return ratio.whole > 0 ? Math.round((ratio.part / ratio.whole) * 100) : null;
}

/** One value per day, for a sparkline. */
export function ratioSeries<T>(days: T[], pick: (day: T) => Ratio): (number | null)[] {
  return days.map((day) => percentOf(pick(day)));
}

/** A rate delta that needs `minWhole` in both windows: a rate over 2 Tasks is not compared with one over 40. */
export function sampledRateDelta(current: Ratio, previous: Ratio | undefined, minWhole: number): DeltaResult {
  if (previous === undefined || current.whole < minWhole || previous.whole < minWhole) return { type: "none" };
  return rateDelta(current, previous);
}

/** The text alternative of a sparkline; `format` writes one value (a percent by default). */
export function seriesLabel(name: string, series: (number | null)[], format: (value: number) => string = (v) => `${v}%`): string {
  const known = series.filter((v): v is number => v !== null);
  const prefix = `${name}, per day, last ${series.length} days:`;
  if (known.length === 0) return `${prefix} no data`;
  return `${prefix} ${format(known[0]!)} to ${format(known.at(-1)!)}, highest ${format(Math.max(...known))}`;
}

/** False for a range where nothing was counted at all. */
export function hasWorthData(c: WorthCounts): boolean {
  const { outcome, explanations: e } = c;
  return [outcome.proposed, e.llm, e.template].some((n) => n > 0);
}
