import { describe, expect, it } from "vitest";
import { dayPlan, task } from "../testing/fixtures";
import { dayView } from "./dayView";

const done = { id: "d1", choreName: "Dishes", completedAt: "2026-10-11T10:00:00Z", with: [] };
const rescue = { ...task("r1"), reason: "rescue_day" };

describe("dayView", () => {
  it.each([
    ["Tasks left", { mine: [task("t1")], doneToday: [done] }, "tasks"],
    ["Tasks left on a rest day's weekday with Energy", { mine: [task("t1")], energy: 0 }, "tasks"],
    ["one Task alone with the rescue_day reason", { mine: [rescue], energy: 2 }, "rescue"],
    ["a rescue Task among others", { mine: [task("t1"), rescue] }, "rescue"],
    ["all done", { mine: [], doneToday: [done] }, "all-done"],
    ["all done on an Energy 0 day", { mine: [], doneToday: [done], energy: 0 }, "all-done"],
    ["Energy 0 with nothing done", { mine: [], energy: 0 }, "rest"],
    ["Energy above 0 with nothing proposed", { mine: [], energy: 3 }, "nothing-proposed"],
    ["no Energy known on a planned day: the run did not plan you", { mine: [], energy: null }, "without-you"],
    ["no Energy with a Task you took", { mine: [task("t1")], energy: null }, "tasks"],
    ["no Energy with something done", { mine: [], doneToday: [done], energy: null }, "all-done"],
    ["everything of yours refused", { mine: [], refused: "task", energy: 3 }, "refused"],
    ["the rescue Task refused", { mine: [], refused: "rescue", energy: 2 }, "rescue-refused"],
    ["a Task taken after a refusal, then refused on a rest day", { mine: [], refused: "task", energy: 0 }, "refused"],
    ["refused, but something else is left", { mine: [task("t1")], refused: "task" }, "tasks"],
    ["refused, but something is done", { mine: [], doneToday: [done], refused: "task" }, "all-done"],
    ["not planned yet", { planned: false, mine: [], energy: null }, "before"],
    ["a plan the checker refused", { planned: false, rejected: true, mine: [], energy: null }, "nothing-proposed"],
  ] as const)("%s", (_name, plan, expected) => {
    expect(dayView(dayPlan({ ...plan } as never))).toBe(expected);
  });
});
