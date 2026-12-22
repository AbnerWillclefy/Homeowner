import { describe, expect, it } from "vitest";
import type { PlainAction, VoiceAction } from "../api/api";
import { canConfirm, isRecorded, openSlots, pick, pickPerson, slotOptions, toSend } from "./candidates";

const refuse: PlainAction = { kind: "refuse", taskId: "t1", choreName: "Laundry" };
const take: PlainAction = { kind: "take", taskId: "t2", choreName: "Laundry" };
const choice: VoiceAction = { kind: "choice", candidates: [refuse, take] };

describe("pick", () => {
  it("returns the candidate's own kind and ids", () => {
    expect(pick(choice, 1)).toEqual(take);
  });
  it("leaves a plain action or an index out of range as it is", () => {
    expect(pick(refuse, 0)).toBe(refuse);
    expect(pick(choice, 5)).toBe(choice);
  });
});

describe("canConfirm", () => {
  it("is off with nothing to send", () => expect(canConfirm([])).toBe(false));
  it("is on with no ambiguous action", () => expect(canConfirm([refuse])).toBe(true));
  it("is off while one or two are unpicked", () => {
    expect(canConfirm([refuse, choice])).toBe(false);
    expect(canConfirm([choice, choice])).toBe(false);
  });
  it("is on once the choice is picked or removed", () => {
    expect(canConfirm([pick(choice, 0), refuse])).toBe(true);
    expect(canConfirm([refuse, choice].filter((a) => a.kind !== "choice"))).toBe(true);
  });
});

const record = (people: string[][], alreadyRecorded = false): Extract<PlainAction, { kind: "record" }> => ({
  kind: "record",
  choreId: "c1",
  choreName: "Laundry",
  on: "2026-11-24",
  people,
  heldBy: [],
  alreadyRecorded,
});

describe("person slots", () => {
  it("are open when they hold several ids or none, and not when they hold one", () => {
    expect(openSlots(record([["a"], ["b", "c"], []]))).toEqual([1, 2]);
    expect(openSlots(record([["a"]]))).toEqual([]);
  });

  it("block Confirm until each is picked", () => {
    const two = record([["a"], ["b", "c"]]);
    expect(canConfirm([two])).toBe(false);
    expect(canConfirm([pickPerson(two, 1, "c")])).toBe(true);
    expect(canConfirm([record([[]])])).toBe(false);
  });

  it("offer their own candidates, or every Resident not in another slot when empty", () => {
    expect(slotOptions(record([["a"], ["b", "c", "a"]]), 1, ["a", "b", "c", "d"])).toEqual(["b", "c"]);
    expect(slotOptions(record([["a"], []]), 1, ["a", "b", "c"])).toEqual(["b", "c"]);
  });

  it("cannot pick someone another slot holds, or a slot that is not there", () => {
    const two = record([["a"], ["b", "c"]]);
    expect(pickPerson(two, 1, "a")).toBe(two);
    expect(pickPerson(two, 5, "b")).toBe(two);
    expect(pickPerson(refuse, 0, "a")).toBe(refuse);
    expect(pickPerson(two, 1, "b")).toEqual(record([["a"], ["b"]]));
  });
});

describe("an already recorded action", () => {
  const done = record([[]], true);
  it("is recorded, never sent, and needs no pick", () => {
    expect(isRecorded(done)).toBe(true);
    expect(isRecorded(refuse)).toBe(false);
    expect(toSend([refuse, done])).toEqual([refuse]);
    expect(openSlots(done)).toEqual([]);
  });
  it("does not count towards Confirm, and alone leaves nothing to confirm", () => {
    expect(canConfirm([done])).toBe(false);
    expect(canConfirm([done, refuse])).toBe(true);
  });
});
