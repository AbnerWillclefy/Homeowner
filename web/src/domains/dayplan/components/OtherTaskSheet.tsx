import type { RefObject } from "react";
import type { PlanTask } from "../api/api";
import { actionsFor } from "../logic/actions";
import { useTaskFacts } from "../hooks/useTaskFacts";
import { TaskSheet } from "./TaskSheet";

/**
 * The Sheet of a Task another Resident holds, from its row in "Dos outros". It has no buttons: its menu has
 * "Registrar conclusão". It is mounted by the list from the Task it was opened with, not from the plan, so it stays
 * open on what was recorded when the plan changes under it and the Task moves to its Resident's done list.
 */
export function OtherTaskSheet({
  task,
  holders,
  today,
  busy,
  onClose,
  returnFocusRef,
}: {
  task: PlanTask;
  /** The Residents who hold it, who start checked in "Quem fez?". */
  holders: string[];
  today: string;
  busy: boolean;
  onClose(): void;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  const { due, reason, effort } = useTaskFacts(task, "other", today);
  return (
    <TaskSheet
      onClose={onClose}
      task={task}
      role="other"
      today={today}
      due={due}
      reason={reason}
      effort={effort}
      actions={actionsFor(task, "other")}
      busy={busy}
      // A Task of another Resident has no Day Plan action: its one menu item opens the picker inside the Sheet.
      onAction={() => {}}
      holders={holders}
      returnFocusRef={returnFocusRef}
    />
  );
}
