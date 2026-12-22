import { describe, expect, it } from "vitest";
import { dayPlan, task } from "../testing/fixtures";
import { hasNoTask } from "./hasNoTask";

const nothing = dayPlan({ mine: [], others: [], pool: [], doneToday: [] });
const done = { id: "done-1", choreName: "Wash", completedAt: "2030-01-15T12:00:00Z", with: [] };

describe("hasNoTask", () => {
  it("is true with no Task anywhere, also when a Resident is listed with none", () => {
    expect(hasNoTask(nothing)).toBe(true);
    expect(hasNoTask({ ...nothing, others: [{ residentId: "resident-2", tasks: [], done: [] }] })).toBe(true);
  });

  it.each([
    ["yours", { mine: [task("1")] }],
    ["in the pool", { pool: [task("1")] }],
    ["done by you", { doneToday: [done] }],
    ["another Resident's", { others: [{ residentId: "resident-2", tasks: [task("1")], done: [] }] }],
    ["done by another Resident", { others: [{ residentId: "resident-2", tasks: [], done: [done] }] }],
  ])("is false with a Task %s", (_, changes) => {
    expect(hasNoTask({ ...nothing, ...changes })).toBe(false);
  });
});
