import { createChore, updateChore } from "../../chores/api/api";
import { acceptTask, recordCompletion, refuseTask, takeTask } from "../../dayplan/api/api";
import type { VoiceAction } from "../api/api";
import type { SendResult } from "./apply";
import { openSlots } from "./candidates";

/** What an existing API function answers: the raw kind (and a conflict's code) becomes the failure reason. */
const toResult = (r: { kind: string; code?: string }): SendResult =>
  r.kind === "ok" ? { kind: "ok" } : { kind: "failed", reason: r.code ? `${r.kind}:${r.code}` : r.kind };

const TASK_CALLS = { accept: acceptTask, take: takeTask, refuse: refuseTask };

/**
 * Sends one action through the existing typed API function for its kind. A server-supplied `path` is never used:
 * the kind plus the id pick the call, and only a Chore's `request.body` is passed on. A Completion goes only for
 * Residents the app itself holds (`known`): an id it cannot name fails, it is never sent on the model's word.
 */
export async function sendAction(action: VoiceAction, known: ReadonlySet<string>): Promise<SendResult> {
  switch (action.kind) {
    case "create_chore":
      return toResult(await createChore(action.body));
    case "edit_chore":
      return toResult(await updateChore(action.choreId, action.body));
    case "choice":
      return { kind: "failed", reason: "choice" };
    case "record": {
      const residentIds = action.people.flat();
      if (openSlots(action).length > 0) return { kind: "failed", reason: "choice" };
      if (!residentIds.every((id) => known.has(id))) return { kind: "failed", reason: "unknown_resident" };
      return toResult(await recordCompletion(action.choreId, { on: action.on, residentIds }));
    }
    default:
      return toResult(await TASK_CALLS[action.kind](action.taskId));
  }
}
