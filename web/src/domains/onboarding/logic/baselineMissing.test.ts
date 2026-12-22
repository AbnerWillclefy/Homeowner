import { describe, expect, it } from "vitest";
import type { Baseline } from "../../profile/api/api";
import { baselineMissingKey } from "./baselineMissing";

const FULL: Baseline = {
  sunday: 3,
  monday: 5,
  tuesday: 5,
  wednesday: 5,
  thursday: 5,
  friday: 4,
  saturday: 2,
};

describe("baselineMissingKey", () => {
  it("is null when all seven days have a value", () => {
    expect(baselineMissingKey(FULL)).toBeNull();
  });

  it("counts 0 as a value", () => {
    expect(baselineMissingKey({ ...FULL, sunday: 0, monday: 0 })).toBeNull();
  });

  it("asks for the remaining days when one is unset", () => {
    expect(baselineMissingKey({ ...FULL, wednesday: null })).toBe("onboarding.baseline.daysMissing");
  });

  it("asks for a level when no day is set", () => {
    const empty: Baseline = {
      sunday: null,
      monday: null,
      tuesday: null,
      wednesday: null,
      thursday: null,
      friday: null,
      saturday: null,
    };
    expect(baselineMissingKey(empty)).toBe("onboarding.baseline.incomplete");
  });
});
