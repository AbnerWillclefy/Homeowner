import { useShell } from "../../../app/components/ShellContext";
import { choreCategory } from "../../chores/logic/choreCategory";
import { effortName } from "../../chores/logic/effortLevels";
import { useI18n } from "../../../shared/i18n";
import type { PlanTask } from "../api/api";
import type { TaskRole } from "../logic/actions";
import { dueWhen, formatDay } from "../logic/format";
import { taskReasonText } from "../logic/reasons";
import { taskEffortText } from "../logic/taskEffort";

/** What a Task card and a Task row both say of a Task: its Category, when it is due, why it is here and its Effort. */
export function useTaskFacts(task: PlanTask, role: TaskRole, today: string) {
  const { t, locale } = useI18n();
  const { residents } = useShell();
  const category = choreCategory(task.category);
  const date = formatDay(task.windowEnd, locale);
  const dueKind = dueWhen(task.windowEnd, today);
  const due = {
    past: t("dayplan.task.duePast", { date }),
    today: t("dayplan.task.dueToday"),
    later: t("dayplan.task.due", { date }),
  }[dueKind];
  const responsible = task.responsibleResidentId ? residents.byResidentId(task.responsibleResidentId) : undefined;
  const reason = taskReasonText(t, task, role, responsible);
  // The Effort component takes a level from 1 to 5; an Effort outside it (the API would refuse it) keeps its number in the name.
  const effortLevel = Math.min(5, Math.max(1, Math.round(task.currentEffort))) as 1 | 2 | 3 | 4 | 5;
  const effort = { level: effortLevel, name: effortName(t, task.currentEffort), label: taskEffortText(t, task.currentEffort, task.baseEffort) };
  return { category, due, dueKind, reason, effort };
}
