import type { DayPlan } from "../../dayplan/api/api";
import type { Resident } from "../api/api";

/**
 * "{done} of {total} done today" for a Resident of the list: what they completed (`doneToday`, from the list) plus
 * what is still on their plate in today's Day Plan. Null while there is no plan to count (loading, failed, before
 * Allocation) or nothing was ever on their plate, so the row falls back to the count alone.
 *
 * shortcut: a pool Task someone took and completed counts in both only once it is theirs, which is fine for a progress line; use the others' completions if the plan lists them whole.
 */
export function todayProgress(resident: Pick<Resident, "id" | "you" | "doneToday">, plan: DayPlan | null): { done: number; total: number } | null {
  if (plan === null || !plan.planned) return null;
  const open = resident.you ? plan.mine.length : (plan.others.find((other) => other.residentId === resident.id)?.tasks.length ?? 0);
  const total = open + resident.doneToday;
  return total === 0 ? null : { done: resident.doneToday, total };
}
