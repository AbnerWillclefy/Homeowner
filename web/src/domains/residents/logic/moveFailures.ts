import type { MessageKey } from "../../../shared/i18n";
import type { MoveRejection, MoveResult } from "../api/api";
import type { pickedProblem } from "./completionTimeBounds";

type Failure = Exclude<MoveResult, { kind: "ok" }>;

/**
 * What to tell the Resident for each way moving a Completion can fail: the API's codes, then the other answers.
 * `satisfies` makes the table exhaustive both ways, so a new code or kind fails the typecheck until it has a
 * message. The wording is calm: no alarm colour, no "!", and no blame.
 */
/** @internal used only by tests or e2e/ */
export const MOVE_FAILURE_KEY = {
  in_future: "completion.edit.in_future",
  too_old: "completion.edit.too_old",
  before_task: "completion.edit.before_task",
  invalid_completed_at: "completion.edit.invalid",
  wrong_resident_count: "completion.edit.wrong_resident_count",
  not_a_resident: "completion.edit.not_a_resident",
  nothing_to_change: "completion.edit.nothing_to_change",
  "not-found": "completion.edit.notFound",
  // The dialog only exists with a Home, so a 404 `no home` is a failed save like any other.
  none: "completion.edit.error",
  "not-signed-in": "dayplan.notSignedIn",
  offline: "completion.edit.offline",
  error: "completion.edit.error",
} as const satisfies Record<MoveRejection | Exclude<Failure["kind"], "rejected">, MessageKey>;

export function moveFailureKey(failure: Failure): MessageKey {
  return MOVE_FAILURE_KEY[failure.kind === "rejected" ? failure.code : failure.kind];
}

/** The message for a value the picker itself refused, before any call. */
export function pickedProblemKey(problem: NonNullable<ReturnType<typeof pickedProblem>>): MessageKey {
  return MOVE_FAILURE_KEY[problem === "invalid" ? "invalid_completed_at" : problem];
}
