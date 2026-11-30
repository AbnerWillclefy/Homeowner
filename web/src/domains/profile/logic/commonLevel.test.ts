import { describe, expect, it } from "vitest";
import type { Baseline } from "../api/api";
import { commonLevel } from "./commonLevel";

const week = (points: (number | null)[]): Baseline => {
  const [sunday, monday, tuesday, wednesday, thursday, friday, saturday] = points as [number, number, number, number, number, number, number];
  return { sunday, monday, tuesday, wednesday, thursday, friday, saturday };
};

describe("commonLevel", () => {
  it("is the level when all seven days map to it, including old values near it", () => {
    expect(commonLevel(week([14, 14, 14, 14, 14, 14, 14]))).toBe("high");
    expect(commonLevel(week([8, 7, 9, 8, 8, 8, 8]))).toBe("normal");
  });

  it("is null when a day differs or is unset", () => {
    expect(commonLevel(week([14, 14, 14, 14, 14, 14, 4]))).toBeNull();
    expect(commonLevel(week([8, 8, 8, 8, 8, 8, null]))).toBeNull();
    expect(commonLevel(week([null, null, null, null, null, null, null]))).toBeNull();
  });
});
