import type { VoiceAction } from "../api/api";
import { openSlots, toSend } from "./candidates";

/** Why no timer runs: Confirm is the only way to apply. `pick` waits for the Resident and then re-enters the gate. */
export type Gate = "setting" | "chore" | "partial" | "pick";

/** What the Sheet needs to know about the pending list to decide; the reducer never sees the actions themselves. */
export type Facts = { sendable: number; setting: boolean; chore: boolean; partial: boolean; pick: boolean };

export type Timer =
  | { kind: "idle" }
  | { kind: "gated"; reason: Gate }
  | { kind: "running"; endsAt: number; total: number; left: number }
  | { kind: "paused"; total: number; left: number }
  | { kind: "stopped" }
  | { kind: "applying" };

export type TimerEvent =
  | { type: "reply" | "pick" | "remove"; facts: Facts; now: number }
  | { type: "tick" | "tapList" | "resume"; now: number }
  | { type: "cancel" | "tapMic" | "hidden" | "offline" | "confirm" };

export const idle: Timer = { kind: "idle" };

/** 3 seconds for one action and 1 more for each extra one. */
const duration = (n: number): number => 3000 + 1000 * (n - 1);

/** The pending list as the gate sees it. `needsNames`: a pick that cannot be shown yet because the Residents have not loaded. */
export function factsOf(actions: VoiceAction[], partial: boolean, setting: boolean, needsNames: boolean): Facts {
  return {
    sendable: toSend(actions).length,
    setting,
    chore: actions.some((a) => a.kind === "create_chore" || a.kind === "edit_chore"),
    partial,
    pick: needsNames || actions.some((a) => a.kind === "choice" || (a.kind === "record" && openSlots(a).length > 0)),
  };
}

/** Whether any action in the list still needs its Resident's names (a Completion or a pick). */
export const usesNames = (actions: VoiceAction[]): boolean => actions.some((a) => a.kind === "record" || a.kind === "choice");

/** The gate, in order: the setting, a Chore, `partial`, then a pick; otherwise a timer starts. Nothing sendable (everything already recorded) means nothing to confirm. */
function enter(f: Facts, now: number): Timer {
  if (f.sendable === 0) return idle;
  const reason: Gate | null = f.setting ? "setting" : f.chore ? "chore" : f.partial ? "partial" : f.pick ? "pick" : null;
  if (reason) return { kind: "gated", reason };
  const total = duration(f.sendable);
  return { kind: "running", endsAt: now + total, total, left: total };
}

const stop = (s: Timer): Timer => (s.kind === "running" || s.kind === "paused" ? { kind: "stopped" } : s);

/** The apply timer as a pure state machine: time comes in as `now`, and `applying` is the only state that sends. */
export function timerReducer(s: Timer, e: TimerEvent): Timer {
  switch (e.type) {
    // A new reply always re-enters the gate, whatever the timer was doing.
    case "reply":
      return enter(e.facts, e.now);
    // A pick resolved: only a timer waiting for it moves on.
    case "pick":
      return s.kind === "gated" && s.reason === "pick" ? enter(e.facts, e.now) : s;
    // Removing stops a timer that runs; a gate is entered again, as the list is not the one it judged.
    case "remove":
      if (s.kind === "running" || s.kind === "paused" || s.kind === "stopped") return e.facts.sendable === 0 ? idle : { kind: "stopped" };
      return s.kind === "gated" ? enter(e.facts, e.now) : s;
    case "tick":
      if (s.kind !== "running") return s;
      return e.now >= s.endsAt ? { kind: "applying" } : { ...s, left: s.endsAt - e.now };
    case "tapList":
      return s.kind === "running" ? { kind: "paused", total: s.total, left: Math.max(s.endsAt - e.now, 0) } : s;
    case "resume":
      return s.kind === "paused" ? { kind: "running", endsAt: e.now + s.left, total: s.total, left: s.left } : s;
    case "cancel":
    case "hidden":
      return stop(s);
    // Confirm is off while offline, so the timer must not apply either: it stops and keeps the actions.
    case "offline":
      return s.kind === "applying" ? { kind: "stopped" } : stop(s);
    case "tapMic":
      return idle;
    case "confirm":
      return s.kind === "idle" || s.kind === "applying" ? s : { kind: "applying" };
  }
}
