import { AWAITING_RESCUE } from "./reasons";

export type TaskRole = "mine" | "other" | "pool";
/** An action on the Day Plan: each one is a call that answers a new plan. */
export type TaskAction = "refuse" | "done" | "take";
/**
 * What the Task's Sheet menu can hold: the actions above, and "markDone", which records a Completion for someone
 * else's Task. It is no Day Plan action: it opens the who-did-it picker, and sends only from there.
 */
export type MenuAction = TaskAction | "markDone";

/** The menu items that are Day Plan actions: a card's ⋯ menu has no picker to open. */
export const planActions = (menu: MenuAction[]): TaskAction[] => menu.filter((a): a is TaskAction => a !== "markDone");

/** The action in flight: one on a Task. */
export type Acting = { taskId: string; action: TaskAction } | null;

/**
 * What the Resident can do with a Task in the Day Plan, as the Task card shows it: `primary` are the buttons
 * under the card (Recusar and Concluir for your own Task, in that order), `menu` the items of its ⋯ menu (in the
 * Task's Sheet; a card's own menu shows `planActions` of it).
 */
export interface TaskActions {
  primary: TaskAction[];
  menu: MenuAction[];
}

/**
 * The actions a Task gets. `mine` is a Task the plan proposed to the caller: Refuse or Done, nothing to confirm
 * first. A pool Task can be taken (Take), or done in one step, which sits in the menu so the card keeps one clear
 * action; except those that need two people, which the API refuses for now, and one that waits for its rescue day, which only says so. Another Resident's Task has no
 * button: its menu records that it was done (markDone), for any Resident, even one with no Energy today, because
 * it records what already happened.
 */
export function actionsFor(task: { people: number; reason?: string }, role: TaskRole): TaskActions {
  switch (role) {
    case "mine":
      return { primary: ["refuse", "done"], menu: [] };
    case "pool":
      if (task.people === 2) return { primary: [], menu: [] };
      // It waits for a better day, as its row says: no Pegar, though it can still be done in one step from its Sheet.
      return task.reason === AWAITING_RESCUE ? { primary: [], menu: ["done"] } : { primary: ["take"], menu: ["done"] };
    case "other":
      return { primary: [], menu: ["markDone"] };
  }
}

/** The action of this card that is in flight, if any. Another card's action or none give null. */
export function pendingAction(acting: Acting, taskId: string): TaskAction | null {
  return acting?.taskId === taskId ? acting.action : null;
}
