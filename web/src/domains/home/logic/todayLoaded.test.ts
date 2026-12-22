import { describe, expect, it } from "vitest";
import { todayLoaded, type TodayReads } from "./todayLoaded";

const settled: TodayReads = { dayPlan: { kind: "ready" } };

describe("todayLoaded", () => {
  it("is true when the Day Plan has data", () => {
    expect(todayLoaded(settled)).toBe(true);
  });

  it("stays false while the Day Plan is on its first load", () => {
    expect(todayLoaded({ dayPlan: { kind: "loading" } })).toBe(false);
  });

  it("does not wait for the Streak: it lives in the header tools, not in the plan", () => {
    // A stray field (an old caller passing the Streak's loading flag) changes nothing.
    expect(todayLoaded({ ...settled, streakLoading: true } as TodayReads)).toBe(true);
  });

  it("counts a failed Day Plan as settled, whatever the reason", () => {
    // The reason is not part of the rule; the real states carry one of these.
    for (const reason of ["network", "server", "not-signed-in", "none"]) {
      const dayPlan = { kind: "failed" as const, reason };
      expect(todayLoaded({ dayPlan })).toBe(true);
    }
  });
});
