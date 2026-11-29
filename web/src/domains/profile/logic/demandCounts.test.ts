import { describe, expect, it } from "vitest";
import { demandCounts } from "./demandCounts";

describe("demandCounts", () => {
  it.each([
    [[], {}],
    [[{ demands: [] }], {}],
    [[{ demands: ["heights"] }, { demands: ["heights", "bending"] }, { demands: ["bending", "heavy_lifting"] }], { heights: 2, bending: 2, heavy_lifting: 1 }],
  ])("counts the Chores that demand each id in %j", (chores, counts) => {
    expect(demandCounts(chores)).toEqual(counts);
  });
});
