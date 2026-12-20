import { describe, expect, it } from "vitest";
import { todayLoaded, type TodayReads } from "./todayLoaded";

const settled: TodayReads = { dayPlan: { kind: "ready" }, insight: { kind: "ready" } };

describe("todayLoaded", () => {
  it("is true when the Day Plan has data", () => {
    expect(todayLoaded(settled)).toBe(true);
  });

  it("stays false while the Day Plan is on its first load", () => {
    expect(todayLoaded({ ...settled, dayPlan: { kind: "loading" } })).toBe(false);
  });

  it("does not wait for the Streak: it lives in the header tools, not in the plan", () => {
    // A stray field (an old caller passing the Streak's loading flag) changes nothing.
    expect(todayLoaded({ ...settled, streakLoading: true } as TodayReads)).toBe(true);
  });

  it("counts a failed Day Plan as settled, whatever the reason", () => {
    // The reason is not part of the rule; the real states carry one of these.
    for (const reason of ["network", "server", "not-signed-in", "none"]) {
      const dayPlan = { kind: "failed" as const, reason };
      expect(todayLoaded({ ...settled, dayPlan })).toBe(true);
    }
  });

  it("stays false while the insight is on its first load, with the Day Plan answered", () => {
    expect(todayLoaded({ ...settled, insight: { kind: "loading" } })).toBe(false);
  });

  it("counts a failed insight as settled, so it never holds Today on the skeleton", () => {
    expect(todayLoaded({ ...settled, insight: { kind: "failed" } })).toBe(true);
  });
});
