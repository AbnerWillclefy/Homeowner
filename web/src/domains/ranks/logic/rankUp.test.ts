import { describe, expect, it } from "vitest";
import type { Rank, Tier } from "../api/api";
import { rankUpOf } from "./rankUp";

const rank = (tier: Tier, seenTier: Tier, points = 1000): Rank => ({ points, tier, nextTier: null, toNextTier: null, protectedUntil: null, seenTier });

describe("rankUpOf", () => {
  it.each([
    ["one tier up", "silver", "bronze", 600, { tier: "silver", from: "bronze", skipped: false }],
    ["two tiers up skips one", "platinum", "silver", 3000, { tier: "platinum", from: "silver", skipped: true }],
    ["four tiers up (first deploy)", "diamond", "bronze", 9000, { tier: "diamond", from: "bronze", skipped: true }],
    ["the same tier (a second device)", "gold", "gold", 2000, null],
    ["a drop", "silver", "gold", 700, null],
    ["no points", "silver", "bronze", 0, null],
  ] as const)("%s", (_name, tier, seenTier, points, expected) => {
    expect(rankUpOf(rank(tier, seenTier, points), new Set())).toEqual(expected);
  });

  it("not again for a tier already shown this session, but for a higher one", () => {
    expect(rankUpOf(rank("gold", "bronze"), new Set<Tier>(["gold"]))).toBeNull();
    expect(rankUpOf(rank("platinum", "bronze"), new Set<Tier>(["gold"]))).toEqual({ tier: "platinum", from: "bronze", skipped: true });
  });
});
