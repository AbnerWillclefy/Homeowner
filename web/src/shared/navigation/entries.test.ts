import { describe, expect, it } from "vitest";
import { previousPath, visit, type Entries } from "./entries";

const EMPTY: Entries = { list: [], at: 0 };
type Step = ["PUSH" | "REPLACE" | "POP", string, string];
const walk = (...steps: Step[]) => steps.reduce((entries, [type, key, path]) => visit(entries, { key, path }, type), EMPTY);
const paths = ({ list, at }: Entries) => ({ list: list.map((entry) => entry.path), at });

const START: Step = ["POP", "default", "/me"];
const RANKING: Step = ["PUSH", "r", "/ranking"];
const FORM: Step = ["PUSH", "n", "/ranking/nickname"];

describe("the visited entries", () => {
  it("has no previous path on the first entry, whatever opened it", () => {
    for (const type of ["POP", "PUSH", "REPLACE"] as const) expect(previousPath(walk([type, "a", "/me"]))).toBeUndefined();
  });

  it("appends on a push", () => {
    const entries = walk(START, RANKING, FORM);
    expect(paths(entries)).toEqual({ list: ["/me", "/ranking", "/ranking/nickname"], at: 2 });
    expect(previousPath(entries)).toBe("/ranking");
  });

  it("swaps the current entry on a replace", () => {
    const entries = walk(START, RANKING, ["REPLACE", "h", "/home"]);
    expect(paths(entries)).toEqual({ list: ["/me", "/home"], at: 1 });
  });

  it("keeps the entries ahead on a replace that is not at the end", () => {
    const entries = walk(START, RANKING, FORM, ["POP", "r", "/ranking"], ["REPLACE", "h", "/home"]);
    expect(paths(entries)).toEqual({ list: ["/me", "/home", "/ranking/nickname"], at: 1 });
  });

  it("moves back and forward on a pop", () => {
    const back = walk(START, RANKING, FORM, ["POP", "r", "/ranking"]);
    expect(previousPath(back)).toBe("/me");
    expect(previousPath(visit(back, { key: "n", path: "/ranking/nickname" }, "POP"))).toBe("/ranking");
  });

  it("drops the entries ahead on a push after a pop", () => {
    const entries = walk(START, RANKING, FORM, ["POP", "default", "/me"], ["PUSH", "c", "/chores"]);
    expect(paths(entries)).toEqual({ list: ["/me", "/chores"], at: 1 });
  });

  it("starts over on a pop to an entry it does not hold", () => {
    const entries = walk(START, RANKING, ["POP", "before-the-reload", "/today"]);
    expect(paths(entries)).toEqual({ list: ["/today"], at: 0 });
  });

  it("ignores the same entry seen twice, as StrictMode does", () => {
    expect(paths(walk(START, RANKING, RANKING))).toEqual({ list: ["/me", "/ranking"], at: 1 });
  });
});
