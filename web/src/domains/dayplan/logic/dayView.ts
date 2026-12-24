import type { DayPlan } from "../api/api";
import { RESCUE_DAY } from "./reasons";

export type DayView = "before" | "rescue" | "tasks" | "all-done" | "refused" | "rescue-refused" | "rest" | "nothing-proposed" | "without-you";

/**
 * What Today says of the day, from the plan alone (nothing is asked of the Resident):
 * - before: the Allocation has not run yet today, so there is no plan to show. Its time may already have passed
 *   (`planTimePassed`), so what Today says of it depends on the Home's clock too.
 * - rescue: your Tasks are one long-overdue Task alone (reason `rescue_day`).
 * - tasks: your open Tasks.
 * - all-done: nothing left of yours and something finished today, checked before the reasons for an empty list.
 * - refused, rescue-refused: nothing left of yours because you refused it, checked before the other reasons so
 *   Today never says the plan proposed nothing.
 * - rest: nothing proposed because your Energy for the weekday is 0, never punished.
 * - without-you: an empty list on a planned day with no Energy of yours: the run did not plan you.
 * - nothing-proposed: any other empty list: nothing is due, nothing fits your Energy, or a partner refused your two-person Task.
 */
export function dayView(plan: Pick<DayPlan, "planned" | "rejected" | "mine" | "doneToday" | "energy" | "refused">): DayView {
  if (!plan.planned && !plan.rejected) return "before";
  if (plan.mine.length > 0) return plan.mine.some((task) => task.reason === RESCUE_DAY) ? "rescue" : "tasks";
  if (plan.doneToday.length > 0) return "all-done";
  if (plan.refused) return plan.refused === "rescue" ? "rescue-refused" : "refused";
  if (plan.planned && plan.energy === null) return "without-you";
  return plan.energy === 0 ? "rest" : "nothing-proposed";
}
