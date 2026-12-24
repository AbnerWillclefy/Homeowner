import { describe, expect, it } from "vitest";
import type { JoinState } from "../hooks/useJoinInvite";
import { joinView, type JoinView } from "./joinView";

const join: JoinView = {
  tile: "home",
  title: "invite.join.heading",
  body: "invite.join.body",
  primary: { label: "invite.join.submit", action: "join" },
  second: { label: "invite.join.dismiss", variant: "ghost" },
  busy: false,
};
const warn: JoinView = {
  tile: "leave",
  title: "invite.leave.heading",
  body: "invite.leave.warning",
  primary: { label: "invite.leave.confirm", action: "leave" },
  second: { label: "invite.leave.cancel", variant: "secondary" },
  busy: false,
};
const loadFailed = (body: JoinView["body"]): JoinView => ({
  tile: "problem",
  title: "invite.join.loadFailed",
  body,
  primary: { label: "invite.failure.retry", action: "reload" },
  second: { label: "invite.join.close", variant: "ghost" },
  busy: false,
});
const dead = (body: JoinView["body"]): JoinView => ({
  tile: "dead",
  title: "invite.dead.heading",
  body,
  primary: { label: "invite.dead.continue", action: "dismiss" },
  busy: false,
});

// One row per view of JoinInvite.dc.html, by the artboard's own name for it.
const ROWS: Record<string, [JoinState, JoinView]> = {
  loading: [{ kind: "loading" }, { tile: "home", title: "invite.join.loading", second: join.second, busy: false }],
  offline: [{ kind: "load-failed", reason: "offline" }, loadFailed("invite.failure.offline")],
  error: [{ kind: "load-failed", reason: "error" }, loadFailed("invite.failure.error")],
  "not-signed-in": [
    { kind: "load-failed", reason: "not-signed-in" },
    { tile: "lock", title: "invite.failure.notSignedInTitle", body: "invite.failure.notSignedIn", second: { label: "invite.join.close", variant: "secondary" }, busy: false },
  ],
  "dead-not-found": [{ kind: "dead", why: "not-found" }, dead("invite.dead.not_found")],
  "dead-used": [{ kind: "dead", why: "used" }, dead("invite.dead.used")],
  "dead-expired": [{ kind: "dead", why: "expired" }, dead("invite.dead.expired")],
  "already-here": [
    { kind: "already-here" },
    { tile: "home", title: "invite.alreadyHere", primary: { label: "invite.dead.continue", action: "dismiss" }, busy: false },
  ],
  ready: [{ kind: "ready" }, join],
  "ready-failed": [{ kind: "ready", error: "offline" }, { ...join, failure: "invite.failure.offline" }],
  joining: [{ kind: "joining", leaving: false }, { ...join, primary: { label: "invite.join.pending", action: "join" }, busy: true }],
  warning: [{ kind: "warn" }, warn],
  "warning-failed": [{ kind: "warn", error: "error" }, { ...warn, failure: "invite.failure.error" }],
  "warning-joining": [{ kind: "joining", leaving: true }, { ...warn, primary: { label: "invite.leave.pending", action: "leave" }, busy: true }],
};

describe("joinView", () => {
  it("has a row for each of the artboard's 13 views and already-here", () => {
    expect(Object.keys(ROWS)).toHaveLength(14);
  });

  it.each(Object.entries(ROWS))("%s", (_, [state, view]) => {
    expect(joinView(state)).toEqual(view);
  });
});
