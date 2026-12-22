import type { DayPlan } from "../api/api";

/** No Task of any kind today: none of yours or of other Residents, open or done, and none in the pool. */
export function hasNoTask(plan: Pick<DayPlan, "mine" | "others" | "pool" | "doneToday">): boolean {
  return (
    plan.mine.length === 0 &&
    plan.pool.length === 0 &&
    plan.doneToday.length === 0 &&
    plan.others.every((other) => other.tasks.length === 0 && other.done.length === 0)
  );
}
