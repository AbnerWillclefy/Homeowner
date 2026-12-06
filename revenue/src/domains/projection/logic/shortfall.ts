import type { CommitmentMonth } from "../../overview/api/api";
import type { Series } from "./projectionRow";

export interface Shortfall {
  shortCents: number;
  /** Bills this month that the previous month did not have, so they explain the drop. Empty for the first month, which has no previous one. */
  newBills: { name: string; cents: number }[];
  /** The previous month, when its Leftover covers the shortfall. */
  fromPrevious: string | null;
  /** True when the month sets money aside, which could be lowered. */
  fromSaving: boolean;
}

/** What a month is missing in the shown series, and what could cover it; null when the month ends at zero or above, or has no balance. */
export function shortfall(months: CommitmentMonth[], month: string, series: Series): Shortfall | null {
  const i = months.findIndex((m) => m.month === month);
  const m = months[i];
  const prev = months[i - 1];
  const end = series === "pace" ? m?.paceEndBalanceCents : m?.endBalanceCents;
  if (m === undefined || end === undefined || end >= 0) return null;
  const shortCents = -end;
  const prevLeftover = prev && (series === "pace" ? prev.paceLeftoverCents : prev.leftoverCents);
  const known = new Set(prev?.otherBills.map((b) => b.id));
  return {
    shortCents,
    newBills: prev ? m.otherBills.filter((b) => !known.has(b.id)).map((b) => ({ name: b.name, cents: b.cents })) : [],
    fromPrevious: prev && prevLeftover !== undefined && prevLeftover >= shortCents ? prev.month : null,
    fromSaving: (m.savingCents ?? 0) > 0,
  };
}

/** The categories whose pace is above their limit, with how far each is over, and what the others give back: the plan Leftover less the first plus the second is the pace Leftover. */
export function paceGaps(planned: CommitmentMonth["planned"]) {
  const gaps = planned.map((p) => ({ category: p.category, cents: p.paceCents - p.cents }));
  return {
    over: gaps.filter((g) => g.cents > 0),
    backCents: -gaps.filter((g) => g.cents < 0).reduce((sum, g) => sum + g.cents, 0),
  };
}
