import type { CommitmentMonth } from "../../overview/api/api";

/** A month's Month-end balance chain. Every figure is null when the API leaves it out (no Monthly income, or a month before the current one). */
export interface ProjectionRow {
  month: string;
  startCents: number | null;
  incomeCents: number | null;
  /** The income is already in the start balance, so it is not added again. */
  incomeReceived: boolean;
  /** The Month-end balance by plan, and at the current pace. */
  endCents: number | null;
  paceEndCents: number | null;
  /** The balance the pace chain starts the month with: the previous month's pace end (the start itself in the first month, where both chains share it). */
  paceStartCents: number | null;
  /** What the month still pays, by plan and at the current pace: start + income not yet received - end, each from its own chain's start. */
  toPayCents: number | null;
  paceToPayCents: number | null;
  /** The Leftover by plan and at the current pace. */
  leftoverCents: number | null;
  paceLeftoverCents: number | null;
  /** The current month's bridge only: card bills due after it, and the rest, which the API does not send (end - Leftover - due later). */
  dueLaterCents: number | null;
  carriedInCents: number | null;
  /** The month's categories, each with what is left of its plan and of its usual spending. */
  planned: CommitmentMonth["planned"];
}

export function projectionRow(m: CommitmentMonth, prev?: CommitmentMonth): ProjectionRow {
  const startCents = m.startBalanceCents ?? null;
  const incomeCents = m.incomeCents ?? null;
  const incomeReceived = m.incomeReceived === true;
  const endCents = m.endBalanceCents ?? null;
  const paceEndCents = m.paceEndBalanceCents ?? null;
  const leftoverCents = m.leftoverCents ?? null;
  const dueLaterCents = m.cardBillsDueLaterCents ?? null;
  const paceStartCents = prev ? prev.paceEndBalanceCents ?? null : startCents;
  const toPay = (start: number | null, end: number | null) => (start === null || incomeCents === null || end === null ? null : start + (incomeReceived ? 0 : incomeCents) - end);
  return {
    month: m.month, startCents, incomeCents, incomeReceived, endCents, paceEndCents,
    paceStartCents, toPayCents: toPay(startCents, endCents), paceToPayCents: toPay(paceStartCents, paceEndCents),
    planned: m.planned, leftoverCents, paceLeftoverCents: m.paceLeftoverCents ?? null,
    dueLaterCents, carriedInCents: endCents === null || leftoverCents === null || dueLaterCents === null ? null : endCents - leftoverCents - dueLaterCents,
  };
}

/** Which Month-end balance the chart, the list and the detail show: by the plan's limits or at the current pace. */
export type Series = "plan" | "pace";

/** The shown series' Month-end balance; null when the month has none. */
export const seriesCents = (row: ProjectionRow, series: Series) => (series === "pace" ? row.paceEndCents : row.endCents);
