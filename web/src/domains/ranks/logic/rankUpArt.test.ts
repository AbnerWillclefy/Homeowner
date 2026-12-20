import { describe, expect, it } from "vitest";
import { TIERS } from "../api/api";
import { rankUpArt } from "./rankUpArt";

describe("rankUpArt", () => {
  it.each([
    ["bronze", 3, false, 0, 0, 0],
    ["silver", 4, true, 0, 0, 0],
    ["gold", 5, true, 6, 0, 0],
    ["platinum", 6, true, 6, 12, 0],
    ["diamond", 7, true, 6, 12, 4],
  ] as const)("%s draws a %i-corner outline and one layer more per tier", (tier, corners, halo, dots, rays, sparks) => {
    expect(TIERS).toContain(tier);
    const art = rankUpArt(tier);
    expect(art.rim.split(" ")).toHaveLength(corners);
    expect(art.halo).toBe(halo);
    expect(art.dots?.length ?? 0).toBe(dots);
    expect(art.rays?.length ?? 0).toBe(rays);
    expect(art.sparks?.length ?? 0).toBe(sparks);
  });
});
