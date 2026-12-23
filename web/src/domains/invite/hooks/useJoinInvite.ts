import { useCallback, useEffect, useMemo, useState } from "react";
import { useUndoFlush } from "../../../shared/undo/useUndoable";
import { useStableHandlers } from "../../../shared/ui/useStableHandlers";
import { acceptInvite, lookupInviteSignedIn, type DeadInvite } from "../api/api";
import { getHome, type FailureReason } from "../../home/api/api";
import { isDeadInvite } from "../logic/deadInvite";
import { createJoiner } from "../logic/joinSubmit";

export type JoinState =
  | { kind: "loading" }
  /** The person's Home could not be loaded, so it is not known whether joining means leaving. */
  | { kind: "load-failed"; reason: FailureReason }
  /** The person has no Home: joining is one tap. `error` is set when the last try failed; the Invite is kept. */
  | { kind: "ready"; error?: FailureReason }
  /** The person lives in a Home: joining means leaving it, and they must say so. */
  | { kind: "warn"; error?: FailureReason }
  /** `leaving`: the join was confirmed from the leave warning. */
  | { kind: "joining"; leaving: boolean }
  /** The person already lives in the Invite's Home: there is nothing to join or leave. */
  | { kind: "already-here" }
  | { kind: "dead"; why: DeadInvite };

export type JoinOutcome = "joined" | "already-here";

/**
 * The signed-in side of an Invite. Asks for the person's Home and looks the Invite up first, so a dead one is never
 * offered, a Resident of its Home is told so, and the leave warning is shown before anything is sent. A failed lookup changes nothing: the join is still
 * offered, and the API has the last word (409 if the person's situation changed, 404 or 410 if the Invite died).
 * `onFinished` is called once the Invite is spent or pointless, so the caller can forget it.
 */
export function useJoinInvite(token: string, onFinished: (outcome: JoinOutcome) => void) {
  const [state, setState] = useState<JoinState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ kind: "loading" });
    void Promise.all([getHome(), lookupInviteSignedIn(token)]).then(([result, found]) => {
      if (cancelled) return;
      if (isDeadInvite(found)) setState({ kind: "dead", why: found.kind });
      else if (found.kind === "valid" && found.livesHere) setState({ kind: "already-here" });
      else if (result.kind === "ok") setState({ kind: "warn" });
      else if (result.kind === "none") setState({ kind: "ready" });
      else setState({ kind: "load-failed", reason: result.kind });
    });
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  const flush = useUndoFlush();
  // The guard lives in the joiner, so a second tap in the same tick is ignored, not only a disabled button.
  const stable = useStableHandlers({
    // A held undoable write belongs to the Home being left, so it goes first.
    accept: async (confirmLeave: boolean) => {
      await flush();
      return acceptInvite(token, confirmLeave);
    },
    onFinished,
  });
  const join = useMemo(() => createJoiner({ ...stable, onState: setState }), [stable]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  return { state, join, reload };
}
