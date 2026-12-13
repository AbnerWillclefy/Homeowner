import { describe, expect, it } from "vitest";
import type { PlainAction, VoiceAction } from "../api/api";
import { factsOf, idle, timerReducer, usesNames, type Facts, type Timer, type TimerEvent } from "./timer";

// The rule under test, written out: 3 s for one action and 1 s for each extra one.
const duration = (n: number) => 3000 + 1000 * (n - 1);
const facts = (over: Partial<Facts> = {}): Facts => ({ sendable: 1, setting: false, chore: false, partial: false, pick: false, ...over });
const run = (n: number, now = 0): Timer => ({ kind: "running", endsAt: now + duration(n), total: duration(n), left: duration(n) });
const reply = (f: Partial<Facts>, now = 0): TimerEvent => ({ type: "reply", facts: facts(f), now });
const GATED = (reason: "setting" | "chore" | "partial" | "pick"): Timer => ({ kind: "gated", reason });

describe("duration", () => {
  it.each([[1, 3000], [2, 4000], [3, 5000]])("%i action(s) take %i ms", (n, ms) => expect(duration(n)).toBe(ms));
});

describe("reply (the gate)", () => {
  it.each([
    ["one action starts 3 s from now", reply({ sendable: 1 }, 100), { kind: "running", endsAt: 3100, total: 3000, left: 3000 }],
    ["three actions start 5 s from now", reply({ sendable: 3 }, 100), { kind: "running", endsAt: 5100, total: 5000, left: 5000 }],
    ["the setting gates", reply({ setting: true }), GATED("setting")],
    ["a Chore gates", reply({ chore: true }), GATED("chore")],
    ["partial gates", reply({ partial: true }), GATED("partial")],
    ["a pick gates", reply({ pick: true }), GATED("pick")],
    ["the setting wins over a Chore, partial and a pick", reply({ setting: true, chore: true, partial: true, pick: true }), GATED("setting")],
    ["a Chore wins over partial and a pick", reply({ chore: true, partial: true, pick: true }), GATED("chore")],
    ["partial wins over a pick", reply({ partial: true, pick: true }), GATED("partial")],
    ["nothing sendable has no timer", reply({ sendable: 0 }), idle],
    ["nothing sendable ignores a gate", reply({ sendable: 0, setting: true }), idle],
  ] as [string, TimerEvent, Timer][])("%s", (_, event, want) => expect(timerReducer(idle, event)).toEqual(want));

  it.each([run(1), { kind: "paused", total: 3000, left: 1000 }, { kind: "stopped" }, GATED("chore"), { kind: "applying" }] as Timer[])(
    "a new reply from %j starts afresh",
    (from) => expect(timerReducer(from, reply({ sendable: 2 }, 50))).toEqual(run(2, 50)),
  );
});

describe("tick", () => {
  it("counts down without applying before the end", () => {
    expect(timerReducer(run(1), { type: "tick", now: 2999 })).toEqual({ kind: "running", endsAt: 3000, total: 3000, left: 1 });
  });
  it("applies at exactly the end, not before", () => {
    expect(timerReducer(run(1), { type: "tick", now: 3000 })).toEqual({ kind: "applying" });
    expect(timerReducer(run(3), { type: "tick", now: 4999 }).kind).toBe("running");
    expect(timerReducer(run(3), { type: "tick", now: 5000 }).kind).toBe("applying");
  });
  it.each([idle, GATED("setting"), { kind: "paused", total: 3000, left: 5 }, { kind: "stopped" }] as Timer[])("never applies from %j", (s) =>
    expect(timerReducer(s, { type: "tick", now: 1e9 })).toEqual(s),
  );
});

describe("cancel and hidden", () => {
  it.each(["cancel", "hidden"] as const)("%s stops a running or paused timer and never applies", (type) => {
    expect(timerReducer(run(1), { type })).toEqual({ kind: "stopped" });
    expect(timerReducer({ kind: "paused", total: 3000, left: 10 }, { type })).toEqual({ kind: "stopped" });
  });
  it.each(["cancel", "hidden"] as const)("%s leaves a gate, idle and applying as they are", (type) => {
    for (const s of [idle, GATED("chore"), { kind: "applying" }] as Timer[]) expect(timerReducer(s, { type })).toEqual(s);
  });
});

describe("offline", () => {
  it("stops a running, paused or applying timer, and leaves a gate as it is", () => {
    for (const s of [run(1), { kind: "paused", total: 3000, left: 10 }, { kind: "applying" }] as Timer[]) expect(timerReducer(s, { type: "offline" })).toEqual({ kind: "stopped" });
    expect(timerReducer(GATED("chore"), { type: "offline" })).toEqual(GATED("chore"));
  });
});

describe("tapList and resume", () => {
  it("pauses with what is left, then resumes for that long", () => {
    const paused = timerReducer(run(1), { type: "tapList", now: 1200 });
    expect(paused).toEqual({ kind: "paused", total: 3000, left: 1800 });
    expect(timerReducer(paused, { type: "resume", now: 9000 })).toEqual({ kind: "running", endsAt: 10800, total: 3000, left: 1800 });
  });
  it("a tick never resumes a paused timer", () => {
    expect(timerReducer({ kind: "paused", total: 3000, left: 1800 }, { type: "tick", now: 1e9 }).kind).toBe("paused");
  });
  it.each([idle, GATED("setting"), { kind: "stopped" }] as Timer[])("a tap on the list changes nothing from %j", (s) => {
    expect(timerReducer(s, { type: "tapList", now: 0 })).toEqual(s);
    expect(timerReducer(s, { type: "resume", now: 0 })).toEqual(s);
  });
});

