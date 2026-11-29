import { describe, expect, it } from "vitest";
import type { DayPlan, PlanTask } from "../../dayplan/api/api";
import { todayProgress } from "./todayProgress";

const task = (id: string) => ({ id }) as PlanTask;
const plan = (over: Partial<DayPlan> = {}): DayPlan => ({
  date: "2030-01-15", allocationTime: "07:00", planned: true, rejected: false, allocator: "template", energy: 4,
  mine: [task("a"), task("b"), task("c")],
  others: [{ residentId: "r2", tasks: [task("d")], done: [] }],
  pool: [], doneToday: [], swaps: { incoming: [], outgoing: [] },
  ...over,
});

describe("todayProgress", () => {
  it("counts your open Tasks plus what you finished", () => {
    expect(todayProgress({ id: "r1", you: true, doneToday: 1 }, plan())).toEqual({ done: 1, total: 4 });
  });

  it("counts another Resident's open Tasks plus what they finished", () => {
    expect(todayProgress({ id: "r2", you: false, doneToday: 2 }, plan())).toEqual({ done: 2, total: 3 });
  });

  it("is only what they finished when they have nothing open", () => {
    expect(todayProgress({ id: "r3", you: false, doneToday: 2 }, plan())).toEqual({ done: 2, total: 2 });
  });

  it("is null with no plan, before Allocation, or with nothing on their plate", () => {
    expect(todayProgress({ id: "r1", you: true, doneToday: 1 }, null)).toBeNull();
    expect(todayProgress({ id: "r1", you: true, doneToday: 0 }, plan({ planned: false }))).toBeNull();
    expect(todayProgress({ id: "r3", you: false, doneToday: 0 }, plan())).toBeNull();
  });
});
