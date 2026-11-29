/** How many of the Chores demand each Demand id; an id no Chore demands is absent (read it as 0). */
export function demandCounts(chores: readonly { demands: readonly string[] }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const chore of chores) for (const id of new Set(chore.demands)) counts[id] = (counts[id] ?? 0) + 1;
  return counts;
}
