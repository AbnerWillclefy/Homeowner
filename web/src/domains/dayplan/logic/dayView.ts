import type { DayPlan } from "../api/api";
import { RESCUE_DAY } from "./reasons";

export type DayView = "before" | "rescue" | "tasks" | "all-done" | "rest" | "nothing-proposed";

/**
 * What Today says of the day, from the plan alone (nothing is asked of the Resident):
 * - before: the Allocation has not run yet today, so there is no plan to show. Its time may already have passed
 *   (`planTimePassed`), so what Today says of it depends on the Home's clock too.
 * - rescue: your Tasks are one long-overdue Task alone (reason `rescue_day`).
 * - tasks: your open Tasks.
 * - all-done: nothing left of yours and something finished today, checked before the reasons for an empty list.
 * - rest: nothing proposed because your Energy for the weekday is 0, never punished.
 * - nothing-proposed: any other empty list: nothing is due, or nothing fits your Energy.
 */
export function dayView(plan: Pick<DayPlan, "planned" | "rejected" | "mine" | "doneToday" | "energy">): DayView {
  if (!plan.planned && !plan.rejected) return "before";
  if (plan.mine.length > 0) return plan.mine.some((task) => task.reason === RESCUE_DAY) ? "rescue" : "tasks";
  if (plan.doneToday.length > 0) return "all-done";
  return plan.energy === 0 ? "rest" : "nothing-proposed";
}
