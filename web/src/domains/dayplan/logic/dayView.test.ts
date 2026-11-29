import { describe, expect, it } from "vitest";
import { dayPlan, task } from "../testing/fixtures";
import { dayView } from "./dayView";

const done = { id: "d1", choreName: "Dishes", completedAt: "2026-10-11T10:00:00Z", with: [] };

describe("dayView", () => {
  it.each([
    ["all done", { mine: [], doneToday: [done] }, "normal", "all-done"],
    ["all done on a drained day", { mine: [], doneToday: [done] }, "drained", "all-done"],
    ["nothing assigned at all", { mine: [], doneToday: [] }, "energy", "nothing-due"],
    ["drained with nothing done", { mine: [], doneToday: [] }, "drained", "drained"],
    ["no baseline", { mine: [], doneToday: [] }, "no-baseline", "no-baseline"],
    ["Tasks left", { mine: [task("t1")], doneToday: [done] }, "energy", "tasks"],
    ["Check-in not known", { mine: [], doneToday: [] }, null, "unknown"],
  ] as const)("%s", (_name, plan, note, expected) => {
    expect(dayView(dayPlan({ ...plan } as never), note as never)).toBe(expected);
  });
});
