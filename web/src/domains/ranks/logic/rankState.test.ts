import { describe, expect, it } from "vitest";
import type { Rank } from "../api/api";
import { progressPct, rankStateOf } from "./rankState";

const rank = (over: Partial<Rank> = {}): Rank => ({ points: 1760, tier: "gold", nextTier: "platinum", toNextTier: 1240, protectedUntil: null, seenTier: "gold", ...over });

describe("rankStateOf", () => {
  it.each([
    ["the way up", rank(), "climbing"],
    ["a protected tier", rank({ protectedUntil: "2030-01-20" }), "protected"],
    ["no points", rank({ points: 0, tier: "bronze", nextTier: "silver", toNextTier: 500 }), "start"],
    ["the top tier", rank({ tier: "diamond", nextTier: null, toNextTier: null }), "max"],
    ["a protected top tier", rank({ tier: "diamond", nextTier: null, toNextTier: null, protectedUntil: "2030-01-20" }), "protected"],
    ["no points and a protection", rank({ points: 0, protectedUntil: "2030-01-20" }), "start"],
  ] as const)("%s is %s", (_name, input, expected) => {
    expect(rankStateOf(input)).toBe(expected);
  });
});

describe("progressPct", () => {
  it("counts from 0 points to the next tier, as the artboard draws 59% and 49%", () => {
    expect(progressPct(rank())).toBe(59);
    expect(progressPct(rank({ points: 1480, toNextTier: 1520 }))).toBe(49);
  });

  it("is 0 with no points and none at the top tier", () => {
    expect(progressPct(rank({ points: 0, toNextTier: 500 }))).toBe(0);
    expect(progressPct(rank({ nextTier: null, toNextTier: null }))).toBeNull();
  });
});
