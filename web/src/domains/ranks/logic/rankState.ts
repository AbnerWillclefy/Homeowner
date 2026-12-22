import type { Rank } from "../api/api";

/** What the chip and the sheet show: no points yet, a protected tier, the top tier, or the way up. */
export type RankState = "start" | "protected" | "max" | "climbing";

/**
 * Order matters: no points is the start whatever else holds; a protection date is more useful to say than "top tier"
 * (a Diamond can be protected too). The state never depends on points having fallen: the chip reads the same either way.
 */
export function rankStateOf({ points, protectedUntil, nextTier }: Rank): RankState {
  if (points === 0) return "start";
  if (protectedUntil !== null) return "protected";
  if (nextTier === null) return "max";
  return "climbing";
}

/** The share of the way to the next tier, counted from 0 points, 0 to 100. Null at the top tier, where there is no bar. */
export function progressPct({ points, toNextTier }: Rank): number | null {
  if (toNextTier === null) return null;
  return Math.round((points / (points + toNextTier)) * 100);
}
