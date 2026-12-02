import { describe, expect, it } from "vitest";
import { farLimits } from "./farLimits";

const limit = (category: string, limitCents: number, usualCents: number) => ({ category, limitCents, usualCents });

describe("farLimits", () => {
  it("is far at a quarter of the larger figure, not one centavo under", () => {
    expect(farLimits([limit("a", 300000, 400000)]).map((l) => l.category)).toEqual(["a"]); // gap 1,000 = 25% of 4,000
    expect(farLimits([limit("a", 300000, 399999)])).toEqual([]); // gap 999.99 < 25% of 3,999.99
  });

  it("is far in either direction", () => {
    expect(farLimits([limit("a", 80000, 200000), limit("b", 200000, 80000)])).toHaveLength(2);
  });

  it("keeps small categories quiet under the R$ 100 floor", () => {
    expect(farLimits([limit("a", 20000, 28000)])).toEqual([]); // R$ 80 apart is over a quarter of R$ 280, under the floor
  });

  it("is far at exactly the floor and not one centavo under it", () => {
    expect(farLimits([limit("a", 0, 10000)]).length).toBe(1);
    expect(farLimits([limit("a", 0, 9999)])).toEqual([]);
  });

  it("is far with usual 0 and a R$ 300 limit", () => {
    expect(farLimits([limit("a", 30000, 0)])).toHaveLength(1);
  });

  it("lists the largest gap first", () => {
    expect(farLimits([limit("a", 100000, 150000), limit("b", 80000, 200000), limit("c", 100000, 140000)]).map((l) => l.category)).toEqual(["b", "a", "c"]);
  });
});