describe("tapMic", () => {
  it("stops a running or paused timer, and the next reply starts a fresh one", () => {
    for (const s of [run(2), { kind: "paused", total: 4000, left: 10 }] as Timer[]) {
      const after = timerReducer(s, { type: "tapMic" });
      expect(after.kind).not.toBe("running");
      expect(timerReducer(after, reply({ sendable: 1 }, 700))).toEqual(run(1, 700));
    }
  });
});

describe("remove", () => {
  it("stops a running or paused timer, keeping the actions", () => {
    expect(timerReducer(run(3), { type: "remove", facts: facts({ sendable: 2 }), now: 0 })).toEqual({ kind: "stopped" });
    expect(timerReducer({ kind: "paused", total: 5000, left: 1 }, { type: "remove", facts: facts({ sendable: 2 }), now: 0 })).toEqual({ kind: "stopped" });
  });
  it("removing the last action leaves nothing to apply", () => {
    expect(timerReducer(run(1), { type: "remove", facts: facts({ sendable: 0 }), now: 0 })).toEqual(idle);
  });
  it("a stopped timer stays stopped and never restarts", () => {
    expect(timerReducer({ kind: "stopped" }, { type: "remove", facts: facts({ sendable: 2 }), now: 0 })).toEqual({ kind: "stopped" });
  });
  it("a gate is entered again: removing the pick starts the timer, removing the Chore too", () => {
    expect(timerReducer(GATED("pick"), { type: "remove", facts: facts({ sendable: 1 }), now: 10 })).toEqual(run(1, 10));
    expect(timerReducer(GATED("chore"), { type: "remove", facts: facts({ sendable: 1 }), now: 10 })).toEqual(run(1, 10));
    expect(timerReducer(GATED("chore"), { type: "remove", facts: facts({ sendable: 1, chore: true }), now: 10 })).toEqual(GATED("chore"));
  });
});

describe("pick", () => {
  it("waits while a pick is open, and starts the timer after the last one", () => {
    expect(timerReducer(GATED("pick"), { type: "pick", facts: facts({ sendable: 2, pick: true }), now: 0 })).toEqual(GATED("pick"));
    expect(timerReducer(GATED("pick"), { type: "pick", facts: facts({ sendable: 2 }), now: 40 })).toEqual(run(2, 40));
  });
  it("counts the actions once the pick resolved, not before", () => {
    expect(timerReducer(GATED("pick"), { type: "pick", facts: facts({ sendable: 3 }), now: 0 })).toEqual(run(3));
  });
  it("after the last pick the other gates still apply", () => {
    expect(timerReducer(GATED("pick"), { type: "pick", facts: facts({ partial: true }), now: 0 })).toEqual(GATED("partial"));
  });
  it.each([GATED("setting"), GATED("chore"), run(1), idle, { kind: "stopped" }] as Timer[])("changes nothing from %j", (s) =>
    expect(timerReducer(s, { type: "pick", facts: facts(), now: 0 })).toEqual(s),
  );
});

describe("confirm", () => {
  it.each([GATED("setting"), GATED("chore"), GATED("partial"), run(1), { kind: "paused", total: 3000, left: 1 }, { kind: "stopped" }] as Timer[])(
    "applies from %j",
    (s) => expect(timerReducer(s, { type: "confirm" })).toEqual({ kind: "applying" }),
  );
  it("has nothing to confirm when idle", () => expect(timerReducer(idle, { type: "confirm" })).toEqual(idle));
});

describe("factsOf", () => {
  const accept: PlainAction = { kind: "accept", taskId: "t1", choreName: "Laundry" };
  const recorded: PlainAction = { kind: "record", choreId: "c", choreName: "Dishes", on: "2030-01-14", people: [["r1"]], heldBy: [], alreadyRecorded: true };
  const choice: VoiceAction = { kind: "choice", candidates: [accept, accept] };
  const edit = { kind: "edit_chore", choreId: "c", choreName: "x", changed: ["name"], body: {} } as unknown as VoiceAction;

  it("leaves already recorded actions out of the count", () => {
    expect(factsOf([accept, recorded], false, false, false).sendable).toBe(1);
    expect(factsOf([recorded], false, false, false).sendable).toBe(0);
  });
  it("sees a Chore edit, a pick, partial, the setting and missing names", () => {
    expect(factsOf([edit], false, false, false).chore).toBe(true);
    expect(factsOf([choice], false, false, false).pick).toBe(true);
    expect(factsOf([accept], true, false, false).partial).toBe(true);
    expect(factsOf([accept], false, true, false).setting).toBe(true);
    expect(factsOf([accept], false, false, true).pick).toBe(true);
    expect(factsOf([accept], false, false, false)).toEqual(facts());
  });
  it("needs names for a Completion or a pick only", () => {
    expect(usesNames([accept])).toBe(false);
    expect(usesNames([recorded])).toBe(true);
    expect(usesNames([choice])).toBe(true);
  });
});
