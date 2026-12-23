import type { MessageKey } from "../../../shared/i18n";
import type { FailureReason } from "../../home/api/api";
import type { JoinState } from "../hooks/useJoinInvite";
import { DEAD_INVITE_KEY } from "./deadInvite";

const FAILURE_KEY: Record<FailureReason, MessageKey> = {
  offline: "invite.failure.offline",
  error: "invite.failure.error",
  "not-signed-in": "invite.failure.notSignedIn",
};

export interface JoinView {
  tile: "home" | "leave" | "problem" | "dead" | "lock";
  title: MessageKey;
  body?: MessageKey;
  /** A join that did not go through, shown above the buttons. */
  failure?: MessageKey;
  primary?: { label: MessageKey; action: "join" | "leave" | "reload" | "dismiss" };
  /** The second button, which always means "not now". */
  second?: { label: MessageKey; variant: "ghost" | "secondary" };
  /** The join is being sent: nothing can be pressed or dismissed. */
  busy: boolean;
}

/** Which view of JoinInvite.dc.html a state is (`already-here` has no artboard). */
export function joinView(state: JoinState): JoinView {
  const notNow = { label: "invite.join.dismiss", variant: "ghost" } as const;
  switch (state.kind) {
    case "loading":
      return { tile: "home", title: "invite.join.loading", second: notNow, busy: false };
    case "load-failed":
      return state.reason === "not-signed-in"
        ? { tile: "lock", title: "invite.failure.notSignedInTitle", body: FAILURE_KEY[state.reason], second: { label: "invite.join.close", variant: "secondary" }, busy: false }
        : {
            tile: "problem",
            title: "invite.join.loadFailed",
            body: FAILURE_KEY[state.reason],
            primary: { label: "invite.failure.retry", action: "reload" },
            second: { label: "invite.join.close", variant: "ghost" },
            busy: false,
          };
    // No artboard draws this one: it is the dead Invite's layout, on the Home tile.
    case "already-here":
      return { tile: "home", title: "invite.alreadyHere", primary: { label: "invite.dead.continue", action: "dismiss" }, busy: false };
    case "dead":
      return { tile: "dead", title: "invite.dead.heading", body: DEAD_INVITE_KEY[state.why], primary: { label: "invite.dead.continue", action: "dismiss" }, busy: false };
    default: {
      const busy = state.kind === "joining";
      const leaving = state.kind === "warn" || (state.kind === "joining" && state.leaving);
      const failure = state.kind !== "joining" && state.error ? { failure: FAILURE_KEY[state.error] } : {};
      return leaving
        ? {
            tile: "leave",
            title: "invite.leave.heading",
            body: "invite.leave.warning",
            primary: { label: busy ? "invite.leave.pending" : "invite.leave.confirm", action: "leave" },
            second: { label: "invite.leave.cancel", variant: "secondary" },
            busy,
            ...failure,
          }
        : {
            tile: "home",
            title: "invite.join.heading",
            body: "invite.join.body",
            primary: { label: busy ? "invite.join.pending" : "invite.join.submit", action: "join" },
            second: notNow,
            busy,
            ...failure,
          };
    }
  }
}
