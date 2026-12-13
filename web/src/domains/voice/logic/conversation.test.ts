import { describe, expect, it } from "vitest";
import type { PlainAction, VoiceAction } from "../api/api";
import { choose, choosePerson, clear, pending, remove, reply } from "./conversation";

const task = (id: string): PlainAction => ({ kind: "accept", taskId: id, choreName: id });
const record: PlainAction = { kind: "record", choreId: "c1", choreName: "Laundry", on: "2026-11-24", people: [["a", "b"]], heldBy: [], alreadyRecorded: false };

describe("a conversation", () => {
  it("starts empty: nothing pending and no words", () => {
    expect(clear()).toEqual([]);
    expect(pending(clear())).toEqual([]);
  });

  it("takes the latest reply as the pending list, replacing the earlier one", () => {
    const first = reply(clear(), "fold", [task("a"), task("b")]);
    const second = reply(first, "no, only the first", [task("a")]);
    expect(pending(second)).toEqual([task("a")]);
    expect(second[1]!.transcript).toBe("no, only the first");
    expect(second).toHaveLength(2);
  });

  it("keeps the last 4 turns, dropping the oldest", () => {
    const five = ["1", "2", "3", "4", "5"].reduce((c, w) => reply(c, w, [task(w)]), clear());
    expect(five.map((t) => t.transcript)).toEqual(["2", "3", "4", "5"]);
  });

  it("reflects a removal in the turn the next request sends", () => {
    const c = remove(reply(clear(), "x", [task("a"), task("b")]), 0);
    expect(c[0]!.actions).toEqual([task("b")]);
  });

  it("changes only the pending turn, leaving earlier ones as they were", () => {
    const c = remove(reply(reply(clear(), "1", [task("a")]), "2", [task("b")]), 0);
    expect(c[0]!.actions).toEqual([task("a")]);
    expect(c[1]!.actions).toEqual([]);
  });

  it("turns a choice into its candidate and a person slot into the person picked", () => {
    const choice: VoiceAction = { kind: "choice", candidates: [task("a"), record] };
    const picked = choose(reply(clear(), "x", [choice]), 0, 1);
    expect(pending(picked)).toEqual([record]);
    expect(pending(choosePerson(picked, 0, 0, "b"))).toEqual([{ ...record, people: [["b"]] }]);
  });

  it("ignores an edit with nothing pending", () => {
    expect(remove(clear(), 0)).toEqual([]);
  });
});
