import { noTasksReason, type EnergyNote, type NoTasksReason } from "../../checkin/logic/state";
import type { DayPlan } from "../api/api";

export type DayView = "tasks" | "all-done" | NoTasksReason | "unknown";

/**
 * What the "Suas tarefas" part of a planned day shows: the Tasks, the all-done state (nothing left of yours and
 * something finished today, checked before the reasons for an empty list), or why the list is empty. "unknown"
 * is an empty list while the Check-in is not known, which says nothing rather than guess.
 */
export function dayView(plan: Pick<DayPlan, "mine" | "doneToday">, note: EnergyNote | null): DayView {
  if (plan.mine.length > 0) return "tasks";
  if (plan.doneToday.length > 0) return "all-done";
  return note ? noTasksReason(note) : "unknown";
}
